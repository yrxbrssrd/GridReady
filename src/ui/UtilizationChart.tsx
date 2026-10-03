import { useId, useState, type CSSProperties } from 'react';
import {
  OVERLOAD_UTILIZATION,
  STEPS_PER_DAY,
  WARNING_UTILIZATION,
  type GridModel,
  type SimulationResult,
  type StepResult,
} from '../types/grid';
import { SERIES_COLORS, SEVERITY_COLORS } from './colors';
import { elementName, fmtMw, fmtPct, stepToTime } from './format';
import { useElementSize } from './useElementSize';

export interface UtilizationChartProps {
  grid: GridModel;
  before: SimulationResult;
  after?: SimulationResult | null;
  /** Up to 5 node or line ids, one line each. Extra ids are ignored. */
  elementIds: string[];
  currentStep?: number;
  /** Total height in px including the legend row. Default 280. */
  height?: number;
  onStepClick?(step: number): void;
  className?: string;
}

const MAX_SERIES = 5;
const PAD = { l: 42, r: 14, t: 12, b: 24 };

function utilAt(result: SimulationResult, step: number, id: string): number {
  const s = result.steps[step];
  return s?.nodes[id]?.utilization ?? s?.lines[id]?.utilization ?? 0;
}

function series(result: SimulationResult, id: string): number[] {
  return Array.from({ length: STEPS_PER_DAY }, (_, i) => utilAt(result, i, id));
}

/** Path data as a CSS `d` value too, so the browser can animate between before and after. */
function pathStyle(d: string): CSSProperties {
  return { d: `path("${d}")` } as CSSProperties;
}

export function UtilizationChart({
  grid,
  before,
  after,
  elementIds,
  currentStep,
  height = 280,
  onStepClick,
  className,
}: UtilizationChartProps) {
  const [plotRef, { width, height: plotH }] = useElementSize<HTMLDivElement>();
  const [hover, setHover] = useState<number | null>(null);
  const clipId = useId();

  const ids = elementIds.slice(0, MAX_SERIES);
  const beforeSeries = ids.map((id) => series(before, id));
  const afterSeries = after ? ids.map((id) => series(after, id)) : null;

  const dataMax = Math.max(0, ...beforeSeries.flat(), ...(afterSeries?.flat() ?? []));
  const yMax = Math.max(1.2, Math.ceil(dataMax * 1.08 * 10) / 10);
  const tickStep = yMax > 1.6 ? 0.4 : 0.2;
  const ticks: number[] = [];
  for (let t = 0; t <= yMax + 1e-9; t += tickStep) ticks.push(Math.round(t * 100) / 100);

  const chartH = Math.max(80, plotH);
  const innerW = Math.max(10, width - PAD.l - PAD.r);
  const innerH = chartH - PAD.t - PAD.b;
  const x = (step: number) => PAD.l + ((step + 0.5) / STEPS_PER_DAY) * innerW;
  const y = (u: number) => PAD.t + innerH - (Math.min(u, yMax) / yMax) * innerH;
  const toPath = (values: number[]) =>
    values.map((v, i) => `${i === 0 ? 'M' : 'L'}${x(i).toFixed(1)} ${y(v).toFixed(1)}`).join(' ');

  const stepFromEvent = (e: { currentTarget: SVGRectElement; clientX: number }) => {
    const rect = e.currentTarget.ownerSVGElement!.getBoundingClientRect();
    const px = e.clientX - rect.left - PAD.l;
    return Math.max(0, Math.min(STEPS_PER_DAY - 1, Math.floor((px / innerW) * STEPS_PER_DAY)));
  };

  const peakBefore = Math.max(0, ...beforeSeries.flat());
  const peakAfter = afterSeries ? Math.max(0, ...afterSeries.flat()) : null;
  const shown = afterSeries ?? beforeSeries;

  const tooltipStep = hover;
  const tooltipLeft = tooltipStep === null ? 0 : x(tooltipStep);
  const tooltipFlip = tooltipLeft > width - 220;

  return (
    <div className={`gr-chart ${className ?? ''}`} style={{ height }}>
      <div className="gr-chart__head">
        <div className="gr-chart__legend">
          {ids.map((id, i) => (
            <span key={id} className="gr-chart__key">
              <i style={{ background: SERIES_COLORS[i] }} />
              {elementName(grid, id)}
            </span>
          ))}
        </div>
        <div className="gr-chart__peak">
          {afterSeries && (
            <span className="gr-chart__key gr-chart__key--style">
              <svg width="18" height="6" aria-hidden="true"><path d="M1 3h16" stroke="currentColor" strokeWidth="2" strokeDasharray="3 3" /></svg>
              before
              <svg width="18" height="6" aria-hidden="true"><path d="M1 3h16" stroke="currentColor" strokeWidth="2.4" /></svg>
              after
            </span>
          )}
          <span className="gr-chart__peak-label">Worst peak</span>
          <span className="gr-chart__peak-value" style={{ color: peakColor(peakBefore) }}>{fmtPct(peakBefore)}</span>
          {peakAfter !== null && (
            <>
              <span className="gr-chart__peak-arrow">→</span>
              <span className="gr-chart__peak-value gr-chart__peak-value--after" style={{ color: peakColor(peakAfter) }}>
                {fmtPct(peakAfter)}
              </span>
            </>
          )}
        </div>
      </div>

      <div className="gr-chart__plot" ref={plotRef}>
        <svg className="gr-chart__svg" width={width} height={chartH} role="img" aria-label="Utilization across the day">
          <defs>
            <clipPath id={clipId}>
              <rect x={PAD.l} y={PAD.t - 2} width={innerW} height={innerH + 4} />
            </clipPath>
            <linearGradient id={`${clipId}-band`} x1="0" y1="0" x2="0" y2="1">
              <stop offset="0%" stopColor={SEVERITY_COLORS.overload} stopOpacity={0.2} />
              <stop offset="100%" stopColor={SEVERITY_COLORS.overload} stopOpacity={0.06} />
            </linearGradient>
          </defs>

          <rect x={PAD.l} y={y(yMax)} width={innerW} height={y(OVERLOAD_UTILIZATION) - y(yMax)} fill={`url(#${clipId}-band)`} />

          {ticks.map((t) => (
            <g key={t}>
              {t !== WARNING_UTILIZATION && t !== OVERLOAD_UTILIZATION && (
                <line x1={PAD.l} x2={PAD.l + innerW} y1={y(t)} y2={y(t)} className="gr-chart__grid" />
              )}
              <text x={PAD.l - 8} y={y(t)} className="gr-chart__ylabel" dy="0.32em" textAnchor="end">
                {Math.round(t * 100)}%
              </text>
            </g>
          ))}
          <line x1={PAD.l} x2={PAD.l + innerW} y1={y(WARNING_UTILIZATION)} y2={y(WARNING_UTILIZATION)} stroke={SEVERITY_COLORS.warning} className="gr-chart__ref" />
          <line x1={PAD.l} x2={PAD.l + innerW} y1={y(OVERLOAD_UTILIZATION)} y2={y(OVERLOAD_UTILIZATION)} stroke={SEVERITY_COLORS.overload} className="gr-chart__ref" />
          <text x={PAD.l + 6} y={y(OVERLOAD_UTILIZATION) - 6} className="gr-chart__reflabel" fill={SEVERITY_COLORS.overload}>
            Overload
          </text>

          {[0, 12, 24, 36, 48].map((s) => {
            const px = PAD.l + (s / STEPS_PER_DAY) * innerW;
            return (
              <text key={s} x={px} y={chartH - 6} className="gr-chart__xlabel" textAnchor={s === 0 ? 'start' : s === 48 ? 'end' : 'middle'}>
                {stepToTime(s)}
              </text>
            );
          })}

          <g clipPath={`url(#${clipId})`}>
            {ids.map((id, i) => {
              const d = toPath(beforeSeries[i]);
              return (
                <path
                  key={`ghost-${id}`}
                  className={`gr-chart__ghost ${afterSeries ? 'is-visible' : ''}`}
                  d={d}
                  style={pathStyle(d)}
                  stroke={SERIES_COLORS[i]}
                />
              );
            })}
            {ids.map((id, i) => {
              const d = toPath(shown[i]);
              return <path key={`line-${id}`} className="gr-chart__line" d={d} style={pathStyle(d)} stroke={SERIES_COLORS[i]} />;
            })}
          </g>

          {currentStep !== undefined && (
            <g className="gr-chart__cursor" style={{ transform: `translateX(${x(currentStep)}px)` }}>
              <line x1={0} x2={0} y1={PAD.t} y2={PAD.t + innerH} />
              {ids.map((id, i) => (
                <circle key={id} cx={0} cy={y(shown[i][currentStep] ?? 0)} r={3.5} fill={SERIES_COLORS[i]} className="gr-chart__dot" />
              ))}
            </g>
          )}
          {hover !== null && hover !== currentStep && (
            <line x1={x(hover)} x2={x(hover)} y1={PAD.t} y2={PAD.t + innerH} className="gr-chart__hover" />
          )}

          <rect
            x={PAD.l}
            y={PAD.t}
            width={innerW}
            height={innerH}
            fill="transparent"
            style={{ cursor: onStepClick ? 'pointer' : 'crosshair' }}
            onPointerMove={(e) => setHover(stepFromEvent(e))}
            onPointerLeave={() => setHover(null)}
            onClick={(e) => onStepClick?.(stepFromEvent(e))}
          />
        </svg>

        {tooltipStep !== null && (
          <div
            className="gr-chart__tooltip"
            style={{
              left: tooltipFlip ? undefined : tooltipLeft + 12,
              right: tooltipFlip ? width - tooltipLeft + 12 : undefined,
              top: PAD.t,
            }}
          >
            <div className="gr-chart__tooltip-time">
              {stepToTime(tooltipStep)}–{stepToTime(tooltipStep + 1)}
            </div>
            {ids.map((id, i) => {
              const b = beforeSeries[i][tooltipStep];
              const a = afterSeries?.[i][tooltipStep];
              return (
                <div key={id} className="gr-chart__tooltip-row">
                  <i style={{ background: SERIES_COLORS[i] }} />
                  <span className="gr-chart__tooltip-name">{elementName(grid, id)}</span>
                  <span className="gr-chart__tooltip-val" style={{ color: peakColor(b) }}>{fmtPct(b)}</span>
                  {a !== undefined && (
                    <>
                      <span className="gr-chart__tooltip-arrow">→</span>
                      <span className="gr-chart__tooltip-val" style={{ color: peakColor(a) }}>{fmtPct(a)}</span>
                    </>
                  )}
                </div>
              );
            })}
          </div>
        )}
      </div>
    </div>
  );
}

function peakColor(u: number): string {
  if (u > OVERLOAD_UTILIZATION) return SEVERITY_COLORS.overload;
  if (u >= WARNING_UTILIZATION) return SEVERITY_COLORS.warning;
  return 'var(--text)';
}

export interface MiniDemandChartProps {
  /** Pass a simulation's steps, or the demand values directly. */
  steps?: StepResult[];
  demand?: number[];
  currentStep?: number;
  height?: number;
  color?: string;
  className?: string;
}

/** Sparkline of total demand over the day. Stretches to its container width. */
export function MiniDemandChart({ steps, demand, currentStep, height = 36, color = 'var(--accent)', className }: MiniDemandChartProps) {
  const gradId = useId();
  const values = demand ?? steps?.map((s) => s.totalDemandMw) ?? [];
  if (values.length < 2) return null;
  const max = Math.max(...values);
  const min = Math.min(...values) * 0.85;
  const W = 480;
  const H = 100;
  const px = (i: number) => (i / (values.length - 1)) * W;
  const py = (v: number) => H - ((v - min) / (max - min || 1)) * (H - 6) - 3;
  const line = values.map((v, i) => `${i === 0 ? 'M' : 'L'}${px(i).toFixed(1)} ${py(v).toFixed(1)}`).join(' ');
  const peakIndex = values.indexOf(max);
  return (
    <svg
      className={`gr-spark ${className ?? ''}`}
      viewBox={`0 0 ${W} ${H}`}
      preserveAspectRatio="none"
      width="100%"
      height={height}
      role="img"
      aria-label={`Total demand, peak ${fmtMw(max)} at ${stepToTime(peakIndex)}`}
    >
      <defs>
        <linearGradient id={gradId} x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stopColor={color} stopOpacity={0.35} />
          <stop offset="100%" stopColor={color} stopOpacity={0} />
        </linearGradient>
      </defs>
      <path d={`${line} L${W} ${H} L0 ${H} Z`} fill={`url(#${gradId})`} />
      <path d={line} fill="none" stroke={color} strokeWidth={1.5} vectorEffect="non-scaling-stroke" />
      {currentStep !== undefined && (
        <line x1={px(currentStep)} x2={px(currentStep)} y1={0} y2={H} stroke="var(--text)" strokeOpacity={0.5} vectorEffect="non-scaling-stroke" />
      )}
    </svg>
  );
}
