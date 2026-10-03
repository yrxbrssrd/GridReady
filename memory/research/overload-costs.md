# Research: cost of running equipment over its rating (2026-10-03)

Implemented in `src/costs/overload.ts`. Three costs per element per day, shown separately:
- **Cost to CLP:** transformer loss of life plus lost revenue.
- **Customer outage risk:** expected unserved energy × VoLL. This is a societal cost, not CLP's bill.

## Method

1. **Transformer loss of life** (IEEE C57.91, steady state per half-hour, K = utilization):
   - dTO = dTO_R·((K²R+1)/(R+1))^n
   - dH = dH_R·K^(2m)
   - θH = θamb + dTO + dH
   - F_AA = exp(15000/383 − 15000/(θH+273))
   - extra aging hours = Σ max(0, F_AA−1)·0.5
   - cost = extra/180000 × replacement cost

   This ignores the oil time constant, so it's a conservative upper bound.
2. **Lines:** no aging model. The conductor temperature is unknown in DC flow, so lines carry trip risk only.
3. **Trip risk** (hazard curve is an ASSUMPTION):
   - h(u) per hour: 0 when u ≤ 1; 0.01·(u−1)/0.2 when u ≤ 1.2; min(0.5, 0.01+0.5·(u−1.2)) above.
   - P_day = 1 − Π(1−h)^0.5.
   - EUE = P·L_peak·T_restore.
   - Customer cost = EUE·VoLL. CLP lost revenue = EUE·tariff.
4. **SoC reliability penalties** are annual index adjustments (ASAI, CID), so they're context only, not allocated.

## Parameters

| Parameter | Value | Source | Status |
|---|---|---|---|
| F_AA, 110°C reference; 180,000 h life | C57.91 | https://arxiv.org/pdf/1706.06255 | verified |
| n = 0.9 (ONAF), m = 0.8 | C57.91 | https://arxiv.org/pdf/1909.06996 | verified |
| dTO_R 55 K, dH_R 25 K, R 5 | typical | | estimate |
| Ambient: summer 32, typical 28, winter 18 °C | HK | | estimate |
| Transformer price US$35k/MVA (≤ 150 MVA), US$30k/MVA (400kV) | Rystad Jun 2026 | https://powerpeakdigest.com/global-transformer-supply-constraints-ease-rystad/ | verified (Europe) |
| Install multiplier 1.5 | | | estimate |
| VoLL HK$100/kWh (≈ US$12.8) | near the EU median, ACER 2024; HK household HK$350 per 1 h outage (Woo et al. 2014) | https://www.acer.europa.eu/sites/default/files/events/documents/2024-05/Adequacy_metrics_implementation_landscape_2024.pdf ; https://ideas.repec.org/a/eee/enepol/v72y2014icp204-210.html | estimate |
| CLP 2026 average net tariff HK$1.406/kWh | gov.hk | https://www.info.gov.hk/gia/general/202511/18/P2025111800787.htm | verified |
| Restoration 1.5 h | SoC restoration bands 65 to 85 min | https://www.thestandard.com.hk/news/article/61411/Power-giants-given-financial-incentive-to-shorten-outages | estimate |
| SoC CID penalty −0.015% / −0.03% of return | gov.hk | https://www.info.gov.hk/gia/general/202401/31/P2024013100267.htm | verified |

**Worked example:** 120 MW 132/11kV at 1.3 pu for 6 h, 32°C.
- θH 152.8°C, F_AA 51.3, 302 extra aging hours → loss of life HK$87k.
- P 0.31, EUE 72.6 MWh → customer cost HK$7.26M, lost revenue HK$0.10M.

A 153°C hot spot is above the roughly 140°C C57.91 emergency guideline (not verified).
