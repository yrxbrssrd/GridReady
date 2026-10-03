import { useState } from 'react';
import type { DataCenter, FeasibilityReport, GridModel, SimulationResult } from '../types/grid';
import { briefingFacts, fetchBriefing, type Briefing } from './briefing';

interface BriefMeProps {
  grid: GridModel;
  dc: DataCenter;
  report: FeasibilityReport;
  after: SimulationResult | null;
  riskPerDayHkd: number;
}

/** One button, one short briefing for a non-technical reader. Runs only when pressed. */
export function BriefMe({ grid, dc, report, after, riskPerDayHkd }: BriefMeProps) {
  const [state, setState] = useState<{ key: string; briefing: Briefing } | null>(null);
  const [loading, setLoading] = useState(false);
  const facts = briefingFacts(grid, dc, report, after, riskPerDayHkd);
  const key = JSON.stringify(facts);
  const current = state?.key === key ? state.briefing : null;

  return (
    <section className="brief">
      {current ? (
        <div className="brief-card">
          <p className="brief-text">{current.text}</p>
          <p className="brief-source">{current.source === 'llm' ? 'Written by Claude from the simulation results; every number checked.' : 'Rule-based summary (AI briefing unavailable).'}</p>
        </div>
      ) : (
        <button
          className="brief-btn"
          disabled={loading}
          onClick={async () => {
            setLoading(true);
            const briefing = await fetchBriefing(facts);
            setState({ key, briefing });
            setLoading(false);
          }}
        >
          <span className="brief-spark" aria-hidden="true">✦</span>
          {loading ? 'Writing a briefing…' : 'Brief me in plain English'}
        </button>
      )}
    </section>
  );
}
