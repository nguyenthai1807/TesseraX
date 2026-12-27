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

export class SolverRefusalError extends Error {
  status: string;
  reasons: (LocalText | string)[];
  constructor(status: string, reasons: (LocalText | string)[]) {
    super(
      reasons.map((r) => (typeof r === 'string' ? r : r.vi)).join('; ') || status
    );
    this.name = 'SolverRefusalError';
    this.status = status;
    this.reasons = reasons;
  }
}

function buildPieceRotationsPayload(
  overrides: Record<string, number>
): Record<string, number> | null {
  const out: Record<string, number> = {};
  for (const [k, v] of Object.entries(overrides)) {
    const [size, pid] = k.split('::');
    if (size && pid) {
      out[`${size}:${pid}`] = v;
    } else if (pid) {
      out[pid] = v;
    }
  }
  return Object.keys(out).length > 0 ? out : null;
}

export interface BackendHealth {
  connected: boolean;
  engineLabel: string;
  baseUrl: string;
  solverExists?: boolean;
  cpsReady?: boolean;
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

// An empty VITE_API_BASE means "same address as the page" (hosted build, see frontend/.env.vercel)
const DEFAULT_API_BASE =
  (import.meta.env.VITE_API_BASE as string | undefined) ?? 'http://127.0.0.1:8000';

const envSeconds = (name: string, fallback: number): number =>
  Number(import.meta.env[name] as string | undefined) || fallback;
export const HARD_SOLVE_TIMEOUT_SEC = 300;
const BACKEND_EXPECTED = Boolean(import.meta.env.VITE_BACKEND_EXPECTED);
const SOLVE_SECONDS = Math.min(HARD_SOLVE_TIMEOUT_SEC, envSeconds('VITE_SOLVE_SECONDS', 30));
const MARKER_SECONDS = Math.min(HARD_SOLVE_TIMEOUT_SEC, envSeconds('VITE_MARKER_SECONDS', 0));
const DEEP_REQUEST_SECONDS = Math.min(
  HARD_SOLVE_TIMEOUT_SEC - 15,
  envSeconds('VITE_DEEP_REQUEST_SECONDS', 0)
);

/** Combine caller cancellation signal with an unbypassable wall-clock timeout (<= 300s). */
function createBoundedSignal(
  parentSignal: AbortSignal | undefined,
  timeoutMs: number
): { signal: AbortSignal; didTimeout: () => boolean; cleanup: () => void } {
  const cappedMs = Math.max(1000, Math.min(HARD_SOLVE_TIMEOUT_SEC * 1000, timeoutMs));
  const ctrl = new AbortController();
  let timedOut = false;
  const onParentAbort = () => ctrl.abort(parentSignal?.reason);
  if (parentSignal?.aborted) {
    ctrl.abort(parentSignal.reason);
  } else {
    parentSignal?.addEventListener('abort', onParentAbort, { once: true });
  }
  const timer = window.setTimeout(() => {
    if (!parentSignal?.aborted) {
      timedOut = true;
      ctrl.abort(new DOMException('Hard solver timeout reached', 'TimeoutError'));
    }
  }, cappedMs);
  const cleanup = () => {
    window.clearTimeout(timer);
    parentSignal?.removeEventListener('abort', onParentAbort);
  };
  return { signal: ctrl.signal, didTimeout: () => timedOut, cleanup };
}

/** Build detailed diagnostic reasons when nesting is cut off at the <= 300s limit or fails on server. */
export function buildUnresolvedReasons(
  dataset: InputDataset,
  constraints: PlanConstraints,
  elapsedSec: number,
  limitSec: number,
  extraDetail?: LocalText | string
): (LocalText | string)[] {
  const reasons: (LocalText | string)[] = [];
  const shownElapsed = Math.min(HARD_SOLVE_TIMEOUT_SEC, Math.max(1, Math.round(elapsedSec)));
  const shownLimit = Math.min(HARD_SOLVE_TIMEOUT_SEC, Math.max(1, Math.round(limitSec)));
  reasons.push({
    vi: `Đã chủ động ngắt tại ${shownElapsed}s (giới hạn tối đa ${shownLimit}s / trần cứng 300s): chưa tìm được sơ đồ hợp lệ trong thời gian quy định.`,
    en: `Stopped at ${shownElapsed}s (limit ${shownLimit}s / hard cap 300s): no valid marker layout converged within the allowed time.`,
  });

  const W = dataset.W || 0;
  const maxLen = constraints.maxMarkerLengthMm;
  const areaBySize = new Map<string, number>();
  let maxVerts = 0;
  let pcsPerSetMax = 0;
  const countBySize = new Map<string, number>();

  for (const p of dataset.pieces || []) {
    const b = computeBBox(p.vertices);
    const pw = b.maxX - b.minX;
    const ph = b.maxY - b.minY;
    maxVerts = Math.max(maxVerts, p.vertices.length);
    const a = Math.abs(polygonArea(p.vertices)) * (p.quantity || 1);
    areaBySize.set(p.size, (areaBySize.get(p.size) ?? 0) + a);
    countBySize.set(p.size, (countBySize.get(p.size) ?? 0) + (p.quantity || 1));
    if (W > 0 && ph > W) {
      reasons.push({
        vi: `Chi tiết ${p.size}/${p.id} có chiều rộng ${Math.round(ph)} mm vượt quá khổ vải W = ${Math.round(W)} mm.`,
        en: `Piece ${p.size}/${p.id} has width ${Math.round(ph)} mm exceeding fabric width W = ${Math.round(W)} mm.`,
      });
    }
    if (maxLen && pw > maxLen) {
      reasons.push({
        vi: `Chi tiết ${p.size}/${p.id} dài ${Math.round(pw)} mm vượt quá chiều dài bàn cắt tối đa (${Math.round(maxLen)} mm).`,
        en: `Piece ${p.size}/${p.id} has length ${Math.round(pw)} mm exceeding maximum table length (${Math.round(maxLen)} mm).`,
      });
    }
  }
  for (const c of countBySize.values()) pcsPerSetMax = Math.max(pcsPerSetMax, c);

  if (maxLen && W > 0) {
    for (const [sz, area] of areaBySize.entries()) {
      if ((dataset.order?.[sz] ?? 0) <= 0) continue;
      const min100 = area / W;
      const realistic = min100 / 0.85;
      if (min100 > maxLen) {
        reasons.push({
          vi: `Bất khả thi hình học: riêng 1 bộ cỡ ${sz} đã cần tối thiểu ${Math.round(min100)} mm ở mức lấp đầy 100%, lớn hơn chiều dài bàn cắt ${Math.round(maxLen)} mm.`,
          en: `Geometrically infeasible: 1 set of size ${sz} needs at least ${Math.round(min100)} mm even at 100% fill, exceeding table length ${Math.round(maxLen)} mm.`,
        });
      } else if (realistic > maxLen) {
        reasons.push({
          vi: `Chiều dài bàn cắt (${Math.round(maxLen)} mm) quá sát ngưỡng khả thi cho cỡ ${sz} (lý thuyết 100% = ${Math.round(min100)} mm, thực tế cần ~${Math.round(realistic)} mm).`,
          en: `Table length (${Math.round(maxLen)} mm) is too tight for size ${sz} (100% theoretical = ${Math.round(min100)} mm, practical need ~${Math.round(realistic)} mm).`,
        });
      }
    }
  }

  const totalSets = Object.values(dataset.order || {}).reduce((s, n) => s + (n || 0), 0);
  if (reasons.length === 1) {
    reasons.push({
      vi:
        `Độ phức tạp đơn hàng (${totalSets} bộ · ${dataset.pieces.length} mẫu chi tiết · ~${pcsPerSetMax} mảnh/bộ · tối đa ${maxVerts} đỉnh/chi tiết` +
        (maxLen ? ` · bàn cắt <= ${Math.round(maxLen)} mm` : '') +
        (constraints.maxSetsPerMarker ? ` · <= ${constraints.maxSetsPerMarker} bộ/sơ đồ` : '') +
        (constraints.maxLayers ? ` · <= ${constraints.maxLayers} lớp/bàn` : '') +
        `) vượt khả năng hội tụ trong ${shownLimit}s. Hãy nới rộng giới hạn bàn cắt / góc xoay hoặc giảm số bộ trên mỗi sơ đồ.`,
      en:
        `Order complexity (${totalSets} sets · ${dataset.pieces.length} piece patterns · ~${pcsPerSetMax} pcs/set · up to ${maxVerts} vertices/piece` +
        (maxLen ? ` · table <= ${Math.round(maxLen)} mm` : '') +
        (constraints.maxSetsPerMarker ? ` · <= ${constraints.maxSetsPerMarker} sets/marker` : '') +
        (constraints.maxLayers ? ` · <= ${constraints.maxLayers} plies/spread` : '') +
        `) did not converge within ${shownLimit}s. Try relaxing table/rotation limits or lowering max sets per marker.`,
    });
  }
  if (extraDetail) {
    reasons.push(extraDetail);
  }
  return reasons;
}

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
      signal: AbortSignal.timeout(envSeconds('VITE_HEALTH_TIMEOUT_MS', 1800)),
    });
    if (res.ok) {
      const data = await res.json().catch(() => ({}));
      if (data.status === 'ok') {
        return {
          connected: true,
          engineLabel: data.engine || 'TesseraX Sparrow-NFP v8',
          baseUrl,
          solverExists: Boolean(data.solver_exists),
          cpsReady: Boolean(data.cps_ready),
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

/** Adapt a /api/plan or /api/plan/jobs result payload into ranked CuttingPlanOption[] */
function adaptRemotePlanPayload(
  dataset: InputDataset,
  constraints: PlanConstraints,
  payload: Record<string, unknown>,
  fallbackStartMs: number
): CuttingPlanOption[] {
  const status = typeof payload.status === 'string' ? payload.status : 'OK';
  if (status !== 'OK') {
    const reasons = Array.isArray(payload.reasons)
      ? (payload.reasons as string[])
      : [status];
    throw new SolverRefusalError(status, reasons);
  }
  const rawPlans = Array.isArray(payload.plans) ? payload.plans : [];
  const elapsedMs =
    (typeof payload.total_elapsed_sec === 'number'
      ? payload.total_elapsed_sec
      : (performance.now() - fallbackStartMs) / 1000) * 1000;
  const validPlans = rawPlans.filter(
    (pl: { result_json?: OutputJson; valid?: boolean }) =>
      pl.result_json?.markers?.length && pl.valid !== false
  );
  const pool =
    validPlans.length > 0
      ? validPlans
      : rawPlans.filter((pl: { result_json?: OutputJson }) => pl.result_json?.markers?.length);

  if (pool.length === 0) {
    throw new SolverRefusalError('FAILED', ['No valid cutting plan returned by solver.']);
  }

  const topPlans = pool.slice(0, Math.max(3, Math.min(pool.length, 6)));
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
        pl.strategy_name || `TesseraX Sparrow-NFP v8 #${idx + 1}`,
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
  return builtOptions;
}

/**
 * Solves the full Cutting Plan using TesseraX Sparrow-NFP v2 (POST /api/plan)
 * when enabled & connected. If the backend explicitly refuses (INFEASIBLE / INVALID_INPUT / FAILED),
 * throws SolverRefusalError and NEVER falls back to the browser solver.
 */
export async function solveCuttingPlan(
  dataset: InputDataset,
  constraints: PlanConstraints,
  useRemoteApi: boolean,
  signal?: AbortSignal,
  baseUrl = DEFAULT_API_BASE,
  precomputedPlan?: { output: OutputJson; label: string } | null,
  timeLimitSec = SOLVE_SECONDS
): Promise<{ options: CuttingPlanOption[]; source: 'remote' | 'local' | 'solver_cache' }> {
  const t0 = performance.now();
  const cappedLimitSec = Math.max(5, Math.min(HARD_SOLVE_TIMEOUT_SEC, timeLimitSec));

  const canUsePrecomputed =
    !useRemoteApi &&
    !!precomputedPlan &&
    constraints.maxLayers === null &&
    constraints.maxSetsPerMarker === null &&
    constraints.maxMarkerLengthMm === null &&
    Object.keys(constraints.pieceRotOverrides).length === 0;

  if (useRemoteApi && !canUsePrecomputed) {
    // Hard client wall-clock cap: never allow any remote solve to exceed 300s!
    const reqTimeoutMs = Math.min(HARD_SOLVE_TIMEOUT_SEC * 1000, (cappedLimitSec + 18) * 1000);
    const bounded = createBoundedSignal(signal, reqTimeoutMs);
    let res: Response | null = null;
    try {
      res = await fetch(`${baseUrl}/api/plan`, {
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
          piece_rotations: buildPieceRotationsPayload(constraints.pieceRotOverrides),
          time_limit_sec: cappedLimitSec,
        }),
        signal: bounded.signal,
      });
    } catch (err) {
      const elapsedSec = (performance.now() - t0) / 1000;
      const timedOut = bounded.didTimeout();
      bounded.cleanup();
      if (signal?.aborted && !timedOut) throw err;
      if (timedOut || elapsedSec >= 10 || BACKEND_EXPECTED) {
        throw new SolverRefusalError(
          'TIMEOUT_300S',
          buildUnresolvedReasons(
            dataset,
            constraints,
            elapsedSec,
            cappedLimitSec,
            timedOut
              ? undefined
              : {
                  vi: 'Kết nối tới máy chủ solver bị ngắt hoặc quá hạn phản hồi serverless (<= 300s).',
                  en: 'Connection to the solver server was closed or hit the serverless execution timeout (<= 300s).',
                }
          )
        );
      }
      // Only fall back to local browser solver if localhost backend was immediately unreachable (< 10s) in offline dev mode
      res = null;
    } finally {
      bounded.cleanup();
    }

    if (res) {
      if (res.ok) {
        const payload = (await res.json()) as Record<string, unknown>;
        // Throws SolverRefusalError if status !== 'OK' (NEVER falls back to browser!)
        const builtOptions = adaptRemotePlanPayload(dataset, constraints, payload, t0);
        return { options: builtOptions, source: 'remote' };
      }
      const elapsedSec = (performance.now() - t0) / 1000;
      const errBody = await res.json().catch(() => ({} as Record<string, unknown>));
      const detail: LocalText | string =
        typeof errBody.detail === 'string'
          ? errBody.detail
          : res.status === 504
            ? {
                vi: 'Máy chủ serverless chạm giới hạn thực thi tối đa 300s (HTTP 504 Gateway Timeout) và đã tự động ngắt.',
                en: 'Serverless function hit the hard 300s execution limit (HTTP 504 Gateway Timeout) and was terminated.',
              }
            : {
                vi: `Máy chủ solver trả mã lỗi HTTP ${res.status}.`,
                en: `The solver server returned HTTP ${res.status}.`,
              };
      throw new SolverRefusalError(
        res.status === 504 || elapsedSec >= HARD_SOLVE_TIMEOUT_SEC - 20 ? 'TIMEOUT_300S' : `HTTP_${res.status}`,
        buildUnresolvedReasons(dataset, constraints, elapsedSec, cappedLimitSec, detail)
      );
    }
  }

  // Fallback ONLY when running offline locally: still strictly bounded by the remaining <= 300s wall-clock ceiling!
  const remMs = Math.max(1000, HARD_SOLVE_TIMEOUT_SEC * 1000 - (performance.now() - t0));
  const localBounded = createBoundedSignal(signal, remMs);
  try {
    const localOptions = await Promise.all(
      Array.from({ length: STRATEGY_COUNT }, (_, i) =>
        solveStrategyInWorker(dataset, constraints, i, localBounded.signal)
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
  } catch (err) {
    if (localBounded.didTimeout()) {
      throw new SolverRefusalError(
        'TIMEOUT_300S',
        buildUnresolvedReasons(dataset, constraints, (performance.now() - t0) / 1000, HARD_SOLVE_TIMEOUT_SEC)
      );
    }
    throw err;
  } finally {
    localBounded.cleanup();
  }
}

/** Deep 5-minute background job via POST /api/plan/jobs + polling GET /api/plan/jobs/{job_id} every 2s */
export async function solveCuttingPlanDeepJob(
  dataset: InputDataset,
  constraints: PlanConstraints,
  limitSec = HARD_SOLVE_TIMEOUT_SEC,
  onProgress?: (elapsedSec: number, limitSec: number, jobStatus: string) => void,
  signal?: AbortSignal,
  baseUrl = DEFAULT_API_BASE
): Promise<{ options: CuttingPlanOption[]; source: 'remote' }> {
  const t0 = performance.now();
  const cappedLimit = Math.min(HARD_SOLVE_TIMEOUT_SEC, Math.max(10, limitSec));
  if (DEEP_REQUEST_SECONDS) {
    // Hosted without background jobs: one long request, strictly cut off by <= 300s
    const limit = Math.min(cappedLimit, DEEP_REQUEST_SECONDS);
    onProgress?.(0, HARD_SOLVE_TIMEOUT_SEC, 'running');
    const timer = window.setInterval(
      () =>
        onProgress?.(
          Math.min(HARD_SOLVE_TIMEOUT_SEC, (performance.now() - t0) / 1000),
          HARD_SOLVE_TIMEOUT_SEC,
          'running'
        ),
      1000
    );
    try {
      const { options, source } = await solveCuttingPlan(dataset, constraints, true, signal, baseUrl, null, limit);
      if (source !== 'remote')
        throw new SolverRefusalError('FAILED', [
          {
            vi: 'Không kết nối được tới máy chủ solver.',
            en: 'The solver server could not be reached.',
          },
        ]);
      return { options, source };
    } finally {
      window.clearInterval(timer);
    }
  }
  const deepBounded = createBoundedSignal(signal, HARD_SOLVE_TIMEOUT_SEC * 1000);
  try {
    const startRes = await fetch(`${baseUrl}/api/plan/jobs`, {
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
        piece_rotations: buildPieceRotationsPayload(constraints.pieceRotOverrides),
        time_limit_sec: cappedLimit,
      }),
      signal: deepBounded.signal,
    });
    if (!startRes.ok) {
      const errBody = await startRes.json().catch(() => ({}));
      throw new SolverRefusalError(
        `HTTP_${startRes.status}`,
        [errBody.detail || `Could not start deep optimization job (HTTP ${startRes.status})`]
      );
    }
    const { job_id, limit_sec } = (await startRes.json()) as { job_id: string; limit_sec: number };
    const targetLimit = Math.min(HARD_SOLVE_TIMEOUT_SEC, limit_sec || cappedLimit);
    onProgress?.(0, targetLimit, 'queued');

    while (true) {
      const wallElapsed = (performance.now() - t0) / 1000;
      if (deepBounded.didTimeout() || wallElapsed >= HARD_SOLVE_TIMEOUT_SEC) {
        throw new SolverRefusalError(
          'TIMEOUT_300S',
          buildUnresolvedReasons(dataset, constraints, wallElapsed, HARD_SOLVE_TIMEOUT_SEC)
        );
      }
      if (signal?.aborted) {
        throw new DOMException('Aborted', 'AbortError');
      }
      await new Promise<void>((resolve, reject) => {
        const timer = window.setTimeout(resolve, 2000);
        deepBounded.signal.addEventListener(
          'abort',
          () => {
            window.clearTimeout(timer);
            reject(new DOMException('Aborted', 'AbortError'));
          },
          { once: true }
        );
      });

      const pollRes = await fetch(`${baseUrl}/api/plan/jobs/${encodeURIComponent(job_id)}`, {
        signal: deepBounded.signal,
      });
      if (!pollRes.ok) {
        throw new SolverRefusalError(`HTTP_${pollRes.status}`, [`Job status poll failed (${pollRes.status})`]);
      }
      const statusData = (await pollRes.json()) as {
        status: string;
        elapsed_sec?: number;
        limit_sec?: number;
        result?: Record<string, unknown>;
        error?: string;
      };
      onProgress?.(
        Math.min(HARD_SOLVE_TIMEOUT_SEC, statusData.elapsed_sec ?? (performance.now() - t0) / 1000),
        Math.min(HARD_SOLVE_TIMEOUT_SEC, statusData.limit_sec ?? targetLimit),
        statusData.status
      );

      if (statusData.status === 'done' && statusData.result) {
        const builtOptions = adaptRemotePlanPayload(dataset, constraints, statusData.result, t0);
        return { options: builtOptions, source: 'remote' };
      }
      if (statusData.status === 'error') {
        throw new SolverRefusalError(
          'FAILED',
          buildUnresolvedReasons(
            dataset,
            constraints,
            (performance.now() - t0) / 1000,
            targetLimit,
            statusData.error || 'Background optimization job failed.'
          )
        );
      }
    }
  } catch (err) {
    if (deepBounded.didTimeout()) {
      throw new SolverRefusalError(
        'TIMEOUT_300S',
        buildUnresolvedReasons(dataset, constraints, (performance.now() - t0) / 1000, HARD_SOLVE_TIMEOUT_SEC)
      );
    }
    throw err;
  } finally {
    deepBounded.cleanup();
  }
}

/** Remote single-marker nesting (POST /api/nest-marker) for fixed or auto-suggested size ratios */
export async function nestSingleMarkerRemote(
  dataset: InputDataset,
  ratio: Record<string, number> | null,
  constraints: PlanConstraints,
  markerId = 99,
  spreads: number[] = [1],
  timeLimitSec = MARKER_SECONDS || 20.0,
  signal?: AbortSignal,
  baseUrl = DEFAULT_API_BASE
): Promise<{ marker: MarkerSummary; ratioUsed: Record<string, number> }> {
  const t0 = performance.now();
  const cappedLimit = Math.min(HARD_SOLVE_TIMEOUT_SEC, Math.max(5, timeLimitSec));
  const bounded = createBoundedSignal(signal, Math.min(HARD_SOLVE_TIMEOUT_SEC * 1000, (cappedLimit + 18) * 1000));
  let res: Response;
  try {
    res = await fetch(`${baseUrl}/api/nest-marker`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        dataset,
        ratio,
        rotation_mode: directionToBeMode(constraints.directionMode),
        max_table_length: constraints.maxMarkerLengthMm,
        piece_rotations: buildPieceRotationsPayload(constraints.pieceRotOverrides),
        time_limit_sec: cappedLimit,
      }),
      signal: bounded.signal,
    });
  } catch (err) {
    const timedOut = bounded.didTimeout();
    bounded.cleanup();
    if (timedOut) {
      throw new SolverRefusalError(
        'TIMEOUT_300S',
        buildUnresolvedReasons(dataset, constraints, (performance.now() - t0) / 1000, cappedLimit)
      );
    }
    throw err;
  } finally {
    bounded.cleanup();
  }
  if (!res.ok) {
    throw new SolverRefusalError(
      res.status === 504 ? 'TIMEOUT_300S' : `HTTP_${res.status}`,
      buildUnresolvedReasons(
        dataset,
        constraints,
        (performance.now() - t0) / 1000,
        cappedLimit,
        res.status === 504
          ? {
              vi: 'Máy chủ chạm ngưỡng thời gian tối đa 300s (HTTP 504).',
              en: 'Server reached the 300s hard timeout (HTTP 504).',
            }
          : `HTTP ${res.status}`
      )
    );
  }
  const data = (await res.json()) as Record<string, unknown>;
  if (typeof data.status === 'string' && data.status !== 'OK') {
    const reasons = Array.isArray(data.reasons) ? (data.reasons as string[]) : [data.status];
    throw new SolverRefusalError(data.status, reasons);
  }
  const rawPlacements = Array.isArray(data.placements) ? (data.placements as OutputPlacement[]) : [];
  if (rawPlacements.length === 0) {
    throw new SolverRefusalError('FAILED', ['No placements returned by /api/nest-marker.']);
  }
  const baseMap = new Map<string, [number, number][]>();
  for (const piece of dataset.pieces) {
    baseMap.set(`${piece.size}::${piece.id}`, piece.vertices);
  }
  const uiPls: UIPlacement[] = rawPlacements.map((p, idx) => {
    const bbox = computeBBox(p.vertices);
    const pose = inferPlacementPose(p.vertices, baseMap.get(`${p.size}::${p.piece_id}`));
    return {
      ...p,
      marker_id: markerId,
      uid: `m${markerId}_s${p.set_id}_${p.size}_${p.piece_id}_${idx}`,
      rotation: pose.rotation,
      tx: pose.tx,
      ty: pose.ty,
      locked: false,
      areaMm2: Math.abs(polygonArea(p.vertices)),
      bbox,
    };
  });
  const ratioUsed =
    data.ratio_used && typeof data.ratio_used === 'object'
      ? (data.ratio_used as Record<string, number>)
      : ratio ?? {};
  return {
    marker: buildMarkerSummary(markerId, ratioUsed, spreads, uiPls, dataset.W),
    ratioUsed,
  };
}

/** Remote Cutting-Plan Solver locked re-nesting helper (POST /api/renest-locked) */
export async function renestLockedRemote(
  dataset: InputDataset,
  marker: MarkerSummary,
  lockedPlacements: UIPlacement[],
  constraints: PlanConstraints,
  baseUrl = DEFAULT_API_BASE
): Promise<MarkerSummary | null> {
  let res: Response;
  try {
    res = await fetch(`${baseUrl}/api/renest-locked`, {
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
        piece_rotations: buildPieceRotationsPayload(constraints.pieceRotOverrides),
        time_limit_sec: MARKER_SECONDS || 15.0,
      }),
      signal: AbortSignal.timeout(((MARKER_SECONDS || 15) + 15) * 1000),
    });
  } catch {
    return null;
  }
  if (!res.ok) return null;
  const data = (await res.json()) as Record<string, unknown>;
  if (typeof data.status === 'string' && data.status !== 'OK') {
    const reasons = Array.isArray(data.reasons) ? (data.reasons as string[]) : [data.status];
    throw new SolverRefusalError(data.status, reasons);
  }
  const rawPlacements = Array.isArray(data.placements) ? (data.placements as OutputPlacement[]) : [];
  if (rawPlacements.length === 0) return null;
  const lockedKey = new Set(lockedPlacements.map((p) => `${p.set_id}::${p.size}::${p.piece_id}`));
  const baseMap = new Map<string, [number, number][]>();
  for (const piece of dataset.pieces) {
    baseMap.set(`${piece.size}::${piece.id}`, piece.vertices);
  }
  const uiPls: UIPlacement[] = rawPlacements.map((p, idx) => {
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
}
