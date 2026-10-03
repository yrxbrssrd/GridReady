# Design system

Set by the project owner on 2026-10-03. Every UI change follows it. The old style (glass panels, gradients, glows, big rounded cards, floating overlays) is rejected as looking "AI-generated and sloppy".

## Principles

1. **Tool, not a landing page.** The reference is an engineering application: Unity's inspector, a code editor, a SCADA/control-room console. Dense, calm, precise.
2. **Fixed regions, nothing floats.** Each screen area has one job and is always there, with empty states when it has nothing to show. Panels never pop in over the map.
3. **Flat.** No gradients, glows, blur, glass or drop shadows. Separation comes from 1px borders and background steps.
4. **Square.** Border radius is 0, except 2px on small controls (inputs, buttons, chips). No pills.
5. **Compact.** 12px base text, 24px control height, 8px grid. Information density beats whitespace.
6. **Colour means status.** The palette is neutral grey. Colour is reserved for state (ok, warn, bad) and one accent for selection and focus.
7. **Motion is functional and cheap.** 120 to 180 ms transitions on opacity and transform only. Nothing animates layout properties. Respect `prefers-reduced-motion`.

## Layout (CSS grid, full viewport)

```
┌──────────────────────── menubar 32px ────────────────────────┐
├──── left dock 264px ───┬──── viewport (map) ────┬─ inspector ─┤
│ Scenario               │                        │ 340px       │
│ Data centres (list)    │  map + 1 small toolbar │ selected    │
│ Layers                 │  (basemap, zoom/LOD)   │ object      │
│ Legend                 │                        │             │
├────────────────────────┴── bottom dock 220px ───┴─────────────┤
│ timeline strip 36px (always)                                  │
│ tabs: Day chart | Assistant | Issues                          │
└───────────────────────────────────────────────────────────────┘
```

- **Menubar:** product name, current file-like context ("Scenario: Summer peak · 2 data centres"), and global actions (Reset, Play demo).
- **Left dock (outliner):** scenario controls, the list of placed data centres (click to select), layer toggles (backbone, district sites, capacity heatmap, district boundaries), legend.
- **Viewport:** the map only, plus one compact toolbar in a corner. No other overlays.
- **Inspector:** whatever is selected (data centre feasibility, substation, line, local site). With nothing selected, it shows a short "how to use" note.
- **Bottom dock:** a timeline strip that is always visible, plus tabbed tools: day chart, assistant (3 to 4 fix bullets), issues list.
- Every dock has a 24px header bar with an uppercase 11px title, like an IDE panel.

## Tokens (`src/ui/global.css`)

| Token | Value | Use |
|---|---|---|
| `--bg` | `#0d0f12` | App background, viewport surround |
| `--panel` | `#14171b` | Dock backgrounds |
| `--panel-2` | `#1a1e23` | Headers, inputs, hover rows |
| `--line` | `#262b31` | 1px borders and dividers |
| `--line-2` | `#333941` | Control borders |
| `--text` | `#d6dbe1` | Primary text |
| `--muted` | `#8a929b` | Secondary text, labels |
| `--dim` | `#5f6770` | Tertiary text, disabled |
| `--accent` | `#4c9eff` | Selection, focus, primary button |
| `--ok` | `#3fb950` | Within rating |
| `--warn` | `#d29922` | 80 to 100% |
| `--bad` | `#f85149` | Overload |
| `--font` | `"IBM Plex Sans", system-ui, sans-serif` | UI text |
| `--mono` | `"IBM Plex Mono", ui-monospace, monospace` | All numbers, ids, times |

Utilization colour scale (map and UI share it): 0 `#3fb950`, 0.6 `#9bc53d`, 0.8 `#d29922`, 1.0 `#f85149`, 1.2 `#b62324`.

## Map style

- Flat circles with a 1px dark stroke. No halos, glows or pulsing blur. Overloads blink their stroke colour (opacity only).
- Line widths: 400kV 2.5px, 132kV 1.5px, 11kV feeders 0.75px.
- Data centres: a small square marker in `--accent`, with the label only when selected or hovered.
- The capacity heatmap is smooth (a MapLibre `heatmap` layer, or blurred interpolation), not blocky cells.
