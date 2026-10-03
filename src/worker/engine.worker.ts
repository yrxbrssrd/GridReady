import { createEngineRuntime } from './runtime';
import type { WorkerRequest, WorkerResponse } from './types';

// A structural worker type avoids adding WebWorker libs to the shared DOM tsconfig.
const scope = globalThis as unknown as {
  onmessage: ((event: MessageEvent<WorkerRequest>) => void) | null;
  postMessage(message: WorkerResponse): void;
};
const runtime = createEngineRuntime();
scope.onmessage = ({ data }) => {
  try {
    scope.postMessage({ id: data.id, result: runtime.run(data) });
  } catch (error) {
    scope.postMessage({ id: data.id, error: {
      name: error instanceof Error ? error.name : 'Error',
      message: error instanceof Error ? error.message : String(error),
    } });
  }
};
