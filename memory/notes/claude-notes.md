# Notes: claude

Append-only. Only claude writes this file. Newest last. Date each entry.

### 2026-10-03
- To regenerate the grid, run `node scripts/build-grid.mjs`. Always rerun the data tests afterwards. A ring of 132kV links between district substations attracts through-flow, so ring links are single-circuit (higher reactance) to keep baseline flows realistic.
- OSM 400kV ways split at random points. Topology comes from a BFS over shared line vertices between substation footprints (bounds + 400 m), not from way endpoints.
