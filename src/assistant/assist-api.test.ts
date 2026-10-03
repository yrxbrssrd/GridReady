import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
// @ts-expect-error The production Node entrypoint deliberately stays outside the browser TS project.
import assist from '../../server/api/assist.mjs';
import { advise, type Advice } from './advise';
import { example } from './fixtures';

const bullets = advise(example());
const context = { dcName: 'Campus', capacityMw: 300, verdict: 'infeasible' as const };
const input = { bullets, context };
let ip = 0;

function call(options: { raw?: string; chunks?: string[]; headers?: Record<string, string>; ip?: string; method?: string } = {}) {
  const req = {
    method: options.method ?? 'POST', headers: { 'content-type': 'application/json', ...options.headers },
    socket: { remoteAddress: options.ip ?? `test-${++ip}` }, resume: vi.fn(),
    async *iterator() {
      for (const chunk of options.chunks ?? [options.raw ?? JSON.stringify(input)]) yield new TextEncoder().encode(chunk);
    },
  };
  let status = 0, headers: Record<string, string> = {}, body = '';
  const res = {
    writeHead(code: number, values: Record<string, string>) { status = code; headers = values; },
    end(value: string) { body = value; },
  };
  return assist(req, res).then(() => ({ status, headers, body: JSON.parse(body), req }));
}

function provider(candidate: unknown = bullets, overrides = {}) {
  vi.stubEnv('ANTHROPIC_API_KEY', 'test-only-key');
  const fetch = vi.fn().mockResolvedValue(Response.json({
    stop_reason: 'end_turn', content: [{ type: 'text', text: JSON.stringify(candidate) }], ...overrides,
  }));
  vi.stubGlobal('fetch', fetch);
  return fetch;
}

beforeEach(() => { vi.stubEnv('ANTHROPIC_API_KEY', ''); vi.stubEnv('ASSIST_MODEL', ''); });
afterEach(() => { vi.unstubAllGlobals(); vi.unstubAllEnvs(); vi.useRealTimers(); });

describe('assist endpoint', () => {
  it('returns the exact rules without a key and never calls the provider', async () => {
    const fetch = vi.fn();
    vi.stubGlobal('fetch', fetch);
    const result = await call();
    expect(result.status).toBe(200);
    expect(result.body).toEqual({ bullets, source: 'rules' });
    expect(fetch).not.toHaveBeenCalled();
    expect(result.headers['cache-control']).toBe('no-store');
  });

  it('uses the server key, configured model and validated texts while retaining ids', async () => {
    const candidate = structuredClone(bullets);
    candidate[0].text = candidate[0].text.replace('MW available.', 'MW is available.');
    candidate[0].refIds = ['invented'];
    const fetch = provider(candidate);
    vi.stubEnv('ASSIST_MODEL', 'configured-model');
    const result = await call();
    expect(result.body.source).toBe('llm');
    expect(result.body.bullets[0].text).toBe(candidate[0].text);
    expect(result.body.bullets[0].refIds).toEqual(bullets[0].refIds);
    const [url, options] = fetch.mock.calls[0];
    expect(url).toBe('https://api.anthropic.com/v1/messages');
    expect(options.headers).toEqual({
      'x-api-key': 'test-only-key', 'anthropic-version': '2023-06-01', 'content-type': 'application/json',
    });
    const body = JSON.parse(options.body);
    expect(body.model).toBe('configured-model');
    expect(body.max_tokens).toBe(400);
    expect(JSON.parse(body.messages[0].content)).toEqual({ context, bullets: bullets.map(({ kind, text }) => ({ kind, text })) });
    expect(JSON.stringify(result.body)).not.toContain('test-only-key');
  });

  it('defaults to the brief model', async () => {
    const fetch = provider();
    await call();
    expect(JSON.parse(fetch.mock.calls[0][1].body).model).toBe('claude-haiku-4-5');
  });

  it.each([
    ['changed number', (list: Advice[]) => { list[0].text = list[0].text.replace('300', '301'); }],
    ['changed name', (list: Advice[]) => { list[0].text = list[0].text.replace('Sandy Ridge', 'San Tin'); }],
    ['changed count', (list: Advice[]) => { list.pop(); }],
    ['changed kind', (list: Advice[]) => { list[0].kind = 'action'; }],
  ])('returns unchanged rules on %s', async (_, mutate) => {
    const candidate = structuredClone(bullets);
    mutate(candidate);
    provider(candidate);
    expect((await call()).body).toEqual({ bullets, source: 'rules' });
  });

  it.each(['provider error', 'network', 'invalid JSON', 'truncated'])('falls back on %s without echoing upstream errors', async failure => {
    const fetch = provider();
    if (failure === 'provider error') fetch.mockResolvedValue(new Response('test-only-key', { status: 401 }));
    if (failure === 'network') fetch.mockRejectedValue(new Error('test-only-key'));
    if (failure === 'invalid JSON') fetch.mockResolvedValue(new Response('<html>test-only-key'));
    if (failure === 'truncated') provider(bullets, { stop_reason: 'max_tokens' });
    const result = await call();
    expect(result.status).toBe(200);
    expect(result.body).toEqual({ bullets, source: 'rules' });
  });

  it('times out after six seconds and aborts the provider request', async () => {
    vi.useFakeTimers();
    const fetch = provider();
    fetch.mockReturnValue(new Promise(() => {}));
    const pending = call();
    await vi.advanceTimersByTimeAsync(6000);
    expect((await pending).body).toEqual({ bullets, source: 'rules' });
    expect(fetch.mock.calls[0][1].signal.aborted).toBe(true);
    expect(vi.getTimerCount()).toBe(0);
  });

  it('limits by socket IP even if forwarded headers change, and expires the limit', async () => {
    vi.useFakeTimers();
    const address = `rate-${++ip}`;
    expect((await call({ ip: address })).status).toBe(200);
    const limited = await call({ ip: address, headers: { 'x-forwarded-for': 'spoofed' } });
    expect(limited.status).toBe(429);
    expect(limited.headers['retry-after']).toBe('1');
    expect((await call()).status).toBe(200);
    await vi.advanceTimersByTimeAsync(1000);
    expect((await call({ ip: address })).status).toBe(200);
  });

  it.each([
    ['wrong method', { method: 'GET' }, 405],
    ['not JSON', { headers: { 'content-type': 'text/plain' } }, 415],
    ['compressed', { headers: { 'content-encoding': 'gzip' } }, 415],
    ['announced oversized', { headers: { 'content-length': '16385' } }, 413],
    ['streamed oversized', { chunks: [' '.repeat(8000), ' '.repeat(8385)] }, 413],
    ['multibyte oversized', { chunks: ['中'.repeat(6000)] }, 413],
    ['bad JSON', { raw: '{' }, 400],
    ['invalid shape', { raw: '{"bullets":[],"context":{}}' }, 400],
  ])('rejects %s before contacting the provider', async (_, options, status) => {
    const fetch = provider();
    const result = await call(options);
    expect(result.status).toBe(status);
    expect(fetch).not.toHaveBeenCalled();
  });

  it('accepts a JSON charset parameter', async () => {
    expect((await call({ headers: { 'content-type': 'application/json; charset=utf-8' } })).status).toBe(200);
  });
});
