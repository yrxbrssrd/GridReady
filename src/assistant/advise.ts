import type { DataCenter, FeasibilityReport, GridModel, Recommendation, Violation } from '../types/grid';
import { elementName, fmtHkdM, fmtMonths, fmtMw, fmtPct, stepToTime } from '../ui/format';

export interface AdviceInput {
  grid: GridModel;
  dataCenter: DataCenter;
  report: FeasibilityReport;
  /** Remaining headroom with this data centre in the scenario, from siteHostingCapacity. */
  local?: { availableMw: number; limitedBy: 'site' | 'feeder' | 'primary' | 'backbone' };
}

export interface Advice {
  kind: 'verdict' | 'constraint' | 'action' | 'alternative' | 'caveat';
  text: string;
  refIds?: string[];
}

const FIX_KINDS = new Set<Recommendation['kind']>([
  'transfer_load', 'upgrade_substation', 'reinforce_line', 'new_line',
]);
const CAVEAT: Advice = {
  kind: 'caveat', text: 'Ratings are public-data estimates; confirm with a CLP connection study.',
};
const LOCAL_NAMES = { site: 'Local site', feeder: 'Local feeder', primary: 'Primary substation', backbone: 'Backbone' };

/** Shorten only the display name; retain the complete numbers, qualification and highlight ids. */
function named(name: string, sentence: (label: string) => string): string {
  const clean = name.replace(/\s+/g, ' ').replace(/—/g, '–').trim();
  const room = Math.max(1, 110 - sentence('').length);
  return sentence(clean.length <= room ? clean : `${clean.slice(0, room - 1).trimEnd()}…`);
}

function refs(rec: Recommendation): string[] {
  return [...new Set([...(rec.targetId ? [rec.targetId] : []), ...(rec.endpoints ?? []), ...(rec.siteIds ?? [])])];
}

function constraint(grid: GridModel, violation: Violation, feasible: boolean): Advice {
  const prefix = feasible ? 'Next constraint: ' : 'Bottleneck: ';
  // The engine records the longest warning window, not the duration of the peak or overload.
  const window = `${stepToTime(violation.startStep)} to ${stepToTime(violation.endStep + 1)}`;
  const peak = Number.isFinite(violation.peakUtilization) ? fmtPct(violation.peakUtilization) : 'above rating';
  return {
    kind: 'constraint', refIds: [violation.elementId],
    text: named(elementName(grid, violation.elementId), name =>
      `${prefix}${name}, peak ${peak}; warning ${window}.`),
  };
}

function action(input: AdviceInput, rec: Recommendation): Advice {
  const { grid, dataCenter: dc, report } = input;
  const amount = fmtMw(rec.addedCapacityMw);
  const cost = `about ${fmtHkdM(rec.costHkdM)}, ${fmtMonths(rec.leadTimeMonths)}`;
  const target = rec.targetId ? elementName(grid, rec.targetId) : 'the connection';
  let text: string;
  switch (rec.kind) {
    case 'phase_load': {
      // Never round a phased connection up beyond the report's limit.
      const now = Math.floor(Math.min(report.hostingCapacityMw, rec.addedCapacityMw, dc.capacityMw));
      text = report.verdict === 'feasible_with_upgrades'
        ? `Energise up to ${fmtMw(now)} now; phase the rest after the network fixes.`
        : `Energise up to ${fmtMw(now)} now; the remaining load needs further study.`;
      break;
    }
    case 'transfer_load': {
      const destination = rec.endpoints ? elementName(grid, rec.endpoints[1]) : 'a neighbouring substation';
      text = named(destination, name => `Transfer ${amount} to ${name}; ${cost}.`);
      break;
    }
    case 'upgrade_substation':
      text = named(target, name => `Add ${amount} at ${name}; ${cost}.`);
      break;
    case 'reinforce_line':
      text = named(target, name => `Reinforce ${name} by ${amount}; ${cost}.`);
      break;
    case 'new_line': {
      const route = rec.endpoints?.map(id => elementName(grid, id)).join(' – ') ?? target;
      text = named(route, name => `Add a ${amount} link at ${name}; ${cost}.`);
      break;
    }
    case 'connect_elsewhere':
      text = named(target, name => `Study a connection at ${name}; ${cost}.`);
      break;
    case 'onsite_storage':
      text = `Study ${amount} of onsite storage as an alternative; ${cost}.`;
  }
  return { kind: 'action', text, refIds: refs(rec) };
}

/** Pure, offline advice. Report order is retained within each priority group. */
export function advise(input: AdviceInput): Advice[] {
  const { grid, dataCenter: dc, report, local } = input;
  const feasible = report.verdict === 'feasible';
  const spare = Math.max(0, report.hostingCapacityMw - dc.capacityMw);
  const localBinds = local !== undefined && Number.isFinite(local.availableMw)
    && local.availableMw <= spare && local.limitedBy !== 'backbone';
  // District headroom is clamped to zero, so it cannot distinguish a full site from an overloaded one.
  const checkLocal = feasible && localBinds && local.availableMw === 0;
  const connectionRefs = [dc.connectNodeId, ...(dc.connectSiteId ? [dc.connectSiteId] : [])];
  const bullets: Advice[] = [{
    kind: 'verdict', refIds: connectionRefs,
    text: named(elementName(grid, dc.connectNodeId), name => checkLocal
      ? `${fmtMw(dc.capacityMw)} fits the backbone at ${name}; local loading needs a check.`
      : feasible ? `${fmtMw(dc.capacityMw)} fits the model at ${name}.`
        : `${fmtMw(dc.capacityMw)} does not fit at ${name}: ${fmtMw(report.hostingCapacityMw)} available.`),
  }];
  const worst = report.violations.reduce<Violation | undefined>((a, b) =>
    !a || b.peakUtilization > a.peakUtilization ? b : a, undefined);

  if (feasible) {
    bullets.push({
      kind: 'constraint', refIds: connectionRefs,
      text: localBinds
        ? `${LOCAL_NAMES[local.limitedBy]} limits spare capacity to ${fmtMw(Math.max(0, local.availableMw))} after connection.`
        : `${fmtMw(spare)} of headroom remains after connecting this data centre.`,
    });
    bullets.push(worst ? constraint(grid, worst, true) : { ...CAVEAT });
    return bullets;
  }

  if (localBinds) bullets.push({
    kind: 'constraint', refIds: connectionRefs,
    text: `${LOCAL_NAMES[local.limitedBy]} limits the local connection, with ${fmtMw(Math.max(0, local.availableMw))} spare in this scenario.`,
  });
  else if (worst) bullets.push(constraint(grid, worst, false));

  const fixes = report.recommendations.filter(rec => FIX_KINDS.has(rec.kind));
  const quick = report.recommendations.find(rec => rec.kind === 'transfer_load' || rec.kind === 'phase_load');
  if (quick) bullets.push(action(input, quick));
  else if (fixes.length) bullets.push(action(input, fixes[0]));

  if (fixes.length && (fixes.length > 1 || quick?.kind === 'phase_load')) {
    const cost = fmtHkdM(fixes.reduce((sum, rec) => sum + rec.costHkdM, 0));
    const lead = fmtMonths(Math.max(...fixes.map(rec => rec.leadTimeMonths)));
    const count = `${fixes.length} network fix${fixes.length === 1 ? '' : 'es'}`;
    bullets.push({
      kind: 'action', refIds: [...new Set(fixes.flatMap(refs))],
      text: report.verdict === 'feasible_with_upgrades'
        ? `Full connection needs ${count}, about ${cost} and ${lead}.`
        : `Proposed ${count}: about ${cost} and ${lead}; full load still fails.`,
    });
  }

  const alternative = report.alternatives.find(alt => alt.hostingCapacityMw >= dc.capacityMw);
  if (alternative && bullets.length < 4) bullets.push({
    kind: 'alternative', refIds: [alternative.nodeId],
    text: named(elementName(grid, alternative.nodeId), name =>
      `Or use ${name}: ${fmtMw(alternative.hostingCapacityMw)} hosting, ${alternative.distanceKm.toFixed(1)} km away.`),
  });
  if (!quick && !fixes.length && !alternative) {
    const next = report.recommendations[0];
    bullets.push(next ? action(input, next) : {
      kind: 'action', text: 'Request a connection study; this report does not establish a fix for the full load.',
    });
  }
  if (bullets.length < 3) bullets.push({ ...CAVEAT });
  return bullets.slice(0, 4);
}
