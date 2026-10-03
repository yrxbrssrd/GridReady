// Builds src/map/context.json: neighbouring grids drawn as grey context, never simulated.
// - Shenzhen (China Southern Grid) 110-500kV lines and substations north of the Shenzhen River.
// - HK Electric (Hong Kong Island, Lamma) 275kV network and Lamma Power Station.
// - Cross-border 400kV ties from the CLP grid into Shenzhen.
//
//   node scripts/build-context.mjs              # fetches from Overpass
//   OSM_CONTEXT=/path/to.json node scripts/build-context.mjs   # uses a saved Overpass response
//
// Source: OpenStreetMap contributors (ODbL).

import { readFileSync, writeFileSync } from 'node:fs';

// HK Island's network is almost all underground, so its substations (often untagged voltage) come from a
// second query over the island; lines there are not public and are not drawn.
const hkeQuery = `[out:json][timeout:140][bbox:22.18,114.08,22.30,114.27];
(
  nwr["power"="substation"];
  nwr["power"="plant"]["plant:output:electricity"];
  way["power"~"^(line|cable)$"];
);
out geom;`;

const query = `[out:json][timeout:270][bbox:22.15,113.70,22.85,114.65];
(
  way["power"~"^(line|cable)$"]["voltage"~"110000|220000|275000|400000|500000"];
  nwr["power"="substation"]["voltage"~"110000|220000|275000|400000|500000"];
  nwr["power"="plant"]["plant:output:electricity"];
);
out geom;`;

async function overpass(q) {
  const res = await fetch('https://overpass-api.de/api/interpreter', {
    method: 'POST',
    headers: { 'User-Agent': 'hackathon-grid-feasibility/0.1', 'Content-Type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({ data: q }),
  });
  if (!res.ok) throw new Error(`Overpass ${res.status}`);
  return (await res.json()).elements;
}

async function load() {
  const file = (env) => JSON.parse(readFileSync(env, 'utf8')).elements;
  const main = process.env.OSM_CONTEXT ? file(process.env.OSM_CONTEXT) : await overpass(query);
  const hke = process.env.OSM_CONTEXT_HKE ? file(process.env.OSM_CONTEXT_HKE) : await overpass(hkeQuery);
  const seen = new Set(main.map((e) => `${e.type}/${e.id}`));
  return [...main, ...hke.filter((e) => !seen.has(`${e.type}/${e.id}`))];
}

// Shenzhen River border, west to east (same polyline as build-district.mjs).
const border = [[113.85, 22.5], [114.0, 22.505], [114.06, 22.515], [114.09, 22.522], [114.11, 22.537], [114.15, 22.55], [114.2, 22.555], [114.26, 22.56], [114.5, 22.56]];
const borderLat = (lon) => {
  if (lon <= border[0][0]) return border[0][1];
  for (let i = 1; i < border.length; i++) {
    const [x0, y0] = border[i - 1];
    const [x1, y1] = border[i];
    if (lon <= x1) return y0 + ((y1 - y0) * (lon - x0)) / (x1 - x0);
  }
  return border.at(-1)[1];
};
// Deep Bay and Shenzhen Bay sit west of the land border, so use a slightly lower line there.
const inShenzhen = ([lon, lat]) => lat > borderLat(lon) + 0.002 || (lon < 113.97 && lat > 22.48);
const inHkElectric = ([lon, lat]) => (lon > 114.1 && lon < 114.27 && lat < 22.288) || (lon > 114.08 && lon < 114.17 && lat < 22.25);

const kvOf = (tags) => Math.max(...String(tags.voltage ?? '0').split(';').map((v) => Number(v) / 1000 || 0));
const round = (p) => [Number(p[0].toFixed(4)), Number(p[1].toFixed(4))];

/** Douglas-Peucker simplification in degrees (about 30 m), keeps the endpoints. */
function simplify(points, tol = 0.0003) {
  if (points.length < 3) return points;
  const [a, b] = [points[0], points.at(-1)];
  let maxD = 0;
  let idx = 0;
  for (let i = 1; i < points.length - 1; i++) {
    const p = points[i];
    const dx = b[0] - a[0];
    const dy = b[1] - a[1];
    const len = Math.hypot(dx, dy) || 1e-12;
    const d = Math.abs(dy * p[0] - dx * p[1] + b[0] * a[1] - b[1] * a[0]) / len;
    if (d > maxD) [maxD, idx] = [d, i];
  }
  if (maxD <= tol) return [a, b];
  return [...simplify(points.slice(0, idx + 1), tol).slice(0, -1), ...simplify(points.slice(idx), tol)];
}

const center = (e) => (e.lat !== undefined ? [e.lon, e.lat] : [(e.bounds.minlon + e.bounds.maxlon) / 2, (e.bounds.minlat + e.bounds.maxlat) / 2]);

const elements = await load();
const lines = [];
const points = [];
for (const e of elements) {
  const t = e.tags ?? {};
  const hke = /Hongkong Electric|香港電燈/.test(t.operator ?? '');
  if (t.power === 'line' || t.power === 'cable') {
    if (!e.geometry?.length) continue;
    const coords = e.geometry.map((g) => [g.lon, g.lat]);
    const sz = coords.filter(inShenzhen).length;
    const he = coords.filter(inHkElectric).length;
    const kv = kvOf(t);
    let region;
    if (hke || he > coords.length / 2) region = 'hke';
    else if (sz === coords.length) region = 'shenzhen';
    else if (sz > 0 && kv >= 400) region = 'tie'; // crosses the border: CLP to China Southern Grid
    else continue; // inside CLP's area: already in the model
    lines.push({
      type: 'Feature',
      geometry: { type: 'LineString', coordinates: simplify(coords).map(round) },
      properties: { kv, region, cable: t.power === 'cable' },
    });
  } else if (t.power === 'substation' || t.power === 'plant') {
    if (/MTR|鐵路|CLP|中華電力/.test(t.operator ?? '') || t.substation === 'traction') continue;
    const c = center(e);
    const region = hke || inHkElectric(c) ? 'hke' : inShenzhen(c) ? 'shenzhen' : null;
    if (!region) continue;
    const name = t['name:en'] ?? t.name ?? null;
    const mw = t.power === 'plant' ? parseFloat(t['plant:output:electricity']) || null : null;
    if (t.power === 'plant' && !(mw > 50)) continue; // drop rooftop solar and other small plants
    points.push({
      type: 'Feature',
      geometry: { type: 'Point', coordinates: round(c) },
      properties: { kind: t.power, kv: kvOf(t), region, name, mw },
    });
  }
}

const out = {
  attribution: '© OpenStreetMap contributors (ODbL)',
  lines: { type: 'FeatureCollection', features: lines },
  points: { type: 'FeatureCollection', features: points },
};
writeFileSync(new URL('../src/map/context.json', import.meta.url), JSON.stringify(out));
const by = (arr, k) => arr.reduce((m, f) => ((m[f.properties[k]] = (m[f.properties[k]] ?? 0) + 1), m), {});
console.log('lines', lines.length, by(lines, 'region'), 'points', points.length, by(points, 'region'));
