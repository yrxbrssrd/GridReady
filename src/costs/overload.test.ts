import { describe, expect, it } from 'vitest';
import { agingFactor, hotSpotC, overloadCost, tripHazardPerHour } from './overload';

describe('overload cost (worked example in memory/research/overload-costs.md)', () => {
  it('reproduces the 120 MW 132kV transformer at 1.3 pu for 6 h on a 32°C day', () => {
    const u = Array.from({ length: 48 }, (_, i) => (i >= 30 && i < 42 ? 1.3 : 0.7));
    const c = overloadCost({ utilization: u, loadMw: u.map((x) => x * 120), ratingMw: 120, voltageKv: 132, transformer: true, dayType: 'summer_peak' });
    expect(hotSpotC(1.3, 32)).toBeCloseTo(152.8, 0);
    expect(agingFactor(hotSpotC(1.3, 32))).toBeCloseTo(51.3, 0);
    expect(c.tripProbability).toBeCloseTo(0.31, 1);
    expect(c.expectedUnservedMWh).toBeCloseTo(72.6, -1);
    expect(c.customerRiskHkd / 1e6).toBeCloseTo(7.26, 0);
    expect(c.lossOfLifeHkd / 1e3).toBeGreaterThan(70);
    expect(c.lossOfLifeHkd / 1e3).toBeLessThan(110);
  });

  it('stays bounded at extreme loads (hot spot capped at insulation failure)', () => {
    const u = Array(48).fill(2.6);
    const c = overloadCost({ utilization: u, loadMw: u.map((x) => x * 120), ratingMw: 120, voltageKv: 132, transformer: true, dayType: 'summer_peak' });
    expect(c.peakHotSpotC).toBe(180);
    expect(c.lossOfLifeHkd).toBeLessThan(5e6);
    expect(c.tripProbability).toBeGreaterThan(0.99);
  });

  it('costs nothing within rating', () => {
    const u = Array(48).fill(0.95);
    const c = overloadCost({ utilization: u, loadMw: u, ratingMw: 100, voltageKv: 132, transformer: false, dayType: 'summer_peak' });
    expect(c.customerRiskHkd).toBe(0);
    expect(c.clpHkd).toBe(0);
  });

  it('raises the hazard steeply past the emergency rating', () => {
    expect(tripHazardPerHour(1.1)).toBeCloseTo(0.005);
    expect(tripHazardPerHour(1.4)).toBeGreaterThan(tripHazardPerHour(1.2) * 5);
  });
});
