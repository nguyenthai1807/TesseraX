import type {
  CuttingPlanOption,
  InputDataset,
  MarkerSummary,
  PlanConstraints,
  UIPlacement,
} from '../types/cutting';
import {
  computeEightMetrics,
  generateCuttingPlans,
  markersToOutputJson,
  packMarker,
} from '../engine/cuttingPlan';
import { verifyOutput } from '../engine/geometry';

export interface BackendHealth {
  connected: boolean;
  engineLabel: string;
  baseUrl: string;
}

const DEFAULT_API_BASE = import.meta.env.VITE_API_BASE || '';

export async function checkBackendHealth(baseUrl = DEFAULT_API_BASE): Promise<BackendHealth> {
  try {
    const res = await fetch(`${baseUrl}/api/summary`, {
      signal: AbortSignal.timeout(1800),
    });
    if (res.ok) {
      const data = await res.json().catch(() => ({}));
      return {
        connected: true,
        engineLabel: data.engine || 'TesseraX API',
        baseUrl,
      };
    }
  } catch {
    // Expected when running standalone without BE-1 server online
  }
  return {
    connected: false,
    engineLabel: 'Client Exact Engine',
    baseUrl,
  };
}

/**
 * Solves the full Cutting Plan (>= 3 options).
 * Attempts BE-1 Rust API (/api/plan/jobs) if enabled & available, otherwise runs local exact engine.
 */
export async function solveCuttingPlan(
  dataset: InputDataset,
  constraints: PlanConstraints,
  useRemoteApi: boolean,
  baseUrl = DEFAULT_API_BASE
): Promise<{ options: CuttingPlanOption[]; source: 'remote' | 'local' }> {
  if (useRemoteApi) {
    try {
      const res = await fetch(`${baseUrl}/api/plan/jobs`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          dataset,
          constraints: {
            max_layers: constraints.maxLayers,
            max_sets_per_marker: constraints.maxSetsPerMarker,
            max_marker_length_mm: constraints.maxMarkerLengthMm,
            direction_mode: constraints.directionMode,
            piece_rot_overrides: constraints.pieceRotOverrides,
          },
        }),
        signal: AbortSignal.timeout(4000),
      });
      if (res.ok) {
        const payload = await res.json();
        if (Array.isArray(payload.options) && payload.options.length >= 1) {
          return { options: payload.options as CuttingPlanOption[], source: 'remote' };
        }
      }
    } catch {
      // Seamless fallback to local exact engine
    }
  }

  // Run local exact TypeScript solver asynchronously so UI stays responsive
  await new Promise((r) => setTimeout(r, 40));
  const options = generateCuttingPlans(dataset, constraints);
  return { options, source: 'local' };
}

/**
 * Re-packs unlocked pieces of a single marker while keeping lockedPlacements fixed.
 */
export async function relayoutMarker(
  dataset: InputDataset,
  option: CuttingPlanOption,
  markerId: number,
  lockedPlacements: UIPlacement[],
  constraints: PlanConstraints
): Promise<CuttingPlanOption> {
  const t0 = performance.now();
  const updatedMarkers: MarkerSummary[] = option.markers.map((mk) => {
    if (mk.marker_id !== markerId) return mk;
    return packMarker(dataset, mk.marker_id, mk.sizeRatio, mk.spreads, constraints, lockedPlacements);
  });

  const outputJson = markersToOutputJson(updatedMarkers);
  const verification = verifyOutput(dataset, outputJson, constraints);
  const metrics = computeEightMetrics(dataset, updatedMarkers, Math.max(10, performance.now() - t0));

  return {
    ...option,
    markers: updatedMarkers,
    outputJson,
    verification,
    metrics,
  };
}
