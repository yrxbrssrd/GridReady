import { evaluationKey, freezeSnapshot, LruCache } from './cache';
import type { EngineCall, EngineClient, EngineOperations, Evaluation, EvaluationInput, Operation, WorkerRequest, WorkerResponse } from './types';

const abortError = (message: string) => Object.assign(new Error(message), { name: 'AbortError' });
interface Job {
  input: EvaluationInput;
  key: string;
  resolve(value: Evaluation): void;
  reject(reason: unknown): void;
}

/**
 * Superseded evaluate calls reject immediately with AbortError. At most one
 * evaluation is in flight and one (the latest) is queued. A synchronous solve
 * already running may finish, but its stale result is never delivered.
 */
export function createEngineClient(): EngineClient {
  let disposed = false, worker: Worker | null = null, serial = 0;
  let runtime: Promise<ReturnType<typeof import('./runtime')['createEngineRuntime']>> | undefined;
  const pending = new Map<number, { resolve(value: unknown): void; reject(reason: unknown): void }>();
  // Worker memoization avoids recomputation; this mirror also avoids cloning a
  // cached full-day snapshot across the worker boundary on repeated UI toggles.
  const snapshots = new LruCache<Evaluation>();
  let latest: Job | null = null, running = false;

  function failWorker(reason: Error) {
    worker?.terminate();
    worker = null;
    for (const request of pending.values()) request.reject(reason);
    pending.clear();
  }
  if (typeof Worker !== 'undefined') {
    try {
      worker = new Worker(new URL('./engine.worker.ts', import.meta.url), { type: 'module' });
      worker.onmessage = ({ data }: MessageEvent<WorkerResponse>) => {
        const request = pending.get(data.id);
        if (!request) return;
        pending.delete(data.id);
        if ('error' in data) request.reject(Object.assign(new Error(data.error.message), { name: data.error.name }));
        else request.resolve(data.result);
      };
      worker.onerror = () => failWorker(new Error('Engine worker failed; subsequent requests use the in-thread fallback'));
      worker.onmessageerror = () => failWorker(new Error('Engine worker response could not be decoded'));
    } catch {
      // SSR, tests, or environments that disallow workers use the same runtime.
      worker = null;
    }
  }

  async function call<K extends Operation>(method: K, ...args: EngineOperations[K]['args']): Promise<EngineOperations[K]['result']> {
    if (disposed) throw abortError('Engine client disposed');
    const request = structuredClone({ id: ++serial, method, args }) as WorkerRequest;
    if (worker) {
      return new Promise((resolve, reject) => {
        pending.set(request.id, { resolve: value => resolve(value as EngineOperations[K]['result']), reject });
        try { worker!.postMessage(request); }
        catch (error) { pending.delete(request.id); reject(error); }
      });
    }
    runtime ??= import('./runtime').then(module => module.createEngineRuntime());
    const engine = await runtime;
    if (disposed) throw abortError('Engine client disposed');
    // A newer evaluation may have arrived while the fallback module was loading.
    if (method === 'evaluate' && latest?.key !== evaluationKey(args[0] as EvaluationInput)) throw abortError('Evaluation superseded');
    return structuredClone(engine.run(request as EngineCall)) as EngineOperations[K]['result'];
  }

  async function pump() {
    if (running || !latest || disposed) return;
    const job = latest;
    running = true;
    try {
      let result = snapshots.get(job.key);
      if (!result) {
        result = freezeSnapshot(await call('evaluate', job.input));
        if (!disposed) snapshots.set(job.key, result);
      }
      if (latest === job && !disposed) job.resolve(result);
    } catch (error) {
      if (latest === job) job.reject(error);
    } finally {
      running = false;
      if (latest === job) latest = null;
      if (latest && !disposed) queueMicrotask(pump);
    }
  }

  return {
    evaluate(input) {
      if (disposed) return Promise.reject(abortError('Engine client disposed'));
      // Clone at submission, not at dispatch: callers may mutate their next scenario.
      const snapshot = structuredClone(input);
      const key = evaluationKey(snapshot);
      latest?.reject(abortError('Evaluation superseded by a newer request'));
      return new Promise((resolve, reject) => {
        latest = { input: snapshot, key, resolve, reject };
        queueMicrotask(pump);
      });
    },
    simulateDay: (...args) => call('simulateDay', ...args),
    assessDataCenter: (...args) => call('assessDataCenter', ...args),
    hostingCapacity: (...args) => call('hostingCapacity', ...args),
    applyRecommendations: (...args) => call('applyRecommendations', ...args),
    siteHostingCapacity: (...args) => call('siteHostingCapacity', ...args),
    capacityMap: (...args) => call('capacityMap', ...args),
    transferRecommendations: (...args) => call('transferRecommendations', ...args),
    applyTransfers: (...args) => call('applyTransfers', ...args),
    dispose() {
      if (disposed) return;
      disposed = true;
      latest?.reject(abortError('Engine client disposed'));
      latest = null;
      failWorker(abortError('Engine client disposed'));
      snapshots.clear();
      void runtime?.then(engine => engine.clear());
    },
  };
}
