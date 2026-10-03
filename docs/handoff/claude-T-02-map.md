# T-02 Interactive map layer  (claude, branch claude/map-ui)

Status: done

## What changed

All new files, nothing outside `src/map/**` and `preview/map.html`.

- `src/map/GridMap.tsx`: React wrapper. Creates one `GridMapController` per mount and forwards props to it. No React state on the per-step path.
- `src/map/controller.ts`: imperative MapLibre logic. Style loading and offline fallback, feature-state updates with a 90 ms colour tween, pulse animation, data centre markers, hover tooltip, click and select, and camera API.
- `src/map/layers.ts`: static geometry builder (numeric feature ids, id maps) and all grid layer specs. Colours come from feature-state `u` (utilization), `hl` (highlight) and `sel` (selected).
- `src/map/basemap.ts`: the Dark (CARTO Dark Matter, tuned brighter), Streets (CARTO Voyager) and Satellite (Esri World Imagery) styles, the offline fallback style, and the district overlay.
- `src/map/geo.ts` + `geo.test.ts`: `haversineKm`, `nearestSubstation`, `utilizationColor`, plus the colour stops.
- `src/map/tooltip.ts`, `src/map/gridMap.css`: tooltip HTML and marker and tooltip styling.
- `src/map/maplibreWorker.ts`: sets the MapLibre worker URL (see Known issues).
- `src/map/hk-outline.json` (118 KB): HK land MultiPolygon plus a sea-mask Polygon (islands as holes).
- `src/map/hk-districts.json` (24 KB): the 18 district polygons plus a label point for each.
- `src/map/index.ts`: public re-exports.
- `preview/map.html` + `src/map/preview.tsx`: standalone dev page.

## How to run / test

```bash
npx tsc -b && npx vitest run && npx vite build
npx vite --port 5174    # then open http://localhost:5174/preview/map.html
```

Preview: click to drop a 300 MW `ai_training` campus (snapped with `nearestSubstation`), drag it, click nodes or lines to select, use Play or the scrubber, and switch Dark, Streets and Satellite. "Synthetic line flows" fakes line utilization, because the stub engine returns 0 flow.
URL params for screenshots: `?step=39&basemap=satellite&dc=113.98,22.40;114.17,22.33&select=mong_kok`.

Verified:
- In headless Chrome, driven over CDP: dark, streets, satellite, offline (all external hosts blocked), hover tooltip, click to place, select ring, drag with live re-snap of the connector, runtime basemap switching, and `flyTo` with pitch.
- The production build of the preview, with StrictMode.

## Interface

```ts
import { GridMap, type GridMapApi, type GridMapProps, type Basemap, type SelectKind,
         haversineKm, nearestSubstation, utilizationColor, UTILIZATION_COLOR_STOPS, NEUTRAL_COLOR } from './map';

interface GridMapApi { flyTo(target: CameraTarget, durationMs: number): Promise<void>; fitGrid(): void }
interface GridMapProps {
  grid: GridModel; step: StepResult | null; dataCenters: DataCenter[];
  highlightIds?: string[]; selectedId?: string | null;
  onMapClick?(lngLat: LngLat): void;
  onSelect?(id: string | null, kind: 'node' | 'line' | 'datacenter' | null): void;
  onDataCenterMove?(id: string, lngLat: LngLat): void;
  onReady?(api: GridMapApi): void;          // once, after the first style (real or fallback) has the grid drawn
  basemap?: 'dark' | 'streets' | 'satellite'; // default 'dark'
  className?: string;
}
nearestSubstation(grid, lngLat): { node: GridNode; distanceKm: number } | null  // kind === 'substation' only
utilizationColor(u): string   // green <0.6, yellow-green 0.7, amber 0.8, red >=1.0; NaN -> NEUTRAL_COLOR
```

- The parent must give GridMap a height (it fills 100% of its parent).
- Clicking empty map calls `onSelect(null, null)` and then `onMapClick`.
- A data centre's label is "{name} · {MW} MW".
- While a marker is dragged, the connector previews the nearest substation. On drop, the parent should re-snap `connectNodeId`.
- `highlightIds` gives a pulsing cyan halo. Overloads (u > 1) also pulse red on their own.
- Pass stable array references for `highlightIds` and `dataCenters` (use `useMemo`). A new array re-applies flags, which is cheap but wasteful.

## Data sources and licences (bundled files)

- `hk-outline.json`: OpenStreetMap `natural=coastline` ways in bbox 22.13,113.80,22.58,114.45, fetched via Overpass (overpass.kumi.systems) on 2026-10-03. Ways were merged into rings, Douglas-Peucker simplified (about 60 m), islets under 0.08 km² dropped, and the mainland closed along lat 22.64. © OpenStreetMap contributors, **ODbL 1.0**. Attribution is already shown by the CARTO basemaps. In offline mode, attribution is not shown on screen; credit OSM in the video or README.
- `hk-districts.json`: Home Affairs Department, "Hong Kong Administrative Boundaries", 18 district boundary JSON (https://www.had.gov.hk/psi/hong-kong-administrative-boundaries/hksar_18_district_boundary.json, listed on data.gov.hk). Fetched 2026-10-03 and simplified. Label points were computed on land. DATA.GOV.HK terms of use allow free reuse with attribution (estimate: I did not read the full terms today; please check).

## Known issues / risks

- **MapLibre 6 worker under Vite.** MapLibre finds its worker via `import.meta.url`, which breaks under Vite (it 404s in dev because of dep pre-bundling, and fails silently in build). `maplibreWorker.ts` fixes this inside `src/map`: in dev it serves the raw `/node_modules/.../maplibre-gl-worker.mjs`, and in build it uses `?worker&url`, which emits a bundled worker chunk (about 510 KB). Any other code that creates a MapLibre map must import `src/map` (or this file) first.
- **StrictMode.** Creating a map right after removing another makes CARTO vector tiles hang in dev, because MapLibre shares a worker pool. GridMap therefore creates its controller one `setTimeout(0)` after mount, so StrictMode's mount, unmount and mount creates only one map. The API is unaffected, but `onReady` fires a tick later.
- **CARTO is slow at times** (style JSON took over 4 s, and glyphs and tiles 1 to 5 s, during testing). GridMap fetches the style JSON itself. After 4 s it shows the offline outline. If the real style arrives later, it replaces the outline automatically. Expect a brief outline flash on a slow network. Pre-warm the page before recording the video.
- Satellite has no offline fallback (raster tiles fail and the background goes dark, but the grid still draws). District lines show over the sea in satellite mode, because there is no water layer to hide them under.
- Line and node colours tween over about 90 ms between steps, so at 10 steps per second they lag the data slightly. The tooltip shows the exact values.
- The bundle is 1.4 MB unminified-equivalent JS (MapLibre). Vite warns about chunk size. This is harmless for the demo.

## Questions for orchestrator

- Proposed contract addition (optional): `StepResult.nodes[id].utilization` for plants and imports. The stub sends 0. If the engine sends generation / capacity, the plant fill colour will use it automatically.
- Should the app own a basemap toggle in its UI? GridMap only takes the `basemap` prop.
- Add an "OSM / HAD" credit line to the README or the video end card for the offline data.
