# T-03 Real grid dataset  (claude, branch claude/grid-data)

Status: done

## What changed
- `scripts/fetch-osm.mjs`: Overpass fetch of HK power features. It trims the result to `scripts/osm-hk-power.json` (339 KB, ODbL).
- `scripts/build-grid.mjs`: builds `src/data/hk-grid.generated.ts`.
- `src/data/grid.ts`: now uses the generated nodes and lines.
- `src/data/grid.test.ts`: structural checks (unique ids, connectivity, ratings, supply over peak, demo node ids).

## The model
- **71 nodes:**
  - 12 at 400kV: Castle Peak, Black Point, 9 OSM 400kV substations, and the Daya Bay link.
  - Penny's Bay (300 MW).
  - 58 district substations at 132kV: 55 on real OSM CLP substation sites with an assumed 132kV role, plus 3 Northern Metropolis nodes (`lok_ma_chau_loop`, `san_tin`, `sandy_ridge`; the last two planned).
- **113 lines:**
  - 11 real 400kV routes traced through OSM line geometry, with `path` for drawing.
  - 4 manual 400kV links: urban cables missing from OSM, and Daya Bay to Tai Po.
  - 98 synthetic 132kV cables: a double-circuit feeder from each district substation to the nearest 400kV node (Lantau to Castle Peak), plus a single-circuit link to the nearest neighbour within 6 km.
- **Demand:** the 2021 local peak of 7,477 MW, allocated by 2021 census population × an intensity weight per district (estimate), then split across sites. Wan Po Road (TKO data centres) and the airport are weighted up.
- **Ratings (estimates):**
  - 132kV substation firm capacity is sized so baseline peak loading is 55 to 85% (deterministic per site).
  - 400kV substations: 240 MW units totalling 1.3× the load they feed.
  - 400kV routes 4,000 MW; 132kV feeders 360 MW; ring links 300 MW.
- **Baseline sanity check** (my own DC flow, not the engine): no line above 100% at any checked step, and a few 132kV elements at 80 to 85% at the afternoon peak.

## How to run / test
- `node scripts/build-grid.mjs` (and optionally `node scripts/fetch-osm.mjs` first)
- `npm test`

## Interface
- `hkGrid` shape is unchanged. Node ids `san_tin`, `sandy_ridge`, `castle_peak` and `daya_bay` are kept for briefs and tests. The ids of the placeholder grid's other nodes changed: no longer `tuen_mun` style placeholders. `tuen_mun` still exists, `fanling` does not.

## Known issues / risks
- 132kV topology and all ratings are synthetic. The UI must say so (`source: 'synthetic'`).
- Plant capacities come from OSM tags and are dated.
- Penny's Bay is fed only into Tung Chung.
