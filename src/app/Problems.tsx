import { memo } from 'react';
import type { GridModel, SimulationResult, Violation } from '../types/grid';
import { OVERLOAD_UTILIZATION, STEPS_PER_DAY } from '../types/grid';
import { elementName, fmtPct, fmtWindow, utilColor } from '../ui';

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
export const Problems = memo(function Problems({ grid, problems, before, after, step, selectedId, onSelect, onHover, emptyText }: ProblemsProps) {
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
