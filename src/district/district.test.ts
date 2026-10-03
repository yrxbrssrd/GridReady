import { describe, expect, it } from 'vitest';
import { hkGrid } from '../data/grid';
import { simulateDay } from '../engine';
import type { Scenario } from '../types/grid';
import { applyTransfers, capacityMap, districtModel as model, localStates, nearestSite, siteHostingCapacity, transferRecommendations } from '.';

const base: Scenario = { dayType: 'summer_peak', demandScale: 1, dataCenters: [], outages: [] };
const nodes = new Map(hkGrid.nodes.map((n) => [n.id, n]));

describe('district model', () => {
  it('splits each 132kV parent demand across its sites exactly', () => {
    const sums = new Map<string, number>();
    for (const s of model.sites) sums.set(s.parentId, (sums.get(s.parentId) ?? 0) + s.peakDemandMw);
    for (const [id, sum] of sums) expect(Math.abs(sum - (nodes.get(id)!.peakDemandMw ?? 0)), id).toBeLessThan(1);
  });

  it('feeds every site from an existing 132kV substation with one feeder', () => {
    const feeders = new Set(model.feeders.map((f) => f.siteId));
    for (const s of model.sites) {
      expect(nodes.get(s.parentId)?.voltageKv, s.id).toBe(132);
      expect(feeders.has(s.id), s.id).toBe(true);
    }
  });

  it('keeps sites inside CLP territory', () => {
    for (const s of model.sites) {
      const [lon, lat] = s.lngLat;
      expect(lon > 113.8 && lon < 114.45 && lat > 22.15 && lat < 22.57, s.id).toBe(true);
      expect(lon > 114.1 && lon < 114.27 && lat < 22.288, `${s.id} on HK Island`).toBe(false);
    }
  });
});

describe('district simulation', () => {
  const backbone = simulateDay(hkGrid, base);

  it('adds a local data centre to its site', () => {
    const site = model.sites[0];
    const withDc: Scenario = {
      ...base,
      dataCenters: [{ id: 'dc', name: 'DC', lngLat: site.lngLat, connectNodeId: site.parentId, connectSiteId: site.id, capacityMw: 10, profile: 'flat' }],
    };
    const a = localStates(model, hkGrid, base, backbone, 30)[site.id].loadMw;
    const b = localStates(model, hkGrid, withDc, simulateDay(hkGrid, withDc), 30)[site.id].loadMw;
    expect(b - a).toBeCloseTo(10, 5);
  });

  it('builds a capacity map with non-negative capacity', () => {
    const hosting = siteHostingCapacity(model, hkGrid, base, backbone);
    const cells = capacityMap(model, hosting);
    expect(cells.length).toBeGreaterThan(model.sites.length);
    for (const c of cells) expect(c.availableMw).toBeGreaterThanOrEqual(0);
  });

  it('finds the nearest site', () => {
    const s = model.sites[5];
    expect(nearestSite(model, s.lngLat)?.site.id).toBe(s.id);
  });

  it('relieves an overloaded primary by transferring sites to a neighbour', () => {
    const parent = [...new Set(model.sites.map((s) => s.parentId))].find((id) => model.sites.filter((s) => s.parentId === id).length >= 4)!;
    const p = nodes.get(parent)!;
    const overloaded = { ...hkGrid, nodes: hkGrid.nodes.map((n) => (n.id === parent ? { ...n, capacityMw: (n.peakDemandMw ?? 0) * 0.8 } : n)) };
    const before = simulateDay(overloaded, base);
    const recs = transferRecommendations(model, overloaded, before, parent);
    expect(recs.length).toBeGreaterThan(0);
    expect(recs[0].kind).toBe('transfer_load');
    const applied = applyTransfers(overloaded, model, recs);
    const after = simulateDay(applied.grid, base);
    expect(after.peakUtilization[parent]).toBeLessThan(before.peakUtilization[parent]);
    const total = (g: typeof hkGrid) => g.nodes.reduce((s, n) => s + (n.peakDemandMw ?? 0), 0);
    expect(total(applied.grid)).toBeCloseTo(total(overloaded), 3);
    expect(p.peakDemandMw).toBe(hkGrid.nodes.find((n) => n.id === parent)!.peakDemandMw);
  });
});
