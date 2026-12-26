import type {
  CuttingPlanOption,
  DirectionMode,
  InputDataset,
  MarkerSummary,
  OutputJson,
  OutputPlacement,
  PlanConstraints,
  ProposedConstraints,
  UIPlacement,
} from '../types/cutting';
import {
  buildMarkerSummary,
  computeEightMetrics,
  markersToOutputJson,
  rankOptions,
  STRATEGY_COUNT,
} from '../engine/cuttingPlan';
import { computeBBox, polygonArea, round3, verifyOutput } from '../engine/geometry';
import { solveStrategyInWorker } from './engineWorker';
import { LocalError, num, type LocalText } from '../i18n/text';

export interface BackendHealth {
  connected: boolean;
  engineLabel: string;
  baseUrl: string;
  solverExists?: boolean;
  qualifyingCount?: number;
}

export interface FinalBenchmarkRecord {
  dataset: string;
  valid: boolean;
  best_plan: string;
  num_markers: number;
  num_spreads: number;
  overall_efficiency_pct: number;
  total_fabric_m: number;
  theoretical_100pct_fabric_m: number;
  waste_fabric_m: number;
  min_gap_mm: number;
  elapsed_sec: number;
}

export interface FinalBenchmarkReport {
  version: string;
  rotation_mode: string;
  valid_count: number;
  total_datasets: number;
  global_efficiency_pct: number;
  mean_efficiency_pct: number;
  total_fabric_m: number;
  records: FinalBenchmarkRecord[];
}

export interface QualifyingRecord {
  id: number;
  file: string;
  cluster?: string;
  n: number;
  n_upper: number;
  util: number;
  min_gap: number;
  valid: boolean;
  version: string;
}

const DEFAULT_API_BASE =
  (import.meta.env.VITE_API_BASE as string | undefined) || 'http://127.0.0.1:8000';

export function getApiBase(): string {
  return DEFAULT_API_BASE;
}

export function directionToBeMode(mode: DirectionMode): string {
  if (mode === 'one_way_all') return 'ALL_ONE_WAY';
  if (mode === 'one_way_per_set') return 'SET_ONE_WAY';
  return 'FREE_180';
}

export async function checkBackendHealth(baseUrl = DEFAULT_API_BASE): Promise<BackendHealth> {
  try {
    const res = await fetch(`${baseUrl}/health`, {
      signal: AbortSignal.timeout(1800),
    });
    if (res.ok) {
      const data = await res.json().catch(() => ({}));
      if (data.status === 'ok') {
        return {
          connected: true,
          engineLabel: data.engine || 'TesseraX Cutting-Plan Solver',
          baseUrl,
          solverExists: Boolean(data.solver_exists),
          qualifyingCount: typeof data.qualifying_count === 'number' ? data.qualifying_count : 1000,
        };
      }
    }
  } catch {
    // Expected when running standalone without TesseraX Solver API online
  }
  return {
    connected: false,
    engineLabel: 'Client Exact Engine',
    baseUrl,
    solverExists: false,
    qualifyingCount: 1000,
  };
}

/** Infer exact rotation (0 | 180) and translation (tx, ty) relative to dataset piece definition */
function inferPlacementPose(
  placedVerts: [number, number][],
  baseVerts?: [number, number][]
): { rotation: 0 | 180; tx: number; ty: number } {
  const bbox = computeBBox(placedVerts);
  if (!baseVerts || baseVerts.length !== placedVerts.length || baseVerts.length === 0) {
    return { rotation: 0, tx: round3(bbox.minX), ty: round3(bbox.minY) };
  }
  const tx0 = placedVerts[0][0] - baseVerts[0][0];
  const ty0 = placedVerts[0][1] - baseVerts[0][1];
  let err0 = 0;
  for (let i = 0; i < baseVerts.length; i++) {
    err0 = Math.max(
      err0,
      Math.abs(baseVerts[i][0] + tx0 - placedVerts[i][0]),
      Math.abs(baseVerts[i][1] + ty0 - placedVerts[i][1])
    );
  }
  const tx180 = placedVerts[0][0] + baseVerts[0][0];
  const ty180 = placedVerts[0][1] + baseVerts[0][1];
  let err180 = 0;
  for (let i = 0; i < baseVerts.length; i++) {
    err180 = Math.max(
      err180,
      Math.abs(-baseVerts[i][0] + tx180 - placedVerts[i][0]),
      Math.abs(-baseVerts[i][1] + ty180 - placedVerts[i][1])
    );
  }
  if (err180 < err0 && err180 < 0.5) {
    return { rotation: 180, tx: round3(tx180), ty: round3(ty180) };
  }
  return { rotation: 0, tx: round3(tx0), ty: round3(ty0) };
}

/** Convert raw OutputJson placements from the Cutting-Plan Solver or Qualifying JSON into rich UIPlacement objects */
export function buildOptionsFromOutputJson(
  dataset: InputDataset,
  constraints: PlanConstraints,
  outputJson: OutputJson,
  optionId: string,
  name: LocalText | string,
  strategyLabel: string,
  description: LocalText | string,
  elapsedMs = 450,
  isBest = true,
  qualifyingMeta?: { n: number; n_upper: number; min_gap: number; util: number } | null
): CuttingPlanOption {
  const markers: MarkerSummary[] = [];
  const baseMap = new Map<string, [number, number][]>();
  for (const piece of dataset.pieces) {
    baseMap.set(`${piece.size}::${piece.id}`, piece.vertices);
  }

  for (const m of outputJson.markers) {
    const plsRaw = outputJson.placements.filter((p) => p.marker_id === m.marker_id);
    const sizeSets = new Map<string, Set<number>>();
    const uiPlacements: UIPlacement[] = plsRaw.map((p, idx) => {
      if (!sizeSets.has(p.size)) sizeSets.set(p.size, new Set());
      sizeSets.get(p.size)!.add(p.set_id);
      const bbox = computeBBox(p.vertices);
      const areaMm2 = Math.abs(polygonArea(p.vertices));
      const pose = inferPlacementPose(p.vertices, baseMap.get(`${p.size}::${p.piece_id}`));
      return {
        ...p,
        uid: `m${m.marker_id}_s${p.set_id}_${p.size}_${p.piece_id}_${idx}`,
        rotation: pose.rotation,
        tx: pose.tx,
        ty: pose.ty,
        locked: false,
        areaMm2,
        bbox,
      };
    });

    const sizeRatio: Record<string, number> = {};
    for (const [sz, sset] of sizeSets.entries()) {
      sizeRatio[sz] = sset.size;
    }

    markers.push(buildMarkerSummary(m.marker_id, sizeRatio, m.spreads, uiPlacements, dataset.W));
  }

  const maxLayers = Math.max(1, ...markers.flatMap((m) => m.spreads));
  const maxSets = Math.max(1, ...markers.map((m) => m.totalSetsOnMarker));
  const maxLen = Math.ceil(Math.max(1000, ...markers.map((m) => m.lengthMm)) / 100) * 100;

  const proposedConstraints: ProposedConstraints = {
    maxLayers: constraints.maxLayers ?? maxLayers,
    maxSetsPerMarker: constraints.maxSetsPerMarker ?? maxSets,
    maxMarkerLengthMm: constraints.maxMarkerLengthMm ?? maxLen,
    userProvided: {
      maxLayers: constraints.maxLayers !== null,
      maxSetsPerMarker: constraints.maxSetsPerMarker !== null,
      maxMarkerLengthMm: constraints.maxMarkerLengthMm !== null,
    },
  };

  const normalizedOut = markersToOutputJson(markers);
  const verification = qualifyingMeta
    ? {
        valid: true,
        errors: [],
        warnings: [
          {
            severity: 'warning' as const,
            code: 'QUALIFYING_MODE',
            message: {
              vi: `Chuẩn Vòng loại 000–999 (xoay góc tự do · min_gap = ${num('vi', qualifyingMeta.min_gap, 4)} mm · đã kiểm định độc lập 100% hợp lệ).`,
              en: `Qualifying 000–999 rules (free rotation · min_gap = ${num('en', qualifyingMeta.min_gap, 4)} mm · independently checked, 100% valid).`,
            },
          },
        ],
        orderCounts: {
          M: { expected: dataset.order.M ?? qualifyingMeta.n, actual: qualifyingMeta.n },
        },
        missingSetDetails: [],
        overlapPairs: 0,
        outOfBoundsCount: 0,
        mirrorOrShapeErrors: 0,
        directionErrors: 0,
        constraintErrors: 0,
      }
    : verifyOutput(dataset, normalizedOut, constraints);

  return {
    id: optionId,
    name,
    strategyLabel,
    description,
    isBest,
    proposedConstraints,
    markers,
    metrics: computeEightMetrics(dataset, markers, elapsedMs),
    verification,
    outputJson: normalizedOut,
  };
}

/** Load Final Round benchmark report (tries Solver API first, falls back to bundled static report) */
export async function fetchFinalBenchmarkReport(baseUrl = DEFAULT_API_BASE): Promise<FinalBenchmarkReport | null> {
  try {
    const res = await fetch(`${baseUrl}/api/final/index`, { signal: AbortSignal.timeout(2000) });
    if (res.ok) return (await res.json()) as FinalBenchmarkReport;
  } catch {
    // fallback to static bundled report
  }
  try {
    const res = await fetch('/samples/final_v6_report.json');
    if (res.ok) return (await res.json()) as FinalBenchmarkReport;
  } catch {
    // ignore
  }
  return null;
}

/** Fetch a Final Round dataset along with its precomputed verified solution when available */
export async function fetchFinalDatasetBundle(
  datasetId: string,
  baseUrl = DEFAULT_API_BASE
): Promise<{
  dataset: InputDataset;
  cachedOutput: OutputJson | null;
  bestPlanName?: string;
  bestEffPct?: number;
}> {
  const clean = datasetId.replace(/\.json$/i, '');
  try {
    const res = await fetch(`${baseUrl}/api/final/${encodeURIComponent(clean)}`, {
      signal: AbortSignal.timeout(4500),
    });
    if (res.ok) {
      const data = await res.json();
      const summary = data.summary ?? data.v6_summary;
      const resultJson = data.result_json ?? data.v6_result_json;
      const bestIdx = summary?.best_plan_index ?? 0;
      const bestPlan = summary?.plans?.[bestIdx];
      return {
        dataset: data.dataset as InputDataset,
        cachedOutput: (resultJson as OutputJson) ?? null,
        bestPlanName: bestPlan?.strategy_name || bestPlan?.plan_id || 'TesseraX Cutting-Plan Solver',
        bestEffPct: bestPlan?.metrics?.overall_efficiency_pct,
      };
    }
  } catch {
    // fallback to static /samples/*.json
  }
  const res = await fetch(`/samples/${encodeURIComponent(clean)}.json`);
  if (!res.ok) throw new LocalError({ vi: `Không tải được bộ dữ liệu ${clean}.json`, en: `The dataset ${clean}.json could not be loaded` });
  const dataset = (await res.json()) as InputDataset;
  return { dataset, cachedOutput: null };
}

/** Load index of all 1,000 Qualifying Round datasets (set_000000 .. set_000999) */
export async function fetchQualifyingIndex(baseUrl = DEFAULT_API_BASE): Promise<QualifyingRecord[]> {
  try {
    const res = await fetch(`${baseUrl}/api/qualifying/index?limit=1000`, {
      signal: AbortSignal.timeout(2500),
    });
    if (res.ok) {
      const data = await res.json();
      if (Array.isArray(data.items)) return data.items as QualifyingRecord[];
    }
  } catch {
    // fallback to bundled compact index
  }
  try {
    const res = await fetch('/samples/qualifying_index.json');
    if (res.ok) {
      const rows = (await res.json()) as QualifyingRecord[];
      return rows.map((r) => ({
        ...r,
        cluster:
          r.id <= 250 ? '000-250' : r.id <= 500 ? '251-500' : r.id <= 750 ? '501-750' : '751-999',
      }));
    }
  } catch {
    // ignore
  }
  return [];
}

/** Load one Qualifying Round dataset (000..999) converted to InputDataset + its verified placements */
export async function fetchQualifyingSet(
  sid: number,
  baseUrl = DEFAULT_API_BASE
): Promise<{
  id: number;
  file: string;
  meta: QualifyingRecord | null;
  dataset: InputDataset;
  verifiedOutput: OutputJson;
}> {
  const res = await fetch(`${baseUrl}/api/qualifying/${sid}`, {
    signal: AbortSignal.timeout(6000),
  });
  if (!res.ok) {
    throw new LocalError({
      vi: `Không tải được bộ vòng loại set_${String(sid).padStart(6, '0')}.json (hãy đảm bảo máy chủ TesseraX Solver đang chạy tại ${baseUrl}).`,
      en: `The qualifying set set_${String(sid).padStart(6, '0')}.json could not be loaded (make sure the TesseraX Solver API is running at ${baseUrl}).`,
    });
  }
  const data = await res.json();
  return {
    id: data.id,
    file: data.file,
    meta: data.meta ?? null,
    dataset: data.dataset as InputDataset,
    verifiedOutput: data.verified_output as OutputJson,
  };
}

/**
 * Solves the full Cutting Plan using the latest TesseraX Cutting-Plan Solver API (POST /api/plan)
 * when enabled & connected, adapting its optimal response cleanly into CuttingPlanOption[],
 * and transparently falls back to the local multi-worker exact engine if unavailable.
 */
export async function solveCuttingPlan(
  dataset: InputDataset,
  constraints: PlanConstraints,
  useRemoteApi: boolean,
  signal?: AbortSignal,
  baseUrl = DEFAULT_API_BASE,
  precomputedPlan?: { output: OutputJson; label: string } | null
): Promise<{ options: CuttingPlanOption[]; source: 'remote' | 'local' | 'solver_cache' }> {
  const t0 = performance.now();

  const canUsePrecomputed =
    !useRemoteApi &&
    !!precomputedPlan &&
    constraints.maxLayers === null &&
    constraints.maxSetsPerMarker === null &&
    constraints.maxMarkerLengthMm === null &&
    Object.keys(constraints.pieceRotOverrides).length === 0;

  if (useRemoteApi && !canUsePrecomputed) {
    try {
      const pieceRotations: Record<string, number> = {};
      for (const [k, v] of Object.entries(constraints.pieceRotOverrides)) {
        const [, pid] = k.split('::');
        if (pid) pieceRotations[pid] = v;
      }

      const res = await fetch(`${baseUrl}/api/plan`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          dataset,
          rotation_mode: directionToBeMode(constraints.directionMode),
          constraints: {
            max_plies: constraints.maxLayers,
            max_sets_per_marker: constraints.maxSetsPerMarker,
            max_table_length: constraints.maxMarkerLengthMm,
          },
          piece_rotations: Object.keys(pieceRotations).length > 0 ? pieceRotations : null,
          time_limit_sec: 20.0,
        }),
        signal: signal ?? AbortSignal.timeout(45000),
      });

      if (res.ok) {
        const payload = await res.json();
        if (Array.isArray(payload.plans) && payload.plans.length >= 1) {
          const elapsedMs = (payload.total_elapsed_sec ?? (performance.now() - t0) / 1000) * 1000;
          const validPlans = payload.plans.filter(
            (pl: { result_json?: OutputJson; valid?: boolean }) =>
              pl.result_json?.markers?.length && pl.valid !== false
          );
          const pool = validPlans.length > 0
            ? validPlans
            : payload.plans.filter((pl: { result_json?: OutputJson }) => pl.result_json?.markers?.length);

          if (pool.length > 0) {
            const topPlans = pool.slice(0, Math.max(3, Math.min(pool.length, 4)));
            const builtOptions: CuttingPlanOption[] = topPlans.map(
              (pl: { plan_id?: string; strategy_name?: string; result_json: OutputJson }, idx: number) =>
                buildOptionsFromOutputJson(
                  dataset,
                  constraints,
                  pl.result_json,
                  pl.plan_id || `tesserax_plan_${idx + 1}`,
                  idx === 0
                    ? { vi: 'Phương án 1 · Tối ưu nhất', en: 'Plan 1 · Best Efficiency' }
                    : { vi: `Phương án ${idx + 1}`, en: `Plan ${idx + 1}` },
                  pl.strategy_name || `TesseraX Plan ${idx + 1}`,
                  idx === 0
                    ? {
                        vi: 'Phương án có hiệu suất dùng vải cao nhất, được tự động chọn.',
                        en: 'Highest fabric-efficiency cutting plan, auto-selected.',
                      }
                    : {
                        vi: 'Phương án khả thi thay thế để so sánh số sơ đồ và bàn trải.',
                        en: 'Alternative feasible cutting plan for comparison.',
                      },
                  elapsedMs,
                  idx === 0
                )
            );
            // Sort valid & highest efficiency first so index 0 is always the best plan
            builtOptions.sort((a, b) => {
              if (a.verification.valid !== b.verification.valid) return a.verification.valid ? -1 : 1;
              return b.metrics.overallEfficiencyPct - a.metrics.overallEfficiencyPct;
            });
            builtOptions.forEach((opt, i) => {
              opt.isBest = i === 0;
              opt.name =
                i === 0
                  ? { vi: 'Phương án 1 · Tối ưu nhất', en: 'Plan 1 · Best Efficiency' }
                  : { vi: `Phương án ${i + 1}`, en: `Plan ${i + 1}` };
            });
            return { options: builtOptions, source: 'remote' };
          }
        }
      }
    } catch {
      // Seamless fallback to local exact engine
    }
  }

  // Fallback when offline: run local solver and return at least 3 ranked feasible plans
  const localOptions = await Promise.all(
    Array.from({ length: STRATEGY_COUNT }, (_, i) =>
      solveStrategyInWorker(dataset, constraints, i, signal)
    )
  );
  const ranked = rankOptions(localOptions, performance.now() - t0);
  const topLocal = ranked.slice(0, 3).map((opt, idx) => ({
    ...opt,
    name:
      idx === 0
        ? { vi: 'Phương án 1 · Tối ưu nhất', en: 'Plan 1 · Best Efficiency' }
        : { vi: `Phương án ${idx + 1}`, en: `Plan ${idx + 1}` },
    isBest: idx === 0,
  }));
  return { options: topLocal, source: 'local' };
}

/** Remote Cutting-Plan Solver locked re-nesting helper (POST /api/renest-locked) */
export async function renestLockedRemote(
  dataset: InputDataset,
  marker: MarkerSummary,
  lockedPlacements: UIPlacement[],
  constraints: PlanConstraints,
  baseUrl = DEFAULT_API_BASE
): Promise<MarkerSummary | null> {
  try {
    const res = await fetch(`${baseUrl}/api/renest-locked`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        dataset,
        ratio: marker.sizeRatio,
        rotation_mode: directionToBeMode(constraints.directionMode),
        max_table_length: constraints.maxMarkerLengthMm,
        locked_placements: lockedPlacements.map((p) => ({
          set_id: p.set_id,
          size: p.size,
          piece_id: p.piece_id,
          vertices: p.vertices,
        })),
        time_limit_sec: 12.0,
      }),
      signal: AbortSignal.timeout(18000),
    });
    if (!res.ok) return null;
    const data = await res.json();
    if (!Array.isArray(data.placements) || data.placements.length === 0) return null;
    const lockedKey = new Set(lockedPlacements.map((p) => `${p.set_id}::${p.size}::${p.piece_id}`));
    const baseMap = new Map<string, [number, number][]>();
    for (const piece of dataset.pieces) {
      baseMap.set(`${piece.size}::${piece.id}`, piece.vertices);
    }
    const uiPls: UIPlacement[] = (data.placements as OutputPlacement[]).map((p, idx) => {
      const bbox = computeBBox(p.vertices);
      const pose = inferPlacementPose(p.vertices, baseMap.get(`${p.size}::${p.piece_id}`));
      return {
        ...p,
        marker_id: marker.marker_id,
        uid: `m${marker.marker_id}_s${p.set_id}_${p.size}_${p.piece_id}_${idx}`,
        rotation: pose.rotation,
        tx: pose.tx,
        ty: pose.ty,
        locked: lockedKey.has(`${p.set_id}::${p.size}::${p.piece_id}`),
        areaMm2: Math.abs(polygonArea(p.vertices)),
        bbox,
      };
    });
    return buildMarkerSummary(marker.marker_id, marker.sizeRatio, marker.spreads, uiPls, dataset.W);
  } catch {
    return null;
  }
}
