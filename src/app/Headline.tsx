import type { DataCenter, FeasibilityReport, GridModel, SimulationResult } from '../types/grid';
import { fmtHkdM, fmtMw, fmtWindow } from '../ui';

const FIX_KINDS = new Set(['transfer_load', 'upgrade_substation', 'reinforce_line', 'new_line']);

interface HeadlineProps {
  grid: GridModel;
  dc: DataCenter;
  report: FeasibilityReport;
  after: SimulationResult | null;
  /** Estimated daily cost (CLP plus customers' outage risk) if connected without fixes. */
  riskPerDayHkd?: number;
}

/** ISA-101 Level 1: the answer in one sentence, before any other number. */
export function Headline({ grid, dc, report, after, riskPerDayHkd = 0 }: HeadlineProps) {
  const site = grid.nodes.find((n) => n.id === dc.connectNodeId)?.name ?? dc.connectNodeId;
  const overloads = report.violations.filter((v) => v.severity === 'overload');
  const fixes = report.recommendations.filter((r) => FIX_KINDS.has(r.kind));
  const cost = fixes.reduce((s, r) => s + r.costHkdM, 0);
  const months = fixes.reduce((m, r) => Math.max(m, r.leadTimeMonths), 0);
  const first = overloads[0];

  let tone: 'ok' | 'warn' | 'bad' = 'ok';
  let text: string;
  let sub: string;
  if (after) {
    const clear = overloads.every((v) => (after.peakUtilization[v.elementId] ?? 0) <= 1);
    tone = clear ? 'ok' : 'warn';
    text = clear ? `With the proposed fixes, ${fmtMw(dc.capacityMw)} fits at ${site}.` : `The fixes help, but some equipment is still over its rating.`;
    sub = `${fixes.length} network fix${fixes.length === 1 ? '' : 'es'} · ${fmtHkdM(cost)} · about ${months} months`;
  } else if (report.verdict === 'feasible') {
    text = `${fmtMw(dc.capacityMw)} fits at ${site} today.`;
    sub = `${fmtMw(Math.max(0, report.hostingCapacityMw - dc.capacityMw))} of spare capacity left here`;
  } else {
    tone = report.verdict === 'infeasible' ? 'bad' : 'warn';
    text = `${fmtMw(dc.capacityMw)} does not fit at ${site} today.`;
    sub = first
      ? `${overloads.length} overload${overloads.length === 1 ? '' : 's'}, worst ${fmtWindow(first.startStep, first.endStep)}` +
        (fixes.length ? ` · fixable for ${fmtHkdM(cost)} in about ${months} months` : '')
      : `${fmtMw(report.hostingCapacityMw)} available here`;
  }
  return (
    <div className={`headline headline--${tone}`}>
      <p className="headline-text">{text}</p>
      <p className="headline-sub mono">{sub}</p>
      {riskPerDayHkd > 0 && (
        <p className="headline-risk mono">Connecting without fixes: about {fmtHkdM(riskPerDayHkd / 1e6)} a day in outage risk and equipment wear (estimate).</p>
      )}
    </div>
  );
}
