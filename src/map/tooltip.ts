import type { GridLine, GridNode, StepResult } from '../types/grid';
import { utilizationColor } from './geo';

const KIND_LABEL: Record<GridNode['kind'], string> = {
  plant: 'Power station',
  import: 'Import',
  substation: 'Substation',
};

function esc(s: string): string {
  return s.replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);
}

const mw = (v: number) => `${Math.round(v).toLocaleString('en-US')} MW`;

function row(label: string, value: string): string {
  return `<div class="gm-tt-row"><span>${label}</span><span>${value}</span></div>`;
}

function utilRows(u: number | undefined): string {
  if (u === undefined) return '';
  const color = utilizationColor(u);
  const pct = `<b style="color:${color}">${Math.round(u * 100)}%</b>`;
  const bar = `<div class="gm-tt-bar"><i style="width:${Math.min(100, u * 100)}%;background:${color}"></i></div>`;
  return row('Utilization', pct) + bar;
}

export function nodeTooltip(node: GridNode, step: StepResult | null): string {
  const s = step?.nodes[node.id];
  const sub = `${KIND_LABEL[node.kind]} · ${node.voltageKv} kV${node.planned ? ' · planned' : ''}`;
  let body = '';
  if (s) {
    body += node.kind === 'substation' ? row('Load', mw(s.loadMw)) : row('Output', mw(s.generationMw));
  }
  body += row(node.kind === 'substation' ? 'Firm capacity' : 'Capacity', mw(node.capacityMw));
  body += utilRows(s?.utilization);
  return `<div class="gm-tt-title">${esc(node.name)}</div><div class="gm-tt-sub">${sub}</div>${body}`;
}

export function lineTooltip(line: GridLine, from: GridNode | undefined, to: GridNode | undefined, step: StepResult | null): string {
  const s = step?.lines[line.id];
  const title = `${esc(from?.name ?? line.from)} ↔ ${esc(to?.name ?? line.to)}`;
  const sub = `Line · ${line.voltageKv} kV · ${line.lengthKm.toFixed(1)} km${line.planned ? ' · planned' : ''}`;
  let body = '';
  if (s) body += row('Flow', mw(Math.abs(s.flowMw)));
  body += row('Rating', mw(line.capacityMw));
  body += utilRows(s?.utilization);
  return `<div class="gm-tt-title">${title}</div><div class="gm-tt-sub">${sub}</div>${body}`;
}
