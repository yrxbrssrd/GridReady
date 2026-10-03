# T-04 Feasibility panel, recommendations, before/after chart  (claude, branch claude/feasibility-ui)

Status: partial (components and preview done; wiring into `src/app` is left for whoever integrates T-02 and T-04, see Questions)

## What changed
- `src/ui/colors.ts`: `UTIL_STOPS`, `utilColor(u)`, `SEVERITY_COLORS`, `SERIES_COLORS`. Stops: 0 `#2ecc71`, 0.6 `#a3d977`, 0.8 `#f5a623`, 1.0 `#ff4d4f`, 1.2 `#c21f3a`. The map keeps its own copy for now; unify later.
- `src/ui/format.ts` (+ `format.test.ts`): `stepToTime`, `fmtWindow`, `fmtMw`, `fmtPct`, `fmtHkdM`, `fmtMonths`, `elementName`.
- Components, all presentational, typed props, no global state:
  `FeasibilityPanel.tsx`, `UtilizationChart.tsx` (also `MiniDemandChart`), `Timeline.tsx`, `Legend.tsx`, `Caption.tsx`, `ElementCard.tsx`, `TopBar.tsx` (also `ScenarioControls`), `icons.tsx`, `useElementSize.ts`.
- `src/ui/ui.css`: all component styles, classes prefixed `gr-`. Imported once by `src/ui/index.ts`.
- `src/ui/global.css`: added tokens (`--glass`, `--hairline`, `--surface`, `--radius`, `--shadow`, `--ease`...) and font smoothing. Existing tokens unchanged.
- `src/ui/index.ts`: barrel. Import components from `../ui`.
- Preview: `preview/ui.html`, `src/ui/preview.tsx`, `src/ui/fixtures.ts` (hand-built report with 3 violations, 4 recommendations, 2 alternatives; crafted before/after days on top of stub `simulateDay`, since the stub returns 0 for lines).

No files outside `src/ui/**` and `preview/ui.html` were touched. No new dependencies.

## How to run / test
```bash
npx tsc -b
npx vitest run
npx vite build
npx vite --port 5175   # open http://localhost:5175/preview/ui.html
```
The preview has a "Preview controls" box: panel state (report / loading / empty), chart before vs before+after, chart card on/off, caption on/off. "Apply fixes" in the panel also switches to before+after. Space plays, arrow keys step.

## Interface

All exported from `src/ui/index.ts`. Optional `className` on most components is omitted below.

```ts
FeasibilityPanel {
  grid: GridModel; dataCenter: DataCenter; report: FeasibilityReport | null; loading?: boolean;
  fixesApplied: boolean; onApplyFixes(): void; onResetFixes(): void;
  onSelectElement(id: string): void; onUseAlternative(nodeId: string): void;
  onChangeDataCenter(patch: Partial<Pick<DataCenter, 'capacityMw' | 'profile' | 'name'>>): void;
  onRemove(): void;
}
// 380 px wide, max-height 100%, scrolls. The parent positions it (e.g. absolute, top/right/bottom).
// MW slider 10..1000 step 10 fires onChangeDataCenter on every tick; the number input commits on blur/Enter.
// Exports MW_MIN, MW_MAX.

UtilizationChart {
  grid; before: SimulationResult; after?: SimulationResult | null; elementIds: string[] (max 5);
  currentStep?: number; height?: number /* total incl. legend, default 280 */; onStepClick?(step): void;
}
// Width follows its container (ResizeObserver). When `after` appears, solid lines morph from before to
// after (CSS transition on `d`, Chromium/Firefox) and dashed "before" ghosts fade in.

MiniDemandChart { steps?: StepResult[]; demand?: number[]; currentStep?; height?; color? }

Timeline {
  step: number; playing: boolean; onStepChange(step): void; onTogglePlay(): void;
  demand?: number[]; violationsByStep?: number[]; dayLabel?: string; keyboard?: boolean /* default true */;
}
// Window keydown: Space toggles play, ←/→ step. Ignored while focus is in an input/select/textarea.

Legend {}
Caption { text: string; bottom?: number /* px, default 120 */ }   // absolute, needs a positioned parent
ElementCard { grid; id: string; step: StepResult | null; peak?: number; onClose(): void }
TopBar { title: string; subtitle?: string; right?: ReactNode }
ScenarioControls { dayType: DayType; demandScale: number; onChange(patch: Partial<{dayType; demandScale}>): void }
// Also exports DAY_TYPE_LABELS, DEMAND_SCALE_MIN (0.8), DEMAND_SCALE_MAX (1.5).
```

Suggested app wiring for the demo: `violationsByStep[i]` = count of elements with utilization > 1 at step i; chart `elementIds` = `report.violations.map(v => v.elementId)`; `after` = `simulateDay(applyRecommendations(grid, report.recommendations), scenario)`.

## Known issues / risks
- The `d` path morph does not animate in Safari (lines jump to the new shape). The video should be recorded in Chrome.
- Panel `verdictNote` text for `infeasible` assumes the engine means "upgrades here can't fix it". Adjust once T-01 defines it.
- Total cost sums all recommendations and "Ready in" is the max lead time (assumes they are built in parallel).
- Preview only: editing `preview.tsx` under HMR logs a harmless "createRoot called twice" error. Reload the page.
- Legend symbols (square plant, diamond import, ring 400kV, dot 132kV) are my guess at the map's styling; align with T-02.
- Long T-03 node names ("San Tin (Northern Metropolis)") make line names long; violation names wrap to two lines, chart legend wraps.

## Questions for orchestrator
- T-04 in TASKS.md allows `src/app/**`, but this brief limited me to `src/ui/**`. Who wires the panel, chart and timeline into `App.tsx` and implements `DemoController.showChart` / `caption`?
- Proposed contract addition (not required): `Recommendation.description?: string` for a second line on cards, and a numeric `FeasibilityReport.requestedMw` so the panel doesn't need the `DataCenter` to draw the hosting bar.
- Unify `colors.ts` with the map agent's copy (one file, e.g. `src/ui/colors.ts`, imported by `src/map`).
