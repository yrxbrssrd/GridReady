import { describe, expect, it } from 'vitest';
import { STEPS_PER_DAY } from '../types/grid';
import { hkGrid } from './grid';
import { simulateDay } from '../engine';
import { districtModel } from './district.generated';
import { researchedNodeIds, researchedLineIds } from './hk-grid.generated';
import assets from '../../scripts/data/clp-assets.json';
import { inClpArea, km } from '../../scripts/data/geo.mjs';

describe('hkGrid dataset', () => {
  const ids = [...hkGrid.nodes.map((n) => n.id), ...hkGrid.lines.map((l) => l.id)];
  const nodeIds = new Set(hkGrid.nodes.map((n) => n.id));

  it('has unique ids across nodes and lines', () => {
    expect(new Set(ids).size).toBe(ids.length);
  });

  it('only connects existing nodes', () => {
    for (const l of hkGrid.lines) {
      expect(nodeIds.has(l.from), l.id).toBe(true);
      expect(nodeIds.has(l.to), l.id).toBe(true);
    }
  });

  it('is one connected network', () => {
    const adj = new Map<string, string[]>();
    for (const l of hkGrid.lines) {
      adj.set(l.from, [...(adj.get(l.from) ?? []), l.to]);
      adj.set(l.to, [...(adj.get(l.to) ?? []), l.from]);
    }
    const seen = new Set([hkGrid.nodes[0].id]);
    const stack = [hkGrid.nodes[0].id];
    while (stack.length) for (const n of adj.get(stack.pop()!) ?? []) if (!seen.has(n)) seen.add(n), stack.push(n);
    expect(seen.size).toBe(hkGrid.nodes.length);
  });

  it('has positive ratings and reactances', () => {
    for (const n of hkGrid.nodes) expect(n.capacityMw, n.id).toBeGreaterThan(0);
    for (const l of hkGrid.lines) {
      expect(l.capacityMw, l.id).toBeGreaterThan(0);
      expect(l.reactancePu, l.id).toBeGreaterThan(0);
    }
  });

  it('has enough supply for the peak', () => {
    const supply = hkGrid.nodes.reduce((s, n) => s + (n.kind === 'plant' ? n.capacityMw : n.kind === 'import' ? n.importMw ?? 0 : 0), 0);
    const peak = hkGrid.nodes.reduce((s, n) => s + (n.peakDemandMw ?? 0), 0);
    expect(supply).toBeGreaterThan(peak);
  });

  it('keeps the demo nodes the briefs refer to', () => {
    for (const id of ['san_tin', 'sandy_ridge', 'castle_peak', 'daya_bay', 'lok_ma_chau_loop']) expect(nodeIds.has(id), id).toBe(true);
  });

  it('has full-day profiles', () => {
    for (const p of Object.values(hkGrid.demandProfiles)) expect(p).toHaveLength(STEPS_PER_DAY);
    for (const p of Object.values(hkGrid.dataCenterProfiles)) expect(p).toHaveLength(STEPS_PER_DAY);
  });

  it('keeps manual assets in the shared CLP area mask, excluding Shenzhen and HK Electric', () => {
    for (const node of hkGrid.nodes.filter(n => n.source === 'manual')) expect(inClpArea(node.lngLat), node.id).toBe(true);
    for (const point of [[114.17, 22.28], [114.12, 22.2], [114.1, 22.55], [114.15, 22.62]]) {
      expect(inClpArea(point), point.join(',')).toBe(false);
    }
    expect(inClpArea([113.94, 22.29])).toBe(true); // Lantau belongs to CLP.
  });

  it('uses short direct feeders or a connected 132kV relay chain for remote island stations', () => {
    const nodes = new Map(hkGrid.nodes.map(n => [n.id, n]));
    for (const sub of hkGrid.nodes.filter(n => n.kind === 'substation' && n.voltageKv === 132)) {
      const direct = hkGrid.lines.filter(l => l.voltageKv === 132 && (l.from === sub.id || l.to === sub.id))
        .map(l => nodes.get(l.from === sub.id ? l.to : l.from)!).filter(n => n.voltageKv === 400);
      for (const feeder of direct) expect(km(sub.lngLat, feeder.lngLat), `${sub.id} -> ${feeder.id}`).toBeLessThanOrEqual(12);
      // The research explicitly excludes a Lantau 400kV station. Do not invent one to meet a radius.
      const seen = new Set([sub.id]), queue = [sub.id];
      while (queue.length) {
        const id = queue.shift()!;
        for (const line of hkGrid.lines.filter(l => l.voltageKv === 132 && (l.from === id || l.to === id))) {
          const next = line.from === id ? line.to : line.from;
          if (seen.has(next) || km(nodes.get(id)!.lngLat, nodes.get(next)!.lngLat) > 12) continue;
          seen.add(next);
          queue.push(next);
        }
      }
      expect([...seen].some(id => nodes.get(id)!.voltageKv === 400), sub.id).toBe(true);
    }
  });

  it('keeps the calibrated summer baseline within ratings and the warning budget', () => {
    const result = simulateDay(hkGrid, { dayType: 'summer_peak', demandScale: 1, dataCenters: [], outages: [] });
    expect(result.violations.filter(v => v.severity === 'overload')).toEqual([]);
    expect(Object.values(result.peakUtilization).filter(value => value >= 0.8).length).toBeLessThanOrEqual(10);
    expect(Math.max(...result.steps.map(s => s.unservedMw))).toBeLessThan(1e-6);
    for (const n of hkGrid.nodes.filter(n => n.kind === 'substation')) {
      expect(result.peakUtilization[n.id], n.id).toBeLessThanOrEqual(0.85);
    }
    expect(hkGrid.nodes.reduce((sum, n) => sum + (n.peakDemandMw ?? 0), 0)).toBeCloseTo(7477, 6);
  });

  it('retains research provenance, all included assets and planned status without promoting confidence', () => {
    for (const asset of [...assets.nodes, ...assets.links]) {
      expect(asset.source).toMatch(/^https:\/\//);
      expect(['verified', 'approx', 'inferred']).toContain(asset.confidence);
    }
    for (const asset of assets.nodes) {
      const node = hkGrid.nodes.find(n => n.id === researchedNodeIds[asset.id]);
      expect(node, asset.id).toBeDefined();
      if (asset.status !== 'existing') expect(node?.planned, asset.id).toBe(true);
    }
    for (const asset of assets.links) {
      if (asset.include === false) {
        expect(researchedLineIds[asset.id]).toBeUndefined();
        continue;
      }
      const line = hkGrid.lines.find(l => l.id === researchedLineIds[asset.id]);
      expect(line, asset.id).toBeDefined();
      if (asset.status !== 'existing') expect(line?.planned, asset.id).toBe(true);
    }
    // The only documented transformer nameplate in the manifest must not be silently inflated.
    expect(hkGrid.nodes.find(n => n.id === 'lok_ma_chau_loop')?.capacityMw).toBe(100);
  });

  it('clips the real cross-border paths to the proxy nodes on the HK side', () => {
    for (const assetId of ['daya_bay_tai_po', 'yuen_long_shenzhen']) {
      const line = hkGrid.lines.find(l => l.id === researchedLineIds[assetId])!;
      expect(line.path!.length).toBeGreaterThan(10);
      expect(line.path![0]).toEqual(hkGrid.nodes.find(n => n.id === line.from)!.lngLat);
      expect(line.path!.at(-1)).toEqual(hkGrid.nodes.find(n => n.id === line.to)!.lngLat);
      for (const point of line.path!) expect(inClpArea(point), `${assetId}: ${point}`).toBe(true);
    }
  });

  it('maps every real local site to a nearest primary and exactly preserves parent demand', () => {
    const primaries = hkGrid.nodes.filter(n => n.kind === 'substation' && n.voltageKv === 132);
    for (const site of districtModel.sites) {
      const parent = primaries.find(n => n.id === site.parentId)!;
      expect(parent, site.id).toBeDefined();
      expect(inClpArea(site.lngLat), site.id).toBe(true);
      if (site.source === 'osm') {
        const nearest = Math.min(...primaries.map(n => km(n.lngLat, site.lngLat)));
        expect(km(parent.lngLat, site.lngLat), site.id).toBeCloseTo(nearest, 7);
      }
    }
    for (const parent of primaries) {
      const sum = districtModel.sites.filter(s => s.parentId === parent.id).reduce((s, n) => s + n.peakDemandMw, 0);
      expect(sum, parent.id).toBeCloseTo(parent.peakDemandMw!, 7);
    }
  });
});
