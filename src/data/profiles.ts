import { STEPS_PER_DAY, type DailyProfile, type DataCenterProfileId, type LoadProfileId } from '../types/grid';

/** Interpolates hourly anchor values (24 entries, fraction of peak) to STEPS_PER_DAY steps. */
function fromHourly(hourly: number[]): DailyProfile {
  return Array.from({ length: STEPS_PER_DAY }, (_, step) => {
    const hour = (step * 24) / STEPS_PER_DAY;
    const h0 = Math.floor(hour) % 24;
    const h1 = (h0 + 1) % 24;
    const t = hour - Math.floor(hour);
    return hourly[h0] * (1 - t) + hourly[h1] * t;
  });
}

// Shapes are illustrative placeholders for a hot summer weekday, not CLP data.
export const demandProfiles: Record<LoadProfileId, DailyProfile> = {
  residential: fromHourly([
    0.62, 0.58, 0.55, 0.53, 0.52, 0.53, 0.57, 0.62, 0.64, 0.63, 0.63, 0.65,
    0.68, 0.70, 0.72, 0.75, 0.80, 0.86, 0.92, 0.97, 1.0, 0.98, 0.90, 0.75,
  ]),
  commercial: fromHourly([
    0.38, 0.36, 0.35, 0.35, 0.35, 0.37, 0.45, 0.60, 0.80, 0.92, 0.97, 0.99,
    1.0, 1.0, 1.0, 0.99, 0.96, 0.90, 0.80, 0.70, 0.60, 0.52, 0.45, 0.40,
  ]),
  industrial: fromHourly([
    0.70, 0.68, 0.67, 0.67, 0.68, 0.70, 0.78, 0.88, 0.95, 0.98, 1.0, 1.0,
    0.96, 0.98, 1.0, 1.0, 0.97, 0.92, 0.85, 0.80, 0.77, 0.75, 0.73, 0.71,
  ]),
  mixed: fromHourly([
    0.55, 0.52, 0.50, 0.49, 0.49, 0.51, 0.58, 0.68, 0.78, 0.84, 0.88, 0.91,
    0.93, 0.95, 0.97, 0.97, 0.96, 0.95, 0.94, 0.95, 0.94, 0.88, 0.76, 0.63,
  ]),
};

export const dataCenterProfiles: Record<DataCenterProfileId, DailyProfile> = {
  flat: fromHourly(Array(24).fill(1)),
  // Training clusters run near nameplate around the clock, cooling adds a midday bump.
  ai_training: fromHourly([
    0.93, 0.93, 0.92, 0.92, 0.92, 0.92, 0.93, 0.94, 0.95, 0.97, 0.98, 0.99,
    1.0, 1.0, 1.0, 0.99, 0.98, 0.97, 0.96, 0.95, 0.94, 0.94, 0.93, 0.93,
  ]),
  cloud: fromHourly([
    0.70, 0.67, 0.65, 0.64, 0.64, 0.66, 0.70, 0.76, 0.82, 0.88, 0.92, 0.95,
    0.97, 0.98, 1.0, 1.0, 0.99, 0.97, 0.95, 0.93, 0.90, 0.85, 0.79, 0.74,
  ]),
};
