import { describe, expect, it } from 'vitest';
import type { GridModel } from '../types/grid';
import { utilColor } from './colors';
import { elementName, fmtHkdM, fmtMonths, fmtMw, fmtPct, fmtWindow, stepToTime } from './format';

describe('stepToTime', () => {
  it('maps half-hour steps to clock times', () => {
    expect(stepToTime(0)).toBe('00:00');
    expect(stepToTime(1)).toBe('00:30');
    expect(stepToTime(37)).toBe('18:30');
    expect(stepToTime(47)).toBe('23:30');
    expect(stepToTime(48)).toBe('24:00');
  });
  it('clamps out-of-range steps', () => {
    expect(stepToTime(-3)).toBe('00:00');
    expect(stepToTime(99)).toBe('24:00');
  });
});

describe('fmtWindow', () => {
  it('ends at the end of the last step', () => {
    expect(fmtWindow(36, 42)).toBe('18:00–21:30');
    expect(fmtWindow(0, 47)).toBe('00:00–24:00');
  });
});

describe('fmtMw', () => {
  it('rounds and groups thousands', () => {
    expect(fmtMw(300)).toBe('300 MW');
    expect(fmtMw(263.4)).toBe('263 MW');
    expect(fmtMw(1240.2)).toBe('1,240 MW');
    expect(fmtMw(4.46)).toBe('4.5 MW');
    expect(fmtMw(0)).toBe('0 MW');
    expect(fmtMw(512, false)).toBe('512');
  });
});

describe('fmtPct', () => {
  it('converts ratios to whole percents', () => {
    expect(fmtPct(1.124)).toBe('112%');
    expect(fmtPct(0.8)).toBe('80%');
    expect(fmtPct(Number.NaN)).toBe('–');
  });
});

describe('fmtHkdM', () => {
  it('uses millions below 1,000 and billions above', () => {
    expect(fmtHkdM(350)).toBe('HK$350M');
    expect(fmtHkdM(349.6)).toBe('HK$350M');
    expect(fmtHkdM(1240)).toBe('HK$1.2bn');
    expect(fmtHkdM(2000)).toBe('HK$2bn');
    expect(fmtHkdM(23800)).toBe('HK$23.8bn');
    expect(fmtHkdM(4.5)).toBe('HK$4.5M');
  });
});

describe('fmtMonths', () => {
  it('pluralises', () => {
    expect(fmtMonths(1)).toBe('1 month');
    expect(fmtMonths(18)).toBe('18 months');
  });
});

describe('elementName', () => {
  const grid = {
    nodes: [
      { id: 'a', name: 'Alpha', kind: 'substation', voltageKv: 132, lngLat: [0, 0], capacityMw: 1 },
      { id: 'b', name: 'Beta', kind: 'substation', voltageKv: 132, lngLat: [0, 0], capacityMw: 1 },
    ],
    lines: [{ id: 'a--b', from: 'a', to: 'b', voltageKv: 132, capacityMw: 1, reactancePu: 0.01, lengthKm: 1 }],
    demandProfiles: {},
    dataCenterProfiles: {},
  } as unknown as GridModel;

  it('names nodes and lines', () => {
    expect(elementName(grid, 'a')).toBe('Alpha');
    expect(elementName(grid, 'a--b')).toBe('Alpha – Beta');
    expect(elementName(grid, 'zzz')).toBe('zzz');
  });
});

describe('utilColor', () => {
  it('hits the stops exactly and clamps outside', () => {
    expect(utilColor(0)).toBe('#8f99a3');
    expect(utilColor(0.8)).toBe('#e3a33a');
    expect(utilColor(1)).toBe('#f85149');
    expect(utilColor(2)).toBe('#b62324');
    expect(utilColor(-1)).toBe('#8f99a3');
  });
  it('interpolates between stops', () => {
    expect(utilColor(0.9)).not.toBe(utilColor(0.8));
  });
});
