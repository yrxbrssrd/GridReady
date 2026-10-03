# T-14 Grid coverage (GPT, branch gpt/grid-coverage)

Status: done

## What changed

Based on `origin/dev` at `41bb188`. Added a sourced asset manifest, recovered missing routes, resolved named OSM station locations, and rebuilt both data layers. No dependencies or shared type changes.

- `scripts/data/clp-assets.json`: provenance, confidence, lifecycle, coordinate/voltage qualifications and explicit inclusion decisions for researched nodes and corridors.
- `scripts/data/osm-routes.json`: OSM way 189060310 geometry, source and ODbL attribution; the builder clips it to the Hong Kong model boundary.
- `scripts/data/geo.mjs` and declaration: one coarse CLP area mask used by both builders and the tests.
- `scripts/build-grid.mjs`: resolve terminal gaps before tracing; replace nearby legacy aggregates without merging distinct researched facilities; retain stable demonstration ids; allocate the historical peak exactly; connect remote island stations through short 132 kV hops. Use the existing engine in an in-memory Vite build to calibrate estimated ratings against actual flows.
- `scripts/build-district.mjs`: regenerate nearest-primary assignments, remove primary sites from the local layer, and apportion demand without rounding drift.
- Generated data and `src/data/grid.test.ts`: provenance, planned assets, boundary clipping, connectivity, demand conservation and baseline operating checks.

| Model measure | Before | After |
|---|---:|---:|
| Nodes | 71 | 90 |
| OSM / manual nodes | 65 / 6 | 55 / 35 |
| Lines | 113 | 151 |
| OSM / manual / synthetic lines | 11 / 4 / 98 | 10 / 21 / 120 |
| 132 kV substations | 58 | 76 |
| Local sites | 416 | 408 |
| Local site sources, OSM / synthetic | 415 / 1 | 402 / 6 |

The new baseline has exactly **7,477 MW** of allocated peak demand, **zero overloads**, **three warning elements**, no unserved demand and every substation below 85% peak utilization (source: generated model and `src/data/grid.test.ts`). Site transformer sizing retains the previous deterministic rule. Only Ho To West uses a documented transformer nameplate. The backbone retains its 240 MVA unit / 1.3× peak throughput sizing rule. Unknown line ratings are estimated aggregate corridor ratings, raised in 60 MW increments to leave at least a 22% baseline margin; impedances are not changed during calibration. This is a model calibration assumption, not evidence that the actual network is adequate.

The removed OSM route count is intentional: the old trace treated Lai Chi Kok–Yuen Long as one corridor because it missed the nearby Lei Muk Shue terminal. The sourced terminal pairing resolves it as Lei Muk Shue–Yuen Long, with the Lai Chi Kok–Lei Muk Shue connection retained. No double-counted route is added.

## How to run / test

```sh
npm ci
npm test
npm run typecheck
npm run build
node scripts/build-grid.mjs
node scripts/build-district.mjs
git diff --exit-code -- src/data/hk-grid.generated.ts src/data/district.generated.ts
```

Clean archive validation at code commit `627678f`: 13 test files / 162 tests pass; typecheck and production build pass. Both builders reproduce the committed generated files byte for byte. Tested with Node 24.19.0. The existing production bundle size warning remains.

## Interface

Existing `GridModel`, district model and scenario interfaces remain unchanged. The generated module additionally exports `researchedNodeIds` and `researchedLineIds`, mapping manifest ids to actual model ids. These support audit/tests; callers may continue using `hkGrid` normally.

`source: 'osm'` means mapped geometry, not verified engineering ratings. `source: 'manual'` means a curated model entry, not verified confidence. Confidence, URLs, nameplate provenance and estimation notes remain in the manifest because the shared `GridNode`/`GridLine` contracts do not carry them.

## Researched nodes

This table includes retained references as well as every added/replaced researched asset. Coordinate provenance in the manifest takes precedence over rough research centroids when a matching named OSM footprint exists; this does not promote confidence in voltage or rating.

| Research asset → model id | Change | Confidence / status | Sources |
|---|---|---|---|
| Lai Chi Kok 400kV → `lai_chi_kok_400` | Retained reference | approx / existing | [Research](https://es.hkfsd.gov.hk/dg/upload/page/23/self/6540742e5509b.pdf) |
| Tseung Kwan O 400kV → `tseung_kwan_o_400` | Retained reference | approx / existing | [Research](https://es.hkfsd.gov.hk/dg/upload/page/23/self/6540742e5509b.pdf) |
| Yau Ma Tei 400kV → `yau_ma_tei_400` | Retained reference | approx / existing | [Research](https://es.hkfsd.gov.hk/dg/upload/page/23/self/6540742e5509b.pdf) |
| Tsz Wan Shan 400kV → `tsz_wan_shan_400` | Retained reference | approx / existing | [Research](https://es.hkfsd.gov.hk/dg/upload/page/23/self/6540742e5509b.pdf) |
| Yuen Long 400kV → `yuen_long_400` | Retained reference | approx / existing | [Research](https://oelawhk.lib.hku.hk/items/show/3318) |
| Sha Tin 400kV → `shatin_400` | Retained reference | inferred / existing | [Research](https://www.clpgroup.com/content/dam/clp-group/channels/media/document/2020/20200401_en.pdf.coredownload.pdf) |
| Tai Po 400kV → `tai_po_400` | Retained reference | inferred / existing | [Research](https://oelawhk.lib.hku.hk/items/show/3318) |
| Castle Peak Power Station → `castle_peak` | Retained reference | approx / existing | [Research](https://www.clp.com.hk/en/about-clp/power-generation/castle-peak-power-station) |
| Black Point Power Station → `black_point` | Retained reference | approx / existing | [Research](https://www.clp.com.hk/en/about-clp/power-generation/black-point-power-station) |
| Ho To West (Lok Ma Chau Loop) → `lok_ma_chau_loop` | Updated/replaced aggregate | approx / existing | [Research](https://www.clpgroup.com/content/dam/clp-group/channels/media/document/2026/20260226_en_b.pdf.coredownload.pdf); [Nameplate](https://www.epd.gov.hk/eia/register/english/permit/ep5942021/documents/emar202208/pdf/emar202208.pdf) |
| Kwu Tung North → `kwu_tung_north` | Updated/replaced aggregate | approx / existing | [Research](https://www.clpgroup.com/content/dam/clp-group/channels/media/document/2026/20260226_en_b.pdf.coredownload.pdf); [Location](https://www.openstreetmap.org/way/1052389917) |
| Ma Sik Road → `ma_sik_road` | Added | approx / existing | [Research](https://www.clpgroup.com/content/dam/clp-group/channels/media/document/2026/20260226_en_b.pdf.coredownload.pdf); [Location](https://www.openstreetmap.org/way/1203964032) |
| Queen's Hill → `queens_hill` | Updated/replaced aggregate | approx / existing | [Research](https://www.clpgroup.com/content/dam/clp-group/channels/media/document/2019/20190917_en.pdf.coredownload.pdf); [Location](https://www.openstreetmap.org/way/778898396) |
| Fanling → `fanling` | Added | approx / existing | [Research](https://www.epd.gov.hk/eia/files/applications/en/pp_644/vep_4582/progress/action_160751/emar202407.pdf); [Location](https://www.openstreetmap.org/way/540174149) |
| Mai Po → `mai_po` | Added | approx / existing | [Research](https://www.epd.gov.hk/eia/files/applications/en/pp_644/vep_4582/progress/action_160751/emar202407.pdf); [Location](https://www.openstreetmap.org/way/1320044524) |
| Shing Kai Road → `shing_kai_road` | Added | approx / existing | [Research](https://greenbuilding.hkgbc.org.hk/projects/view/337); [Location](https://www.openstreetmap.org/way/1052182853) |
| Kai Tak Cruise Terminal → `kai_tak_cruise_terminal` | Added | inferred / existing | [Research](https://www.clpgroup.com/content/dam/clp-group/channels/media/document/2011/20111130_Eng.pdf.coredownload.pdf); [Location](https://www.openstreetmap.org/way/395104359) |
| Eastern Road → `eastern_road` | Updated/replaced aggregate | approx / existing | [Research](https://www.clpgroup.com/content/dam/clp-group/channels/media/document/2011/20111130_Eng.pdf.coredownload.pdf); [Location](https://www.openstreetmap.org/way/182180804) |
| Fu On Street → `fu_on_street` | Added | inferred / existing | [Research](https://www.clpgroup.com/content/dam/clp-group/channels/media/document/2011/20111130_Eng.pdf.coredownload.pdf); [Location](https://www.openstreetmap.org/way/444230096) |
| Chun Yat Street → `chun_yat_street` | Added | approx / existing | [Research](https://www.neccontract.com/projects/chun-yat-street-132-kv-substation-hong-kong); [Location](https://www.openstreetmap.org/way/312155612) |
| TKO 137 Bulk → `tko_137_bulk` | Added | approx / planned | [Research](https://www.epd.gov.hk/eia/files/applications/en/pp_360/eia_5866/progress/action_171829/eia_3092024/HTML/EIA/CE40_EIA_S2.htm) |
| TKO 137 Primary → `tko_137_primary` | Added | approx / planned | [Research](https://www.epd.gov.hk/eia/files/applications/en/pp_360/eia_5866/progress/action_171829/eia_3092024/HTML/EIA/CE40_EIA_S2.htm) |
| Nga Ying Chau Street → `nga_ying_chau_street` | Added | approx / existing | [Research](https://www.legco.gov.hk/yr2024/english/panels/ea/papers/ea20240527cb1-607-2-e.pdf); [Location](https://www.openstreetmap.org/way/205993957) |
| HZMB → `hzmb` | Updated/replaced aggregate | approx / existing | [Research](https://www.clpgroup.com/content/dam/clp-group/channels/media/document/2019/20190917_en.pdf.coredownload.pdf); [Location](https://www.openstreetmap.org/way/555109963) |
| West Kowloon Cultural District → `west_kowloon_cultural_district` | Updated/replaced aggregate | inferred / existing | [Research](https://www.clpgroup.com/content/dam/clp-group/channels/media/document/2023/20230209_en.pdf.coredownload.pdf); [Location](https://www.openstreetmap.org/way/549702813) |
| Tung Chung Town → `tung_chung_town` | Updated/replaced aggregate | approx / existing | [Research](https://www.epd.gov.hk/epd/english/news_events/press/press_010420b.html); [Location](https://www.openstreetmap.org/way/102411632) |
| Cheung Sha → `cheung_sha` | Added | approx / existing | [Research](https://www.epd.gov.hk/epd/english/news_events/press/press_010420b.html); [Location](https://www.openstreetmap.org/way/448892362) |
| Pui O → `pui_o` | Added | approx / existing | [Research](https://www.epd.gov.hk/eia/register/report/eiareport/eia_0652001/index.htm); [Location](https://www.openstreetmap.org/way/1422842613) |
| Sham Shui Kok → `sham_shui_kok` | Added | approx / existing | [Research](https://www.tpb.gov.hk/uploads/page/meetings/20251219/A_I-DB_11_MainPaper.pdf); [Location](https://www.openstreetmap.org/way/232502519) |
| Discovery Bay North → `discovery_bay_north` | Added | approx / existing | [Research](https://www.tpb.gov.hk/uploads/page/meetings/20251219/A_I-DB_11_MainPaper.pdf); [Location](https://www.openstreetmap.org/way/715064977) |
| Ma On Shan 'A' → `ma_on_shan_a` | Updated/replaced aggregate | approx / existing | [Research](https://www.info.gov.hk/gia/general/200705/25/P200705250137.htm); [Location](https://www.openstreetmap.org/way/258074785) |
| Pak Shek Kok → `pak_shek_kok` | Updated/replaced aggregate | approx / existing | [Research](https://www.info.gov.hk/gia/general/200705/25/P200705250137.htm); [Location](https://www.openstreetmap.org/way/268312537) |
| Ting Lai Road → `ting_lai_road` | Added | approx / existing | [Research](https://www.epd.gov.hk/eia/register/permit/latest/ep3982010.htm) |
| Sham Tseng → `sham_tseng` | Added | inferred / existing | [Research](https://www.epd.gov.hk/eia/register/study/latest/esb-002.htm); [Location](https://www.openstreetmap.org/way/300687193) |
| Sandy Ridge Data Park → `sandy_ridge` | Updated/replaced aggregate | approx / planned | [Research](https://www.clpgroup.com/content/dam/clp-group/channels/media/document/2026/20260410_en.pdf.coredownload.pdf) |
| San Tin Technopole → `san_tin` | Updated/replaced aggregate | approx / planned | [Research](https://www.legco.gov.hk/yr2023/english/panels/ea/papers/ea20231128cb1-1046-4-e.pdf) |
| Kwai Chung A → `kwai_chung_a` | Updated/replaced aggregate | inferred / existing | [Research](https://www.openstreetmap.org/way/746388524); [Location](https://www.openstreetmap.org/way/746388524) |
| Tai Po Road → `boundary_street` | Updated/replaced aggregate | inferred / existing | [Research](https://www.openstreetmap.org/way/1174487668); [Location](https://www.openstreetmap.org/way/1174487668) |
| Airport 'A' → `airport_a` | Replaced `chek_lap_kok_airport` | approx / existing | [Research](https://www.info.gov.hk/gia/general/200704/20/P200704200128.htm); [Location](https://www.openstreetmap.org/way/280188838) |
| Airport 'B' → `airport_b` | Added | inferred / existing | [Research](https://www.openstreetmap.org/way/280213833); [Location](https://www.openstreetmap.org/way/280213833) |
| Tong Fuk Switching → `tong_fuk_switching` | Added | inferred / existing | [Research](https://www.openstreetmap.org/way/779910651); [Location](https://www.openstreetmap.org/way/779910651) |
| Shenzhen tie (boundary proxy) → `shenzhen_tie` | Added | inferred / existing | [Research](https://www.openstreetmap.org/way/107441915) |
| Daya Bay nuclear link → `daya_bay` | Retained reference | inferred / existing | [Research](https://www.openstreetmap.org/way/189060310) |

## Researched links

Unmapped gaps and inferred terminal pairings remain manual; a mapped path is not proof of an exact circuit or dispatch rating. Published submarine section lengths are retained as provenance, not substituted for full terminal-to-terminal route length.

| Asset / model id | Confidence / status | Source |
|---|---|---|
| lei_muk_shue_yuen_long / `yuen_long_400--lei_muk_shue_400` | inferred / existing | [Source](https://www.openstreetmap.org/way/159829436) |
| yuen_long_shenzhen / `researched_yuen_long_shenzhen` | inferred / existing | [Source](https://www.openstreetmap.org/way/107441915) |
| daya_bay_tai_po / `researched_daya_bay_tai_po` | inferred / existing | [Source](https://www.openstreetmap.org/way/189060310) |
| lei_muk_shue_shatin_132 / `researched_lei_muk_shue_shatin_132` | inferred / existing | [Source](https://www.openstreetmap.org/way/159829434) |
| lei_muk_shue_tsz_wan_shan_132 / `researched_lei_muk_shue_tsz_wan_shan_132` | inferred / existing | [Source](https://www.openstreetmap.org/way/159829444) |
| tsz_wan_shan_tko_132 / `researched_tsz_wan_shan_tko_132` | inferred / existing | [Source](https://www.openstreetmap.org/way/188837278) |
| castle_peak_tsuen_wan_132 / `researched_castle_peak_tsuen_wan_132` | inferred / existing | [Source](https://www.openstreetmap.org/way/1244847241) |
| castle_peak_airport_a / `researched_castle_peak_airport_a` | approx / existing | [Source](https://www.info.gov.hk/gia/general/200704/20/P200704200128.htm) |
| ma_on_shan_pak_shek_kok / `researched_ma_on_shan_pak_shek_kok` | approx / existing | [Source](https://www.info.gov.hk/gia/general/200705/25/P200705250137.htm) |
| fanling_mai_po / `researched_fanling_mai_po` | approx / existing | [Source](https://www.epd.gov.hk/eia/files/applications/en/pp_644/vep_4582/progress/action_160751/emar202407.pdf) |
| ho_to_west_fanling / `researched_ho_to_west_fanling` | approx / existing | [Source](https://www.epd.gov.hk/eia/files/applications/en/pp_644/vep_4582/progress/action_160751/emar202407.pdf) |
| ho_to_west_mai_po / `researched_ho_to_west_mai_po` | approx / existing | [Source](https://www.epd.gov.hk/eia/files/applications/en/pp_644/vep_4582/progress/action_160751/emar202407.pdf) |
| pui_o_cheung_chau / `researched_pui_o_cheung_chau` | approx / existing | [Source](https://www.epd.gov.hk/eia/register/report/eiareport/eia_0652001/index.htm) |
| cheung_sha_tung_chung / `researched_cheung_sha_tung_chung` | approx / existing | [Source](https://www.epd.gov.hk/epd/english/news_events/press/press_010420b.html) |
| sham_shui_kok_discovery_bay / `researched_sham_shui_kok_discovery_bay` | approx / existing | [Source](https://www.tpb.gov.hk/uploads/page/meetings/20251219/A_I-DB_11_MainPaper.pdf) |
| discovery_bay_new_circuit / `researched_discovery_bay_new_circuit` | approx / under_construction | [Source](https://www.tpb.gov.hk/uploads/page/meetings/20251219/A_I-DB_11_MainPaper.pdf) |
| sham_tseng_tsuen_wan / `researched_sham_tseng_tsuen_wan` | inferred / existing | [Source](https://www.epd.gov.hk/eia/register/study/latest/esb-002.htm) |
| kowloon_lck_ymt / `researched_kowloon_lck_ymt` | inferred / existing | [Source](https://www.sec.gov/Archives/edgar/data/1016049/000114554903000757/u98552e20vf.htm) |
| kowloon_ymt_tai_wan / `researched_kowloon_ymt_tai_wan` | inferred / existing | [Source](https://www.sec.gov/Archives/edgar/data/1016049/000114554903000757/u98552e20vf.htm) |
| kowloon_tai_wan_tws / `researched_kowloon_tai_wan_tws` | inferred / existing | [Source](https://www.sec.gov/Archives/edgar/data/1016049/000114554903000757/u98552e20vf.htm) |
| pennys_bay_lantau / `researched_pennys_bay_lantau` | inferred / existing | [Source](https://www.clp.com.hk/en/about-clp/power-generation/pennys-bay-power-station) |
| clp_hec_interconnector / `EXCLUDED: outside CLP operational model` | inferred / existing | [Source](https://www.legco.gov.hk/yr96-97/english/panels/es/papers/es100304.htm) |
| black_point_castle_peak / `black_point--castle_peak` | inferred / existing | [Source](https://www.openstreetmap.org/way/159829435) |
| castle_peak_yuen_long / `yuen_long_400--castle_peak` | inferred / existing | [Source](https://www.openstreetmap.org/way/159829460) |
| castle_peak_lei_muk_shue / `castle_peak--lei_muk_shue_400` | inferred / existing | [Source](https://www.openstreetmap.org/way/159829443) |
| black_point_shatin / `shatin_400--black_point` | inferred / existing | [Source](https://www.openstreetmap.org/way/159829462) |
| yuen_long_tai_po / `yuen_long_400--tai_po_400` | inferred / existing | [Source](https://www.openstreetmap.org/way/190626807) |
| tai_po_shatin / `shatin_400--tai_po_400` | inferred / existing | [Source](https://www.openstreetmap.org/way/159829445) |
| shatin_tsz_wan_shan / `tsz_wan_shan_400--shatin_400` | inferred / existing | [Source](https://www.openstreetmap.org/way/159829433) |
| tsz_wan_shan_tko / `tseung_kwan_o_400--tsz_wan_shan_400` | inferred / existing | [Source](https://www.openstreetmap.org/way/159829446) |
| lai_chi_kok_tsz_wan_shan / `lai_chi_kok_400--tsz_wan_shan_400` | inferred / existing | [Source](https://www.openstreetmap.org/way/159829439) |
| lei_muk_shue_lai_chi_kok / `lai_chi_kok_400--lei_muk_shue_400` | inferred / existing | [Source](https://www.openstreetmap.org/way/159829437) |

## Renamed and removed ids

All required ids (`san_tin`, `sandy_ridge`, `castle_peak`, `daya_bay`, `lok_ma_chau_loop`) survive. `lok_ma_chau_loop` is now named Ho To West. `boundary_street` is retained but now represents nearby researched Tai Po Road (manifest id `tai_po_road`); position/name/district changed. Update fixtures that depended on the former label.

- Node `chek_lap_kok_airport` → `airport_a`; generic airport aggregate replaced by the named mapped asset.

Every removed or renamed backbone line id follows. An unchanged endpoint pair can still receive a new explicit researched id or orientation; retired synthetic peers are replaced by the new nearest-site network, not an assertion of a real circuit closure.

| Previous id | Replacement / disposition |
|---|---|
| `castle_peak--chek_lap_kok_airport` | `researched_castle_peak_airport_a` (airport asset replacement) |
| `castle_peak--cheung_chau_north` | Retired synthetic peer/feeder; rebuilt researched and nearest-site connections |
| `chui_ling_road--tseung_kwan_o_town_centre` | `tseung_kwan_o_town_centre--chui_ling_road` (same terminal pair) |
| `daya_bay--tai_po_400` | `researched_daya_bay_tai_po` (same terminal pair) |
| `heung_yuen_wai--sandy_ridge` | `sandy_ridge--heung_yuen_wai` (same terminal pair) |
| `hin_wo_lane--chik_wan_street` | `chik_wan_street--hin_wo_lane` (same terminal pair) |
| `hoi_yuen_road--shun_lee_estate` | Retired synthetic peer/feeder; rebuilt researched and nearest-site connections |
| `hzmb--tung_chung_town` | Retired synthetic peer/feeder; rebuilt researched and nearest-site connections |
| `jockey_club_road--queens_hill` | Retired synthetic peer/feeder; rebuilt researched and nearest-site connections |
| `kau_pui_shek--kai_tak` | Retired synthetic peer/feeder; rebuilt researched and nearest-site connections |
| `lai_chi_kok_400--yau_ma_tei_400` | `researched_kowloon_lck_ymt` (same terminal pair) |
| `lai_chi_kok_400--yuen_long_400` | `yuen_long_400--lei_muk_shue_400` (corrected mapped terminal) |
| `lai_wan_interchange--sham_mong_road` | `sham_mong_road--lai_wan_interchange` (same terminal pair) |
| `ma_wan--new_hoi_shing_road` | Retired synthetic peer/feeder; rebuilt researched and nearest-site connections |
| `new_hoi_shing_road--mei_wan_street` | `mei_wan_street--new_hoi_shing_road` (same terminal pair) |
| `pennys_bay--tung_chung_town` | `researched_pennys_bay_lantau` (same terminal pair) |
| `san_tin--lok_ma_chau_loop` | Retired synthetic peer/feeder; rebuilt researched and nearest-site connections |
| `tai_po_400--lok_ma_chau_loop` | Retired synthetic peer/feeder; rebuilt researched and nearest-site connections |
| `tai_wan_400--tsz_wan_shan_400` | `researched_kowloon_tai_wan_tws` (same terminal pair) |
| `tung_chung_town--chek_lap_kok_airport` | Retired airport aggregate peer; rebuilt nearest-site connections |
| `wan_po_road--chui_ling_road` | Retired synthetic peer/feeder; rebuilt researched and nearest-site connections |
| `yau_ma_tei_400--tai_wan_400` | `researched_kowloon_ymt_tai_wan` (same terminal pair) |

Local-layer ids removed when sites became primary facilities or fell within the exclusion radius are listed below. Each matching `feeder_` id is also removed. Surviving local sites retain ids even where their nearest parent changed.

- `site_1052182853`, `feeder_site_1052182853`
- `site_1174487668`, `feeder_site_1174487668`
- `site_1175795798`, `feeder_site_1175795798`
- `site_1203964032`, `feeder_site_1203964032`
- `site_1320044524`, `feeder_site_1320044524`
- `site_1422842613`, `feeder_site_1422842613`
- `site_205993957`, `feeder_site_205993957`
- `site_232502519`, `feeder_site_232502519`
- `site_280188838`, `feeder_site_280188838`
- `site_280213833`, `feeder_site_280213833`
- `site_300687193`, `feeder_site_300687193`
- `site_312155612`, `feeder_site_312155612`
- `site_395104359`, `feeder_site_395104359`
- `site_444230096`, `feeder_site_444230096`
- `site_448892362`, `feeder_site_448892362`
- `site_540174149`, `feeder_site_540174149`
- `site_715064977`, `feeder_site_715064977`
- `site_779910651`, `feeder_site_779910651`

## Known issues / risks

- **Distance requirement exception:** no Lantau 400 kV station is supported by the research. Cheung Chau and South Lantau cannot literally lie within a 12 km radius of a real 400 kV station. The tests enforce every direct 400→132 kV feeder within 12 km and a connected chain of 132 kV hops no longer than 12 km for every remote primary. This deliberately avoids inventing a 400 kV station. Source: `memory/research/grid-coverage.md`, transmission notes.
- The polygon is the district builder's coarse model boundary, not a surveyed coastline or legal service-area map. Border imports are clipped equivalents located just inside that mask. The Shenzhen tie uses an explicitly estimated 300 MW capacity/import, not a published contracted transfer.
- Ho To West's two 50 MVA transformers provide **100 MVA total nameplate**, used at unity power factor; this is **not N-1 firm capacity**. [EPD project description](https://www.epd.gov.hk/eia/register/english/permit/ep5942021/documents/emar202208/pdf/emar202208.pdf). The shared contract calls `capacityMw` firm, so this distinction needs future metadata/UI handling.
- Daya Bay OSM way 189060310 is tagged 500 kV. The existing 400 kV equivalent is preserved and explicitly qualified in the manifest; geometry is not used to silently revise the shared voltage contract.
- Planned substations and the additional Discovery Bay circuit remain `planned: true`. As in the existing model, planned entries participate in the planning scenario; this is not a present-day as-built dispatch model. TKO 137 bulk and primary facilities have the same approximate centroid, kept as distinct nodes with zero assumed current demand.
- Some researched stations have no verified voltage in accessible sources; their 132 kV aggregate role remains inferred. The older CLP 2011 release URL is unavailable on direct retrieval; the manifest preserves the research citation without calling those entries verified. Proposed project notices establish proposals, not by themselves proof of commissioning.
- The HEC interconnector is recorded but excluded from operational topology: exact endpoints/dispatch were not established and the neighboring-grid overlay owns that context.
- Planned-site coordinates and reallocated demand change hosting results. Re-record any fixed numerical demo claims after this branch and the other grid changes merge.

## Questions for orchestrator

Please record the documented island-distance interpretation when accepting the task. Consider a future contract addition for provenance/confidence, aggregate versus nameplate/firm rating, and planned-asset inclusion. No shared contract or UI files were changed here.
