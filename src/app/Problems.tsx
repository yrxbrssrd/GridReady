import { memo } from 'react';
import type { GridModel, SimulationResult, Violation } from '../types/grid';
import { OVERLOAD_UTILIZATION, STEPS_PER_DAY } from '../types/grid';
import { elementName, fmtHkdM, fmtPct, fmtWindow, utilColor } from '../ui';
import type { OverloadCost } from '../costs/overload';

export interface Problem {
  id: string;
  kind: 'node' | 'line';
  peak: number;
  severity: 'warning' | 'overload';
  startStep: number;
  endStep: number;
}

export function problemsFromViolations(violations: Violation[]): Problem[] {
  return violations.map((v) => ({
    id: v.elementId,
    kind: v.elementType,
    peak: v.peakUtilization,
    severity: v.severity,
    startStep: v.startStep,
    endStep: v.endStep,
  }));
}

interface ProblemsProps {
  grid: GridModel;
  problems: Problem[];
  before: SimulationResult;
  after: SimulationResult | null;
  step: number;
  selectedId: string | null;
  onSelect(id: string, kind: 'node' | 'line'): void;
  onHover(id: string | null): void;
  emptyText: string;
  /** Daily cost of running each element over its rating, by element id (only those over rating). */
  costs?: Map<string, OverloadCost>;
}

const W = 160;
const H = 34;
const MAX_U = 1.6;

function path(sim: SimulationResult, id: string, kind: 'node' | 'line'): string {
  let d = '';
  for (let i = 0; i < STEPS_PER_DAY; i++) {
    const s = sim.steps[i];
    const u = (kind === 'node' ? s?.nodes[id]?.utilization : s?.lines[id]?.utilization) ?? 0;
    const x = (i / (STEPS_PER_DAY - 1)) * W;
    const y = H - (Math.min(u, MAX_U) / MAX_U) * H;
    d += `${i ? 'L' : 'M'}${x.toFixed(1)},${y.toFixed(1)}`;
  }
  return d;
}

/** One card per problem element: name, peak, window, and its load across the day. */
export const Problems = memo(function Problems({ grid, problems, before, after, step, selectedId, onSelect, onHover, emptyText, costs }: ProblemsProps) {
  if (problems.length === 0) return <p className="problems-empty">{emptyText}</p>;
  const limitY = H - (OVERLOAD_UTILIZATION / MAX_U) * H;
  const cursorX = (step / (STEPS_PER_DAY - 1)) * W;
  return (
    <ul className="problems">
      {problems.map((p) => {
        const fixed = after ? Math.max(...after.steps.map((s) => (p.kind === 'node' ? s.nodes[p.id]?.utilization : s.lines[p.id]?.utilization) ?? 0)) : null;
        const resolved = p.severity === 'overload' && fixed !== null && fixed <= OVERLOAD_UTILIZATION;
        const tone = resolved ? 'resolved' : p.severity === 'overload' ? 'bad' : 'warn';
        return (
          <li key={p.id}>
            <button
              className={`problem problem--${tone} ${selectedId === p.id ? 'is-on' : ''}`}
              onClick={() => onSelect(p.id, p.kind)}
              onMouseEnter={() => onHover(p.id)}
              onMouseLeave={() => onHover(null)}
            >
              <span className="problem-head">
                <span className="problem-name">{elementName(grid, p.id)}</span>
                {resolved && <span className="problem-tag">Fixed</span>}
                <span className="problem-pct mono" style={{ color: utilColor(p.peak) }}>
                  {fmtPct(p.peak)}
                </span>
              </span>
              <span className="problem-meta mono">
                {p.kind === 'line' ? 'Line' : 'Substation'} · {fmtWindow(p.startStep, p.endStep)}
                {fixed !== null && (
                  <span className="problem-fixed" style={{ color: utilColor(fixed) }}>
                    {' '}→ {fmtPct(fixed)}
                  </span>
                )}
              </span>
              {costs?.get(p.id) && !resolved && <CostLine cost={costs.get(p.id)!} />}
              <svg className="problem-spark" viewBox={`0 0 ${W} ${H}`} preserveAspectRatio="none" aria-hidden="true">
                <line x1="0" x2={W} y1={limitY} y2={limitY} className="problem-limit" />
                <path d={path(before, p.id, p.kind)} className={after ? 'problem-before is-ghost' : 'problem-before'} />
                {after && <path d={path(after, p.id, p.kind)} className="problem-after" />}
                <line x1={cursorX} x2={cursorX} y1="0" y2={H} className="problem-cursor" />
              </svg>
            </button>
          </li>
        );
      })}
    </ul>
  );
});

const hkd = (v: number) => (v >= 1e5 ? fmtHkdM(v / 1e6) : `HK$${Math.round(v / 1000)}k`);

/** Cost of running this element as is, for one day. */
function CostLine({ cost }: { cost: OverloadCost }) {
  if (cost.clpHkd <= 0 && cost.customerRiskHkd <= 0) return null;
  return (
    <span className="problem-cost mono" title={`Trip risk ${Math.round(cost.tripProbability * 100)}% today. Estimate; see How it works.`}>
      <span>CLP {hkd(cost.clpHkd)}</span>
      <span className="dim">·</span>
      <span>outage risk {hkd(cost.customerRiskHkd)}</span>
      <span className="dim">/day</span>
    </span>
  );
}
