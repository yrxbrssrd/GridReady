import type { GridModel, Scenario } from '../types/grid';

/** Dense, pivoted LU. The returned solver owns its factorization for one topology. */
function factor(matrix: Float64Array, size: number) {
  const pivots = new Int32Array(size);
  for (let k = 0; k < size; k++) {
    let pivot = k;
    for (let i = k + 1; i < size; i++) {
      if (Math.abs(matrix[i * size + k]) > Math.abs(matrix[pivot * size + k])) pivot = i;
    }
    if (Math.abs(matrix[pivot * size + k]) < 1e-12) throw new Error('Singular grid susceptance matrix');
    pivots[k] = pivot;
    if (pivot !== k) for (let j = 0; j < size; j++) {
      const value = matrix[k * size + j];
      matrix[k * size + j] = matrix[pivot * size + j];
      matrix[pivot * size + j] = value;
    }
    for (let i = k + 1; i < size; i++) {
      const multiplier = matrix[i * size + k] /= matrix[k * size + k];
      if (multiplier === 0) continue;
      for (let j = k + 1; j < size; j++) matrix[i * size + j] -= multiplier * matrix[k * size + j];
    }
  }
  // Store the nonzero triangular entries once. Grid matrices often remain
  // sparse after elimination; scanning every zero for each daily step wastes work.
  const lower = Array.from({ length: size }, () => [] as number[]);
  const upper = Array.from({ length: size }, () => [] as number[]);
  for (let i = 0; i < size; i++) {
    for (let j = 0; j < i; j++) if (matrix[i * size + j] !== 0) lower[i].push(j);
    for (let j = i + 1; j < size; j++) if (matrix[i * size + j] !== 0) upper[i].push(j);
  }
  return (rhs: Float64Array) => {
    const result = rhs.slice();
    for (let k = 0; k < size; k++) {
      const value = result[k];
      result[k] = result[pivots[k]];
      result[pivots[k]] = value;
    }
    for (let i = 0; i < size; i++) {
      for (const j of lower[i]) result[i] -= matrix[i * size + j] * result[j];
    }
    for (let i = size - 1; i >= 0; i--) {
      for (const j of upper[i]) result[i] -= matrix[i * size + j] * result[j];
      result[i] /= matrix[i * size + i];
    }
    return result;
  };
}

export function prepare(grid: GridModel, scenario: Scenario) {
  const index = new Map(grid.nodes.map((node, i) => [node.id, i]));
  const outages = new Set(scenario.outages ?? []);
  const active = grid.nodes.map(node => !outages.has(node.id));
  const adjacency: number[][] = grid.nodes.map(() => []);
  const edges = grid.lines.map(line => {
    const from = index.get(line.from), to = index.get(line.to);
    if (from === undefined || to === undefined) throw new Error(`Unknown endpoint on ${line.id}`);
    if (!(line.reactancePu > 0)) throw new Error(`Non-positive reactance on ${line.id}`);
    const on = active[from] && active[to] && !outages.has(line.id);
    if (on) { adjacency[from].push(to); adjacency[to].push(from); }
    return { from, to, on };
  });
  let slack = -1;
  for (let i = 0; i < grid.nodes.length; i++) {
    if (active[i] && grid.nodes[i].kind === 'plant' &&
      (slack < 0 || grid.nodes[i].capacityMw > grid.nodes[slack].capacityMw)) slack = i;
  }
  // An import can provide the angle reference when no plant remains in service.
  if (slack < 0) slack = grid.nodes.findIndex((node, i) => active[i] && node.kind === 'import');
  const connected = grid.nodes.map(() => false);
  const queue = slack < 0 ? [] : [slack];
  if (slack >= 0) connected[slack] = true;
  for (let q = 0; q < queue.length; q++) for (const neighbor of adjacency[queue[q]]) {
    if (!connected[neighbor]) { connected[neighbor] = true; queue.push(neighbor); }
  }
  const reduced = new Int32Array(grid.nodes.length).fill(-1);
  let size = 0;
  connected.forEach((on, i) => { if (on && i !== slack) reduced[i] = size++; });
  const matrix = new Float64Array(size * size);
  edges.forEach((edge, i) => {
    edge.on = edge.on && connected[edge.from] && connected[edge.to];
    if (!edge.on) return;
    const a = reduced[edge.from], b = reduced[edge.to], y = 1 / grid.lines[i].reactancePu;
    if (a >= 0) matrix[a * size + a] += y;
    if (b >= 0) matrix[b * size + b] += y;
    if (a >= 0 && b >= 0) { matrix[a * size + b] -= y; matrix[b * size + a] -= y; }
  });
  const solve = factor(matrix, size);
  const imports = grid.nodes.map((node, i) => connected[i] && node.kind === 'import'
    ? Math.max(0, Math.min(node.importMw ?? 0, node.capacityMw)) : 0);
  const plants = grid.nodes.map((node, i) => connected[i] && node.kind === 'plant' ? node.capacityMw : 0);
  const importTotal = imports.reduce((a, b) => a + b, 0);
  const plantTotal = plants.reduce((a, b) => a + b, 0);
  function flows(injectionsMw: ArrayLike<number>): Float64Array {
    const rhs = new Float64Array(size);
    reduced.forEach((r, i) => { if (r >= 0) rhs[r] = injectionsMw[i] / 100; });
    const angles = solve(rhs);
    return Float64Array.from(edges, (edge, i) => {
      if (!edge.on) return 0;
      const a = reduced[edge.from], b = reduced[edge.to];
      return 100 * ((a < 0 ? 0 : angles[a]) - (b < 0 ? 0 : angles[b])) / grid.lines[i].reactancePu;
    });
  }
  function throughput(local: ArrayLike<number>, lineFlows: ArrayLike<number>): Float64Array {
    const loads = Float64Array.from(local);
    edges.forEach((edge, i) => {
      if (!edge.on) return;
      const line = grid.lines[i];
      if (grid.nodes[edge.from].kind === 'substation' && line.voltageKv < grid.nodes[edge.from].voltageKv) loads[edge.from] += lineFlows[i];
      if (grid.nodes[edge.to].kind === 'substation' && line.voltageKv < grid.nodes[edge.to].voltageKv) loads[edge.to] -= lineFlows[i];
    });
    return loads;
  }
  return { index, active, connected, edges, imports, plants, importTotal, plantTotal, flows, throughput };
}
export type Topology = ReturnType<typeof prepare>;
