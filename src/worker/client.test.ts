import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { hkGrid } from '../data/grid';
import { districtModel } from '../district';
import { applyRecommendations, assessDataCenter, hostingCapacity, simulateDay } from '../engine';
import { createEngineClient } from './client';
import { createEngineRuntime } from './runtime';
import { evaluationKey, LruCache } from './cache';
import type { EngineClient, Evaluation, EvaluationInput, WorkerRequest, WorkerResponse } from './types';
import { referenceEvaluation, scenarioFor } from './__tests__/reference';
import { budget } from '../testing/budget';

const clients: EngineClient[] = [];
const create = () => { const client = createEngineClient(); clients.push(client); return client; };
const input = (count = 1, fixesApplied = false): EvaluationInput => ({ scenario: scenarioFor(count), activeDcId: count ? 'dc-0' : null, fixesApplied, requestMw: 300 });
beforeEach(() => vi.stubGlobal('Worker', undefined));
afterEach(() => { clients.forEach(client => client.dispose()); clients.length = 0; vi.unstubAllGlobals(); });

describe('in-thread fallback and parity', () => {
  it.each([input(0), input(1), input(1, true), input(4, true), { ...input(4), activeDcId: 'dc-2' }])('matches the current settled app calculation %#', async data => {
    const client = create();
    const result = await client.evaluate(data);
    expect(result).toEqual(referenceEvaluation(data));
    expect(result.before.steps).toHaveLength(48);
    expect(Object.keys(result.hosting)).toHaveLength(districtModel.sites.length);
    if (data.activeDcId === 'dc-2') expect(result.transfers.length).toBeGreaterThan(0);
  });

  it('keeps the local site limit and handles an absent selected DC', async () => {
    const site = districtModel.sites[0];
    const data = input();
    data.scenario.dataCenters[0] = { ...data.scenario.dataCenters[0], lngLat: site.lngLat, connectNodeId: site.parentId, connectSiteId: site.id, capacityMw: 20 };
    const client = create();
    expect(await client.evaluate(data)).toEqual(referenceEvaluation(data));
    const missing = { ...data, activeDcId: 'removed' };
    expect((await client.evaluate(missing)).report).toBeNull();
  });

  it('keeps outage and seasonal calculations aligned', async () => {
    const data = input();
    data.scenario = { ...data.scenario, dayType: 'winter', demandScale: 1.2, outages: ['sandy_ridge'] };
    expect(await create().evaluate(data)).toEqual(referenceEvaluation(data));
  });

  it('snapshots submitted inputs and rejects superseded evaluations with AbortError', async () => {
    const client = create(), first = input(), last = input(1, true);
    const stale = client.evaluate(first).catch(error => error);
    const next = client.evaluate(last);
    last.scenario.dataCenters[0].capacityMw = 9999;
    expect(await stale).toMatchObject({ name: 'AbortError' });
    const expected = referenceEvaluation(input(1, true));
    expect(await next).toEqual(expected);
  });

  it('canonicalises object keys, caches repeat/toggled requests, and protects cached outputs', async () => {
    const client = create(), data = input();
    const a = await client.evaluate(data);
    const reordered = { requestMw: data.requestMw, fixesApplied: data.fixesApplied, activeDcId: data.activeDcId, scenario: {
      outages: [], dataCenters: data.scenario.dataCenters.map(dc => ({ ...dc })), demandScale: 1, dayType: 'summer_peak' as const,
    } };
    expect(evaluationKey(data)).toBe(evaluationKey(reordered));
    expect(await client.evaluate(reordered)).toBe(a);
    await client.evaluate({ ...data, fixesApplied: true });
    expect(await client.evaluate(data)).toBe(a);
    expect(Object.isFrozen(a.before.steps[0].nodes)).toBe(true);
    expect(() => { a.before.steps[0].totalDemandMw = 0; }).toThrow();
    expect(await client.evaluate({ ...data, requestMw: 20 })).not.toBe(a);
  });

  it('memoises independently inside each worker runtime', () => {
    const a = createEngineRuntime(), b = createEngineRuntime();
    const call = { method: 'evaluate' as const, args: [input(0)] as [EvaluationInput] };
    const first = a.run(call);
    expect(a.run(call)).toBe(first);
    expect(b.run(call)).toEqual(first);
    expect(b.run(call)).not.toBe(first);
    a.clear();
    expect(a.run(call)).not.toBe(first);
  });

  it('bounds caches and evicts the least recently used entry', () => {
    const cache = new LruCache<number>(2);
    cache.set('a', 1); cache.set('b', 2);
    expect(cache.get('a')).toBe(1);
    cache.set('c', 3);
    expect(cache.get('b')).toBeUndefined();
    expect(cache.get('a')).toBe(1);
    cache.clear();
    expect(cache.get('a')).toBeUndefined();
  });

  it('exposes async engine and district operations without sending static data', async () => {
    const client = create(), data = input();
    const report = assessDataCenter(hkGrid, data.scenario, 'dc-0');
    expect(await client.simulateDay(data.scenario)).toEqual(simulateDay(hkGrid, data.scenario));
    expect(await client.assessDataCenter(data.scenario, 'dc-0')).toEqual(report);
    expect(await client.hostingCapacity(data.scenario, 'san_tin', 'flat')).toBe(hostingCapacity(hkGrid, data.scenario, 'san_tin', 'flat'));
    expect(await client.applyRecommendations(report.recommendations)).toEqual(applyRecommendations(hkGrid, report.recommendations));
    expect(Object.keys(await client.siteHostingCapacity(data.scenario))).toHaveLength(districtModel.sites.length);
    expect((await client.capacityMap(data.scenario)).length).toBeGreaterThan(0);
    expect(Array.isArray(await client.transferRecommendations(data.scenario, 'sandy_ridge'))).toBe(true);
    const unchanged = await client.applyTransfers([]);
    expect(unchanged).toEqual({ grid: hkGrid, model: districtModel });
    unchanged.grid.nodes[0].capacityMw = 0;
    expect((await client.applyTransfers([])).grid.nodes[0].capacityMw).toBe(hkGrid.nodes[0].capacityMw);
    await expect(client.assessDataCenter(data.scenario, 'missing')).rejects.toThrow('Unknown data centre');
  });

  it('disposes pending and future work', async () => {
    const client = create();
    const pending = client.evaluate(input());
    client.dispose();
    await expect(pending).rejects.toMatchObject({ name: 'AbortError' });
    await expect(client.evaluate(input())).rejects.toMatchObject({ name: 'AbortError' });
    await expect(client.simulateDay(scenarioFor())).rejects.toMatchObject({ name: 'AbortError' });
  });

  it('stays within generous CI timing limits for cold and warm evaluations', async () => {
    const client = create();
    const start = performance.now();
    const first = await client.evaluate(input());
    const cold = performance.now() - start;
    const repeat = performance.now();
    expect(await client.evaluate(input())).toBe(first);
    const warm = performance.now() - repeat;
    const multiStart = performance.now();
    await client.evaluate(input(4, true));
    const multi = performance.now() - multiStart;
    // Tight targets are measured independently; concurrent CI suites vary by host.
    expect(cold).toBeLessThan(budget(1000));
    expect(warm).toBeLessThan(budget(50));
    expect(multi).toBeLessThan(2000);
  });
});

class FakeWorker {
  static instances: FakeWorker[] = [];
  onmessage: ((event: MessageEvent<WorkerResponse>) => void) | null = null;
  onerror: (() => void) | null = null;
  onmessageerror: (() => void) | null = null;
  sent: WorkerRequest[] = [];
  terminated = false;
  constructor(public url: URL, public options: WorkerOptions) { FakeWorker.instances.push(this); }
  postMessage(request: WorkerRequest) { this.sent.push(request); }
  terminate() { this.terminated = true; }
  respond(response: WorkerResponse) { this.onmessage?.({ data: response } as MessageEvent<WorkerResponse>); }
}
const tick = async () => { for (let i = 0; i < 6; i++) await Promise.resolve(); };

describe('worker transport and latest-wins scheduling', () => {
  beforeEach(() => { FakeWorker.instances = []; vi.stubGlobal('Worker', FakeWorker); });

  it('allows one running evaluation, drops intermediate work, and never returns stale results', async () => {
    const client = create(), worker = FakeWorker.instances[0];
    const first = client.evaluate(input()).catch(error => error);
    await tick();
    expect(worker.sent).toHaveLength(1);
    expect(worker.options.type).toBe('module');
    expect(worker.url.pathname).toMatch(/engine\.worker\.ts$/);
    const middle = client.evaluate(input(2)).catch(error => error);
    const last = client.evaluate(input(4));
    expect(await first).toMatchObject({ name: 'AbortError' });
    expect(await middle).toMatchObject({ name: 'AbortError' });
    expect(worker.sent).toHaveLength(1);
    const fixture = referenceEvaluation(input(0));
    worker.respond({ id: worker.sent[0].id, result: fixture });
    await tick();
    expect(worker.sent).toHaveLength(2);
    expect(worker.sent[1].args[0]).toEqual(input(4));
    const latestResult = { ...fixture, report: null, cells: [] } satisfies Evaluation;
    worker.respond({ id: worker.sent[1].id, result: latestResult });
    expect(await last).toEqual(latestResult);
    expect(worker.sent.every(request => !('grid' in request) && !('model' in request))).toBe(true);
  });

  it('correlates out-of-order responses and forwards errors', async () => {
    const client = create(), worker = FakeWorker.instances[0];
    const one = client.hostingCapacity(scenarioFor(), 'san_tin', 'flat');
    const two = client.hostingCapacity(scenarioFor(), 'sandy_ridge', 'flat');
    worker.respond({ id: worker.sent[1].id, result: 30 });
    worker.respond({ id: worker.sent[0].id, result: 20 });
    expect(await one).toBe(20); expect(await two).toBe(30);
    const failure = client.assessDataCenter(scenarioFor(), 'missing');
    worker.respond({ id: worker.sent[2].id, error: { name: 'RangeError', message: 'missing DC' } });
    await expect(failure).rejects.toMatchObject({ name: 'RangeError', message: 'missing DC' });
    client.dispose();
    expect(worker.terminated).toBe(true);
  });

  it('rejects a broken worker request and uses fallback on subsequent calls', async () => {
    const client = create(), worker = FakeWorker.instances[0];
    const failed = client.evaluate(input());
    await tick();
    worker.onerror?.();
    await expect(failed).rejects.toThrow('Engine worker failed');
    expect(await client.evaluate(input(0))).toEqual(referenceEvaluation(input(0)));
  });

  it('uses fallback if construction is unavailable or forbidden', async () => {
    vi.stubGlobal('Worker', class { constructor() { throw new Error('Worker construction blocked'); } });
    expect((await create().evaluate(input(0))).report).toBeNull();
  });
});
