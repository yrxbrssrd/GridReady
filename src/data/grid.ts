import type { GridModel } from '../types/grid';
import { generatedLines, generatedNodes } from './hk-grid.generated';
import { dataCenterProfiles, demandProfiles } from './profiles';

// CLP grid model. Regenerate with `node scripts/build-grid.mjs`.
// 400kV topology and sites are from OpenStreetMap; ratings, 132kV roles and demand are estimates.
export const hkGrid: GridModel = {
  nodes: generatedNodes,
  lines: generatedLines,
  demandProfiles,
  dataCenterProfiles,
};
