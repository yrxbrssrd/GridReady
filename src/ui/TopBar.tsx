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
        <svg className="gr-topbar__logo" width="26" height="26" viewBox="0 0 26 26" aria-hidden="true">
          <rect x="0.5" y="0.5" width="25" height="25" rx="7.5" fill="url(#gr-logo-grad)" />
          <path d="M14.2 5L7.5 14.2h4.6L11 21l7.5-9.6h-4.7L14.2 5z" fill="#0b0f14" />
          <defs>
            <linearGradient id="gr-logo-grad" x1="0" y1="0" x2="26" y2="26">
              <stop offset="0%" stopColor="#4da3ff" />
              <stop offset="100%" stopColor="#2ecc71" />
            </linearGradient>
          </defs>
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
