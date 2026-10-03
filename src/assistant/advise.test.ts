import { describe, expect, it } from 'vitest';
import { advise, type AdviceInput } from './advise';
import { cable, example, phase, transfer, transformer } from './fixtures';
import { hkGrid } from '../data/grid';
import { assessDataCenter } from '../engine';

const cases: [string, (input: AdviceInput) => void][] = [
  ['infeasible', () => {}],
  ['feasible', input => {
    input.dataCenter.capacityMw = 50;
    input.report.verdict = 'feasible';
    input.report.violations = input.report.violations.slice(0, 1);
  }],
  ['with upgrades', input => {
    input.report.verdict = 'feasible_with_upgrades';
    input.report.recommendations = [phase, transformer, cable];
  }],
  ['with transfers', input => { input.report.recommendations = [transformer, transfer, phase]; }],
  ['with an alternative', input => {
    input.report.alternatives = [{ nodeId: 'san_tin', hostingCapacityMw: 400, distanceKm: 3.2 }];
  }],
  ['with local headroom', input => {
    input.dataCenter.connectSiteId = 'local_a';
    input.local = { availableMw: 0, limitedBy: 'feeder' };
  }],
  ['without violations', input => { input.report.violations = []; }],
];

describe('deterministic advice', () => {
  it.each(cases)('keeps %s advice compact, ordered and pure', (_, setup) => {
    const input = example();
    setup(input);
    const before = structuredClone(input);
    const bullets = advise(input);
    expect(input).toEqual(before);
    expect(bullets.length).toBeGreaterThanOrEqual(3);
    expect(bullets.length).toBeLessThanOrEqual(4);
    expect(bullets[0].kind).toBe('verdict');
    for (const { text } of bullets) {
      expect(text.length).toBeLessThanOrEqual(110);
      expect(text).not.toMatch(/NaN|undefined|Infinity|—|\n/);
      expect(text).toMatch(/\.$/);
    }
  });

  it('uses the worst peak and the inclusive warning window, not an overload duration', () => {
    const input = example();
    expect(advise(input)[0].text).toBe('300 MW does not fit at Sandy Ridge: 108 MW available.');
    expect(advise(input)[1]).toEqual({
      kind: 'constraint', refIds: ['sandy'], text: 'Bottleneck: Sandy Ridge, peak 258%; warning 00:00 to 24:00.',
    });
    input.report.violations[1].startStep = 36;
    input.report.violations[1].endStep = 42;
    expect(advise(input)[1].text).toContain('18:00 to 21:30');
  });

  it('totals only physical fixes and floors phased capacity to an energisable value', () => {
    const input = example();
    input.report.verdict = 'feasible_with_upgrades';
    input.report.recommendations = [phase, transformer, cable, {
      ...phase, id: 'battery', kind: 'onsite_storage', costHkdM: 999, leadTimeMonths: 99,
    }, { ...phase, id: 'relocate', kind: 'connect_elsewhere', costHkdM: 777, leadTimeMonths: 77 }];
    const bullets = advise(input);
    expect(bullets[2].text).toBe('Energise up to 107 MW now; phase the rest after the network fixes.');
    expect(bullets[3]).toEqual({
      kind: 'action', refIds: ['sandy', 'line'],
      text: 'Full connection needs 2 network fixes, about HK$511M and 30 months.',
    });
  });

  it('prefers the first transfer or phase in report order and retains every relevant id', () => {
    const input = example();
    input.report.recommendations = [transformer, transfer, phase];
    expect(advise(input)[2]).toEqual({
      kind: 'action', text: 'Transfer 28 MW to San Tin; about HK$8M, 6 months.',
      refIds: ['sandy', 'san_tin', 'local_a', 'local_b'],
    });
    expect(advise(input)[3].text).toContain('HK$58M and 30 months');
    input.report.recommendations = [phase, transfer];
    expect(advise(input)[2].text).toContain('Energise up to 107 MW');
  });

  it('does not present an unverified fix set as sufficient for full connection', () => {
    const input = example();
    input.report.recommendations = [phase, transformer, cable];
    const text = advise(input).map(b => b.text).join(' ');
    expect(text).toContain('remaining load needs further study');
    expect(text).toContain('full load still fails');
    expect(text).not.toContain('Full connection needs');
  });

  it('uses the first physical action when no quick action exists, then gives the combined cost', () => {
    const input = example();
    input.report.verdict = 'feasible_with_upgrades';
    input.report.recommendations = [cable, transformer];
    const bullets = advise(input);
    expect(bullets[2].text).toContain('Reinforce Sandy Ridge – San Tin by 120 MW');
    expect(bullets[3].text).toContain('HK$511M and 30 months');
  });

  it('leaves room for an alternative instead of repeating the cost of a lone transfer', () => {
    const input = example();
    input.report.recommendations = [transfer];
    input.report.alternatives = [{ nodeId: 'san_tin', hostingCapacityMw: 400, distanceKm: 3.2 }];
    const bullets = advise(input);
    expect(bullets[2].text).toContain('Transfer 28 MW');
    expect(bullets[3].kind).toBe('alternative');
  });

  it('offers only an alternative able to host the full requested load', () => {
    const input = example();
    input.report.alternatives = [
      { nodeId: 'sandy', hostingCapacityMw: 299.9, distanceKm: 1 },
      { nodeId: 'san_tin', hostingCapacityMw: 400.4, distanceKm: 3.24 },
    ];
    expect(advise(input).find(b => b.kind === 'alternative')).toEqual({
      kind: 'alternative', text: 'Or use San Tin: 400 MW hosting, 3.2 km away.', refIds: ['san_tin'],
    });
    input.report.alternatives.pop();
    expect(advise(input).some(b => b.kind === 'alternative')).toBe(false);
  });

  it('gives exactly three feasible bullets with headroom and the highest remaining warning', () => {
    const input = example();
    input.dataCenter.capacityMw = 50;
    input.report.hostingCapacityMw = 107;
    input.report.verdict = 'feasible';
    input.report.violations[1].peakUtilization = 0.85;
    input.report.violations[1].severity = 'warning';
    const bullets = advise(input);
    expect(bullets).toHaveLength(3);
    expect(bullets[0].text).toBe('50 MW fits the model at Sandy Ridge.');
    expect(bullets[1].text).toContain('57 MW of headroom remains');
    expect(bullets[2].text).toBe('Next constraint: Sandy Ridge – San Tin, peak 91%; warning 15:00 to 16:30.');
    input.report.violations = [];
    expect(advise(input)[2].kind).toBe('caveat');
  });

  it.each(['site', 'feeder', 'primary'] as const)('does not subtract the data centre twice from local %s headroom', limitedBy => {
    const input = example();
    input.dataCenter.capacityMw = 20;
    input.dataCenter.connectSiteId = 'local_a';
    input.report.hostingCapacityMw = 21.5;
    input.report.verdict = 'feasible';
    input.local = { availableMw: 1.5, limitedBy };
    expect(advise(input)[1].text).toContain('1.5 MW after connection');
    expect(advise(input)[1].refIds).toContain('local_a');
    input.local.availableMw = 10;
    expect(advise(input)[1].text).toContain('1.5 MW of headroom remains');
  });

  it('shows the local binding limit instead of an unrelated backbone peak', () => {
    const input = example();
    input.local = { availableMw: 0, limitedBy: 'feeder' };
    expect(advise(input)[1].text).toContain('Local feeder limits the local connection, with 0 MW spare');
  });

  it('does not certify a local connection when zero-clamped headroom can conceal an overload', () => {
    const input = example();
    input.report.verdict = 'feasible';
    input.dataCenter.capacityMw = 20;
    input.local = { availableMw: 0, limitedBy: 'site' };
    const bullets = advise(input);
    expect(bullets).toHaveLength(3);
    expect(bullets[0].text).toBe('20 MW fits the backbone at Sandy Ridge; local loading needs a check.');
    expect(bullets[1].text).toContain('0 MW after connection');
  });

  it('shortens long names without discarding the peak, time or reference id', () => {
    const input = example();
    input.grid.nodes[0].name = 'Sandy Ridge — future data centre and industrial development ' + 'North '.repeat(20);
    const bullets = advise(input);
    expect(bullets[0].text).toContain('…');
    expect(bullets[1].text).toContain('peak 258%; warning 00:00 to 24:00.');
    expect(bullets[1].refIds).toEqual(['sandy']);
    for (const bullet of bullets) {
      expect(bullet.text.length).toBeLessThanOrEqual(110);
      expect(bullet.text).not.toContain('—');
    }
  });

  it('runs on the real Sandy Ridge 300 MW assessment', () => {
    const site = hkGrid.nodes.find(n => n.id === 'sandy_ridge')!;
    const dc = { ...example().dataCenter, connectNodeId: site.id, lngLat: site.lngLat, profile: 'ai_training' as const };
    const report = assessDataCenter(hkGrid, { dayType: 'summer_peak', demandScale: 1, dataCenters: [dc], outages: [] }, dc.id);
    const bullets = advise({ grid: hkGrid, dataCenter: dc, report });
    expect(bullets).toHaveLength(4);
    expect(bullets[0].text).toContain('300 MW');
    expect(bullets[1].refIds).toEqual([report.violations[0].elementId]);
    for (const { text } of bullets) expect(text.length).toBeLessThanOrEqual(110);
  });
});
