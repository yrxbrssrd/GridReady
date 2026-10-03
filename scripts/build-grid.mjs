// Builds src/data/hk-grid.generated.ts from OpenStreetMap power data plus documented estimates.
//
//   node scripts/fetch-osm.mjs     # refresh scripts/osm-hk-power.json (optional)
//   node scripts/build-grid.mjs
//
// Locations and topology: OSM plus sourced manual additions in scripts/data/clp-assets.json.
// Unpublished 132kV roles, connections, ratings and demand remain estimates. The manifest
// distinguishes confidence and the one documented transformer nameplate from model assumptions.

import { readFileSync, writeFileSync } from 'node:fs';
import { build } from 'vite';
import { inClpArea, km, round } from './data/geo.mjs';

const osm = JSON.parse(readFileSync(new URL('./osm-hk-power.json', import.meta.url))).elements;
const assets = JSON.parse(readFileSync(new URL('./data/clp-assets.json', import.meta.url)));
const extraRoutes = JSON.parse(readFileSync(new URL('./data/osm-routes.json', import.meta.url))).routes;

const PEAK_MW = 7477; // Local maximum demand 2021 (memory/domain-grid.md)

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
// A mapped route may end just outside a station footprint. The sourced terminal pairing prevents
// tracing through that gap into a different station and counting the same route twice.
for (const asset of assets.links.filter(a => !a.retainTraced && a.voltageKv === 400 && a.osmWayIds?.length === 1)) {
  const way = lineWays.find(w => w.id === asset.osmWayIds[0]);
  const from = nodeById.get(asset.fromId), to = nodeById.get(asset.toId);
  if (!way || !from || !to) continue;
  let ends = [way.geometry[0], way.geometry.at(-1)];
  if (km(center(ends[0]), from.lngLat) > km(center(ends[1]), from.lngLat)) ends.reverse();
  if (km(center(ends[0]), from.lngLat) < 1.5 && km(center(ends[1]), to.lngLat) < 1.5) {
    terminalOf.set(key(ends[0]), from.id);
    terminalOf.set(key(ends[1]), to.id);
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
    id: lines.some(l => l.id === `${a}--${b}`) ? `${a}--${b}--${voltageKv}` : `${a}--${b}`,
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

// Missing and researched links are applied from the manifest after resolving primary substations.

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

// ---------- researched assets, preserving stable demo ids ----------
const assetNodeIds = {}, assetLineIds = {};
const claimed = new Set();
const sizing = new Map();
const idChanges = [];
for (const asset of assets.nodes) {
  if (asset.retainExisting) {
    if (!nodeById.has(asset.id)) throw new Error(`Missing retained node ${asset.id}`);
    assetNodeIds[asset.id] = asset.id;
    continue;
  }
  if (!asset.borderWayId && !inClpArea(asset.lngLat)) throw new Error(`Asset outside CLP model area: ${asset.id}`);
  let node = nodeById.get(asset.id);
  const replaced = asset.replaces?.map(id => nodeById.get(id)).find(Boolean);
  if (!node && replaced) {
    node = replaced;
    nodeById.delete(node.id);
    idChanges.push(`${node.id} -> ${asset.id}`);
    node.id = asset.id;
  }
  if (!node && asset.kind === 'substation' && asset.voltageKv === 132) {
    // Only replace an unclaimed legacy aggregate. Never merge two distinct researched stations
    // just because approximate coordinates coincide (e.g. TKO 137's planned bulk/primary sites).
    node = sub132.filter(n => !claimed.has(n.id) && !assets.nodes.some(a => a.id === n.id))
      .map(n => ({ n, d: km(n.lngLat, asset.lngLat) })).filter(x => x.d <= 0.6)
      .sort((a, b) => a.d - b.d || a.n.id.localeCompare(b.n.id))[0]?.n;
  }
  if (!node) {
    node = { id: asset.id, capacityMw: 120 };
    nodes.push(node);
    if (asset.kind === 'substation' && asset.voltageKv === 132) sub132.push(node);
  }
  Object.assign(node, {
    name: asset.name, kind: asset.kind, voltageKv: asset.voltageKv, lngLat: asset.lngLat,
    district: asset.district, source: 'manual', planned: asset.status !== 'existing',
  });
  if (asset.kind === 'import') Object.assign(node, { capacityMw: asset.capacityMw, importMw: asset.importMw });
  nodeById.set(node.id, node);
  claimed.add(node.id);
  sizing.set(node.id, asset);
  assetNodeIds[asset.id] = node.id;
}

// Resolve route geometry before locating boundary import equivalents. Keep only the Hong Kong leg;
// the neighbouring-grid overlay owns the rest. Joins across unmapped gaps remain manual/inferred.
const wayPath = id => extraRoutes.find(r => r.id === id)?.path
  ?? osm.find(e => e.id === id)?.geometry?.map(p => [p.lon, p.lat]);
function routePath(asset) {
  const from = nodeById.get(assetNodeIds[asset.fromId] ?? asset.fromId);
  let cursor = from.lngLat;
  const path = [];
  for (const id of asset.osmWayIds ?? []) {
    const points = wayPath(id)?.map(p => [...p]);
    if (!points?.length) throw new Error(`Missing OSM route ${id}`);
    if (km(cursor, points[0]) > km(cursor, points.at(-1))) points.reverse();
    path.push(...points);
    cursor = points.at(-1);
  }
  if (asset.clipToArea) {
    const firstOutside = path.findIndex(p => !inClpArea(p));
    if (firstOutside <= 0) throw new Error(`Route must start inside CLP area: ${asset.id}`);
    const a = path[firstOutside - 1], b = path[firstOutside];
    let low = 0, high = 1;
    const point = t => [a[0] + t * (b[0] - a[0]), a[1] + t * (b[1] - a[1])];
    for (let i = 0; i < 40; i++) {
      const mid = (low + high) / 2;
      if (inClpArea(point(mid))) low = mid; else high = mid;
    }
    const proxy = point(low).map(v => round(v));
    proxy[1] = round(proxy[1] - 0.00005); // retain a small south-of-border margin after rounding
    path.splice(firstOutside, path.length, proxy);
    nodeById.get(asset.toId).lngLat = proxy;
  }
  return path;
}
const pair = (a, b, kv) => `${[a, b].sort().join('|')}|${kv}`;
for (const asset of assets.links) {
  if (asset.include === false) continue;
  const from = assetNodeIds[asset.fromId] ?? asset.fromId, to = assetNodeIds[asset.toId] ?? asset.toId;
  const existing = lines.find(l => pair(l.from, l.to, l.voltageKv) === pair(from, to, asset.voltageKv));
  if (asset.retainTraced) {
    if (!existing) throw new Error(`Missing retained route ${asset.id}`);
    assetLineIds[asset.id] = existing.id;
    continue;
  }
  const a = nodeById.get(from), b = nodeById.get(to);
  if (!a || !b) throw new Error(`Unknown researched endpoint ${asset.id}`);
  const path = asset.osmWayIds ? [a.lngLat, ...routePath(asset), b.lngLat] : undefined;
  // Clipping can move the boundary proxy, so refresh the last point.
  if (path) path[path.length - 1] = b.lngLat;
  const length = path ? path.slice(1).reduce((sum, p, i) => sum + km(path[i], p), 0) : km(a.lngLat, b.lngLat) * 1.3;
  if (existing && !asset.parallel) lines.splice(lines.indexOf(existing), 1);
  addLine(from, to, asset.voltageKv, asset.capacityMw ?? (asset.voltageKv === 400 ? 4000 : 360), length, {
    id: existing && !asset.parallel ? existing.id : `researched_${asset.id}`,
    source: 'manual', ...(path ? { path: path.map(p => p.map(v => round(v))) } : {}),
    ...(asset.status !== 'existing' ? { planned: true } : {}),
  });
  const line = lines.at(-1);
  // These lower-voltage overhead routes have greater series reactance than underground feeders.
  if (asset.voltageKv === 132 && asset.osmWayIds) line.reactancePu = round(Math.max(0.5, length) * 0.001, 6);
  assetLineIds[asset.id] = line.id;
}

// Allocate exactly the historical model peak, including the Northern Metropolis assumptions.
// The pre-existing population/intensity and site-weight rules are retained, now across the new sites.
function allocate(total, entries, weight) {
  const totalTenths = Math.round(total * 10);
  const sum = entries.reduce((s, n) => s + weight(n), 0);
  const rows = entries.map(n => {
    const exact = totalTenths * weight(n) / sum;
    return { n, units: Math.floor(exact), fraction: exact % 1 };
  });
  let remainder = totalTenths - rows.reduce((s, r) => s + r.units, 0);
  for (const row of [...rows].sort((a, b) => b.fraction - a.fraction || a.n.id.localeCompare(b.n.id))) {
    if (remainder-- > 0) row.units++;
  }
  return rows.map(({ n, units }) => [n, units / 10]);
}
const budgets = allocate(PEAK_MW, districts.map(d => ({ ...d, id: d.name })), d => d.pop * d.weight);
for (const [district, budget] of budgets) {
  const own = sub132.filter(n => n.district === district.name);
  const reserved = own.filter(n => sizing.get(n.id)?.baselinePeakMw !== undefined);
  for (const n of reserved) n.peakDemandMw = sizing.get(n.id).baselinePeakMw;
  const remaining = budget - reserved.reduce((s, n) => s + n.peakDemandMw, 0);
  const variable = own.filter(n => !reserved.includes(n));
  const weight = n => sizing.get(n.id)?.demandWeight ?? (n.id === 'wan_po_road' ? 2.5 : 1);
  for (const [n, peak] of allocate(remaining, variable, weight)) n.peakDemandMw = peak;
  for (const n of own) {
    const actualCapacity = sizing.get(n.id)?.capacityMva;
    n.capacityMw = actualCapacity ?? (n.planned ? 120 : Math.max(60, Math.ceil(n.peakDemandMw / (0.55 + 0.3 * hash01(n.id)) / 30) * 30));
    n.demandProfile ??= district.profile;
    if (n.peakDemandMw > n.capacityMw * 0.85) throw new Error(`Demand exceeds documented capacity: ${n.id}`);
  }
}

// Fill remaining network gaps explicitly as synthetic connections. Distant island stations use
// 132kV relays rather than imaginary Lantau 400kV stations or long direct feeders across the sea.
const seen = new Set(lines.map(l => pair(l.from, l.to, l.voltageKv)));
const nearest = (n, candidates) => candidates.filter(c => c.id !== n.id)
  .map(c => ({ c, d: km(n.lngLat, c.lngLat) })).sort((a, b) => a.d - b.d || a.c.id.localeCompare(b.c.id))[0];
function add132(a, b, capacityMw, circuits = 2) {
  const k = pair(a.id, b.id, 132);
  if (seen.has(k)) return;
  seen.add(k);
  const distance = km(a.lngLat, b.lngLat) * 1.3;
  addLine(a.id, b.id, 132, capacityMw, distance * 2 / circuits, {
    source: 'synthetic', ...(a.planned || b.planned ? { planned: true } : {}),
  });
  lines.at(-1).lengthKm = round(distance, 1);
}
const connected = [];
for (const n of [...sub132].sort((a, b) => nearest(a, feeders400).d - nearest(b, feeders400).d)) {
  const up = nearest(n, feeders400);
  if (up.d <= 12) add132(up.c, n, 360);
  else {
    const relay = nearest(n, connected);
    if (!relay || relay.d > 12) throw new Error(`No plausible local feeder for ${n.id}`);
    add132(relay.c, n, 360);
  }
  connected.push(n);
  const peer = nearest(n, sub132);
  if (peer && peer.d < 6) add132(n, peer.c, 300, 1);
}

// Use the actual engine for baseline sizing, avoiding a second, subtly different power-flow solver.
// Vite is an existing development dependency; build in memory, without a server or output artifacts.
const virtual = 'virtual:grid-baseline';
const bundled = await build({
  configFile: false, logLevel: 'silent',
  plugins: [{ name: 'grid-baseline', resolveId: id => id === virtual ? virtual : undefined,
    load: id => id === virtual ? `export { simulateDay } from ${JSON.stringify(new URL('../src/engine/simulation.ts', import.meta.url).pathname)};
      export { demandProfiles, dataCenterProfiles } from ${JSON.stringify(new URL('../src/data/profiles.ts', import.meta.url).pathname)};` : undefined }],
  build: { write: false, minify: false, lib: { entry: virtual, formats: ['es'] }, rolldownOptions: { input: virtual } },
});
const { simulateDay, demandProfiles, dataCenterProfiles } = await import(`data:text/javascript;base64,${Buffer.from(bundled[0].output[0].code).toString('base64')}`);
// Seed non-zero transformer ratings, then keep the existing 240 MVA / 1.3x sizing rule on actual throughput.
for (const n of nodes) if (n.kind === 'substation' && n.voltageKv === 400) n.capacityMw = 480;
const grid = { nodes, lines, demandProfiles, dataCenterProfiles };
const scenario = { dayType: 'summer_peak', demandScale: 1, dataCenters: [], outages: [] };
const baseline = simulateDay(grid, scenario);
for (const n of nodes.filter(n => n.kind === 'substation' && n.voltageKv === 400)) {
  const peak = Math.max(...baseline.steps.map(s => s.nodes[n.id].loadMw));
  n.capacityMw = Math.max(480, Math.ceil(peak * 1.3 / 240) * 240);
}
// Cable circuit counts/ratings are unpublished. Size the estimated aggregate corridors in 60 MW
// increments with baseline operating margin; do not alter impedances or the documented nameplate rating.
for (const line of lines) {
  const peak = Math.max(...baseline.steps.map(s => Math.abs(s.lines[line.id].flowMw)));
  line.capacityMw = Math.max(line.capacityMw, Math.ceil(peak / 0.78 / 60) * 60);
}
const checked = simulateDay(grid, scenario);
const overloaded = checked.violations.filter(v => v.severity === 'overload');
if (overloaded.length || checked.violations.length > 10 || checked.steps.some(s => s.unservedMw > 1e-6)) {
  throw new Error(`Baseline quality gate: ${JSON.stringify(checked.violations)}`);
}
for (const n of nodes) if (n.source === 'manual' && !inClpArea(n.lngLat)) throw new Error(`Manual node outside CLP: ${n.id}`);

// ---------- write ----------
const header = `// GENERATED by scripts/build-grid.mjs. Do not edit by hand.
// Locations/routes: OpenStreetMap (ODbL) and scripts/data/clp-assets.json. Confidence stays in that manifest.
// Missing topology, demand, and ratings are estimates except Ho To West's documented total nameplate.
import type { GridLine, GridNode } from '../types/grid';
`;
const body = `
export const generatedNodes: GridNode[] = ${JSON.stringify(nodes).replace(/},{/g, '},\n  {')};

export const generatedLines: GridLine[] = ${JSON.stringify(lines).replace(/},{/g, '},\n  {')};

export const researchedNodeIds: Record<string, string> = ${JSON.stringify(assetNodeIds)};
export const researchedLineIds: Record<string, string> = ${JSON.stringify(assetLineIds)};
`;
writeFileSync(new URL('../src/data/hk-grid.generated.ts', import.meta.url), header + body);
console.log(JSON.stringify({ nodes: nodes.length, lines: lines.length, peakDemandMw: round(nodes.reduce((s, n) => s + (n.peakDemandMw ?? 0), 0), 1),
  baselineWarnings: checked.violations.length, idChanges, assetNodeIds, assetLineIds }, null, 2));
