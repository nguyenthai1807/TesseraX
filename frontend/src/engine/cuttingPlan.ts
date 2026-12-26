import type { LocalText } from '../i18n/text';
import type {
  CuttingPlanOption,
  EightMetrics,
  InputDataset,
  MarkerSummary,
  OutputJson,
  OutputPlacement,
  PieceDef,
  PlanConstraints,
  ProposedConstraints,
  RotationDeg,
  UIPlacement,
} from '../types/cutting';
import {
  computeBBox,
  polygonArea,
  polygonsOverlap,
  round3,
  TOL_MM,
  transformVertices,
  translationForOrigin,
  verifyOutput,
} from './geometry';

const SIZE_ORDER = ['S', 'M', 'L', 'XL'];

function orderedSizes(order: Record<string, number>): string[] {
  const keys = Object.keys(order).filter((k) => (order[k] ?? 0) > 0);
  return keys.sort((a, b) => {
    const ia = SIZE_ORDER.indexOf(a);
    const ib = SIZE_ORDER.indexOf(b);
    if (ia !== -1 && ib !== -1) return ia - ib;
    return a.localeCompare(b);
  });
}

function splitSpreads(totalLayers: number, maxLayers: number): number[] {
  const spreads: number[] = [];
  let rem = totalLayers;
  while (rem > 0) {
    const take = Math.min(rem, maxLayers);
    spreads.push(take);
    rem -= take;
  }
  return spreads;
}

interface PackTask {
  set_id: number;
  size: string;
  def: PieceDef;
  instanceIdx: number;
  area: number;
  bboxW: number;
  bboxH: number;
  setRot: RotationDeg;
}

/**
 * Packs all pieces of a single marker onto [0..∞) × [0..W] using Bottom-Left candidate search
 * with exact polygon collision check (0.01 mm tolerance, touching allowed).
 * Respects lockedPlacements (for manual edit + re-nest remaining!).
 */
export function packMarker(
  dataset: InputDataset,
  markerId: number,
  sizeRatio: Record<string, number>,
  spreads: number[],
  constraints: PlanConstraints,
  lockedPlacements: UIPlacement[] = []
): MarkerSummary {
  const W = dataset.W;
  const piecesBySize = new Map<string, PieceDef[]>();
  for (const p of dataset.pieces) {
    const list = piecesBySize.get(p.size) ?? [];
    list.push(p);
    piecesBySize.set(p.size, list);
  }

  // Build locked lookup by uid
  const lockedByKey = new Map<string, UIPlacement[]>();
  // A set that already has a locked piece must keep that piece's direction
  const lockedSetRot = new Map<number, RotationDeg>();
  for (const lp of lockedPlacements) {
    const k = `${lp.set_id}::${lp.size}::${lp.piece_id}`;
    const arr = lockedByKey.get(k) ?? [];
    arr.push(lp);
    lockedByKey.set(k, arr);
    lockedSetRot.set(lp.set_id, lp.rotation);
  }

  const placed: UIPlacement[] = [];
  const tasks: PackTask[] = [];
  let setId = 1;

  for (const sz of orderedSizes(sizeRatio)) {
    const count = sizeRatio[sz] ?? 0;
    const defs = piecesBySize.get(sz) ?? [];
    for (let s = 0; s < count; s++) {
      const setRot: RotationDeg =
        constraints.directionMode === 'one_way_per_set'
          ? lockedSetRot.get(setId) ?? (setId % 2 === 0 ? 180 : 0)
          : 0;
      for (const def of defs) {
        const b = computeBBox(def.vertices);
        const area = polygonArea(def.vertices);
        for (let q = 0; q < def.quantity; q++) {
          const lockKey = `${setId}::${sz}::${def.id}`;
          const lockList = lockedByKey.get(lockKey);
          if (lockList && lockList.length > 0) {
            const lp = lockList.shift()!;
            // Re-number the uid so a locked copy never shares one with a re-packed copy of the same piece
            placed.push({
              ...lp,
              uid: `m${markerId}_s${setId}_${sz}_${def.id}_${q}`,
              marker_id: markerId,
              locked: true,
            });
          } else {
            tasks.push({
              set_id: setId,
              size: sz,
              def,
              instanceIdx: q,
              area,
              bboxW: b.maxX - b.minX,
              bboxH: b.maxY - b.minY,
              setRot,
            });
          }
        }
      }
      setId++;
    }
  }

  // Sort unlocked tasks largest-area / tallest first for tighter Bottom-Left packing
  tasks.sort((a, b) => b.area - a.area || b.bboxH - a.bboxH || b.bboxW - a.bboxW);

  // Maintain candidate X and Y anchor coordinates from already placed bounding boxes
  const candXSet = new Set<number>([0]);
  const candYSet = new Set<number>([0]);
  for (const p of placed) {
    candXSet.add(round3(p.bbox.maxX));
    candXSet.add(round3(p.bbox.minX));
    candYSet.add(round3(p.bbox.maxY));
    candYSet.add(round3(p.bbox.minY));
  }

  // Small safety nudge so floating point stays strictly valid under 0.01 mm checker
  const SAFE_EPS = 0.002;

  // Neighbouring candidates usually hit the same piece, so test the last hit first
  let lastHit = 0;
  const collidesAt = (verts: [number, number][], bbox: UIPlacement['bbox']): boolean => {
    const hits = (i: number) =>
      polygonsOverlap(verts, bbox, placed[i].vertices, placed[i].bbox, TOL_MM - SAFE_EPS);
    if (lastHit < placed.length && hits(lastHit)) return true;
    for (let i = 0; i < placed.length; i++) {
      if (i !== lastHit && hits(i)) {
        lastHit = i;
        return true;
      }
    }
    return false;
  };

  for (const task of tasks) {
    const pieceKey = `${task.size}::${task.def.id}`;
    const candidateRots: RotationDeg[] =
      constraints.directionMode === 'one_way_all'
        ? [0]
        : constraints.directionMode === 'one_way_per_set'
        ? [task.setRot]
        : constraints.pieceRotOverrides[pieceKey] !== undefined
        ? [constraints.pieceRotOverrides[pieceKey]]
        : [0, 180];

    // Quantize candidate anchors to 2 mm buckets so packing stays super fast (< 2s) on 100+ pieces
    const xsRaw = Array.from(candXSet).filter((x) => x >= 0).sort((a, b) => a - b);
    const xs: number[] = [];
    for (const x of xsRaw) {
      if (xs.length === 0 || x - xs[xs.length - 1] >= 2) xs.push(x);
    }
    const ysRaw = Array.from(candYSet)
      .filter((y) => y >= 0 && y + task.bboxH <= W + 0.001)
      .sort((a, b) => a - b);
    const ysBase: number[] = [];
    for (const y of ysRaw) {
      if (ysBase.length === 0 || y - ysBase[ysBase.length - 1] >= 2) ysBase.push(y);
    }
    const topY = round3(Math.max(0, W - task.bboxH));
    if (ysBase.length === 0 || Math.abs(ysBase[ysBase.length - 1] - topY) >= 1) ysBase.push(topY);

    let bestPlacement: UIPlacement | null = null;
    let bestScore = Infinity;

    for (const rot of candidateRots) {
      let foundForRot = false;
      for (const cx of xs) {
        if (cx + task.bboxW > bestScore + 1) break;

        for (const cy of ysBase) {
          if (cy + task.bboxH > W + 1e-4) continue;
          const { tx, ty } = translationForOrigin(task.def.vertices, rot, cx, cy);
          const verts = transformVertices(task.def.vertices, rot, tx, ty);
          const bbox = computeBBox(verts);
          if (bbox.minX < -1e-4 || bbox.minY < -1e-4 || bbox.maxY > W + 1e-4) continue;

          if (!collidesAt(verts, bbox)) {
            // Fast binary-style left slide to nest tighter into concave pockets
            let slideX = cx;
            for (const step of [60, 18, 5]) {
              let steps = 0;
              while (slideX - step >= 0 && steps++ < 8) {
                const testX = round3(slideX - step);
                const t2 = translationForOrigin(task.def.vertices, rot, testX, cy);
                const v2 = transformVertices(task.def.vertices, rot, t2.tx, t2.ty);
                const b2 = computeBBox(v2);
                if (collidesAt(v2, b2)) break;
                slideX = testX;
              }
            }

            const finalT = translationForOrigin(task.def.vertices, rot, slideX, cy);
            const finalVerts = transformVertices(task.def.vertices, rot, finalT.tx, finalT.ty);
            const finalBBox = computeBBox(finalVerts);
            const score = finalBBox.maxX + finalBBox.minY * 0.0001;
            if (score < bestScore) {
              bestScore = score;
              bestPlacement = {
                uid: `m${markerId}_s${task.set_id}_${task.size}_${task.def.id}_${task.instanceIdx}`,
                marker_id: markerId,
                set_id: task.set_id,
                size: task.size,
                piece_id: task.def.id,
                vertices: finalVerts,
                rotation: rot,
                tx: finalT.tx,
                ty: finalT.ty,
                locked: false,
                areaMm2: task.area,
                bbox: finalBBox,
              };
            }
            foundForRot = true;
            break;
          }
        }
        if (foundForRot) break;
      }
    }

    // Fallback: place at current rightmost x if no interior candidate fit
    if (!bestPlacement) {
      const rightX = placed.reduce((m, p) => Math.max(m, p.bbox.maxX), 0);
      const rot = candidateRots[0];
      const finalT = translationForOrigin(task.def.vertices, rot, round3(rightX + 0.05), 0);
      const finalVerts = transformVertices(task.def.vertices, rot, finalT.tx, finalT.ty);
      const finalBBox = computeBBox(finalVerts);
      bestPlacement = {
        uid: `m${markerId}_s${task.set_id}_${task.size}_${task.def.id}_${task.instanceIdx}`,
        marker_id: markerId,
        set_id: task.set_id,
        size: task.size,
        piece_id: task.def.id,
        vertices: finalVerts,
        rotation: rot,
        tx: finalT.tx,
        ty: finalT.ty,
        locked: false,
        areaMm2: task.area,
        bbox: finalBBox,
      };
    }

    placed.push(bestPlacement);
    candXSet.add(round3(bestPlacement.bbox.maxX));
    candXSet.add(round3(bestPlacement.bbox.minX));
    candYSet.add(round3(bestPlacement.bbox.maxY));
    candYSet.add(round3(bestPlacement.bbox.minY));
  }

  return buildMarkerSummary(markerId, sizeRatio, spreads, placed, W);
}

export function buildMarkerSummary(
  markerId: number,
  sizeRatio: Record<string, number>,
  spreads: number[],
  placements: UIPlacement[],
  W: number
): MarkerSummary {
  // Official rule (Slide 21): length measured from x = 0 to max vertex.x
  const lengthMm = placements.reduce((m, p) => Math.max(m, p.bbox.maxX), 0);
  const lengthM = lengthMm / 1000;
  const pieceAreaMm2 = placements.reduce((sum, p) => sum + p.areaMm2, 0);
  const sheetAreaMm2 = lengthMm * W;
  const efficiencyPct = sheetAreaMm2 > 0 ? (pieceAreaMm2 / sheetAreaMm2) * 100 : 0;
  const totalLayers = spreads.reduce((a, b) => a + b, 0);
  const totalSetsOnMarker = Object.values(sizeRatio).reduce((a, b) => a + b, 0);

  return {
    marker_id: markerId,
    sizeRatio,
    spreads,
    totalLayers,
    totalSetsOnMarker,
    lengthMm,
    lengthM,
    pieceAreaMm2,
    efficiencyPct,
    placements,
  };
}

/**
 * Computes all 8 mandatory performance metrics (Section 3.2 / Slide 15).
 */
export function computeEightMetrics(
  dataset: InputDataset,
  markers: MarkerSummary[],
  processingTimeMs: number
): EightMetrics {
  const W = dataset.W;
  const markerCount = markers.length;
  const spreadCount = markers.reduce((s, m) => s + m.spreads.length, 0);
  const markerLengthsM = markers.map((m) => ({
    marker_id: m.marker_id,
    lengthM: m.lengthM,
    efficiencyPct: m.efficiencyPct,
  }));

  let totalFabricUsedM = 0;
  let totalPieceAreaAllLayersMm2 = 0;
  let totalWasteM = 0;

  // Per-size fabric allocation weighted by each size's piece area on each marker
  const fabricAllocatedBySizeM: Record<string, number> = {};
  const unitsBySize: Record<string, number> = {};

  for (const m of markers) {
    const markerFabricM = m.lengthM * m.totalLayers;
    totalFabricUsedM += markerFabricM;
    totalPieceAreaAllLayersMm2 += m.pieceAreaMm2 * m.totalLayers;

    const sheetAreaMm2 = m.lengthMm * W;
    const wasteRatio = sheetAreaMm2 > 0 ? Math.max(0, 1 - m.pieceAreaMm2 / sheetAreaMm2) : 0;
    totalWasteM += markerFabricM * wasteRatio;

    // Area per size on this marker
    const sizeAreaOnMarker: Record<string, number> = {};
    for (const pl of m.placements) {
      sizeAreaOnMarker[pl.size] = (sizeAreaOnMarker[pl.size] ?? 0) + pl.areaMm2;
    }
    for (const [sz, sets] of Object.entries(m.sizeRatio)) {
      if (sets <= 0) continue;
      const share = m.pieceAreaMm2 > 0 ? (sizeAreaOnMarker[sz] ?? 0) / m.pieceAreaMm2 : 0;
      fabricAllocatedBySizeM[sz] = (fabricAllocatedBySizeM[sz] ?? 0) + markerFabricM * share;
      unitsBySize[sz] = (unitsBySize[sz] ?? 0) + sets * m.totalLayers;
    }
  }

  const totalFabricAreaMm2 = totalFabricUsedM * 1000 * W;
  const overallEfficiencyPct =
    totalFabricAreaMm2 > 0 ? (totalPieceAreaAllLayersMm2 / totalFabricAreaMm2) * 100 : 0;

  const totalPiecesOrdered = Object.values(dataset.order).reduce((a, b) => a + b, 0);
  const avgConsumptionMPerPc =
    totalPiecesOrdered > 0 ? totalFabricUsedM / totalPiecesOrdered : 0;

  const perSizeConsumptionMPerPc: Record<string, number> = {};
  for (const sz of orderedSizes(dataset.order)) {
    const qty = unitsBySize[sz] ?? dataset.order[sz] ?? 0;
    perSizeConsumptionMPerPc[sz] = qty > 0 ? (fabricAllocatedBySizeM[sz] ?? 0) / qty : 0;
  }

  return {
    markerCount,
    spreadCount,
    markerLengthsM,
    overallEfficiencyPct,
    totalFabricUsedM,
    avgConsumptionMPerPc,
    perSizeConsumptionMPerPc,
    totalWasteM,
    processingTimeMin: processingTimeMs / 60000,
    totalPiecesOrdered,
    totalPieceAreaAllLayersMm2,
  };
}

export function markersToOutputJson(markers: MarkerSummary[]): OutputJson {
  return {
    markers: markers.map((m) => ({
      marker_id: m.marker_id,
      spreads: m.spreads,
    })),
    placements: markers.flatMap((m) =>
      m.placements.map<OutputPlacement>((p) => ({
        marker_id: p.marker_id,
        set_id: p.set_id,
        size: p.size,
        piece_id: p.piece_id,
        vertices: p.vertices,
      }))
    ),
  };
}

interface RawMarkerSpec {
  sizeRatio: Record<string, number>;
  spreads: number[];
}

/**
 * Generates an exact cutting plan decomposition (zero surplus, zero shortage)
 * for a given target maxSetsPerMarker and maxLayers.
 */
function buildDecomposition(
  order: Record<string, number>,
  maxSets: number,
  maxLayers: number,
  mode: 'mixed' | 'min_markers' | 'compact'
): RawMarkerSpec[] {
  const sizes = orderedSizes(order);
  const rem: Record<string, number> = {};
  for (const sz of sizes) rem[sz] = order[sz];

  const specs: RawMarkerSpec[] = [];
  let guard = 0;

  while (sizes.some((sz) => rem[sz] > 0) && guard++ < 200) {
    const active = sizes.filter((sz) => rem[sz] > 0);
    const ratio: Record<string, number> = {};
    for (const sz of sizes) ratio[sz] = 0;

    if (mode === 'compact' && active.length > 1) {
      // Pair top-2 largest remaining sizes into compact balanced markers
      const sorted = [...active].sort((a, b) => rem[b] - rem[a]);
      const cap = Math.max(1, Math.min(maxSets, 4));
      let used = 0;
      for (const sz of sorted.slice(0, Math.min(2, sorted.length))) {
        if (used < cap) {
          ratio[sz] = 1;
          used++;
        }
      }
      // Allocate remaining capacity proportionally
      while (used < cap) {
        let bestSz: string | null = null;
        let bestScore = -1;
        for (const sz of sorted.slice(0, Math.min(2, sorted.length))) {
          const next = ratio[sz] + 1;
          if (rem[sz] >= next) {
            const sc = rem[sz] / next;
            if (sc > bestScore) {
              bestScore = sc;
              bestSz = sz;
            }
          }
        }
        if (!bestSz) break;
        ratio[bestSz]++;
        used++;
      }
    } else if (mode === 'min_markers') {
      // Maximize sets across all active sizes proportionally to minimize marker count
      const minRem = Math.min(...active.map((sz) => rem[sz]));
      let used = 0;
      // First give 1 set to every active size that fits
      const sorted = [...active].sort((a, b) => rem[b] - rem[a]);
      for (const sz of sorted) {
        if (used < maxSets) {
          ratio[sz] = 1;
          used++;
        }
      }
      // Scale proportionally to rem / minRem
      while (used < maxSets) {
        let bestSz: string | null = null;
        let bestScore = -1;
        for (const sz of active) {
          if (ratio[sz] === 0) continue;
          const next = ratio[sz] + 1;
          if (rem[sz] >= next * Math.min(minRem, 1)) {
            const sc = rem[sz] / next;
            if (sc > bestScore) {
              bestScore = sc;
              bestSz = sz;
            }
          }
        }
        if (!bestSz) break;
        ratio[bestSz]++;
        used++;
      }
    } else {
      // 'mixed': classic garment proportional ratioing across active sizes
      const sorted = [...active].sort((a, b) => rem[b] - rem[a]);
      let used = 0;
      for (const sz of sorted) {
        if (used < maxSets) {
          ratio[sz] = 1;
          used++;
        }
      }
      while (used < maxSets) {
        let bestSz: string | null = null;
        let bestVal = -1;
        for (const sz of active) {
          if (ratio[sz] === 0) continue;
          const candidate = rem[sz] / (ratio[sz] + 1);
          if (candidate >= 1 && candidate > bestVal) {
            bestVal = candidate;
            bestSz = sz;
          }
        }
        if (!bestSz) break;
        ratio[bestSz]++;
        used++;
      }
    }

    // Max layers possible for this ratio without exceeding any size's remaining order
    let layers = Infinity;
    for (const sz of sizes) {
      if (ratio[sz] > 0) {
        layers = Math.min(layers, Math.floor(rem[sz] / ratio[sz]));
      }
    }
    if (!Number.isFinite(layers) || layers <= 0) {
      // Fallback: 1 set of largest remaining size
      for (const sz of sizes) ratio[sz] = 0;
      const top = active[0];
      ratio[top] = 1;
      layers = rem[top];
    }

    for (const sz of sizes) {
      rem[sz] -= ratio[sz] * layers;
    }

    specs.push({
      sizeRatio: ratio,
      spreads: splitSpreads(layers, maxLayers),
    });
  }

  return specs;
}

/**
 * Estimates average length per 1 complete garment set so auto-proposed maxSets respects maxMarkerLengthMm.
 */
function estimateSetLengthMm(dataset: InputDataset): number {
  const sizes = orderedSizes(dataset.order);
  if (sizes.length === 0) return 1200;
  let totalArea = 0;
  for (const sz of sizes) {
    const pieces = dataset.pieces.filter((p) => p.size === sz);
    const szArea = pieces.reduce((s, p) => s + polygonArea(p.vertices) * p.quantity, 0);
    totalArea += szArea;
  }
  const avgArea = totalArea / sizes.length;
  return Math.max(400, (avgArea / Math.max(500, dataset.W)) * 1.35);
}

export const STRATEGY_COUNT = 3;

/**
 * Builds one of the STRATEGY_COUNT Cutting Plan options: packs every marker, verifies all
 * 10 rules and computes the 8 metrics. Strategies are independent, so each can run in its own worker.
 */
export function solveStrategy(
  dataset: InputDataset,
  constraints: PlanConstraints,
  strategyIndex: number
): CuttingPlanOption {
  const sizes = orderedSizes(dataset.order);
  const estSetLen = estimateSetLengthMm(dataset);

  // Auto-propose sensible defaults when user leaves a limit blank
  const defaultMaxLayers = constraints.maxLayers ?? 100;
  const maxSetsByTable =
    constraints.maxMarkerLengthMm != null
      ? Math.max(1, Math.floor((constraints.maxMarkerLengthMm * 0.92) / estSetLen))
      : 8;
  const baseMaxSets = constraints.maxSetsPerMarker ?? Math.min(8, Math.max(sizes.length, maxSetsByTable));

  const strategies: {
    id: string;
    name: LocalText;
    strategyLabel: string;
    description: LocalText;
    mode: 'mixed' | 'min_markers' | 'compact';
    maxSets: number;
    maxLayers: number;
  }[] = [
    {
      id: 'plan-mixed',
      name: {
        vi: 'Phương án 1 · Phối cỡ tối ưu hiệu suất',
        en: 'Plan 1 · Mixed sizes for efficiency',
      },
      strategyLabel: 'Mixed-Size High Utilization',
      description: {
        vi: 'Phối hợp nhiều cỡ S/M/L/XL trên cùng sơ đồ dài để tận dụng khoảng trống lồng ghép chi tiết nhỏ vào khe chi tiết lớn.',
        en: 'Combines several S/M/L/XL sizes on a long marker, so small pieces fill the gaps between large ones.',
      },
      mode: 'mixed',
      maxSets: Math.min(baseMaxSets, Math.max(sizes.length, 6)),
      maxLayers: defaultMaxLayers,
    },
    {
      id: 'plan-min-markers',
      name: {
        vi: 'Phương án 2 · Tối ưu ít sơ đồ & bàn trải',
        en: 'Plan 2 · Fewest markers & spreads',
      },
      strategyLabel: 'Minimum Markers & Spreads',
      description: {
        vi: 'Tối đa hóa số lớp trên mỗi sơ đồ nhằm giảm số lần đổi sơ đồ và thời gian trải vải tại xưởng cắt.',
        en: 'Uses as many layers as possible per marker to reduce marker changes and spreading time on the cutting floor.',
      },
      mode: 'min_markers',
      maxSets: Math.min(baseMaxSets, Math.max(sizes.length, 8)),
      maxLayers: constraints.maxLayers ?? 120,
    },
    {
      id: 'plan-compact',
      name: {
        vi: 'Phương án 3 · Sơ đồ gọn & cân bằng bàn cắt',
        en: 'Plan 3 · Compact, balanced tables',
      },
      strategyLabel: 'Compact Table Balance',
      description: {
        vi: 'Chia cụm 2–4 bộ gọn gàng theo cặp cỡ, phù hợp bàn cắt ngắn và dễ kiểm soát sai số khi trải vải.',
        en: 'Groups 2–4 sets by size pairs. Suits short tables and makes spreading tolerances easier to control.',
      },
      mode: 'compact',
      maxSets: Math.max(1, Math.min(baseMaxSets, 4)),
      maxLayers: constraints.maxLayers ?? 80,
    },
  ];

  const st = strategies[strategyIndex];
  const stStart = performance.now();
  let maxSetsTry = Math.max(1, st.maxSets);
  let markers: MarkerSummary[] = [];

  // If user entered maxMarkerLengthMm, automatically reduce maxSetsTry if a marker overflows table length
  for (;;) {
    const specs = buildDecomposition(dataset.order, maxSetsTry, st.maxLayers, st.mode);
    markers = specs.map((sp, idx) =>
      packMarker(dataset, idx + 1, sp.sizeRatio, sp.spreads, constraints)
    );
    if (constraints.maxMarkerLengthMm == null) break;
    const longest = markers.reduce((m, mk) => Math.max(m, mk.lengthMm), 0);
    if (longest <= constraints.maxMarkerLengthMm + TOL_MM || maxSetsTry <= 1) break;
    maxSetsTry = Math.max(1, Math.floor(maxSetsTry * 0.7));
  }

  const outputJson = markersToOutputJson(markers);
  const verification = verifyOutput(dataset, outputJson, constraints);
  const elapsedMs = Math.max(12, performance.now() - stStart);
  const metrics = computeEightMetrics(dataset, markers, elapsedMs);

  const actualMaxLayers = markers.reduce(
    (m, mk) => Math.max(m, ...mk.spreads),
    0
  );
  const actualMaxSets = markers.reduce((m, mk) => Math.max(m, mk.totalSetsOnMarker), 0);
  const actualMaxLen = Math.ceil(markers.reduce((m, mk) => Math.max(m, mk.lengthMm), 0));

  const proposedConstraints: ProposedConstraints = {
    maxLayers: constraints.maxLayers ?? actualMaxLayers,
    maxSetsPerMarker: constraints.maxSetsPerMarker ?? actualMaxSets,
    maxMarkerLengthMm: constraints.maxMarkerLengthMm ?? actualMaxLen,
    userProvided: {
      maxLayers: constraints.maxLayers != null,
      maxSetsPerMarker: constraints.maxSetsPerMarker != null,
      maxMarkerLengthMm: constraints.maxMarkerLengthMm != null,
    },
  };

  return {
    id: st.id,
    name: st.name,
    strategyLabel: st.strategyLabel,
    description: st.description,
    isBest: false,
    proposedConstraints,
    markers,
    metrics,
    verification,
    outputJson,
  };
}

/** Orders finished options, flags the best one and records the total wall time on it. */
export function rankOptions(options: CuttingPlanOption[], wallTimeMs: number): CuttingPlanOption[] {
  // Rank options per Section 7 / Slide 22: valid first -> highest overall efficiency -> shortest time
  options.sort((a, b) => {
    if (a.verification.valid !== b.verification.valid) {
      return a.verification.valid ? -1 : 1;
    }
    return b.metrics.overallEfficiencyPct - a.metrics.overallEfficiencyPct;
  });

  if (options.length > 0) {
    options[0].isBest = true;
    // Record total wall time on best option
    options[0].metrics.processingTimeMin = wallTimeMs / 60000;
  }

  return options;
}

/** Single-thread entry point: generates, verifies and ranks all options. */
export function generateCuttingPlans(
  dataset: InputDataset,
  constraints: PlanConstraints
): CuttingPlanOption[] {
  const t0 = performance.now();
  const options = Array.from({ length: STRATEGY_COUNT }, (_, i) =>
    solveStrategy(dataset, constraints, i)
  );
  return rankOptions(options, performance.now() - t0);
}

/**
 * Secondary feature (Section 1.3): auto-suggest an optimal size ratio for 1 marker.
 */
export function suggestSizeRatio(
  dataset: InputDataset,
  maxSets = 6
): Record<string, number> {
  const sizes = orderedSizes(dataset.order);
  const ratio: Record<string, number> = {};
  for (const sz of sizes) ratio[sz] = 0;
  if (sizes.length === 0) return ratio;

  let used = 0;
  const sorted = [...sizes].sort((a, b) => (dataset.order[b] ?? 0) - (dataset.order[a] ?? 0));
  for (const sz of sorted) {
    if (used < maxSets) {
      ratio[sz] = 1;
      used++;
    }
  }
  while (used < maxSets) {
    let bestSz: string | null = null;
    let bestVal = -1;
    for (const sz of sizes) {
      const val = (dataset.order[sz] ?? 0) / (ratio[sz] + 1);
      if (val > bestVal) {
        bestVal = val;
        bestSz = sz;
      }
    }
    if (!bestSz) break;
    ratio[bestSz]++;
    used++;
  }
  return ratio;
}
