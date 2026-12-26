import { num, type LocalText } from '../i18n/text';
import type {
  DirectionMode,
  InputDataset,
  OutputJson,
  OutputPlacement,
  PieceDef,
  PlanConstraints,
  RotationDeg,
  VerificationIssue,
  VerificationReport,
} from '../types/cutting';

export const TOL_MM = 0.01;

export interface BBox {
  minX: number;
  minY: number;
  maxX: number;
  maxY: number;
}

export function signedArea(verts: [number, number][]): number {
  let sum = 0;
  const n = verts.length;
  for (let i = 0; i < n; i++) {
    const [x1, y1] = verts[i];
    const [x2, y2] = verts[(i + 1) % n];
    sum += x1 * y2 - x2 * y1;
  }
  return sum * 0.5;
}

export function polygonArea(verts: [number, number][]): number {
  return Math.abs(signedArea(verts));
}

export function computeBBox(verts: [number, number][]): BBox {
  let minX = Infinity;
  let minY = Infinity;
  let maxX = -Infinity;
  let maxY = -Infinity;
  for (const [x, y] of verts) {
    if (x < minX) minX = x;
    if (y < minY) minY = y;
    if (x > maxX) maxX = x;
    if (y > maxY) maxY = y;
  }
  return { minX, minY, maxX, maxY };
}

/**
 * Official Section 5 transform:
 * 0 deg:   x' = tx + x, y' = ty + y
 * 180 deg: x' = tx - x, y' = ty - y
 * Never mirrors, preserves exact vertex order.
 */
export function transformVertices(
  baseVertices: [number, number][],
  rotation: RotationDeg,
  tx: number,
  ty: number
): [number, number][] {
  if (rotation === 0) {
    return baseVertices.map(([x, y]) => [round3(tx + x), round3(ty + y)]);
  }
  return baseVertices.map(([x, y]) => [round3(tx - x), round3(ty - y)]);
}

/** Input pieces never change after loading, so each base outline needs its bounding box only once. */
const baseBBoxCache = new WeakMap<[number, number][], BBox>();

/**
 * Computes tx, ty so that the transformed piece's bounding box starts at (targetMinX, targetMinY).
 */
export function translationForOrigin(
  baseVertices: [number, number][],
  rotation: RotationDeg,
  targetMinX: number,
  targetMinY: number
): { tx: number; ty: number } {
  let b = baseBBoxCache.get(baseVertices);
  if (!b) {
    b = computeBBox(baseVertices);
    baseBBoxCache.set(baseVertices, b);
  }
  if (rotation === 0) {
    return { tx: targetMinX - b.minX, ty: targetMinY - b.minY };
  }
  // Under 180°: x' = tx - x => minX' = tx - b.maxX => tx = targetMinX + b.maxX
  return { tx: targetMinX + b.maxX, ty: targetMinY + b.maxY };
}

export function round3(v: number): number {
  return Math.round(v * 1000) / 1000;
}

export function bboxesOverlap(a: BBox, b: BBox, tol = TOL_MM): boolean {
  return (
    a.maxX - tol > b.minX &&
    b.maxX - tol > a.minX &&
    a.maxY - tol > b.minY &&
    b.maxY - tol > a.minY
  );
}

function pointOnSegment(
  px: number,
  py: number,
  ax: number,
  ay: number,
  bx: number,
  by: number,
  eps: number
): boolean {
  const cross = (px - ax) * (by - ay) - (py - ay) * (bx - ax);
  const lenSq = (bx - ax) ** 2 + (by - ay) ** 2;
  if (lenSq < 1e-12) return Math.hypot(px - ax, py - ay) <= eps;
  if (Math.abs(cross) > eps * Math.sqrt(lenSq)) return false;
  const dot = (px - ax) * (bx - ax) + (py - ay) * (by - ay);
  return dot >= -eps * Math.sqrt(lenSq) && dot <= lenSq + eps * Math.sqrt(lenSq);
}

/**
 * Strictly inside polygon (points within `eps` of boundary are considered NOT strictly inside,
 * because Section 6 explicitly allows touching boundaries with 0.01 mm tolerance).
 */
export function pointStrictlyInPolygon(
  px: number,
  py: number,
  poly: [number, number][],
  eps = TOL_MM
): boolean {
  const n = poly.length;
  // Parity test first: it is far cheaper than the distance-to-edge test and rejects most points
  let inside = false;
  for (let i = 0, j = n - 1; i < n; j = i++) {
    const [xi, yi] = poly[i];
    const [xj, yj] = poly[j];
    const intersect =
      yi > py !== yj > py && px < ((xj - xi) * (py - yi)) / (yj - yi) + xi;
    if (intersect) inside = !inside;
  }
  if (!inside) return false;
  for (let i = 0; i < n; i++) {
    const [ax, ay] = poly[i];
    const [bx, by] = poly[(i + 1) % n];
    if (pointOnSegment(px, py, ax, ay, bx, by, eps)) {
      return false;
    }
  }
  return true;
}

/** Cheap reject: a point outside a polygon's bounding box cannot be strictly inside it. */
function inBBox(x: number, y: number, b: BBox): boolean {
  return x >= b.minX && x <= b.maxX && y >= b.minY && y <= b.maxY;
}

function segmentsProperlyIntersect(
  ax: number,
  ay: number,
  bx: number,
  by: number,
  cx: number,
  cy: number,
  dx: number,
  dy: number,
  eps: number
): boolean {
  const rX = bx - ax;
  const rY = by - ay;
  const sX = dx - cx;
  const sY = dy - cy;
  const denom = rX * sY - rY * sX;
  if (Math.abs(denom) < 1e-9) return false;
  const t = ((cx - ax) * sY - (cy - ay) * sX) / denom;
  const u = ((cx - ax) * rY - (cy - ay) * rX) / denom;
  if (t <= 0 || t >= 1 || u <= 0 || u >= 1) return false;
  const rLen = Math.hypot(rX, rY);
  const sLen = Math.hypot(sX, sY);
  const tEps = rLen > 1e-6 ? eps / rLen : 0.01;
  const uEps = sLen > 1e-6 ? eps / sLen : 0.01;
  return t > tEps && t < 1 - tEps && u > uEps && u < 1 - uEps;
}

/**
 * Checks whether two simple polygons overlap by more than `eps` (default 0.01 mm).
 * Touching edges/vertices are allowed per Section 6, while coincident/overlapping interiors
 * (including identical polygons at the same position) are strictly detected.
 */
export function polygonsOverlap(
  polyA: [number, number][],
  bboxA: BBox,
  polyB: [number, number][],
  bboxB: BBox,
  eps = TOL_MM
): boolean {
  if (!bboxesOverlap(bboxA, bboxB, eps)) return false;

  const nA = polyA.length;
  const nB = polyB.length;

  // 1. Proper edge-edge intersection
  for (let i = 0; i < nA; i++) {
    const [ax, ay] = polyA[i];
    const [bx, by] = polyA[(i + 1) % nA];
    const eMinX = Math.min(ax, bx) - eps;
    const eMaxX = Math.max(ax, bx) + eps;
    const eMinY = Math.min(ay, by) - eps;
    const eMaxY = Math.max(ay, by) + eps;
    if (eMaxX < bboxB.minX || eMinX > bboxB.maxX || eMaxY < bboxB.minY || eMinY > bboxB.maxY) {
      continue;
    }
    for (let j = 0; j < nB; j++) {
      const [cx, cy] = polyB[j];
      const [dx, dy] = polyB[(j + 1) % nB];
      if (
        (cx < eMinX && dx < eMinX) ||
        (cx > eMaxX && dx > eMaxX) ||
        (cy < eMinY && dy < eMinY) ||
        (cy > eMaxY && dy > eMaxY)
      ) {
        continue;
      }
      if (segmentsProperlyIntersect(ax, ay, bx, by, cx, cy, dx, dy, eps)) {
        return true;
      }
    }
  }

  // 2. Interior-nudged edge midpoints & vertices of A strictly inside B
  // (catches identical/coincident polygons where all vertices lie on B's boundary!)
  const signA = signedArea(polyA) >= 0 ? 1 : -1;
  const nudge = Math.max(eps * 4, 0.05);
  for (let i = 0; i < nA; i++) {
    const [x, y] = polyA[i];
    if (inBBox(x, y, bboxB) && pointStrictlyInPolygon(x, y, polyB, eps)) return true;
    const [nx, ny] = polyA[(i + 1) % nA];
    const mx = (x + nx) * 0.5;
    const my = (y + ny) * 0.5;
    if (inBBox(mx, my, bboxB) && pointStrictlyInPolygon(mx, my, polyB, eps)) return true;
    const ex = nx - x;
    const ey = ny - y;
    const len = Math.hypot(ex, ey);
    if (len > 1e-6) {
      // Inward normal for CCW polygon (signA = +1) is (-ey, ex) / len
      const ix = mx + (-ey * signA / len) * nudge;
      const iy = my + (ex * signA / len) * nudge;
      if (inBBox(ix, iy, bboxB) && pointStrictlyInPolygon(ix, iy, polyB, eps) && pointStrictlyInPolygon(ix, iy, polyA, eps * 0.25)) {
        return true;
      }
    }
  }

  // 3. Interior-nudged edge midpoints & vertices of B strictly inside A
  const signB = signedArea(polyB) >= 0 ? 1 : -1;
  for (let j = 0; j < nB; j++) {
    const [x, y] = polyB[j];
    if (inBBox(x, y, bboxA) && pointStrictlyInPolygon(x, y, polyA, eps)) return true;
    const [nx, ny] = polyB[(j + 1) % nB];
    const mx = (x + nx) * 0.5;
    const my = (y + ny) * 0.5;
    if (inBBox(mx, my, bboxA) && pointStrictlyInPolygon(mx, my, polyA, eps)) return true;
    const ex = nx - x;
    const ey = ny - y;
    const len = Math.hypot(ex, ey);
    if (len > 1e-6) {
      const ix = mx + (-ey * signB / len) * nudge;
      const iy = my + (ex * signB / len) * nudge;
      if (inBBox(ix, iy, bboxA) && pointStrictlyInPolygon(ix, iy, polyA, eps) && pointStrictlyInPolygon(ix, iy, polyB, eps * 0.25)) {
        return true;
      }
    }
  }

  return false;
}

/**
 * Infers whether a placed polygon matches baseVertices at 0° or 180° within TOL_MM.
 * Returns null if mirrored, scaled, reordered, or rotated to an invalid angle (e.g. 90°).
 */
export function detectValidRotation(
  baseVertices: [number, number][],
  placedVertices: [number, number][],
  tol = TOL_MM
): { rotation: RotationDeg; tx: number; ty: number } | null {
  if (baseVertices.length !== placedVertices.length || baseVertices.length < 3) {
    return null;
  }
  const [bx0, by0] = baseVertices[0];
  const [px0, py0] = placedVertices[0];

  // Test 0°
  const tx0 = px0 - bx0;
  const ty0 = py0 - by0;
  let ok0 = true;
  for (let i = 1; i < baseVertices.length; i++) {
    const [bx, by] = baseVertices[i];
    const [px, py] = placedVertices[i];
    if (Math.abs(tx0 + bx - px) > tol || Math.abs(ty0 + by - py) > tol) {
      ok0 = false;
      break;
    }
  }
  if (ok0) return { rotation: 0, tx: tx0, ty: ty0 };

  // Test 180°
  const tx180 = px0 + bx0;
  const ty180 = py0 + by0;
  let ok180 = true;
  for (let i = 1; i < baseVertices.length; i++) {
    const [bx, by] = baseVertices[i];
    const [px, py] = placedVertices[i];
    if (Math.abs(tx180 - bx - px) > tol || Math.abs(ty180 - by - py) > tol) {
      ok180 = false;
      break;
    }
  }
  if (ok180) return { rotation: 180, tx: tx180, ty: ty180 };

  return null;
}

/**
 * Full 10-rule Independent Geometric & Cutting Plan Verifier (Section 6 + Slide 20-21).
 */
export function verifyOutput(
  dataset: InputDataset,
  output: OutputJson,
  constraints: PlanConstraints
): VerificationReport {
  const errors: VerificationIssue[] = [];
  const warnings: VerificationIssue[] = [];
  const missingSetDetails: LocalText[] = [];

  const pieceMap = new Map<string, PieceDef>();
  const piecesBySize = new Map<string, PieceDef[]>();
  for (const p of dataset.pieces) {
    pieceMap.set(`${p.size}::${p.id}`, p);
    const list = piecesBySize.get(p.size) ?? [];
    list.push(p);
    piecesBySize.set(p.size, list);
  }

  let overlapPairs = 0;
  let outOfBoundsCount = 0;
  let mirrorOrShapeErrors = 0;
  let directionErrors = 0;
  let constraintErrors = 0;

  const markerMap = new Map<number, number[]>();
  for (const m of output.markers) {
    if (markerMap.has(m.marker_id)) {
      errors.push({
        severity: 'error',
        code: 'DUP_MARKER',
        marker_id: m.marker_id,
        message: {
            vi: `Trùng marker_id #${m.marker_id}`,
            en: `Duplicate marker_id #${m.marker_id}`,
          },
      });
    }
    markerMap.set(m.marker_id, m.spreads);
    for (const s of m.spreads) {
      if (s <= 0 || !Number.isInteger(s)) {
        constraintErrors++;
        errors.push({
          severity: 'error',
          code: 'INVALID_SPREAD',
          marker_id: m.marker_id,
          message: {
            vi: `Sơ đồ #${m.marker_id} có số lớp không hợp lệ (${s})`,
            en: `Marker #${m.marker_id} has an invalid number of layers (${s})`,
          },
        });
      }
      if (constraints.maxLayers != null && s > constraints.maxLayers) {
        constraintErrors++;
        errors.push({
          severity: 'error',
          code: 'EXCEED_MAX_LAYERS',
          marker_id: m.marker_id,
          message: {
            vi: `Sơ đồ #${m.marker_id} có bàn trải ${s} lớp vượt giới hạn ${constraints.maxLayers} lớp`,
            en: `Marker #${m.marker_id} has a spread of ${s} layers, above the limit of ${constraints.maxLayers}`,
          },
        });
      }
    }
  }

  // Group placements by marker_id
  const placementsByMarker = new Map<number, OutputPlacement[]>();
  for (const pl of output.placements) {
    const arr = placementsByMarker.get(pl.marker_id) ?? [];
    arr.push(pl);
    placementsByMarker.set(pl.marker_id, arr);
  }

  const actualOrders: Record<string, number> = {};
  for (const sz of Object.keys(dataset.order)) {
    actualOrders[sz] = 0;
  }

  for (const m of output.markers) {
    const pls = placementsByMarker.get(m.marker_id) ?? [];
    const totalLayers = m.spreads.reduce((a, b) => a + b, 0);

    // Track sets per marker
    const setsInMarker = new Map<number, { size: string; counts: Map<string, number>; rots: Set<RotationDeg> }>();
    const bboxes: BBox[] = [];
    let maxX = 0;

    for (const pl of pls) {
      const def = pieceMap.get(`${pl.size}::${pl.piece_id}`);
      const bbox = computeBBox(pl.vertices);
      bboxes.push(bbox);
      if (bbox.maxX > maxX) maxX = bbox.maxX;

      if (!def) {
        mirrorOrShapeErrors++;
        errors.push({
          severity: 'error',
          code: 'UNKNOWN_PIECE',
          marker_id: m.marker_id,
          message: {
            vi: `Chi tiết ${pl.piece_id} (cỡ ${pl.size}) không tồn tại trong file đầu vào`,
            en: `Piece ${pl.piece_id} (size ${pl.size}) is not in the input file`,
          },
        });
        continue;
      }

      // Bounds check: [0..W] on y, x >= 0
      if (bbox.minX < -TOL_MM || bbox.minY < -TOL_MM || bbox.maxY > dataset.W + TOL_MM) {
        outOfBoundsCount++;
        errors.push({
          severity: 'error',
          code: 'OUT_OF_BOUNDS',
          marker_id: m.marker_id,
          message: {
            vi: `Sơ đồ #${m.marker_id}: ${pl.piece_id} (${pl.size}) vượt biên khổ vải [0..${dataset.W} mm]`,
            en: `Marker #${m.marker_id}: ${pl.piece_id} (${pl.size}) is outside the fabric width [0..${dataset.W} mm]`,
          },
        });
      }

      // Shape, no-mirror, 0/180 check
      const rotInfo = detectValidRotation(def.vertices, pl.vertices, TOL_MM);
      if (!rotInfo) {
        mirrorOrShapeErrors++;
        errors.push({
          severity: 'error',
          code: 'SHAPE_OR_ANGLE',
          marker_id: m.marker_id,
          message: {
            vi: `Sơ đồ #${m.marker_id}: ${pl.piece_id} (${pl.size}) bị lật, méo hình hoặc xoay khác 0°/180°`,
            en: `Marker #${m.marker_id}: ${pl.piece_id} (${pl.size}) is mirrored, distorted or not at 0°/180°`,
          },
        });
      } else {
        if (constraints.directionMode === 'one_way_all' && rotInfo.rotation !== 0) {
          directionErrors++;
          errors.push({
            severity: 'error',
            code: 'DIRECTION_ALL_ONE_WAY',
            marker_id: m.marker_id,
            message: {
            vi: `Sơ đồ #${m.marker_id}: chế độ "Tất cả 1 chiều" nhưng ${pl.piece_id} đang xoay 180°`,
            en: `Marker #${m.marker_id}: the mode is "All One-Way" but ${pl.piece_id} is rotated by 180°`,
          },
          });
        }
        const entry = setsInMarker.get(pl.set_id) ?? {
          size: pl.size,
          counts: new Map<string, number>(),
          rots: new Set<RotationDeg>(),
        };
        entry.counts.set(pl.piece_id, (entry.counts.get(pl.piece_id) ?? 0) + 1);
        entry.rots.add(rotInfo.rotation);
        setsInMarker.set(pl.set_id, entry);
      }
    }

    // Length limit check (measured from x = 0!)
    if (constraints.maxMarkerLengthMm != null && maxX > constraints.maxMarkerLengthMm + TOL_MM) {
      constraintErrors++;
      errors.push({
        severity: 'error',
        code: 'EXCEED_TABLE_LENGTH',
        marker_id: m.marker_id,
        message: {
            vi: `Sơ đồ #${m.marker_id} dài ${num('vi', maxX / 1000, 3)} m vượt bàn cắt ${num('vi', constraints.maxMarkerLengthMm / 1000, 3)} m`,
            en: `Marker #${m.marker_id} is ${num('en', maxX / 1000, 3)} m long, above the table length of ${num('en', constraints.maxMarkerLengthMm / 1000, 3)} m`,
          },
      });
    }

    // Max sets per marker check
    if (constraints.maxSetsPerMarker != null && setsInMarker.size > constraints.maxSetsPerMarker) {
      constraintErrors++;
      errors.push({
        severity: 'error',
        code: 'EXCEED_MAX_SETS',
        marker_id: m.marker_id,
        message: {
            vi: `Sơ đồ #${m.marker_id} có ${setsInMarker.size} bộ vượt giới hạn ${constraints.maxSetsPerMarker} bộ`,
            en: `Marker #${m.marker_id} has ${setsInMarker.size} sets, above the limit of ${constraints.maxSetsPerMarker}`,
          },
      });
    }

    // Per-set completeness & one_way_per_set check
    for (const [setId, info] of setsInMarker.entries()) {
      if (constraints.directionMode === 'one_way_per_set' && info.rots.size > 1) {
        directionErrors++;
        errors.push({
          severity: 'error',
          code: 'DIRECTION_PER_SET',
          marker_id: m.marker_id,
          message: {
            vi: `Sơ đồ #${m.marker_id}, bộ #${setId} (${info.size}) có chi tiết trộn cả 0° và 180°`,
            en: `Marker #${m.marker_id}, set #${setId} (${info.size}) mixes pieces at 0° and 180°`,
          },
        });
      }
      const requiredPieces = piecesBySize.get(info.size) ?? [];
      let setComplete = true;
      for (const req of requiredPieces) {
        const got = info.counts.get(req.id) ?? 0;
        if (got !== req.quantity) {
          setComplete = false;
          const msg = {
            vi: `Sơ đồ #${m.marker_id} · Bộ #${setId} (${info.size}): chi tiết ${req.id} cần ${req.quantity}, hiện có ${got}`,
            en: `Marker #${m.marker_id} · Set #${setId} (${info.size}): piece ${req.id} needs ${req.quantity}, found ${got}`,
          };
          missingSetDetails.push(msg);
          errors.push({
            severity: 'error',
            code: 'INCOMPLETE_SET',
            marker_id: m.marker_id,
            message: msg,
          });
        }
      }
      if (setComplete) {
        actualOrders[info.size] = (actualOrders[info.size] ?? 0) + totalLayers;
      }
    }

    // Pairwise overlap check within marker
    for (let i = 0; i < pls.length; i++) {
      for (let j = i + 1; j < pls.length; j++) {
        if (polygonsOverlap(pls[i].vertices, bboxes[i], pls[j].vertices, bboxes[j], TOL_MM)) {
          overlapPairs++;
          if (overlapPairs <= 10) {
            errors.push({
              severity: 'error',
              code: 'OVERLAP',
              marker_id: m.marker_id,
              message: {
            vi: `Sơ đồ #${m.marker_id}: ${pls[i].piece_id} (bộ ${pls[i].set_id}) chồng lấn ${pls[j].piece_id} (bộ ${pls[j].set_id}) > 0,01 mm`,
            en: `Marker #${m.marker_id}: ${pls[i].piece_id} (set ${pls[i].set_id}) overlaps ${pls[j].piece_id} (set ${pls[j].set_id}) by more than 0.01 mm`,
          },
            });
          }
        }
      }
    }
  }

  // Exact order check
  const orderCounts: Record<string, { expected: number; actual: number }> = {};
  const allSizes = new Set([...Object.keys(dataset.order), ...Object.keys(actualOrders)]);
  for (const sz of allSizes) {
    const expected = dataset.order[sz] ?? 0;
    const actual = actualOrders[sz] ?? 0;
    if (expected === 0 && actual === 0) continue;
    orderCounts[sz] = { expected, actual };
    if (expected !== actual) {
      errors.push({
        severity: 'error',
        code: 'ORDER_MISMATCH',
        message: {
            vi: `Cỡ ${sz}: đơn hàng yêu cầu ${expected}, kế hoạch cắt ra ${actual} (lệch ${actual - expected})`,
            en: `Size ${sz}: the order needs ${expected}, the plan cuts ${actual} (difference ${actual - expected})`,
          },
      });
    }
  }

  return {
    valid: errors.length === 0,
    errors,
    warnings,
    orderCounts,
    missingSetDetails,
    overlapPairs,
    outOfBoundsCount,
    mirrorOrShapeErrors,
    directionErrors,
    constraintErrors,
  };
}

export function getAllowedRotations(
  mode: DirectionMode,
  pieceKey: string,
  setRotation: RotationDeg,
  overrides: Record<string, RotationDeg>
): RotationDeg[] {
  if (mode === 'one_way_all') return [0];
  if (mode === 'one_way_per_set') return [setRotation];
  if (overrides[pieceKey] !== undefined) return [overrides[pieceKey]];
  return [0, 180];
}
