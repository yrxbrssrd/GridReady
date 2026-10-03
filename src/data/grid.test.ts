import { describe, expect, it } from 'vitest';
import { STEPS_PER_DAY } from '../types/grid';
import { hkGrid } from './grid';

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
    for (const id of ['san_tin', 'sandy_ridge', 'castle_peak', 'daya_bay']) expect(nodeIds.has(id), id).toBe(true);
  });

  it('has full-day profiles', () => {
    for (const p of Object.values(hkGrid.demandProfiles)) expect(p).toHaveLength(STEPS_PER_DAY);
    for (const p of Object.values(hkGrid.dataCenterProfiles)) expect(p).toHaveLength(STEPS_PER_DAY);
  });
});
