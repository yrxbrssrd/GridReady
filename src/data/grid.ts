import type { GridLine, GridModel, GridNode } from '../types/grid';
import { dataCenterProfiles, demandProfiles } from './profiles';

// PLACEHOLDER grid. Locations are approximate and capacities are illustrative.
// Task T-03 replaces this with a researched dataset (OSM topology + estimated ratings).
// The shape (ids, kinds, fields) is what the engine and UI rely on.

const nodes: GridNode[] = [
  { id: 'castle_peak', name: 'Castle Peak Power Station', kind: 'plant', voltageKv: 400, lngLat: [113.905, 22.367], capacityMw: 4100 },
  { id: 'black_point', name: 'Black Point Power Station', kind: 'plant', voltageKv: 400, lngLat: [113.905, 22.408], capacityMw: 3400 },
  { id: 'daya_bay', name: 'Daya Bay import', kind: 'import', voltageKv: 400, lngLat: [114.22, 22.55], capacityMw: 1500, importMw: 1200 },

  { id: 'yuen_long_400', name: 'Yuen Long 400kV', kind: 'substation', voltageKv: 400, lngLat: [114.03, 22.44], capacityMw: 3000 },
  { id: 'tai_po_400', name: 'Tai Po 400kV', kind: 'substation', voltageKv: 400, lngLat: [114.17, 22.45], capacityMw: 3000 },
  { id: 'tsuen_wan_400', name: 'Tsuen Wan 400kV', kind: 'substation', voltageKv: 400, lngLat: [114.11, 22.37], capacityMw: 3000 },

  { id: 'tuen_mun', name: 'Tuen Mun', kind: 'substation', voltageKv: 132, lngLat: [113.975, 22.39], capacityMw: 720, peakDemandMw: 520, demandProfile: 'residential' },
  { id: 'san_tin', name: 'San Tin (Northern Metropolis)', kind: 'substation', voltageKv: 132, lngLat: [114.07, 22.5], capacityMw: 480, peakDemandMw: 120, demandProfile: 'mixed', planned: true },
  { id: 'fanling', name: 'Fanling', kind: 'substation', voltageKv: 132, lngLat: [114.14, 22.49], capacityMw: 600, peakDemandMw: 380, demandProfile: 'residential' },
  { id: 'sha_tin', name: 'Sha Tin', kind: 'substation', voltageKv: 132, lngLat: [114.19, 22.38], capacityMw: 900, peakDemandMw: 690, demandProfile: 'residential' },
  { id: 'kwai_chung', name: 'Kwai Chung', kind: 'substation', voltageKv: 132, lngLat: [114.13, 22.36], capacityMw: 800, peakDemandMw: 610, demandProfile: 'industrial' },
  { id: 'mong_kok', name: 'Mong Kok', kind: 'substation', voltageKv: 132, lngLat: [114.17, 22.32], capacityMw: 900, peakDemandMw: 760, demandProfile: 'commercial' },
  { id: 'kwun_tong', name: 'Kwun Tong', kind: 'substation', voltageKv: 132, lngLat: [114.225, 22.31], capacityMw: 800, peakDemandMw: 640, demandProfile: 'commercial' },
  { id: 'tseung_kwan_o', name: 'Tseung Kwan O', kind: 'substation', voltageKv: 132, lngLat: [114.26, 22.31], capacityMw: 900, peakDemandMw: 560, demandProfile: 'mixed' },
  { id: 'lantau', name: 'Lantau / Airport', kind: 'substation', voltageKv: 132, lngLat: [113.94, 22.3], capacityMw: 700, peakDemandMw: 450, demandProfile: 'commercial' },
];

function line(from: string, to: string, voltageKv: 400 | 132, capacityMw: number, lengthKm: number, planned?: boolean): GridLine {
  // Rough per-km reactance on a 100 MVA base: 400kV is much stiffer than 132kV.
  const perKm = voltageKv === 400 ? 0.0002 : 0.002;
  return { id: `${from}--${to}`, from, to, voltageKv, capacityMw, reactancePu: perKm * lengthKm, lengthKm, planned };
}

const lines: GridLine[] = [
  line('castle_peak', 'black_point', 400, 3000, 5),
  line('castle_peak', 'tsuen_wan_400', 400, 2600, 22),
  line('black_point', 'yuen_long_400', 400, 2600, 14),
  line('yuen_long_400', 'tai_po_400', 400, 2600, 16),
  line('yuen_long_400', 'tsuen_wan_400', 400, 2600, 12),
  line('daya_bay', 'tai_po_400', 400, 2000, 14),
  line('tai_po_400', 'tsuen_wan_400', 400, 2600, 12),

  line('castle_peak', 'tuen_mun', 132, 800, 4),
  line('castle_peak', 'lantau', 132, 600, 12),
  line('yuen_long_400', 'san_tin', 132, 400, 7, true),
  line('tai_po_400', 'fanling', 132, 500, 6),
  line('san_tin', 'fanling', 132, 300, 8, true),
  line('tai_po_400', 'sha_tin', 132, 800, 8),
  line('tsuen_wan_400', 'kwai_chung', 132, 800, 3),
  line('tsuen_wan_400', 'mong_kok', 132, 700, 9),
  line('kwai_chung', 'mong_kok', 132, 500, 5),
  line('sha_tin', 'kwun_tong', 132, 600, 8),
  line('mong_kok', 'kwun_tong', 132, 400, 6),
  line('kwun_tong', 'tseung_kwan_o', 132, 600, 4),
  line('sha_tin', 'tseung_kwan_o', 132, 500, 9),
];

export const hkGrid: GridModel = { nodes, lines, demandProfiles, dataCenterProfiles };
