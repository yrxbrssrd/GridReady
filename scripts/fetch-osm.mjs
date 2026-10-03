// Refreshes scripts/osm-hk-power.json and scripts/osm-hk-substations.json from the Overpass API (OpenStreetMap, ODbL).
// Overpass returns 406 without a User-Agent header.
import { writeFileSync } from 'node:fs';

const query = `[out:json][timeout:120][bbox:22.15,113.82,22.57,114.45];
(
  nwr["power"~"^(substation|plant)$"];
  way["power"~"^(line|cable)$"]["voltage"~"400000|132000"];
);
out geom;`;

const res = await fetch('https://overpass-api.de/api/interpreter', {
  method: 'POST',
  headers: { 'User-Agent': 'hackathon-grid-feasibility/0.1', 'Content-Type': 'application/x-www-form-urlencoded' },
  body: new URLSearchParams({ data: query }),
});
if (!res.ok) throw new Error(`Overpass ${res.status}`);
const { elements } = await res.json();
// Keep only what build-grid.mjs reads: named substations and plants, and transmission lines.
const kept = elements
  .filter((e) => e.tags?.power === 'line' || e.tags?.power === 'cable' || e.tags?.name || e.tags?.['name:en'])
  .map(({ type, id, tags, lat, lon, bounds, geometry }) => ({ type, id, tags, lat, lon, bounds, geometry: tags.power === 'line' || tags.power === 'cable' ? geometry : undefined }));
writeFileSync(new URL('./osm-hk-power.json', import.meta.url), JSON.stringify({ elements: kept }));
console.log(`kept ${kept.length} of ${elements.length} elements`);

// All substations (centres and tags only) for the district layer, scripts/build-district.mjs.
const subsRes = await fetch('https://overpass-api.de/api/interpreter', {
  method: 'POST',
  headers: { 'User-Agent': 'hackathon-grid-feasibility/0.1', 'Content-Type': 'application/x-www-form-urlencoded' },
  body: new URLSearchParams({ data: '[out:json][timeout:120][bbox:22.15,113.82,22.57,114.45];nwr["power"="substation"];out center tags;' }),
});
if (!subsRes.ok) throw new Error(`Overpass ${subsRes.status}`);
const subs = (await subsRes.json()).elements.map((e) => ({
  id: e.id,
  lon: Number((e.center?.lon ?? e.lon).toFixed(5)),
  lat: Number((e.center?.lat ?? e.lat).toFixed(5)),
  tags: Object.fromEntries(Object.entries(e.tags).filter(([k]) => ['name', 'name:en', 'operator', 'substation', 'voltage', 'power'].includes(k))),
}));
writeFileSync(new URL('./osm-hk-substations.json', import.meta.url), JSON.stringify({ elements: subs }));
console.log(`substations ${subs.length}`);
