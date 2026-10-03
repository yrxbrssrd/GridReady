import type { CSSProperties, ReactNode } from 'react';
import type { DayType } from '../types/grid';

export interface TopBarProps {
  title: string;
  subtitle?: string;
  /** Slot for controls, e.g. ScenarioControls. */
  right?: ReactNode;
  className?: string;
}

export function TopBar({ title, subtitle, right, className }: TopBarProps) {
  return (
    <header className={`gr-topbar ${className ?? ''}`}>
      <div className="gr-topbar__brand">
        <svg className="gr-topbar__logo" width="16" height="16" viewBox="0 0 16 16" aria-hidden="true">
          <rect width="16" height="16" fill="#4c9eff" />
          <path d="M9 2.5L4.5 9h3L7 13.5 11.5 7h-3L9 2.5z" fill="#0d0f12" />
        </svg>
        <span className="gr-topbar__title">{title}</span>
        {subtitle && <span className="gr-topbar__subtitle">{subtitle}</span>}
      </div>
      {right && <div className="gr-topbar__right">{right}</div>}
    </header>
  );
}

export interface ScenarioControlsProps {
  dayType: DayType;
  demandScale: number;
  onChange(patch: Partial<{ dayType: DayType; demandScale: number }>): void;
}

export const DAY_TYPE_LABELS: Record<DayType, string> = {
  summer_peak: 'Summer peak',
  typical: 'Typical day',
  winter: 'Winter',
};

export const DEMAND_SCALE_MIN = 0.8;
export const DEMAND_SCALE_MAX = 1.5;

export function ScenarioControls({ dayType, demandScale, onChange }: ScenarioControlsProps) {
  const pct = ((demandScale - DEMAND_SCALE_MIN) / (DEMAND_SCALE_MAX - DEMAND_SCALE_MIN)) * 100;
  return (
    <div className="gr-scenario">
      <label className="gr-scenario__field">
        <span className="gr-label">Day</span>
        <select className="gr-select" value={dayType} onChange={(e) => onChange({ dayType: e.target.value as DayType })}>
          {(Object.keys(DAY_TYPE_LABELS) as DayType[]).map((d) => (
            <option key={d} value={d}>
              {DAY_TYPE_LABELS[d]}
            </option>
          ))}
        </select>
      </label>
      <label className="gr-scenario__field gr-scenario__field--scale">
        <span className="gr-label">Base demand</span>
        <input
          type="range"
          className="gr-range"
          min={DEMAND_SCALE_MIN}
          max={DEMAND_SCALE_MAX}
          step={0.05}
          value={demandScale}
          style={{ '--fill': `${pct}%` } as CSSProperties}
          onChange={(e) => onChange({ demandScale: Number(e.target.value) })}
        />
        <span className="gr-scenario__value">×{demandScale.toFixed(2)}</span>
      </label>
    </div>
  );
}
