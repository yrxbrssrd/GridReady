import { describe, expect, it } from 'vitest';
import type { LocalSite } from '../types/district';
import type { DataCenter, GridModel, GridNode } from '../types/grid';
import { buildDcLinks, connectionPoint, previewConnection } from './links';

const nodes: GridNode[] = [
  { id: 'sha_tin', name: 'Sha Tin', kind: 'substation', voltageKv: 132, lngLat: [114.19, 22.38], capacityMw: 600 },
  { id: 'tsuen_wan', name: 'Tsuen Wan', kind: 'substation', voltageKv: 132, lngLat: [114.12, 22.37], capacityMw: 500 },
];
const nodeById = new Map(nodes.map((n) => [n.id, n]));
const site: LocalSite = {
  id: 'st_local_1',
  name: 'Fo Tan',
  lngLat: [114.195, 22.395],
  district: 'Sha Tin',
  parentId: 'sha_tin',
  capacityMw: 40,
  peakDemandMw: 20,
  demandProfile: 'mixed',
  source: 'osm',
};
const siteById = new Map([[site.id, site]]);
const grid: GridModel = {
  nodes,
  lines: [],
  demandProfiles: { residential: [], commercial: [], industrial: [], mixed: [] },
  dataCenterProfiles: { flat: [], ai_training: [], cloud: [] },
};

const dc = (id: string, lngLat: [number, number], connectNodeId: string, extra: Partial<DataCenter> = {}): DataCenter => ({
  id,
  name: id,
  lngLat,
  connectNodeId,
  capacityMw: 300,
  profile: 'ai_training',
  ...extra,
});

describe('buildDcLinks', () => {
  it('runs from each marker lngLat to its own substation, one feature per data centre', () => {
    const dcs = [
      dc('a', [114.15, 22.39], 'tsuen_wan'),
      dc('b', [114.17, 22.385], 'sha_tin'),
      dc('c', [114.13, 22.38], 'tsuen_wan'),
      dc('d', [114.19, 22.4], 'sha_tin'),
    ];
    const fc = buildDcLinks(dcs, nodeById, siteById);
    expect(fc.features).toHaveLength(4);
    fc.features.forEach((f, i) => {
      expect(f.properties?.id).toBe(dcs[i].id);
      expect(f.geometry.coordinates[0]).toEqual(dcs[i].lngLat);
      expect(f.geometry.coordinates[1]).toEqual(nodeById.get(dcs[i].connectNodeId)!.lngLat);
      expect(f.properties?.local).toBe(false);
    });
  });

  it('ends at the local site, not the 132kV parent, when connectSiteId is set', () => {
    const fc = buildDcLinks([dc('s', [114.2, 22.39], 'sha_tin', { capacityMw: 20, connectSiteId: site.id })], nodeById, siteById);
    expect(fc.features[0].geometry.coordinates).toEqual([[114.2, 22.39], site.lngLat]);
    expect(fc.features[0].properties?.local).toBe(true);
  });

  it('falls back to the parent node when the site is unknown (district model not loaded)', () => {
    const fc = buildDcLinks([dc('s', [114.2, 22.39], 'sha_tin', { connectSiteId: 'missing' })], nodeById, new Map());
    expect(fc.features[0].geometry.coordinates[1]).toEqual(nodeById.get('sha_tin')!.lngLat);
  });

  it('skips data centres whose connection point is unknown', () => {
    expect(buildDcLinks([dc('x', [114, 22.3], 'nope')], nodeById, siteById).features).toHaveLength(0);
  });

  it('uses the drag override only for the dragged data centre', () => {
    const dcs = [dc('a', [114.15, 22.39], 'tsuen_wan'), dc('b', [114.17, 22.385], 'sha_tin')];
    const fc = buildDcLinks(dcs, nodeById, siteById, { id: 'b', from: [114.3, 22.3], to: [114.31, 22.31] });
    expect(fc.features[0].geometry.coordinates).toEqual([[114.15, 22.39], [114.12, 22.37]]);
    expect(fc.features[1].geometry.coordinates).toEqual([[114.3, 22.3], [114.31, 22.31]]);
  });

  it('copies coordinates so later mutation of the inputs cannot move a drawn line', () => {
    const d = dc('a', [114.15, 22.39], 'tsuen_wan');
    const fc = buildDcLinks([d], nodeById, siteById);
    d.lngLat[0] = 0;
    expect(fc.features[0].geometry.coordinates[0]).toEqual([114.15, 22.39]);
  });
});

describe('connectionPoint', () => {
  it('prefers the site over the node', () => {
    expect(connectionPoint({ connectNodeId: 'sha_tin', connectSiteId: site.id }, nodeById, siteById)).toEqual(site.lngLat);
    expect(connectionPoint({ connectNodeId: 'sha_tin' }, nodeById, siteById)).toEqual([114.19, 22.38]);
  });
});

describe('previewConnection', () => {
  it('snaps small loads to a nearby local site and big ones to the nearest substation', () => {
    expect(previewConnection(grid, [site], [114.196, 22.394], 20)).toEqual({ to: site.lngLat, local: true });
    expect(previewConnection(grid, [site], [114.196, 22.394], 300)).toEqual({ to: [114.19, 22.38], local: false });
  });
});
