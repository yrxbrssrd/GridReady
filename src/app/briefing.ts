import type { DataCenter, FeasibilityReport, GridModel, SimulationResult } from '../types/grid';
import { elementName, fmtHkdM, fmtWindow } from '../ui';

const FIX_KINDS = new Set(['transfer_load', 'upgrade_substation', 'reinforce_line', 'new_line']);

export interface BriefingFacts {
  dataCenter: string;
  sizeMw: number;
  connectsAt: string;
  verdict: string;
  availableMw: number;
  overloads: { equipment: string; peakPercent: number; window: string }[];
  fixes: { action: string; costHkd: string; months: number }[];
  totalFixCostHkd: string;
  longestLeadMonths: number;
  riskPerDayIfUnfixedHkd: string | null;
  worstPeakAfterFixesPercent: number | null;
}

/** Plain facts for the briefing: rounded, named, no ids, so a model can't misread them. */
export function briefingFacts(
  grid: GridModel,
  dc: DataCenter,
  report: FeasibilityReport,
  after: SimulationResult | null,
  riskPerDayHkd: number,
): BriefingFacts {
  const fixes = report.recommendations.filter((r) => FIX_KINDS.has(r.kind));
  const overloads = report.violations.filter((v) => v.severity === 'overload');
  const worstAfter = after ? Math.max(0, ...overloads.map((v) => after.peakUtilization[v.elementId] ?? 0)) : null;
  return {
    dataCenter: dc.name,
    sizeMw: Math.round(dc.capacityMw),
    connectsAt: elementName(grid, dc.connectNodeId),
    verdict: { feasible: 'fits today', feasible_with_upgrades: 'fits only after network fixes', infeasible: 'does not fit' }[report.verdict],
    availableMw: Math.round(report.hostingCapacityMw),
    overloads: overloads.slice(0, 4).map((v) => ({
      equipment: elementName(grid, v.elementId),
      peakPercent: Math.round(v.peakUtilization * 100),
      window: fmtWindow(v.startStep, v.endStep),
    })),
    fixes: fixes.slice(0, 4).map((r) => ({ action: r.title, costHkd: fmtHkdM(r.costHkdM), months: r.leadTimeMonths })),
    totalFixCostHkd: fmtHkdM(fixes.reduce((s, r) => s + r.costHkdM, 0)),
    longestLeadMonths: fixes.reduce((m, r) => Math.max(m, r.leadTimeMonths), 0),
    riskPerDayIfUnfixedHkd: riskPerDayHkd > 0 ? fmtHkdM(riskPerDayHkd / 1e6) : null,
    worstPeakAfterFixesPercent: worstAfter === null ? null : Math.round(worstAfter * 100),
  };
}

/** The rule-based briefing: always available, and the fallback whenever the AI text fails validation. */
export function rulesBriefing(f: BriefingFacts): string {
  const parts: string[] = [];
  if (f.verdict === 'fits today') {
    parts.push(`${f.dataCenter} (${f.sizeMw} MW) can connect at ${f.connectsAt} today; the grid has ${f.availableMw} MW available there.`);
  } else {
    const o = f.overloads[0];
    parts.push(
      `${f.dataCenter} (${f.sizeMw} MW) ${f.verdict} at ${f.connectsAt}: only ${f.availableMw} MW is available` +
        (o ? `, and ${o.equipment} would run at ${o.peakPercent}% of its rating (${o.window}).` : '.'),
    );
    if (f.fixes.length) parts.push(`The proposed network fixes cost about ${f.totalFixCostHkd} and take about ${f.longestLeadMonths} months.`);
    if (f.riskPerDayIfUnfixedHkd) parts.push(`Connecting without them would risk about ${f.riskPerDayIfUnfixedHkd} a day in outages and equipment wear.`);
  }
  parts.push('These are planning estimates from public data; the next step is a CLP connection study on real network data.');
  return parts.join(' ');
}

export interface Briefing {
  text: string;
  source: 'llm' | 'rules';
}

/** Asks the server for an AI briefing; falls back to the rules text offline, on errors, or on static hosting. */
export async function fetchBriefing(facts: BriefingFacts): Promise<Briefing> {
  const rules = rulesBriefing(facts);
  try {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 25_000);
    const response = await fetch(`${import.meta.env.BASE_URL}api/briefing`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ facts, rules }),
      signal: controller.signal,
    });
    clearTimeout(timer);
    if (!response.ok) return { text: rules, source: 'rules' };
    const body = (await response.json()) as Partial<Briefing>;
    return typeof body.text === 'string' && (body.source === 'llm' || body.source === 'rules') ? { text: body.text, source: body.source } : { text: rules, source: 'rules' };
  } catch {
    return { text: rules, source: 'rules' };
  }
}
