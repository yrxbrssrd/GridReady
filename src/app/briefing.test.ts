import { describe, expect, it } from 'vitest';
import { rulesBriefing, type BriefingFacts } from './briefing';

const facts: BriefingFacts = {
  dataCenter: 'Data center 1',
  sizeMw: 300,
  connectsAt: 'Sandy Ridge Data Park',
  verdict: 'fits only after network fixes',
  availableMw: 107,
  overloads: [{ equipment: 'Sandy Ridge Data Park', peakPercent: 258, window: '00:00–24:00' }],
  fixes: [{ action: 'Add 4 x 60 MW transformers', costHkd: 'HK$180M', months: 30 }],
  totalFixCostHkd: 'HK$180M',
  longestLeadMonths: 30,
  riskPerDayIfUnfixedHkd: 'HK$50M',
  worstPeakAfterFixesPercent: null,
};

describe('rules briefing', () => {
  it('states fit, problem, fix cost and next step using only the facts', () => {
    const text = rulesBriefing(facts);
    expect(text).toContain('only 107 MW is available');
    expect(text).toContain('258%');
    expect(text).toContain('HK$180M');
    expect(text).toContain('30 months');
    expect(text).toContain('HK$50M');
    expect(text).not.toMatch(/—/);
  });

  it('is short and positive when it fits', () => {
    const text = rulesBriefing({ ...facts, verdict: 'fits today', availableMw: 391, overloads: [], fixes: [], riskPerDayIfUnfixedHkd: null });
    expect(text).toContain('can connect');
    expect(text.split('. ').length).toBeLessThanOrEqual(3);
  });
});
