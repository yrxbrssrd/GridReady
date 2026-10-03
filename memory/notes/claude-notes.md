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
