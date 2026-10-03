// Builds src/data/hk-grid.generated.ts from OpenStreetMap power data plus documented estimates.
//
//   node scripts/fetch-osm.mjs     # refresh scripts/osm-hk-power.json (optional)
//   node scripts/build-grid.mjs
//
// Real (source 'osm'): 400kV substation and plant locations, 400kV routes and topology.
// Estimated (source 'synthetic'): which OSM substations act as 132kV district substations,
// all ratings, all demand. See memory/domain-grid.md for the numbers and their sources.

import { readFileSync, writeFileSync } from 'node:fs';

const osm = JSON.parse(readFileSync(new URL('./osm-hk-power.json', import.meta.url))).elements;

const PEAK_MW = 7477; // Local maximum demand 2021 (memory/domain-grid.md)

const km = (a, b) => {
  const r = Math.PI / 180;
  const dLat = (b[1] - a[1]) * r;
  const dLon = (b[0] - a[0]) * r;
  const h = Math.sin(dLat / 2) ** 2 + Math.cos(a[1] * r) * Math.cos(b[1] * r) * Math.sin(dLon / 2) ** 2;
  return 2 * 6371 * Math.asin(Math.sqrt(h));
};
const round = (x, d = 5) => Number(x.toFixed(d));
const center = (e) =>
  e.lat !== undefined ? [e.lon, e.lat] : [(e.bounds.minlon + e.bounds.maxlon) / 2, (e.bounds.minlat + e.bounds.maxlat) / 2];
// Deterministic pseudo-random in [0, 1) from a string, so rebuilds are stable.
const hash01 = (s) => {
  let h = 2166136261;
  for (const c of s) h = Math.imul(h ^ c.charCodeAt(0), 16777619);
  return ((h >>> 0) % 10000) / 10000;
};
const findOsm = (pattern) => {
  const e = osm.find((x) => pattern.test(x.tags?.['name:en'] ?? x.tags?.name ?? ''));
  if (!e) throw new Error(`OSM feature not found: ${pattern}`);
  return center(e).map((v) => round(v));
};

// ---------- 400kV backbone and plants (OSM) ----------

const backbone = [
  { id: 'castle_peak', name: 'Castle Peak Power Station', kind: 'plant', osm: /^Castle Peak Power Station$/, capacityMw: 4108 },
  { id: 'black_point', name: 'Black Point Power Station', kind: 'plant', osm: /^Black Point Power Station$/, capacityMw: 2500 },
  { id: 'lai_chi_kok_400', name: 'Lai Chi Kok 400kV', kind: 'substation', osm: /^Lai Chi Kok 400kV/ },
  { id: 'shatin_400', name: 'Sha Tin 400kV', kind: 'substation', osm: /^Shatin 400kV/ },
  { id: 'yuen_long_400', name: 'Yuen Long 400kV', kind: 'substation', osm: /^Yuen Long 400kV/ },
  { id: 'lei_muk_shue_400', name: 'Lei Muk Shue 400kV', kind: 'substation', osm: /^Lei Muk Shue 400kV/ },
  { id: 'tseung_kwan_o_400', name: 'Tseung Kwan O 400kV', kind: 'substation', osm: /^Tseung Kwan O 400kV/ },
  { id: 'tai_po_400', name: 'Tai Po 400kV', kind: 'substation', osm: /^Tai Po 400kV/ },
  { id: 'yau_ma_tei_400', name: 'Yau Ma Tei 400kV', kind: 'substation', osm: /^Yau Ma Tei 400kV/ },
  { id: 'tai_wan_400', name: 'Tai Wan 400kV', kind: 'substation', osm: /^Tai Wan 400KV/i },
  { id: 'tsz_wan_shan_400', name: 'Tsz Wan Shan 400kV', kind: 'substation', osm: /^Tsz Wan Shan 400kV/ },
];

const nodes = backbone.map((b) => ({
  id: b.id,
  name: b.name,
  kind: b.kind,
  voltageKv: 400,
  lngLat: findOsm(b.osm),
  capacityMw: b.capacityMw ?? 0, // substations sized below from the load they feed
  source: 'osm',
}));
const nodeById = new Map(nodes.map((n) => [n.id, n]));

// Penny's Bay is a 300 MW gas-turbine peaking station on the 132kV network.
nodes.push({ id: 'pennys_bay', name: "Penny's Bay Power Station", kind: 'plant', voltageKv: 132, lngLat: findOsm(/^Penny's Bay Power Station$/), capacityMw: 300, source: 'osm' });
// Daya Bay nuclear: CLP takes about 70% of 2 x 944 MW. The 400kV link lands near Sha Tau Kok (unnamed OSM transmission substation).
nodes.push({ id: 'daya_bay', name: 'Daya Bay nuclear link', kind: 'import', voltageKv: 400, lngLat: [114.224, 22.5456], capacityMw: 1500, importMw: 1300, source: 'manual' });
for (const n of nodes) nodeById.set(n.id, n);

// Trace 400kV routes between backbone nodes through the OSM line graph.
const lineWays = osm.filter((e) => (e.tags?.power === 'line' || e.tags?.power === 'cable') && /400000/.test(e.tags.voltage ?? ''));
const key = (p) => `${p.lon.toFixed(5)},${p.lat.toFixed(5)}`;
const adj = new Map();
const pos = new Map();
for (const w of lineWays) {
  for (let i = 1; i < w.geometry.length; i++) {
    const a = key(w.geometry[i - 1]);
    const b = key(w.geometry[i]);
    pos.set(a, [w.geometry[i - 1].lon, w.geometry[i - 1].lat]);
    pos.set(b, [w.geometry[i].lon, w.geometry[i].lat]);
    if (!adj.has(a)) adj.set(a, []);
    if (!adj.has(b)) adj.set(b, []);
    adj.get(a).push(b);
    adj.get(b).push(a);
  }
}
const osmFeature = new Map(backbone.map((b) => [b.id, osm.find((x) => b.osm.test(x.tags?.['name:en'] ?? x.tags?.name ?? ''))]));
const terminalOf = new Map();
for (const [k, p] of pos) {
  for (const [id, f] of osmFeature) {
    const b = f.bounds;
    const pad = 0.002;
    const inside = b && p[0] >= b.minlon - pad && p[0] <= b.maxlon + pad && p[1] >= b.minlat - pad && p[1] <= b.maxlat + pad;
    if (inside || km(p, center(f)) < 0.4) {
      terminalOf.set(k, id);
      break;
    }
  }
}
const routes = new Map();
for (const [start, from] of terminalOf) {
  const prev = new Map([[start, null]]);
  const dist = new Map([[start, 0]]);
  const queue = [start];
  while (queue.length) {
    const k = queue.shift();
    for (const n of adj.get(k) ?? []) {
      if (prev.has(n)) continue;
      prev.set(n, k);
      dist.set(n, dist.get(k) + km(pos.get(k), pos.get(n)));
      const to = terminalOf.get(n);
      if (to && to !== from) {
        const path = [];
        for (let c = n; c; c = prev.get(c)) path.push(pos.get(c).map((v) => round(v)));
        path.reverse();
        const id = [from, to].sort().join('--');
        if (!routes.has(id) || routes.get(id).lengthKm > dist.get(n)) routes.set(id, { from, to, lengthKm: dist.get(n), path });
      } else if (!to) {
        queue.push(n);
      }
    }
  }
}

// Ratings are estimates: a 400kV double-circuit overhead route about 2 x 2,000 MVA.
const X400_PER_KM = 0.0001; // per unit on 100 MVA, double circuit
const X132_PER_KM = 0.0004;
const lines = [];
const addLine = (from, to, voltageKv, capacityMw, lengthKm, extra = {}) => {
  const [a, b] = [from, to];
  lines.push({
    id: `${a}--${b}`,
    from: a,
    to: b,
    voltageKv,
    capacityMw,
    reactancePu: round((voltageKv === 400 ? X400_PER_KM : X132_PER_KM) * Math.max(lengthKm, 0.5), 6),
    lengthKm: round(lengthKm, 1),
    ...extra,
  });
};
// Routes stop where they enter a substation's footprint; extend them to the node so lines visibly connect.
for (const r of routes.values()) {
  const path = [nodeById.get(r.from).lngLat, ...r.path, nodeById.get(r.to).lngLat];
  addLine(r.from, r.to, 400, 4000, r.lengthKm, { path, source: 'osm' });
}

// 400kV links missing from OSM (urban underground cables and the Daya Bay link). Routes are straight-line guesses.
for (const [a, b] of [
  ['lai_chi_kok_400', 'yau_ma_tei_400'],
  ['yau_ma_tei_400', 'tai_wan_400'],
  ['tai_wan_400', 'tsz_wan_shan_400'],
  ['daya_bay', 'tai_po_400'],
]) {
  addLine(a, b, 400, a === 'daya_bay' ? 2000 : 2000, km(nodeById.get(a).lngLat, nodeById.get(b).lngLat) * 1.2, { source: 'manual' });
}

// ---------- 132kV district substations (synthetic role on real OSM sites) ----------

// Population: 2021 Population Census by District Council district (rounded, thousands).
// weight: demand intensity relative to residential, an estimate reflecting commercial floor area,
// the airport, container port and existing data centres.
const districts = [
  { name: 'Yau Tsim Mong', pop: 311, weight: 2.4, profile: 'commercial', sites: ['Centenary Substation', 'West Kowloon Cultural District Substation', 'Boundary Street Substation'] },
  { name: 'Sham Shui Po', pop: 431, weight: 1.0, profile: 'residential', sites: ['Lai Wan Interchange Substation', 'Sham Mong Road Substation', 'Kwong Cheung Street Substation'] },
  { name: 'Kowloon City', pop: 411, weight: 1.2, profile: 'mixed', sites: ['Hung Hom Bay Substation', 'To Yuen Street Substation', 'Kai Tak Substation', 'Kau Pui Shek Substation'] },
  { name: 'Wong Tai Sin', pop: 407, weight: 0.8, profile: 'residential', sites: ['Tai Hom Substation', 'Hammer Hill Substation'] },
  { name: 'Kwun Tong', pop: 673, weight: 1.3, profile: 'commercial', sites: ['Eastern Road Substation', 'Ngau Chi Wan Substation', 'Shun Lee Estate Substation', 'Hoi Yuen Road Substation'] },
  { name: 'Kwai Tsing', pop: 496, weight: 1.4, profile: 'industrial', sites: ['Kwai Chung A Substation', 'Kwai Shing Wai Substation', 'Container Road Substation', 'Tai Pak Tin Street Substation'] },
  { name: 'Tsuen Wan', pop: 320, weight: 1.1, profile: 'mixed', sites: ['New Hoi Shing Road Substation', 'Shing Mun Road Substation', 'Mei Wan Street Substation', 'Ma Wan Substation'] },
  { name: 'Tuen Mun', pop: 507, weight: 0.9, profile: 'residential', sites: ['Tuen Mun Substation', 'Pak Kok Substation', 'So Kwun Wat Substation', 'Hing On Lane Substation', 'Tsun Wen Road Substation'] },
  { name: 'Yuen Long', pop: 668, weight: 0.85, profile: 'residential', sites: ['New Ping Shan Sub-station', 'Kam Tin Substation', 'Tai Tong Road Substation', 'Tai Tao Tsuen Substation'] },
  { name: 'North', pop: 310, weight: 0.85, profile: 'residential', sites: ['Jockey Club Road Substation', "Queen's Hill Substation", 'Heung Yuen Wai Substation', 'Kwu Tung North Substation'] },
  { name: 'Tai Po', pop: 316, weight: 1.0, profile: 'mixed', sites: ['Pak Shek Kok Substation', { name: 'Tai Po Industrial Estate', lngLat: [114.183, 22.457] }] },
  { name: 'Sha Tin', pop: 693, weight: 1.0, profile: 'residential', sites: ['Hin Wo Lane Sub-station', 'Chik Wan Street Substation', 'Lek Yuen Substation', 'On Yiu Street Substation', 'Fo Tan Substation', "Ma On Shan 'A' Substation", 'Lee On Substation'] },
  { name: 'Sai Kung', pop: 489, weight: 1.4, profile: 'mixed', sites: ['Chui Ling Road Substation', 'Po Lam Lane Substation', 'Tseung Kwan O Town Centre Substation', 'Wan Po Road Substation', 'University of Science and Technology Substation'] },
  { name: 'Islands', pop: 185, weight: 2.6, profile: 'commercial', sites: ['Tung Chung Town Substation', 'CLP HongKong-Zhuhai-Macao Bridge Substation', { name: 'Chek Lap Kok Airport', lngLat: [113.918, 22.308] }, 'Cheung Chau North Substation'] },
];
// Site-specific profile overrides (estimates): TKO Industrial Estate hosts the data-centre cluster.
const siteProfile = { 'Wan Po Road Substation': 'industrial', 'Container Road Substation': 'industrial', 'Chek Lap Kok Airport': 'commercial' };
const siteShare = { 'Wan Po Road Substation': 2.5, 'Chek Lap Kok Airport': 2.0 };

const slug = (s) =>
  s
    .replace(/Sub-station|Substation/gi, '')
    .replace(/CLP HongKong-Zhuhai-Macao Bridge/, 'HZMB')
    .replace(/'/g, '')
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '_')
    .replace(/^_|_$/g, '');
const pretty = (s) => s.replace(/ Sub-station| Substation/i, '').replace(/^CLP HongKong-Zhuhai-Macao Bridge/, 'HZMB');

const totalWeight = districts.reduce((s, d) => s + d.pop * d.weight, 0);
const feeders400 = nodes.filter((n) => n.voltageKv === 400 && (n.kind === 'substation' || n.kind === 'plant'));
const sub132 = [];
for (const d of districts) {
  const districtPeak = (PEAK_MW * d.pop * d.weight) / totalWeight;
  const shares = d.sites.map((s) => siteShare[typeof s === 'string' ? s : s.name] ?? 1);
  const shareSum = shares.reduce((a, b) => a + b, 0);
  d.sites.forEach((site, i) => {
    const siteName = typeof site === 'string' ? site : site.name;
    const lngLat = typeof site === 'string' ? findOsm(new RegExp(`^${siteName.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}$`)) : site.lngLat;
    const id = slug(siteName);
    const peakDemandMw = round((districtPeak * shares[i]) / shareSum, 0);
    // Firm capacity sized so baseline peak loading lands between 55% and 85% (estimate, varied per site).
    const targetLoading = 0.55 + 0.3 * hash01(id);
    const capacityMw = Math.max(60, Math.ceil(peakDemandMw / targetLoading / 30) * 30);
    const node = {
      id,
      name: pretty(siteName),
      kind: 'substation',
      voltageKv: 132,
      lngLat,
      capacityMw,
      peakDemandMw,
      demandProfile: siteProfile[siteName] ?? d.profile,
      district: d.name,
      source: typeof site === 'string' ? 'osm' : 'manual',
    };
    nodes.push(node);
    nodeById.set(id, node);
    sub132.push(node);
  });
}

// Northern Metropolis: commissioned and planned substations (memory/domain-grid.md), light load today.
const northern = [
  { id: 'lok_ma_chau_loop', name: 'Lok Ma Chau Loop (I&T Park)', lngLat: [114.085, 22.514], peak: 30, cap: 180, planned: false },
  { id: 'san_tin', name: 'San Tin Technopole', lngLat: [114.07, 22.5], peak: 15, cap: 120, planned: true },
  { id: 'sandy_ridge', name: 'Sandy Ridge Data Park', lngLat: [114.118, 22.534], peak: 10, cap: 120, planned: true },
];
for (const n of northern) {
  const node = { id: n.id, name: n.name, kind: 'substation', voltageKv: 132, lngLat: n.lngLat, capacityMw: n.cap, peakDemandMw: n.peak, demandProfile: 'mixed', district: 'North', planned: n.planned, source: 'manual' };
  nodes.push(node);
  nodeById.set(n.id, node);
  sub132.push(node);
}

// 132kV network (synthetic): each district substation has a double-circuit cable to its nearest
// 400kV substation or plant, plus a single cable to its nearest 132kV neighbour, forming meshes.
const nearest = (n, candidates) =>
  candidates
    .filter((c) => c.id !== n.id)
    .map((c) => ({ c, d: km(n.lngLat, c.lngLat) }))
    .sort((a, b) => a.d - b.d)[0];
const seen = new Set(lines.map((l) => [l.from, l.to].sort().join('|')));
const add132 = (a, b, capacityMw, planned, circuits = 2) => {
  const k = [a.id, b.id].sort().join('|');
  if (seen.has(k)) return;
  seen.add(k);
  addLine(a.id, b.id, 132, capacityMw, km(a.lngLat, b.lngLat) * 1.3 * (2 / circuits), { source: 'synthetic', ...(planned ? { planned: true } : {}) });
  // Length stays geographic; only the reactance reflects the circuit count.
  const l = lines[lines.length - 1];
  l.lengthKm = round(km(a.lngLat, b.lngLat) * 1.3, 1);
};
const lantau = new Set(['tung_chung_town', 'hzmb', 'chek_lap_kok_airport', 'cheung_chau_north']);
const pennys = nodeById.get('pennys_bay');
for (const s of sub132) {
  // Lantau is supplied across the water from Castle Peak, and locally from Penny's Bay.
  const up = lantau.has(s.id) ? { c: nodeById.get('castle_peak') } : nearest(s, feeders400);
  add132(up.c, s, 360, s.planned);
  const peer = nearest(s, sub132);
  if (peer && peer.d < 6) add132(s, peer.c, 300, s.planned || peer.c.planned, 1);
}
add132(pennys, nodeById.get('tung_chung_town'), 300);

// 400kV substation transformer capacity (estimate): 240 MVA units, enough for 1.3x the peak it feeds.
const fed = new Map();
for (const l of lines.filter((x) => x.voltageKv === 132)) {
  const [hi, lo] = nodeById.get(l.from).voltageKv === 400 ? [l.from, l.to] : [l.to, l.from];
  if (nodeById.get(hi).voltageKv !== 400) continue;
  fed.set(hi, (fed.get(hi) ?? 0) + (nodeById.get(lo).peakDemandMw ?? 0));
}
for (const n of nodes) {
  if (n.kind === 'substation' && n.voltageKv === 400) n.capacityMw = Math.max(480, Math.ceil(((fed.get(n.id) ?? 0) * 1.3) / 240) * 240);
}

// ---------- write ----------

const header = `// GENERATED by scripts/build-grid.mjs. Do not edit by hand.
// Locations and 400kV topology: OpenStreetMap (ODbL). Ratings, 132kV roles and demand: estimates.
// See memory/domain-grid.md.
import type { GridLine, GridNode } from '../types/grid';
`;
const body = `
export const generatedNodes: GridNode[] = ${JSON.stringify(nodes, null, 0).replace(/},{/g, '},\n  {')};

export const generatedLines: GridLine[] = ${JSON.stringify(lines, null, 0).replace(/},{/g, '},\n  {')};
`;
writeFileSync(new URL('../src/data/hk-grid.generated.ts', import.meta.url), header + body);

const totalPeak = nodes.reduce((s, n) => s + (n.peakDemandMw ?? 0), 0);
console.log(`nodes ${nodes.length} (400kV ${nodes.filter((n) => n.voltageKv === 400).length}, 132kV subs ${sub132.length}), lines ${lines.length} (osm ${lines.filter((l) => l.source === 'osm').length}), peak demand ${Math.round(totalPeak)} MW`);
