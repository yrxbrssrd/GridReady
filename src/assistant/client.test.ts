import { afterEach, describe, expect, it, vi } from 'vitest';
import { advise } from './advise';
import { example } from './fixtures';
import { polish } from './client';

const bullets = advise(example());
const context = { dcName: 'Campus', capacityMw: 300, verdict: 'infeasible' as const };
const fallback = { bullets, source: 'rules' };
afterEach(() => { vi.unstubAllGlobals(); vi.useRealTimers(); });

describe('optional polish client', () => {
  it('posts only advice and context and accepts a validated rewrite', async () => {
    const rewritten = structuredClone(bullets);
    rewritten[0].text = rewritten[0].text.replace('MW available.', 'MW is available.');
    const fetch = vi.fn().mockResolvedValue(Response.json({ bullets: rewritten, source: 'llm' }));
    vi.stubGlobal('fetch', fetch);
    expect(await polish(bullets, context)).toEqual({ bullets: rewritten, source: 'llm' });
    expect(fetch.mock.calls[0][0]).toBe('/api/assist');
    const options = fetch.mock.calls[0][1];
    expect(JSON.parse(options.body)).toEqual({ bullets, context });
    expect(options.headers).toEqual({ 'content-type': 'application/json' });
  });

  it.each([404, 429, 500])('keeps the original advice on HTTP %s', async status => {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(new Response('', { status })));
    const result = await polish(bullets, context);
    expect(result).toEqual(fallback);
    expect(result.bullets).toBe(bullets);
  });

  it.each(['network', 'invalid JSON', 'invalid rewrite', 'rules'])('falls back for %s', async mode => {
    const changed = structuredClone(bullets);
    changed[0].text = '300 MW fits at Sandy Ridge.';
    const fetch = mode === 'network' ? vi.fn().mockRejectedValue(new Error('offline'))
      : vi.fn().mockResolvedValue(mode === 'invalid JSON' ? new Response('<html>')
        : Response.json({ bullets: changed, source: mode === 'rules' ? 'rules' : 'llm' }));
    vi.stubGlobal('fetch', fetch);
    expect(await polish(bullets, context)).toEqual(fallback);
  });

  it('returns the original after seven seconds even if fetch ignores cancellation', async () => {
    vi.useFakeTimers();
    const fetch = vi.fn().mockReturnValue(new Promise(() => {}));
    vi.stubGlobal('fetch', fetch);
    const pending = polish(bullets, context);
    await vi.advanceTimersByTimeAsync(7000);
    expect(await pending).toEqual(fallback);
    expect(fetch.mock.calls[0][1].signal.aborted).toBe(true);
    expect(vi.getTimerCount()).toBe(0);
  });

  it('also bounds a response whose body never finishes', async () => {
    vi.useFakeTimers();
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue({ ok: true, json: () => new Promise(() => {}) }));
    const pending = polish(bullets, context);
    await vi.advanceTimersByTimeAsync(7000);
    expect(await pending).toEqual(fallback);
  });
});
