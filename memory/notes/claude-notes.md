# Notes: claude

Append-only. Only claude writes this file. Newest last. Date each entry.

### 2026-10-03
- To regenerate the grid, run `node scripts/build-grid.mjs`. Always rerun the data tests afterwards. A ring of 132kV links between district substations attracts through-flow, so ring links are single-circuit (higher reactance) to keep baseline flows realistic.
- OSM 400kV ways split at random points. Topology comes from a BFS over shared line vertices between substation footprints (bounds + 400 m), not from way endpoints.
## 2026-10-03 (T-04 UI components)
- UI components live in `src/ui/`, styles in one plain `src/ui/ui.css` with `gr-` class prefix, imported by `src/ui/index.ts`. Import components from `src/ui` only, so the CSS comes along.
- Before/after chart animates by setting the SVG path both as the `d` attribute and as CSS `d: path("...")` with `transition: d`. Works in Chromium and Firefox, not Safari. Both paths must have the same number of commands (always 48 `L` points).
- Utilization colour stops (UI copy, map has its own until unified): 0 #2ecc71, 0.6 #a3d977, 0.8 #f5a623, 1.0 #ff4d4f, 1.2 #c21f3a. Source: T-04 brief, not CLP.
- The stub engine returns 0 for every line flow, so `src/ui/fixtures.ts` crafts line utilizations by hand for the preview. Delete that crafting once T-01 lands if real data looks good.
- The Browser pane is shared with other agents' previews. Open your own tab (`tabs_create`) and pass `tabId`; `navigate` without it can hijack another agent's tab. Ref-based clicks failed under viewport emulation; clicking via `javascript_tool` worked. To inspect detail, scale `.pv-root` with a CSS transform instead of cropping.
## 2026-10-03 (T-02 map)

- MapLibre 6 + Vite: the worker is located via `import.meta.url` and 404s under Vite. Fixed in `src/map/maplibreWorker.ts` (dev: raw `/node_modules/.../maplibre-gl-worker.mjs`, build: `?worker&url`). Any new map must import it first.
- MapLibre 6: creating a map right after `map.remove()` (React StrictMode double mount) left CARTO vector tiles stuck "loading" in dev. GridMap defers creation by one `setTimeout(0)`.
- CARTO basemaps were slow from this machine on 2026-10-03 (style JSON sometimes >4 s, glyph PBFs 1-5 s). GridMap fetches the style itself and upgrades from the offline outline when it arrives.
- The browser preview pane is shared between parallel agents (another agent navigated my tab). For screenshots, drive a separate headless Chrome over CDP instead.
- HK district boundaries (official, WGS84 GeoJSON): https://www.had.gov.hk/psi/hong-kong-administrative-boundaries/hksar_18_district_boundary.json (via data.gov.hk CKAN `hk-had-json1-hong-kong-administrative-boundaries`). Boundaries include sea areas.
- HK coastline: Overpass `way["natural"="coastline"](22.13,113.80,22.58,114.45)` returns 1730 ways that merge into 980 closed islands plus 1 open mainland chain. overpass-api.de returned 406 to curl; overpass.kumi.systems worked.

## 2026-10-03 (T-13 map polish)
- Never set `position` on a MapLibre marker element's own class. `.maplibregl-marker` relies on `position: absolute; top: 0; left: 0`; a later rule with `position: relative` puts markers in normal flow and offsets marker N by the heights of markers 0..N-1 (looked like connector "drift").
- Fast first paint pattern: create the map with a bundled offline style containing empty anchor layers, add the app's layers once, then add remote basemap sources/layers *under* them with prefixed ids and fade the old basemap out (`*-opacity-transition` + opacity 0, then remove). No `setStyle` after start, so feature-state survives basemap switches.
- MapLibre feature-state cost is in `updatePaintArrays`: every paint property that reads `feature-state` is re-evaluated per feature per tile on each change. Keep sizes of overlay layers (halo, select, blink) independent of feature-state, push only changed values, and snap instead of tweening while the timeline plays.
- Headless perf: SwiftShader frame times are meaningless (8 fps idle). Use `--use-angle=metal --enable-gpu --ignore-gpu-blocklist` with headless Chrome on the Mac (real Apple GPU) plus `Emulation.setCPUThrottlingRate` 4 to get discriminating numbers.
- CARTO glyph server has no IBM Plex; Open Sans Semibold / Noto Sans Regular are served and work as a comma stack.
- `heatmap` layers can't use feature-state, so heat weights live in GeoJSON properties; rebuild that geometry only when capacity inputs change, not per step.
