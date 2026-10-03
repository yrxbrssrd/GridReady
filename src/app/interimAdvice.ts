// Stand-in for src/assistant (T-11, GPT). Builds the Assistant tab bullets from the report until advise() lands.
import type { DataCenter, FeasibilityReport, GridModel } from '../types/grid';
import { fmtHkdM, fmtMw, fmtWindow } from '../ui';

export interface AdviceLine {
  text: string;
  refIds?: string[];
}

const FIX_KINDS = new Set(['transfer_load', 'upgrade_substation', 'reinforce_line', 'new_line']);

export function interimAdvice(grid: GridModel, dc: DataCenter, report: FeasibilityReport): AdviceLine[] {
  const name = (id: string) => grid.nodes.find((n) => n.id === id)?.name ?? grid.lines.find((l) => l.id === id)?.id ?? id;
  const site = name(dc.connectNodeId);
  const lines: AdviceLine[] = [];
  const fits = report.verdict === 'feasible';
  lines.push({
    text: fits
      ? `${fmtMw(dc.capacityMw)} fits at ${site} today, with ${fmtMw(Math.max(0, report.hostingCapacityMw - dc.capacityMw))} to spare.`
      : `${fmtMw(dc.capacityMw)} does not fit at ${site} today: ${fmtMw(report.hostingCapacityMw)} is available.`,
  });
  const worst = report.violations[0];
  if (worst) {
    lines.push({
      text: `${name(worst.elementId)} is the binding constraint, peaking at ${Math.round(worst.peakUtilization * 100)}% (${fmtWindow(worst.startStep, worst.endStep)}).`,
      refIds: [worst.elementId],
    });
  }
  const fixes = report.recommendations.filter((r) => FIX_KINDS.has(r.kind));
  const quick = report.recommendations.find((r) => r.kind === 'transfer_load' || r.kind === 'phase_load');
  if (quick) lines.push({ text: `Start with: ${quick.title}.`, refIds: quick.targetId ? [quick.targetId] : undefined });
  if (fixes.length > 0) {
    const cost = fixes.reduce((s, r) => s + r.costHkdM, 0);
    const months = Math.max(...fixes.map((r) => r.leadTimeMonths));
    lines.push({ text: `Full connection needs ${fixes.length} network fix${fixes.length > 1 ? 'es' : ''}: about ${fmtHkdM(cost)} and ${months} months.` });
  }
  const alt = report.alternatives.find((a) => a.hostingCapacityMw >= dc.capacityMw);
  if (alt && lines.length < 4) lines.push({ text: `Or connect at ${name(alt.nodeId)} (${alt.distanceKm.toFixed(1)} km away), which can host ${fmtMw(alt.hostingCapacityMw)}.` });
  return lines.slice(0, 4);
}
