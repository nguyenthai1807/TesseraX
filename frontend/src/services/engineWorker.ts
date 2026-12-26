import type {
  CuttingPlanOption,
  InputDataset,
  MarkerSummary,
  PlanConstraints,
  UIPlacement,
} from '../types/cutting';
import type { EngineJob } from '../plan.worker';

/** Runs one engine job off the page thread. Aborting the signal stops the worker at once. */
function runJob<T>(job: EngineJob, signal?: AbortSignal): Promise<T> {
  return new Promise<T>((resolve, reject) => {
    if (signal?.aborted) {
      reject(new DOMException('Aborted', 'AbortError'));
      return;
    }
    const worker = new Worker(new URL('../plan.worker.ts', import.meta.url), { type: 'module' });
    const onAbort = () => finish(() => reject(new DOMException('Aborted', 'AbortError')));
    const finish = (settle: () => void) => {
      worker.terminate();
      signal?.removeEventListener('abort', onAbort);
      settle();
    };
    signal?.addEventListener('abort', onAbort);
    worker.onmessage = ({ data }) =>
      finish(() => (data.error ? reject(new Error(data.error)) : resolve(data.result as T)));
    worker.onerror = (e) => finish(() => reject(new Error(e.message || 'Engine worker failed')));
    worker.postMessage(job);
  });
}

export function solveStrategyInWorker(
  dataset: InputDataset,
  constraints: PlanConstraints,
  index: number,
  signal?: AbortSignal
): Promise<CuttingPlanOption> {
  return runJob({ kind: 'strategy', dataset, constraints, index }, signal);
}

export function packMarkerInWorker(
  dataset: InputDataset,
  constraints: PlanConstraints,
  marker: Pick<MarkerSummary, 'marker_id' | 'sizeRatio' | 'spreads'>,
  locked: UIPlacement[] = [],
  signal?: AbortSignal
): Promise<MarkerSummary> {
  return runJob(
    {
      kind: 'pack',
      dataset,
      constraints,
      markerId: marker.marker_id,
      sizeRatio: marker.sizeRatio,
      spreads: marker.spreads,
      locked,
    },
    signal
  );
}
