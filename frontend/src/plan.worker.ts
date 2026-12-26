import { packMarker, solveStrategy } from './engine/cuttingPlan';
import type { InputDataset, PlanConstraints, UIPlacement } from './types/cutting';

export type EngineJob =
  | { kind: 'strategy'; dataset: InputDataset; constraints: PlanConstraints; index: number }
  | {
      kind: 'pack';
      dataset: InputDataset;
      constraints: PlanConstraints;
      markerId: number;
      sizeRatio: Record<string, number>;
      spreads: number[];
      locked: UIPlacement[];
    };

self.onmessage = ({ data: job }: MessageEvent<EngineJob>) => {
  try {
    const result =
      job.kind === 'strategy'
        ? solveStrategy(job.dataset, job.constraints, job.index)
        : packMarker(job.dataset, job.markerId, job.sizeRatio, job.spreads, job.constraints, job.locked);
    self.postMessage({ result });
  } catch (error) {
    self.postMessage({ error: error instanceof Error ? error.message : String(error) });
  }
};
