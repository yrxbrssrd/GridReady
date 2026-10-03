# Domain: HK grid and CLP

Every figure has its source. **[V]** = verified on a primary or reputable page. **[S]** = search snippet only. **[E]** = engineering estimate, not CLP data.

## CLP business model

- [V] Scheme of Control: CLP earns a permitted 8% return on average net fixed assets until 2033, plus small incentives or penalties for efficiency, service, reliability and renewables. [EEB SCA](https://www.eeb.gov.hk/sites/default/files/en/node66/new_CLP_SCA_eng.pdf)
- Implication: new load and new network assets are good for CLP. "Saves CLP capex" is **not** a selling point.
- [S] 2024 to 2028 Development Plan capex is about HK$52.9bn. [LegCo paper](https://www.legco.gov.hk/yr2023/english/panels/ea/papers/ea20231128cb1-1046-2-e.pdf)
- CLP supplies Kowloon, the New Territories and Lantau. **HK Island is HK Electric, not CLP.**

## Data-centre demand

- [V] Sandy Ridge data facility cluster (Northern Metropolis): ground broken March 2026, HK$23.8bn, operational 2029, projected 36× HK computing power by 2032. [DCD](https://www.datacenterdynamics.com/en/news/construction-begins-for-data-center-in-new-hong-kong-tech-hub/), [The Standard](https://www.thestandard.com.hk/news/article/327934/Major-data-center-project-in-Northern-Metropolis-to-multiply-Hong-Kongs-computing-power)
- [S] 400+ MW of new HK data-centre capacity was expected by end 2026; Tseung Kwan O has the largest concentration. [Business Wire](https://www.businesswire.com/news/home/20250711598721/en)
- [S] The HK data-centre market is about 850 MW and faces acute power constraints (July 2026). [Datacentres.com](https://www.datacentres.com/news/hong-kong-data-centre-market-850-mw-capacity-faces-acute-power-constraints-and-2-slot2-2026-07-21)

## Network facts

- [V] 400kV system: 503 km of double-circuit overhead line plus 52 km of cable, 11 EHV substations. [Wikipedia](https://en.wikipedia.org/wiki/Electricity_sector_in_Hong_Kong), [gov.hk factsheet](https://www.gov.hk/en/about/abouthk/factsheets/docs/power_gas_supplies.pdf)
- [V] Plants: Castle Peak 4,108 MW (coal), Black Point 2,500 MW (gas), Penny's Bay 300 MW (oil). The figures are dated: units are retiring and new gas turbines are coming. Same sources.
- [V] CLP takes 70% of Daya Bay nuclear (2 × 944 MW). The 400kV grid links to China Southern Grid's 500kV system. Same sources.
- [V] Local maximum demand 7,477 MW (2021). Same sources.
- [S] Three new Northern Metropolis substations have been commissioned: Lok Ma Chau Loop / I&T Park, Kwu Tung North, Ma Sik Road. At least 10 are planned. [TVB](https://news.tvb.com/tc/1150759-CLPbuildssubstationstofuelNorthernMetropoliswithundergroundcablestopreventpowerc)

## OpenStreetMap coverage (live Overpass query, 2026-10-03)

- 9 named CLP 400kV substations: Lai Chi Kok, Shatin, Yuen Long, Lei Muk Shue, Tseung Kwan O, Tai Po, Yau Ma Tei, Tai Wan, Tsz Wan Shan.
- About 47 ways of 400kV line. 132kV is almost unmapped: about 12 overhead ways and 4 cable ways.
- Overpass needs a `User-Agent` header (otherwise it returns 406). The query:

```
[out:json][timeout:90];
area["ISO3166-1"="HK"][admin_level=2]->.hk;
(
  nwr["power"~"^(substation|plant)$"](area.hk);
  way["power"~"^(line|cable)$"]["voltage"~"400000|132000"](area.hk);
);
out geom;
```

## Ratings used in the model [E]

- 400kV overhead circuit: about 2,000 MVA.
- 132kV cable circuit: about 200 MVA.
- 400/132kV transformer: 240 MVA units, 3 to 4 per substation.
- 132/11kV substation: about 120 MW firm.
- Costs and lead times: constants in `src/engine/costs.ts` (indicative, set in the T-01 brief).

## Demand allocation [E]

- CLP publishes no district-level demand. Allocate about 7.5 GW of peak by district population, weighted by commercial floor area.
- Sector split [S]: residential 28%, commercial 39%, infrastructure and public 29%.

## The model in `src/data/` (T-03, 2026-10-03)

- **Built by:** `scripts/build-grid.mjs` from `scripts/osm-hk-power.json`. Full details are in `docs/handoff/claude-T-03.md`.
- **Real (`source: 'osm'`):** 11 routes traced from OSM 400kV line geometry, connecting Castle Peak, Black Point and 8 OSM 400kV substations, plus the locations of the 55 district substation sites.
- **Manual:** 400kV cables to Yau Ma Tei and Tai Wan, which are missing from OSM; the Daya Bay link to Tai Po (1,300 MW import); the Northern Metropolis nodes `lok_ma_chau_loop`, `san_tin` (planned) and `sandy_ridge` (planned).
- [E] **Synthetic:**
  - the 132kV role of each district site
  - every 132kV cable
  - every rating
  - demand: 7,477 MW allocated by 2021 census population × an intensity weight
- **Baseline at peak:** a few 132kV elements at 80 to 85%, none above 100%. A large data centre in the Northern Metropolis overloads `sandy_ridge` / `san_tin`, which is the demo story.

## Context grids (not simulated)

- `src/map/context.json`, built by `scripts/build-context.mjs` from OSM:
  - Shenzhen (China Southern Grid) 110 to 500kV: 1,495 line segments and 252 substations.
  - HK Electric: Hong Kong Island and Lamma substations (89) and a few mapped lines. The island network is mostly underground and isn't public.
  - The 400kV ties from CLP into Shenzhen.
- Drawn in grey under the CLP grid, and loaded after first paint.
- Never part of the simulation. HK Island is HK Electric's area, not CLP's.
