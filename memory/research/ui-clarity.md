# Research: making a feature-rich tool clear (2026-10-03)

The owner said the docked UI "looks like an airplane cockpit". Compiled from a research agent. The ISA pages returned 403, so the ISA-101 claims rest on search summaries.

## Applied principles

- **ISA-101 high-performance HMI:** grey while healthy, colour only for abnormal states; levels L1 overview → L2 area → L3/4 detail on demand.
- **NN/g progressive disclosure:** defer secondary options. **Empty states:** report status, teach, give a direct path to the first task.
- **Wizard / stepper (NN/g):** good for infrequent users (judges). Make it a progress indicator, not a gate.
- **Map-first tools** (Felt, UKPN/SSEN/NIE capacity maps): large map, RAG legend, click for detail.

## Ranked changes (agent's list)

1. Map-first; secondary panels collapsed until needed.
2. Empty-state card with one primary action, plus "Try example".
3. Stepper in the header: 1 Place → 2 Review → 3 Fix.
4. Verdict as one large headline sentence.
5. Grey base; colour only for abnormal (no green for healthy).
6. 3 to 5 numbers at once; the rest behind "Details".
7. Problems shown on the map plus the inspector, not in three places.
8. Timeline and day chart as one compact strip.
9. Fixes as 2 to 3 comparable rows with a "Recommended" tag.
10. AI assistant on demand (button), not always-on text.
11. Three type sizes only: 24 semibold verdict, 12 uppercase labels, 14 tabular data.
12. Header nav: Tool | Method | Data | About.

## Quotable rationale

"The interface follows control-room HMI principles from ANSI/ISA-101: the screen stays neutral grey while the grid is healthy and colour appears only when something is abnormal, so an overloaded transformer is visible before anyone reads a number. Information is layered from a Level 1 overview to Level 3/4 detail on demand, and a guided Place → Review → Fix flow lets a first-time user reach a decision in under a minute."

## Sources

- https://blog.isa.org/the-high-performance-hmi
- https://control.com/technical-articles/going-gray/
- https://www.nngroup.com/videos/progressive-disclosure/
- https://www.nngroup.com/articles/empty-state-interface-design/
- https://www.nngroup.com/articles/wizards/
- https://www.nngroup.com/articles/dashboards-preattentive/
- https://opennetzero.org/uk-power-networks/long-term-development-statement-ltds-capacity-heatmap
- https://felt.com/blog/ui-upgrades
