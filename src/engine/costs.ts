/** Indicative engineering estimates, NOT CLP quotations. Source: docs/briefs/T-01-grid-engine.md. */
export const TRANSFORMER_UNIT_MW = { 400: 240, 132: 60 } as const;
export const TRANSFORMER_UNIT_COST_HKD_M = { 400: 180, 132: 45 } as const;
export const TRANSFORMER_LEAD_MONTHS = 30;
export const CABLE_COST_HKD_M_PER_KM = { 400: 90, 132: 35 } as const;
export const CABLE_LEAD_MONTHS = { 400: 42, 132: 24 } as const;
export const BATTERY_COST_HKD_M_PER_MWH = 3;
export const BATTERY_LEAD_MONTHS = 12;
