# Notes: claude

Append-only. Only claude writes this file. Newest last. Date each entry.

## 2026-10-03 (T-02 map)

- MapLibre 6 + Vite: the worker is located via `import.meta.url` and 404s under Vite. Fixed in `src/map/maplibreWorker.ts` (dev: raw `/node_modules/.../maplibre-gl-worker.mjs`, build: `?worker&url`). Any new map must import it first.
- MapLibre 6: creating a map right after `map.remove()` (React StrictMode double mount) left CARTO vector tiles stuck "loading" in dev. GridMap defers creation by one `setTimeout(0)`.
- CARTO basemaps were slow from this machine on 2026-10-03 (style JSON sometimes >4 s, glyph PBFs 1-5 s). GridMap fetches the style itself and upgrades from the offline outline when it arrives.
- The browser preview pane is shared between parallel agents (another agent navigated my tab). For screenshots, drive a separate headless Chrome over CDP instead.
- HK district boundaries (official, WGS84 GeoJSON): https://www.had.gov.hk/psi/hong-kong-administrative-boundaries/hksar_18_district_boundary.json (via data.gov.hk CKAN `hk-had-json1-hong-kong-administrative-boundaries`). Boundaries include sea areas.
- HK coastline: Overpass `way["natural"="coastline"](22.13,113.80,22.58,114.45)` returns 1730 ways that merge into 980 closed islands plus 1 open mainland chain. overpass-api.de returned 406 to curl; overpass.kumi.systems worked.
