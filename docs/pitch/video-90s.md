# Grid Feasibility: 90-second video

Recording script, not a claim that all UI shots are integrated yet. Duration and format follow [the brief](../briefs/T-06-pitch-script.md). The campus size is an illustrative scenario from [the product demo](../../memory/product.md), not a real connection request.

| Time range | What is on screen | Narration (spoken) | Burned-in caption |
|---|---|---|---|
| 0-5 s | Cold open on the dark Hong Kong grid. A tight preview of San Tin changes from green to red as the campus appears. No logo. | An AI campus needs land. But can it get power? | Land secured. Can the grid supply it? |
| 5-15 s | Hold the red connection point and the proposed campus card. Label its size as an illustrative scenario. | Take this proposed three hundred megawatt campus. Before committing to a site, a developer needs to understand the connection constraints. | 300 MW campus: test before committing. |
| 15-27 s | Reset to the baseline map. Show plants and substations, then play a summer day. Keep the timeline legible. | Start with the grid. Play a summer day and watch demand change across the network. This is the baseline before any new AI campus load. | First, simulate a summer day. |
| 27-40 s | Fly to San Tin in the Northern Metropolis. Place the campus live and reveal its snapped connection. | Now place the campus at San Tin. The model adds its load and recalculates power flows. | Add the campus. Recalculate the flows. |
| 40-52 s | Scrub to the measured worst step. Open the panel with actual hosting capacity, failing elements and time windows. | Red marks overloaded equipment. The panel shows available capacity, the affected equipment, and when constraints appear. | See capacity, constraints, and peak hours. |
| 52-62 s | Hold readable recommendation cards with indicative HK$ costs and months. Highlight physical upgrades as the combined fix set. | Compare indicative upgrades, costs and lead times. Operators can also consider phasing the connection. These figures are estimates. | Compare upgrades, costs, and lead times. |
| 62-70 s | Apply the verified physical fix set. Show the re-simulation and before/after utilization chart. | Apply the network fixes. Recalculate. Check the before and after. | Apply fixes. Check the result. |
| 70-80 s | Keep the chart visible, then overlay developer and CLP value statements. | Developers get clearer options. CLP can prioritise viable connections and the network investment needed to serve them. | Clearer options. Better targeted network investment. |
| 80-90 s | Hold the chart beside a simple labelled flow: physics model → checked recommendations → engineer review. Show the pilot ask. | Physics checks the recommendations. AI assistance is our next step. Engineers keep approval. Let's pilot Northern Metropolis requests. | Physics today. AI next. Engineers approve. |

## Recording notes

- Narration: 150 words. Pronunciation is written out for the campus size. Allow pauses while the map and chart move.
- Every caption is at most eight words. Keep captions in a consistent high-contrast position, separate from the panel. Never rely on red/green alone: show the element name and an overload label.
- Keep the persistent label **“Illustrative model. Ratings and costs estimated.”** visible. It is six words. Source: [domain-grid.md](../../memory/domain-grid.md), ratings, costs and model provenance sections.
- The hook can be a short preview of the same recorded placement. Start the live walkthrough from a reset baseline. Do not make the preview look like a second distinct result.
- Read hosting capacity, time windows and upgrade totals from the integrated build. Do not insert fabricated “X MW” results or promise a specific failure window. Source of workflow: [product.md](../../memory/product.md).
- Only record the green-after shot if re-simulation confirms that the applied physical fix set clears overloads without unserved demand. If it does not, show the actual remaining constraint and re-record the narration; never repaint or hide a failure.
- Relocation, phasing and storage are alternative decisions, not extra grid upgrades to apply together. Coordinate `DemoController.applyFixes` with the UI owner before recording.
- The working prototype uses deterministic DC power flow and rule-based recommendation search. Do not label it as trained AI. The last caption deliberately marks AI assistance as future work. Source: [decision D-05](../../memory/decisions.md) and [the engine brief](../briefs/T-01-grid-engine.md).
