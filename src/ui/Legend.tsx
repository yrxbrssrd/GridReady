import { UTIL_STOPS } from './colors';

export interface LegendProps {
  className?: string;
}

const MAX_U = UTIL_STOPS[UTIL_STOPS.length - 1][0];

export function Legend({ className }: LegendProps) {
  const gradient = `linear-gradient(90deg, ${UTIL_STOPS.map(([u, c]) => `${c} ${(u / MAX_U) * 100}%`).join(', ')})`;
  return (
    <div className={`gr-legend ${className ?? ''}`} aria-label="Map legend">
      <div className="gr-legend__title">Load vs rating</div>
      <div className="gr-legend__scale" style={{ background: gradient }} />
      <div className="gr-legend__ticks">
        {[0, 0.6, 0.8, 1.0].map((u) => (
          <span key={u} style={{ left: `${(u / MAX_U) * 100}%` }}>
            {Math.round(u * 100)}%
          </span>
        ))}
      </div>
      <div className="gr-legend__items">
        <span className="gr-legend__item">
          <svg width="18" height="18" viewBox="0 0 18 18" aria-hidden="true">
            <rect x="3" y="3" width="12" height="12" rx="2.5" fill="#e6edf3" />
          </svg>
          Power station
        </span>
        <span className="gr-legend__item">
          <svg width="18" height="18" viewBox="0 0 18 18" aria-hidden="true">
            <rect x="4.5" y="4.5" width="9" height="9" rx="1.5" transform="rotate(45 9 9)" fill="#e6edf3" />
          </svg>
          Import
        </span>
        <span className="gr-legend__item">
          <svg width="18" height="18" viewBox="0 0 18 18" aria-hidden="true">
            <circle cx="9" cy="9" r="6" fill="#0b0f14" stroke="#e6edf3" strokeWidth="2.2" />
          </svg>
          400kV substation
        </span>
        <span className="gr-legend__item">
          <svg width="18" height="18" viewBox="0 0 18 18" aria-hidden="true">
            <circle cx="9" cy="9" r="4" fill="#e6edf3" />
          </svg>
          132kV substation
        </span>
        <span className="gr-legend__item">
          <svg width="18" height="18" viewBox="0 0 18 18" aria-hidden="true">
            <path d="M1 9h16" stroke="#8b98a5" strokeWidth="2" strokeDasharray="3 3" />
          </svg>
          Planned
        </span>
        <span className="gr-legend__item" title="Shenzhen (China Southern Grid) and HK Electric. Shown for context, not simulated.">
          <svg width="18" height="18" viewBox="0 0 18 18" aria-hidden="true">
            <path d="M1 9h16" stroke="#59606a" strokeWidth="2" />
            <circle cx="9" cy="9" r="2.5" fill="#59606a" />
          </svg>
          Other grids (context)
        </span>
      </div>
    </div>
  );
}
