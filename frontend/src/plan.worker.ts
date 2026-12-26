import { solveCuttingPlan } from './services/apiClient';

self.onmessage = async ({ data }) => {
  try {
    const result = await solveCuttingPlan(data.dataset, data.constraints, data.remote);
    self.postMessage(result);
  } catch (error) {
    self.postMessage({ error: String(error) });
  }
};
