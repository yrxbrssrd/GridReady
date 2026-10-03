# Research: CLP grid coverage (for T-14)

Compiled 2026-10-03 from two research agents.
- **Coordinates are not surveyed.** "est." means placed from a street address or land lot, probably within about 500 m. "approx" means a district or village centroid. Snap each to the matching OSM substation polygon when one exists within about 600 m.
- **EPD's EIA site was rebuilt**, so old `epd.gov.hk/eia/register/...` URLs 404. Rows citing EPD project profiles or permits rely on search-index snippets; the project and permit numbers are given so they can be found again.
- Never upgrade an "approx" or "inferred" item to verified.

## CLP counts

| Date | 400kV EHV | Primary | Secondary | Source |
|---|---|---|---|---|
| End-2002 | | 195 | 11,539 | https://www.sec.gov/Archives/edgar/data/1016049/000114554903000757/u98552e20vf.htm |
| ~2006 | | 208 | 12,623 | https://www.hkexnews.hk/listedco/listconews/sehk/2007/0314/0002/F108.pdf |
| End-2021 | 11 | 237 | 15,204 | https://www.gov.hk/en/about/abouthk/factsheets/docs/power_gas_supplies.pdf |
| Latest (2025 annual report; unclear whether end-2024 or end-2025) | | 257 | 15,944 | https://www.clpgroup.com/content/dam/clp-group/channels/investor/document/3-3-financial-reports/2025/e_2025E109.pdf.coredownload.pdf |

Implication: our model's 58 primary (132kV) nodes are about a quarter of CLP's ~257, so the model is a simplified aggregate. Say so in the UI and the pitch.

## Substations found (about 37, each sourced)

| name | district | lat | lon | voltage | status | capacity | source |
|---|---|---|---|---|---|---|---|
| Lai Chi Kok 400kV EHV Substation, 2 Cheung Hang Rd | Sham Shui Po/Kwai Chung | 22.339 est. | 114.138 est. | 400/132kV | existing | n/a | https://es.hkfsd.gov.hk/dg/upload/page/23/self/6540742e5509b.pdf ; EPD AEP-387/2010 |
| Tseung Kwan O 400kV Substation (TKOTL 38) | Sai Kung (TKO) | 22.32 approx | 114.26 approx | 400/132kV | existing; extension EP-147/2002 | n/a | FSD DG list (above); https://epd.gov.hk/eia/register/permit/latest/ep1472002.htm |
| Yau Ma Tei 400kV Substation (KIL 10992) | Yau Tsim Mong | 22.31 approx | 114.165 approx | 400/132kV | existing | n/a | FSD DG list |
| Tsz Wan Shan 400kV Substation (NKIL 5788) | Wong Tai Sin | 22.352 est. | 114.198 est. | 400/132kV | existing | n/a | FSD DG list; OSM way 244421065 |
| Yuen Long 400kV Substation | Yuen Long | 22.44 approx | 114.03 approx | 400kV | existing (line gazetted 1989) | n/a | https://oelawhk.lib.hku.hk/items/show/3318 |
| Sha Tin 400kV (Lung Kwu Tan–Sha Tin line end) | Sha Tin | 22.38 approx | 114.19 approx | 400kV (inferred) | existing | n/a | https://www.clpgroup.com/content/dam/clp-group/channels/media/document/2020/20200401_en.pdf.coredownload.pdf |
| Tai Po 400kV ("Tai Po to PRC Border" 400kV line) | Tai Po | 22.45 approx | 114.17 approx | 400kV (inferred) | existing | n/a | HKU easement order (above) |
| Castle Peak Power Station 400/132kV switchyard | Tuen Mun | 22.37 est. | 113.92 est. | 400/132kV | existing | n/a | https://en.wikipedia.org/wiki/Castle_Peak_Power_Station |
| Black Point Power Station 400kV switchyard | Tuen Mun (Lung Kwu Tan) | 22.41 est. | 113.90 est. | 400kV | existing | n/a | https://www.clp.com.hk/en/about-clp/power-generation/black-point-power-station |
| Ho To West 132kV (河套西變電站) | Lok Ma Chau Loop | 22.513 est. | 114.083 est. | 132/11kV | commissioned 2024 | 2 x 50 MVA | https://www.clpgroup.com/content/dam/clp-group/channels/media/document/2023/20230209_en.pdf.coredownload.pdf ; EPD PP-625/2021, EP-594/2021 |
| Kwu Tung North (古洞北變電站) | North | 22.497 approx | 114.105 approx | 132kV (implied) | commissioned 2024 | n/a | https://news.rthk.hk/rthk/en/component/k2/1843608-20260212.htm ; https://www.clpgroup.com/content/dam/clp-group/channels/media/document/2026/20260226_en_b.pdf.coredownload.pdf |
| Ma Sik Road (馬適路變電站) | North (Fanling North) | 22.505 est. | 114.135 est. | 132kV (implied) | commissioned 2024 | n/a | same as Kwu Tung North |
| Queen's Hill 132kV, Lung Ma Rd | North (Fanling) | 22.488 est. | 114.120 est. | 132kV | in service Q1 2020 | n/a | https://www.clpgroup.com/content/dam/clp-group/channels/media/document/2019/20190917_en.pdf.coredownload.pdf |
| Fanling substation (Fanling–Mai Po 132kV circuits) | North | 22.49 approx | 114.14 approx | 132kV | existing | n/a | EPD PP-625/2021 title |
| Mai Po substation | Yuen Long | 22.48 approx | 114.04 approx | 132kV | existing | n/a | EPD PP-625/2021 title |
| Shing Kai Road, 34 Shing Kai Rd | Kai Tak | 22.329 est. | 114.200 est. | 132/11kV | existing | n/a | https://greenbuilding.hkgbc.org.hk/projects/view/337 |
| Kai Tak Cruise Terminal substation | Kai Tak | 22.306 est. | 114.214 est. | 132kV (unconfirmed) | existing | n/a | https://www.clpgroup.com/content/dam/clp-group/channels/media/document/2011/20111130_Eng.pdf.coredownload.pdf |
| Eastern Road substation (132kV smart switchgear) | Kai Tak area | n/a (OSM has it, 22.3343, 114.2039) | n/a | 132kV | existing | n/a | same 2011 CLP release |
| Fu On Street substation | Kai Tak area (unverified) | n/a | n/a | not stated | existing | n/a | same 2011 CLP release |
| Chun Yat Street 132kV | TKO Industrial Estate | 22.287 est. | 114.272 est. | 132kV | commissioned 29 Jan 2014 | n/a | https://www.neccontract.com/projects/chun-yat-street-132-kv-substation-hong-kong |
| TKO 137 132kV Bulk ESS | Sai Kung (TKO 137) | 22.283 approx | 114.275 approx | 132kV bulk | planned | n/a | https://www.epd.gov.hk/eia/files/applications/en/pp_360/eia_5866/progress/action_171829/eia_3092024/HTML/EIA/CE40_EIA_S2.htm |
| TKO 137 132kV Primary ESS | Sai Kung (TKO 137) | 22.283 approx | 114.275 approx | 132kV primary | planned | n/a | same CE40 EIA S2 |
| Nga Ying Chau Street 132kV | Tsing Yi | 22.358 est. | 114.103 est. | 132kV | existing | n/a | https://www.legco.gov.hk/yr2024/english/panels/ea/papers/ea20240527cb1-607-2-e.pdf |
| HZMB substation | HZMB HK Port island | 22.316 est. | 113.940 est. | 132kV | existing | n/a | https://www.clpgroup.com/content/dam/clp-group/channels/media/document/2019/20190917_en.pdf.coredownload.pdf |
| West Kowloon Cultural District substation | Yau Tsim Mong | 22.302 approx | 114.158 approx | not stated | existing | n/a | CLP 20230209 release |
| Tung Chung Town Substation | Lantau | 22.289 approx | 113.943 approx | 132kV | existing | n/a | https://www.epd.gov.hk/epd/english/news_events/press/press_010420b.html |
| Cheung Sha Substation | South Lantau | 22.233 approx | 113.955 approx | 132kV | existing | n/a | same EPD press release |
| Pui O Substation (feeds Cheung Chau at 132kV) | South Lantau | 22.241 approx | 113.978 approx | 132kV | existing | n/a | EPD EIA-065/2001 (snippet) |
| Sham Shui Kok Substation | North Lantau | 22.33 approx | 114.035 approx | 132kV | existing | n/a | https://www.tpb.gov.hk/uploads/page/meetings/20251219/A_I-DB_11_MainPaper.pdf |
| Discovery Bay North Substation | Lantau (Discovery Bay) | 22.303 est. | 114.020 est. | 132kV | existing; new circuit planned | n/a | same TPB paper |
| Ma On Shan substation (submarine 132kV to Pak Shek Kok) | Sha Tin | 22.42 approx | 114.23 approx | 132kV | existing (2007 circuits) | n/a | https://www.info.gov.hk/gia/general/200705/25/P200705250137.htm |
| Pak Shek Kok substation | Tai Po | 22.43 approx | 114.21 approx | 132kV | existing | n/a | same notice; EPD EP-398/2010 |
| Ting Lai Road substation | Tai Po | 22.452 approx | 114.170 approx | 132kV | existing | n/a | EPD PP-417/2010 / EP-398/2010 (snippet) |
| Sham Tseng 132kV (fed from Tsuen Wan) | Tsuen Wan | 22.368 approx | 114.06 approx | 132kV | proposed 1998 (build not confirmed) | n/a | EPD ESB-002/1998 (snippet) |
| Sha Ling Data Park, 2 x 132kV substations | North (Sha Ling = Sandy Ridge) | 22.53 approx | 114.13 approx | 132kV | planned | n/a | https://www.wenweipo.com/a/202605/22/AP6a0f72d8e4b0b49ad1bc1751.html |
| Kwai Chung A substation (CLP applied for a data centre on site) | Kwai Tsing | 22.36 approx | 114.13 approx | not stated | existing | n/a | https://hk.news.yahoo.com/中電-00002-葵涌-變電站申建數據中心-013630481.html |
| Tai Po Road Substation (1965) | Sham Shui Po | 22.335 approx | 114.16 approx | unknown | existing | n/a | https://gwulo.com/node/59758 |

### Known links mentioned above (to merge with the lines section)

- **Ma On Shan – Pak Shek Kok:** 132kV submarine, 2007.
- **Fanling – Mai Po:** 132kV circuits.
- **Pui O – Cheung Chau:** 132kV.
- **Sham Tseng:** fed from Tsuen Wan.
- **Discovery Bay North:** new circuit via micro-tunnel (planned).

## Gaps

- About 15% of CLP's primary substations are covered. Urban Kowloon 132kV sites (Mong Kok, Hung Hom, Kwun Tong, Sham Shui Po) are largely missing.
- Northern Metropolis: CLP says "at least ten" new substations. San Tin, Hung Shui Kiu and Tung Chung East are not yet named.

## Transmission links (400kV and 132kV)

From the second research agent, 2026-10-03. Lengths were measured from OSM geometry (Overpass). OSM has better topology than the T-03 model uses.

| from | to | V | type | circuits | km | source |
|---|---|---|---|---|---|---|
| Black Point PS | Castle Peak PS | 400 | overhead | ? | 4.5 | OSM way 159829435 |
| Castle Peak PS | Yuen Long | 400 | overhead | ? | ~19 | OSM 159829460 + 387840055 |
| Castle Peak PS | Lei Muk Shue | 400 | overhead | 1 (cables=3) | 27.3 | OSM 159829443 |
| Lei Muk Shue | Yuen Long | 400 | overhead | 1 (cables=3) | 15.1 | OSM 159829436 (**not in T-03 model**) |
| Black Point PS | Sha Tin | 400 | overhead | 2 | ~40, north of Tai Mo Shan | OSM 159829462, 159829450/452, 159829447 (endpoints inferred by proximity) |
| Yuen Long | Tai Po | 400 | overhead | ? | 13.3 | OSM 190626807 |
| Tai Po | Sha Tin | 400 | overhead | 2 | 10.9 | OSM 159829445 |
| Sha Tin | Tsz Wan Shan | 400 | overhead | 2 | 6.1 | OSM 159829433 |
| Tsz Wan Shan | Tseung Kwan O | 400 | overhead | 2 | 7.5 | OSM 159829446 |
| Lai Chi Kok | Tsz Wan Shan | 400 | overhead | 2 | 5.5 | OSM 159829439 |
| Lei Muk Shue | Lai Chi Kok | 400 | overhead | 2 ways × 2 cct | 4.8 / 5.1 | OSM 159829437/438; EP-387/2010 via https://web.archive.org/web/2023/https://epd.gov.hk/eia/register/permit/latest/ep3872010.htm |
| Yuen Long | Shenzhen (unidentified) | 400 | overhead | 2 | 28.4 (~12 in HK, inferred) | OSM 107441915 (**cross-border tie, not in model**) |
| Tai Po | Daya Bay NPS (22.598,114.541) | 400 (OSM says 500) | overhead via Sha Tau Kok | 2 | 54.1 | OSM 189060310; https://www.hko.gov.hk/en/radiation/monitoring/gnps.html |
| Lai Chi Kok / Tsz Wan Shan | Yau Ma Tei / Tai Wan | 400 | underground cable | "five 400kV cable circuits into Kowloon" (2002); pairing inferred | ? | https://www.sec.gov/Archives/edgar/data/1016049/000114554903000757/u98552e20vf.htm |
| Castle Peak PS | Airport 'A' S/S (22.3137,113.9409) | 132 | submarine | 1 | 6.2 (2007-09) | https://www.info.gov.hk/gia/general/200704/20/P200704200128.htm |
| Penny's Bay PS | Lantau 132kV network, submarine to NT | 132 | submarine | ? | ? | https://www.clp.com.hk/en/about-clp/power-generation/pennys-bay-power-station |
| Cheung Sha | Tung Chung | 132? | underground | ? | 3.3 in country park | EP-611/2022 via web.archive.org |
| Castle Peak PS | toward Tsuen Wan / Lei Muk Shue | 132 | cable tunnel, then overhead | ? | 4.4 + 16.3 (gap inferred) | OSM 1244847241, 161086736 |
| Lei Muk Shue | Sha Tin | 132 | overhead | ? | 3.8 | OSM 159829434 |
| Lei Muk Shue | Tsz Wan Shan | 132 | overhead | ? | 6.9 | OSM 159829444 |
| Tsz Wan Shan area | Tseung Kwan O | 132 | overhead | ? | ~6 | OSM 188837275/278/279, 190728390 |
| CLP Kowloon | HEC Hong Kong Island | 132 | submarine | 3 × 240 MVA | ? | https://www.legco.gov.hk/yr96-97/english/panels/es/papers/es100304.htm |

### 400kV nodes

- OSM's 9 named 400kV substations match the model exactly. "11 EHV substations" comes from Yearbook 2004 (https://yearbook.gov.hk/2004/en/12_24.htm). The other two are probably the Black Point and Castle Peak switchyards (inferred). No Lok Ma Chau or Lantau 400kV station exists.
- Ho To West at Lok Ma Chau is 132kV, opened 2026: https://www.clpgroup.com/content/dam/clp-group/channels/media/document/2026/20260410_en.pdf.coredownload.pdf
- OSM Lantau substations: Airport A (22.3137,113.9409), Airport B (22.2943,113.9231), Tung Chung Town (22.2894,113.9368), Tong Fuk Switching (22.2275,113.9313), CLP HZMB 132kV (22.3157,113.9484).

### What T-14 should change

1. Add **Lei Muk Shue – Yuen Long 400kV** and the **Yuen Long – Shenzhen** cross-border tie: an `import` node at the border, with conservative capacity and flagged as an estimate.
2. **Daya Bay route:** use the real OSM geometry (OSM 189060310) as `path`.
3. Add the real **132kV overhead links**: Lei Muk Shue – Sha Tin, Lei Muk Shue – Tsz Wan Shan, Tsz Wan Shan – Tseung Kwan O. Also the **Castle Peak – Airport A submarine** and the **Castle Peak – Tsuen Wan cable tunnel**.
4. **Lantau:** use the real OSM substations (Airport A/B, Tong Fuk, HZMB) instead of synthetic ones.
5. **Kowloon 400kV cables:** keep them as manual and inferred.

**Gotchas:**
- Most EPD EIA URLs 404 after the site revamp; web.archive.org/web/2023/... works.
- If overpass-api.de is flaky, the overpass.private.coffee mirror worked.
