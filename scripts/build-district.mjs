// Builds src/data/district.generated.ts: the 11kV district layer under the 132kV substations.
//
//   node scripts/build-grid.mjs       # first; the district layer splits its demand
//   node scripts/build-district.mjs
//
// Real: local substation locations (OpenStreetMap, ODbL) in CLP's supply area.
// Estimated: which 132kV substation feeds each site, every rating, and the demand split.

import { readFileSync, writeFileSync } from 'node:fs';

const raw = JSON.parse(readFileSync(new URL('./osm-hk-substations.json', import.meta.url))).elements;
const gridSrc = readFileSync(new URL('../src/data/hk-grid.generated.ts', import.meta.url), 'utf8');
const gridNodes = JSON.parse(gridSrc.match(/generatedNodes: GridNode\[\] = (\[[\s\S]*?\]);\n/)[1]);

const km = (a, b) => {
  const r = Math.PI / 180;
  const dLat = (b[1] - a[1]) * r;
  const dLon = (b[0] - a[0]) * r;
  const h = Math.sin(dLat / 2) ** 2 + Math.cos(a[1] * r) * Math.cos(b[1] * r) * Math.sin(dLon / 2) ** 2;
  return 2 * 6371 * Math.asin(Math.sqrt(h));
};
const round = (x, d = 5) => Number(x.toFixed(d));
const hash01 = (s) => {
  let h = 2166136261;
  for (const c of s) h = Math.imul(h ^ c.charCodeAt(0), 16777619);
  return ((h >>> 0) % 10000) / 10000;
};

// Shenzhen River border, west to east, as [lon, lat]. Points north of it are in Shenzhen.
const border = [[113.85, 22.5], [114.0, 22.505], [114.06, 22.515], [114.09, 22.522], [114.11, 22.537], [114.15, 22.55], [114.2, 22.555], [114.26, 22.56], [114.5, 22.56]];
const borderLat = (lon) => {
  for (let i = 1; i < border.length; i++) {
    const [x0, y0] = border[i - 1];
    const [x1, y1] = border[i];
    if (lon <= x1) return y0 + ((y1 - y0) * (lon - x0)) / (x1 - x0);
  }
  return border.at(-1)[1];
};
// HK Electric supplies Hong Kong Island, Ap Lei Chau and Lamma, not CLP.
const inHkElectricArea = ([lon, lat]) =>
  (lon > 114.1 && lon < 114.27 && lat < 22.288) || (lon > 114.08 && lon < 114.17 && lat < 22.25);

const primaries = gridNodes.filter((n) => n.kind === 'substation' && n.voltageKv === 132);
const allGrid = gridNodes;

const candidates = raw.filter((e) => {
  const t = e.tags;
  const p = [e.lon, e.lat];
  if (/Hongkong Electric|香港電燈/.test(t.operator ?? '')) return false;
  if (/110000|220000|275000|400000/.test(t.voltage ?? '')) return false;
  if (t.substation === 'traction' || /MTR|Railway/i.test(t.operator ?? '')) return false;
  if (p[1] > borderLat(p[0]) || inHkElectricArea(p)) return false;
  // Already modelled as a backbone or 132kV node.
  return !allGrid.some((n) => km(n.lngLat, p) < 0.15);
});
// Drop duplicates mapped twice (node + area) within 60 m.
const sitesRaw = [];
for (const c of candidates) if (!sitesRaw.some((s) => km([s.lon, s.lat], [c.lon, c.lat]) < 0.06)) sitesRaw.push(c);

// Each site is fed by its nearest 132kV substation (estimate), up to 8 km away.
const byParent = new Map(primaries.map((p) => [p.id, []]));
for (const e of sitesRaw) {
  const p = [round(e.lon), round(e.lat)];
  const best = primaries.map((n) => ({ n, d: km(n.lngLat, p) })).sort((a, b) => a.d - b.d)[0];
  if (best.d > 8) continue;
  byParent.get(best.n.id).push({ osmId: e.id, name: e.tags['name:en'] ?? e.tags.name ?? null, lngLat: p, d: best.d });
}

const sites = [];
const feeders = [];
for (const parent of primaries) {
  const list = byParent.get(parent.id);
  // A primary with no mapped sites gets one synthetic local network at its own location.
  if (list.length === 0) list.push({ osmId: null, name: `${parent.name} local network`, lngLat: parent.lngLat, d: 0.2, synthetic: true });
  const weights = list.map((s) => 0.6 + 0.8 * hash01(String(s.osmId ?? s.name)));
  const wSum = weights.reduce((a, b) => a + b, 0);
  list.forEach((s, i) => {
    const id = s.osmId ? `site_${s.osmId}` : `site_${parent.id}_local`;
    const peakDemandMw = round(((parent.peakDemandMw ?? 0) * weights[i]) / wSum, 1);
    // Firm capacity: baseline peak loading between 50% and 85% (estimate).
    const targetLoading = 0.5 + 0.35 * hash01(id);
    const capacityMw = Math.max(10, Math.ceil(peakDemandMw / targetLoading / 5) * 5);
    sites.push({
      id,
      name: s.name,
      lngLat: s.lngLat,
      district: parent.district ?? 'Unknown',
      parentId: parent.id,
      capacityMw,
      peakDemandMw,
      demandProfile: parent.demandProfile ?? 'mixed',
      source: s.synthetic ? 'synthetic' : 'osm',
    });
    feeders.push({
      id: `feeder_${id}`,
      parentId: parent.id,
      siteId: id,
      capacityMw: Math.ceil((capacityMw * 1.2) / 5) * 5,
      lengthKm: round(Math.max(0.3, s.d * 1.3), 1),
    });
  });
}

const districtNames = [...new Set(primaries.map((p) => p.district).filter(Boolean))];
const districts = districtNames.map((name) => {
  const own = sites.filter((s) => s.district === name);
  const centroid = [
    round(own.reduce((a, s) => a + s.lngLat[0], 0) / own.length),
    round(own.reduce((a, s) => a + s.lngLat[1], 0) / own.length),
  ];
  return { name, centroid, primaryIds: primaries.filter((p) => p.district === name).map((p) => p.id) };
});

const out = `// GENERATED by scripts/build-district.mjs. Do not edit by hand.
// Site locations: OpenStreetMap (ODbL). Feeding substation, ratings and demand: estimates.
import type { DistrictModel } from '../types/district';

export const districtModel: DistrictModel = {
  sites: ${JSON.stringify(sites).replace(/},{/g, '},\n    {')},
  feeders: ${JSON.stringify(feeders).replace(/},{/g, '},\n    {')},
  districts: ${JSON.stringify(districts).replace(/},{/g, '},\n    {')},
};
`;
writeFileSync(new URL('../src/data/district.generated.ts', import.meta.url), out);
const synth = sites.filter((s) => s.source === 'synthetic').length;
console.log(`sites ${sites.length} (osm ${sites.length - synth}, synthetic ${synth}), districts ${districts.length}, from ${raw.length} OSM substations`);
