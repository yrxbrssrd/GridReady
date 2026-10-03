import { describe, expect, it } from 'vitest';
import type { GridModel } from '../types/grid';
import { NEUTRAL_COLOR, UTILIZATION_COLOR_STOPS, haversineKm, nearestSubstation, utilizationColor } from './geo';

describe('haversineKm', () => {
  it('is zero for the same point', () => {
    expect(haversineKm([114.17, 22.32], [114.17, 22.32])).toBe(0);
  });

  it('matches one degree of latitude (about 111.2 km)', () => {
    expect(haversineKm([114, 22], [114, 23])).toBeCloseTo(111.2, 0);
  });

  it('is symmetric', () => {
    const a: [number, number] = [113.905, 22.367];
    const b: [number, number] = [114.26, 22.31];
    expect(haversineKm(a, b)).toBeCloseTo(haversineKm(b, a), 10);
  });

  it('gives a plausible Castle Peak to Tseung Kwan O distance', () => {
    const d = haversineKm([113.905, 22.367], [114.26, 22.31]);
    expect(d).toBeGreaterThan(35);
    expect(d).toBeLessThan(40);
  });
});

const fixture: GridModel = {
  nodes: [
    { id: 'plant', name: 'Plant', kind: 'plant', voltageKv: 400, lngLat: [113.9, 22.37], capacityMw: 4000 },
    { id: 'imp', name: 'Import', kind: 'import', voltageKv: 400, lngLat: [114.22, 22.55], capacityMw: 1500, importMw: 1200 },
    { id: 'west', name: 'West', kind: 'substation', voltageKv: 132, lngLat: [113.97, 22.39], capacityMw: 700 },
    { id: 'north', name: 'North', kind: 'substation', voltageKv: 132, lngLat: [114.07, 22.5], capacityMw: 480 },
    { id: 'hub', name: 'Hub', kind: 'substation', voltageKv: 400, lngLat: [114.17, 22.45], capacityMw: 3000 },
  ],
  lines: [],
  demandProfiles: { residential: [], commercial: [], industrial: [], mixed: [] },
  dataCenterProfiles: { flat: [], ai_training: [], cloud: [] },
};

describe('nearestSubstation', () => {
  it('snaps to the closest substation', () => {
    const hit = nearestSubstation(fixture, [114.072, 22.498]);
    expect(hit?.node.id).toBe('north');
    expect(hit?.distanceKm).toBeLessThan(1);
  });

  it('ignores plants and imports even when they are closer', () => {
    expect(nearestSubstation(fixture, [113.9, 22.37])?.node.id).toBe('west');
    expect(nearestSubstation(fixture, [114.22, 22.55])?.node.id).toBe('hub');
  });

  it('returns null when there are no substations', () => {
    const grid: GridModel = { ...fixture, nodes: fixture.nodes.filter((n) => n.kind !== 'substation') };
    expect(nearestSubstation(grid, [114.1, 22.4])).toBeNull();
  });
});

describe('utilizationColor', () => {
  it('returns the exact stop colours at the stops', () => {
    for (const [u, color] of UTILIZATION_COLOR_STOPS) expect(utilizationColor(u)).toBe(color);
  });

  it('is green when lightly loaded and red when overloaded', () => {
    expect(utilizationColor(0.3)).toMatch(/^#[0-9a-f]{6}$/);
    expect(utilizationColor(0)).toBe('#3fb950');
    expect(utilizationColor(1.5)).toBe(UTILIZATION_COLOR_STOPS[UTILIZATION_COLOR_STOPS.length - 1][1]);
  });

  it('clamps below zero and handles NaN', () => {
    expect(utilizationColor(-1)).toBe('#3fb950');
    expect(utilizationColor(Number.NaN)).toBe(NEUTRAL_COLOR);
  });

  it('interpolates between stops', () => {
    const c = utilizationColor(0.75);
    expect(c).toMatch(/^#[0-9a-f]{6}$/);
    expect(c).not.toBe(utilizationColor(0.7));
    expect(utilizationColor(1.1)).not.toBe(utilizationColor(1.0));
    expect(c).not.toBe(utilizationColor(0.8));
  });
});
