import type { Verdict } from '../types/grid';
import type { Advice } from './advise';
import { validateRewrite } from './validation.mjs';

export interface PolishContext {
  dcName: string;
  capacityMw: number;
  verdict: Verdict;
}

export interface PolishResult {
  bullets: Advice[];
  source: 'llm' | 'rules';
}

/** Optional enhancement. Show advise() immediately; use the result only if the selection is still current. */
export async function polish(bullets: Advice[], context: PolishContext): Promise<PolishResult> {
  const fallback: PolishResult = { bullets, source: 'rules' };
  const controller = new AbortController();
  let timer: ReturnType<typeof setTimeout> | undefined;
  try {
    const request = async (): Promise<PolishResult> => {
      const response = await fetch(`${import.meta.env.BASE_URL}api/assist`, {
        method: 'POST', headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ bullets, context }), signal: controller.signal,
      });
      if (!response.ok) return fallback;
      const result: unknown = await response.json();
      if (!result || typeof result !== 'object' || !('source' in result) || result.source !== 'llm'
        || !('bullets' in result)) return fallback;
      const rewritten = validateRewrite(bullets, result.bullets, context);
      return rewritten ? { bullets: rewritten, source: 'llm' } : fallback;
    };
    return await Promise.race([
      request(),
      new Promise<PolishResult>(resolve => {
        timer = setTimeout(() => { controller.abort(); resolve(fallback); }, 7000);
      }),
    ]);
  } catch {
    return fallback;
  } finally {
    clearTimeout(timer);
  }
}
