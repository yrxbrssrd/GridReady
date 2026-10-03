/**
 * What it costs to run network equipment over its rating for a day.
 * Method and sources: memory/research/overload-costs.md (IEEE C57.91 aging, trip hazard, VoLL).
 * Two kinds of cost, kept apart: what CLP pays (equipment wear, lost sales) and the customers' outage risk.
 */
import { STEP_MINUTES, type DayType } from '../types/grid';

const HKD_PER_USD = 7.8;
export const AMBIENT_C: Record<DayType, number> = { summer_peak: 32, typical: 28, winter: 18 };

// IEEE C57.91 thermal parameters (ONAF; ratings typical, see the research note).
const TOP_OIL_RISE_K = 55;
const HOT_SPOT_GRADIENT_K = 25;
const LOSS_RATIO = 5;
const N = 0.9;
const M = 0.8;
const NORMAL_LIFE_H = 180_000;
const MW_PER_MVA = 0.95;
/**
 * Above about 180°C the insulation fails outright, and protection trips well before that. Capping the hot spot
 * there stops the exponential aging law from producing absurd costs at extreme loads (e.g. 250%).
 */
export const MAX_HOT_SPOT_C = 180;
const INSTALL_FACTOR = 1.5;
const USD_PER_MVA = { 400: 30_000, 132: 35_000 } as const;

export const VOLL_HKD_PER_MWH = 100_000; // HK$100/kWh, estimate
export const TARIFF_HKD_PER_MWH = 1_406; // CLP 2026 average net tariff
export const RESTORE_H = 1.5;
/** Short-term emergency loading, above which trips become likely. */
export const EMERGENCY_UTILIZATION = 1.2;

export interface OverloadCost {
  /** Equipment wear (transformer insulation aging), HK$. */
  lossOfLifeHkd: number;
  /** Sales lost to expected outages, HK$. */
  lostRevenueHkd: number;
  /** Customers' outage cost at VoLL, HK$ (societal, not CLP's bill). */
  customerRiskHkd: number;
  /** CLP's own cost: wear plus lost sales. */
  clpHkd: number;
  tripProbability: number;
  expectedUnservedMWh: number;
  extraAgingHours: number;
  /** Hottest winding hot-spot over the day, °C (transformers only). */
  peakHotSpotC: number | null;
}

export function hotSpotC(k: number, ambientC: number): number {
  const topOil = TOP_OIL_RISE_K * ((k * k * LOSS_RATIO + 1) / (LOSS_RATIO + 1)) ** N;
  return ambientC + topOil + HOT_SPOT_GRADIENT_K * k ** (2 * M);
}

export function agingFactor(hotSpot: number): number {
  return Math.exp(15000 / 383 - 15000 / (hotSpot + 273));
}

/** Trip hazard per hour at a given utilization. An assumption, documented on the method page. */
export function tripHazardPerHour(u: number): number {
  if (u <= 1) return 0;
  if (u <= EMERGENCY_UTILIZATION) return (0.01 * (u - 1)) / 0.2;
  return Math.min(0.5, 0.01 + 0.5 * (u - EMERGENCY_UTILIZATION));
}

export function transformerReplacementHkd(ratingMw: number, voltageKv: number): number {
  const usd = voltageKv >= 400 ? USD_PER_MVA[400] : USD_PER_MVA[132];
  return (ratingMw / MW_PER_MVA) * usd * INSTALL_FACTOR * HKD_PER_USD;
}

/**
 * @param utilization per-step load ÷ rating over the day
 * @param loadMw per-step load (substations) or |flow| (lines), MW
 */
export function overloadCost(params: {
  utilization: number[];
  loadMw: number[];
  ratingMw: number;
  voltageKv: number;
  transformer: boolean;
  dayType: DayType;
}): OverloadCost {
  const { utilization, loadMw, ratingMw, voltageKv, transformer, dayType } = params;
  const stepH = STEP_MINUTES / 60;
  const ambient = AMBIENT_C[dayType];
  let extraAging = 0;
  let survive = 1;
  let peakHotSpot: number | null = null;
  let peakLoad = 0;
  utilization.forEach((u, i) => {
    if (u > 1) peakLoad = Math.max(peakLoad, loadMw[i] ?? u * ratingMw);
    survive *= (1 - tripHazardPerHour(u)) ** stepH;
    if (transformer) {
      const hs = Math.min(MAX_HOT_SPOT_C, hotSpotC(u, ambient));
      peakHotSpot = Math.max(peakHotSpot ?? -Infinity, hs);
      extraAging += Math.max(0, agingFactor(hs) - 1) * stepH;
    }
  });
  const tripProbability = 1 - survive;
  const eue = tripProbability * peakLoad * RESTORE_H;
  const lossOfLifeHkd = transformer ? (extraAging / NORMAL_LIFE_H) * transformerReplacementHkd(ratingMw, voltageKv) : 0;
  const lostRevenueHkd = eue * TARIFF_HKD_PER_MWH;
  return {
    lossOfLifeHkd,
    lostRevenueHkd,
    customerRiskHkd: eue * VOLL_HKD_PER_MWH,
    clpHkd: lossOfLifeHkd + lostRevenueHkd,
    tripProbability,
    expectedUnservedMWh: eue,
    extraAgingHours: extraAging,
    peakHotSpotC: peakHotSpot,
  };
}
