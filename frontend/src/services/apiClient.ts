import type { CuttingPlanOption, InputDataset, PlanConstraints } from '../types/cutting';
import { rankOptions, STRATEGY_COUNT } from '../engine/cuttingPlan';
import { solveStrategyInWorker } from './engineWorker';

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
  signal?: AbortSignal,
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

  // Run the local exact TypeScript solver off the page thread, one worker per strategy
  const t0 = performance.now();
  const options = await Promise.all(
    Array.from({ length: STRATEGY_COUNT }, (_, i) =>
      solveStrategyInWorker(dataset, constraints, i, signal)
    )
  );
  return { options: rankOptions(options, performance.now() - t0), source: 'local' };
}
