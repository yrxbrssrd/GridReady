# T-13 Map polish  (claude, branch claude/map-polish)

Status: done. Only `src/map/**` changed (no change needed in `preview/map.html`).

## What changed

- **Style (memory/design.md):** flat circles with a 1px dark stroke, utilization scale from design.md (`geo.ts` `UTILIZATION_COLOR_STOPS`, `NEUTRAL_COLOR = #8a929b`), no glows except the one below. Labels 11px Open Sans Semibold (CARTO's glyph server has no IBM Plex), muted, 1px halo without blur. Selection is a flat `--accent` ring/band.
- **Owner feedback round 2:** light elements (u < 0.6) recede: 400kV 1.5px, 132kV 0.8px, 55% opacity. Loaded ones (u >= 0.8) grow to 3px/2px and go fully opaque, and get a soft blurred halo coloured by utilization (the only glow, `grid-line-halo`, `grid-node-halo`). All driven by feature-state `u`. Overloads (u > 1) and `highlightIds` blink: a background-coloured overlay on lines and a red/amber ring on nodes, whole-layer opacity only, 15 fps.
- **Data centres:** flat 14px `--accent` square, 1px border. The "{name} · {MW} MW" tag only shows on hover, selection or drag. Labels are plain text nodes, so "Data center 1" etc. work as is.
- **District view:** the 500 m `fill-extrusion` cells are gone. Two MapLibre `heatmap` layers of the sites: a faint red field where the request does not fit and a stronger green field on top where it does. Fades in from zoom 11. Site dots are small and dim unless loaded. Feeders are 0.5px and hidden below zoom 13 unless loaded (u >= 0.8).
- **First paint:** the map starts with a bundled offline style (HK outline plus two empty anchor layers). Grid, district and connector layers are added once and never re-added. CARTO/Esri basemaps are inserted *under* them with prefixed ids when they arrive, and the old basemap (or the outline) fades out on top over 350 ms after the new tiles have loaded. The 4 s timeout is gone. The dark style JSON is fetched at module load (`basemap.ts`). Basemap switching keeps every source, feature-state and marker.
- **Animation:** grid labels and connectors fade in on first paint (paint transitions, no JS per frame). `flyTo`/`fitGrid` use easeInOutCubic. `prefers-reduced-motion` turns off the fade, blink, crossfade and camera animation.
- **Performance:** district geometry is rebuilt only when the model, grid, capacity inputs or `requestMw` change. Per-step site and feeder utilization goes through feature-state, pushing changed values only. While the timeline plays (steps < 400 ms apart), colours snap instead of tweening. The tween pushes at most every 33 ms. Halo, selection and blink sizes don't depend on feature-state, so a step doesn't re-evaluate them.

## API changes

- `DistrictOverlay` gains an optional field. Nothing else changed in `GridMapProps` or `GridMapApi`.
  ```ts
  siteHosting?: Record<string, { availableMw: number }>; // spare MW per site, whole day
  ```
  **The app should pass it.** In `useGridApp.ts`: `district = { model, states, cells, requestMw, siteHosting: hosting }` (add `hosting` to the `useMemo` deps). Without it the map uses the best `cells` entry per site, which misses about half the sites (sites beaten by a neighbour in every cell), so the heatmap is patchier.
- `cells` is no longer drawn. It's only used as that fallback.
- Keep passing `states` per step. That is now cheap. Keep `model`, `cells` and `siteHosting` referentially stable between steps (they are already memoised), or the geometry is rebuilt.
- Removed internal exports: `FALLBACK_STYLE`, `styleFor`, `tuneBasemap`, `firstLabelLayerId`, `PULSE_LAYERS`. Nothing outside `src/map` used them.
- In dev only, `window.__gridMap` is the MapLibre map, for console and headless debugging.

## Connector drift: root cause

`gridMap.css` set `.gm-dc { position: relative }`. The marker element *is* `.gm-dc`, and that rule overrode MapLibre's `.maplibregl-marker { position: absolute; top: 0; left: 0 }` (same specificity, loaded later). So markers were laid out in normal flow inside the canvas container. Marker N was pushed down by the 30px boxes of markers 0..N-1, then translated to its point. The first marker was right, each later one was off by a constant 30·N screen pixels. That looks like drift under zoom and pitch, because the line is geographic and the offset is in pixels.

Also fixed:
- Connectors for data centres with `connectSiteId` now end at the 11kV site's `lngLat`, not the 132kV parent.
- Connectors refresh when the district model arrives.
- The drag preview mirrors `connectionFor`: a site within 3 km for loads of 30 MW or less, else the nearest substation.
- `subpixelPositioning` is on.

`links.ts` holds the builder, tested in `links.test.ts`.

## Timings

Headless Chrome, dev server, `performance.mark` at the first rendered frame with the grid. 4 runs each, warm GPU and V8 caches, HTTP cache cleared before each run.

| | before | after |
|---|---|---|
| First grid paint | 0.83 / 1.16 / 1.30 / 0.91 s | 0.57 / 0.89 / 0.76 / 0.79 s |
| When the CARTO style JSON is slow (seen earlier today) | 4.3 to 5.8 s (waited for the 4 s timeout) | unchanged, no network on the path |

The real basemap crossfades in when its first tiles load. CARTO vector tiles took about 8 to 10 s from this machine today.

Frame rate: GPU-backed headless Chrome (Metal), CPU throttled 4x, district view at z13 with 2 data centres. Ranges are over 2 runs.

| scenario | before (fps) | after (fps) |
|---|---|---|
| idle | 58 to 60 | 59 to 60 |
| pan (flyTo) | 47 to 54 | 50 to 52 |
| timeline playing | 19 to 31 | 48 to 49 |
| playing and panning | 13 to 21 | 33 to 35 |

Profile while playing: the remaining main-thread time is MapLibre `updatePaintArrays` (feature-state re-evaluation), plus React re-rendering the panels each step.

## index.html hints (orchestrator to add, I may not edit it)

```html
<link rel="preconnect" href="https://basemaps.cartocdn.com" crossorigin>
<link rel="preconnect" href="https://tiles.basemaps.cartocdn.com" crossorigin>
<link rel="preload" as="fetch" href="https://basemaps.cartocdn.com/gl/dark-matter-gl-style/style.json" crossorigin>
<link rel="dns-prefetch" href="https://server.arcgisonline.com">
```

## Known issues

- On a fresh browser profile with SwiftShader (no GPU), the first paint waits about 5 s on MapLibre shader compilation (`getProgramParameter`). Before this change the same cost was hidden inside the 4 s style wait. This is not seen with a real GPU or a warm profile.
- The app's first render (useGridApp's initial simulation and hosting) blocks the main thread for about 1 to 3 s in headless runs before the map is even created. That is app-side.
- For requests over 30 MW, nearly every 11kV site is "not enough", so the district heatmap is a faint red field. That is correct (such loads connect at 132kV), but the app may want to hide the capacity layer above `LOCAL_CONNECTION_MAX_MW`.
- Grid layers whose opacity depends on feature-state can't use paint transitions, so lines and nodes appear without a fade. Labels and connectors do fade.
- CARTO's sprite is not loaded (icon-image is stripped), so city dots are not drawn. Labels are unaffected.
- Satellite has no water layer, so district boundaries show over the sea.
- The UI legend (`src/ui`) still has its own copy of the old colour stops. It should use `UTILIZATION_COLOR_STOPS` from `src/map`.
