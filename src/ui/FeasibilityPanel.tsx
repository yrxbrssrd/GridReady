import { useEffect, useState, type CSSProperties, type ReactNode } from 'react';
import type { Recommendation, DataCenter, DataCenterProfileId, FeasibilityReport, GridModel, Verdict } from '../types/grid';
import { SEVERITY_COLORS } from './colors';
import { elementName, fmtHkdM, fmtMonths, fmtMw, fmtPct, fmtWindow } from './format';
import { IconAlert, IconArrowRight, IconBolt, IconCheck, IconPin, IconReset, IconTrash, IconX, KindIcon } from './icons';

export interface FeasibilityPanelProps {
  grid: GridModel;
  dataCenter: DataCenter;
  report: FeasibilityReport | null;
  loading?: boolean;
  fixesApplied: boolean;
  onApplyFixes(): void;
  onResetFixes(): void;
  onSelectElement(id: string): void;
  onUseAlternative(nodeId: string): void;
  onChangeDataCenter(patch: Partial<Pick<DataCenter, 'capacityMw' | 'profile' | 'name'>>): void;
  onRemove(): void;
  /** Show the "What breaks" list here (the app may show it elsewhere). Default true. */
  showViolations?: boolean;
  /** Rendered between the hosting capacity and the fixes, e.g. assistant advice. */
  advice?: ReactNode;
  className?: string;
}

export const MW_MIN = 10;
export const MW_MAX = 1000;
const MW_STEP = 10;

const PROFILES: { id: DataCenterProfileId; label: string }[] = [
  { id: 'flat', label: 'Flat' },
  { id: 'ai_training', label: 'AI training' },
  { id: 'cloud', label: 'Cloud' },
];

const FIX_KINDS = new Set<Recommendation['kind']>(['transfer_load', 'upgrade_substation', 'reinforce_line', 'new_line']);

const VERDICTS: Record<Verdict, { label: string; tone: 'ok' | 'warn' | 'bad'; icon: ReactNode }> = {
  feasible: { label: 'Feasible', tone: 'ok', icon: <IconCheck size={22} /> },
  feasible_with_upgrades: { label: 'Feasible with upgrades', tone: 'warn', icon: <IconAlert size={22} /> },
  infeasible: { label: 'Not feasible', tone: 'bad', icon: <IconX size={22} /> },
};

const clampMw = (mw: number) => Math.min(MW_MAX, Math.max(MW_MIN, Math.round(mw / MW_STEP) * MW_STEP));

export function FeasibilityPanel(props: FeasibilityPanelProps) {
  const { grid, dataCenter, report, loading, className } = props;
  const node = grid.nodes.find((n) => n.id === dataCenter.connectNodeId);

  let body: ReactNode;
  if (loading) body = <PanelSkeleton />;
  else if (!report) body = <PanelPlaceholder />;
  else body = <ReportBody key={report.dataCenterId} {...props} report={report} />;

  return (
    <aside className={`gr-panel ${className ?? ''}`} aria-label="Feasibility">
      <header className="gr-panel__header">
        <div className="gr-panel__eyebrow">Data center</div>
        <div className="gr-panel__title-row">
          <NameInput value={dataCenter.name} onCommit={(name) => props.onChangeDataCenter({ name })} />
          <button type="button" className="gr-icon-btn" onClick={props.onRemove} title="Remove data center" aria-label="Remove data center">
            <IconTrash />
          </button>
        </div>
        <div className="gr-panel__site">
          <IconPin size={14} />
          <span>{node?.name ?? dataCenter.connectNodeId}</span>
          {node && <span className="gr-panel__kv">{node.voltageKv}kV</span>}
        </div>
      </header>

      <section className="gr-section gr-section--controls">
        <MwControl value={dataCenter.capacityMw} onChange={(capacityMw) => props.onChangeDataCenter({ capacityMw })} />
        <div className="gr-segmented" role="radiogroup" aria-label="Load profile">
          {PROFILES.map((p) => (
            <button
              key={p.id}
              type="button"
              role="radio"
              aria-checked={dataCenter.profile === p.id}
              className={dataCenter.profile === p.id ? 'is-active' : ''}
              onClick={() => props.onChangeDataCenter({ profile: p.id })}
            >
              {p.label}
            </button>
          ))}
        </div>
      </section>

      {body}

      <footer className="gr-panel__footer">Ratings are estimates from public data. Indicative only.</footer>
    </aside>
  );
}

function ReportBody({
  grid,
  dataCenter,
  report,
  fixesApplied,
  onApplyFixes,
  onResetFixes,
  onSelectElement,
  onUseAlternative,
  showViolations = true,
  advice,
}: FeasibilityPanelProps & { report: FeasibilityReport }) {
  const verdict = VERDICTS[report.verdict];
  const recs = report.recommendations;
  // Totals cover the physical fix set only; phasing, relocation and storage are alternatives.
  const fixSet = recs.filter((r) => FIX_KINDS.has(r.kind));
  const totalCost = fixSet.reduce((sum, r) => sum + r.costHkdM, 0);
  const maxLead = fixSet.reduce((m, r) => Math.max(m, r.leadTimeMonths), 0);
  const requested = dataCenter.capacityMw;
  const hosting = report.hostingCapacityMw;
  const scale = Math.max(requested, hosting, 1) * 1.08;
  const fits = requested <= hosting;

  let verdictNote: string;
  if (report.verdict === 'feasible') verdictNote = fixesApplied ? `With the fixes, the grid carries ${fmtMw(requested)} all day.` : `The grid carries ${fmtMw(requested)} here all day.`;
  else if (report.verdict === 'feasible_with_upgrades') verdictNote = `${fixSet.length} network ${fixSet.length === 1 ? 'fix' : 'fixes'}, ${fmtHkdM(totalCost)}, about ${fmtMonths(maxLead)}.`;
  else verdictNote = report.alternatives.length ? 'Too large for this site. Nearby sites can host it.' : 'Too large for this site.';

  return (
    <div className="gr-panel__body">
      <section className="gr-section">
        <div className={`gr-verdict gr-verdict--${verdict.tone}`}>
          <span className="gr-verdict__icon">{verdict.icon}</span>
          <div>
            <div className="gr-verdict__label">{verdict.label}</div>
            <div className="gr-verdict__note">{verdictNote}</div>
          </div>
          {fixesApplied && <span className="gr-verdict__tag">Fixes applied</span>}
        </div>
      </section>

      <section className="gr-section">
        <div className="gr-hosting">
          <span className="gr-hosting__value">{fmtMw(hosting, false)}</span>
          <span className="gr-hosting__unit">MW available here</span>
        </div>
        <div className="gr-bar" aria-hidden="true">
          <div className="gr-bar__fill" style={{ width: `${(Math.min(hosting, requested) / scale) * 100}%` }} />
          {!fits && (
            <div
              className="gr-bar__excess"
              style={{ left: `${(hosting / scale) * 100}%`, width: `${((requested - hosting) / scale) * 100}%` }}
            />
          )}
          {fits && (
            <div
              className="gr-bar__headroom"
              style={{ left: `${(requested / scale) * 100}%`, width: `${((hosting - requested) / scale) * 100}%` }}
            />
          )}
          <div className="gr-bar__marker" style={{ left: `${(requested / scale) * 100}%` }} />
        </div>
        <div className="gr-bar__legend">
          <span>Requested {fmtMw(requested)}</span>
          {fits ? (
            <span className="gr-text-ok">{fmtMw(hosting - requested)} headroom</span>
          ) : (
            <span className="gr-text-bad">{fmtMw(requested - hosting)} short</span>
          )}
        </div>
      </section>

      {showViolations && (
      <section className="gr-section">
        <h3 className="gr-h3">
          What breaks
          {report.violations.length > 0 && <span className="gr-count">{report.violations.length}</span>}
        </h3>
        {report.violations.length === 0 ? (
          <div className="gr-empty">
            <IconCheck size={15} /> Nothing goes over its rating.
          </div>
        ) : (
          <ul className="gr-list">
            {report.violations.map((v) => (
              <li key={v.elementId}>
                <button type="button" className="gr-violation" onClick={() => onSelectElement(v.elementId)}>
                  <span className="gr-dot" style={{ background: SEVERITY_COLORS[v.severity], boxShadow: `0 0 0 4px ${SEVERITY_COLORS[v.severity]}22` }} />
                  <span className="gr-violation__main">
                    <span className="gr-violation__name">{elementName(grid, v.elementId)}</span>
                    <span className="gr-violation__window">
                      {v.elementType === 'line' ? 'Line' : 'Substation'} · {fmtWindow(v.startStep, v.endStep)}
                    </span>
                  </span>
                  <span className="gr-violation__pct" style={{ color: SEVERITY_COLORS[v.severity] }}>
                    {fmtPct(v.peakUtilization)}
                  </span>
                </button>
              </li>
            ))}
          </ul>
        )}
      </section>
      )}

      {advice}

      {recs.length > 0 && (
        <section className="gr-section">
          <h3 className="gr-h3">
            Fixes
            <span className="gr-h3__aside">cheapest first</span>
          </h3>
          <ul className="gr-list">
            {recs.map((r, i) => (
              <li key={r.id} className={`gr-rec ${fixesApplied && FIX_KINDS.has(r.kind) ? 'is-applied' : ''}`} style={{ animationDelay: `${i * 50}ms` }}>
                <span className="gr-rec__icon">
                  <KindIcon kind={r.kind} size={18} />
                </span>
                <div className="gr-rec__main">
                  <div className="gr-rec__title">{r.title}</div>
                  <div className="gr-chips">
                    {fixesApplied && FIX_KINDS.has(r.kind) && <span className="gr-chip gr-chip--applied">Applied</span>}
                    {r.addedCapacityMw > 0 && <span className="gr-chip gr-chip--mw">+{fmtMw(r.addedCapacityMw)}</span>}
                    <span className="gr-chip">{r.costHkdM > 0 ? fmtHkdM(r.costHkdM) : 'No capex'}</span>
                    <span className="gr-chip">{r.leadTimeMonths > 0 ? fmtMonths(r.leadTimeMonths) : 'Immediate'}</span>
                  </div>
                </div>
              </li>
            ))}
          </ul>
          <div className="gr-totals">
            <div>
              <div className="gr-totals__label">Total cost</div>
              <div className="gr-totals__value">{fmtHkdM(totalCost)}</div>
            </div>
            <div>
              <div className="gr-totals__label">Ready in</div>
              <div className="gr-totals__value">{fmtMonths(maxLead)}</div>
            </div>
          </div>
        </section>
      )}

      {(recs.length > 0 || fixesApplied) && (
        <section className="gr-section gr-section--action">
          {fixesApplied ? (
            <button type="button" className="gr-btn gr-btn--ghost" onClick={onResetFixes}>
              <IconReset /> Reset fixes
            </button>
          ) : (
            <button type="button" className="gr-btn gr-btn--primary" onClick={onApplyFixes}>
              <IconBolt /> Apply fixes
            </button>
          )}
        </section>
      )}

      {report.alternatives.length > 0 && (
        <section className="gr-section">
          <h3 className="gr-h3">Nearby sites that can host it</h3>
          <ul className="gr-list">
            {report.alternatives.map((a) => (
              <li key={a.nodeId} className="gr-alt">
                <div className="gr-alt__main">
                  <div className="gr-alt__name">{elementName(grid, a.nodeId)}</div>
                  <div className="gr-alt__meta">
                    <span className={a.hostingCapacityMw >= requested ? 'gr-text-ok' : undefined}>{fmtMw(a.hostingCapacityMw)}</span>
                    {' · '}
                    {a.distanceKm.toFixed(1)} km away
                  </div>
                </div>
                <button type="button" className="gr-btn gr-btn--small" onClick={() => onUseAlternative(a.nodeId)}>
                  Move here <IconArrowRight size={14} />
                </button>
              </li>
            ))}
          </ul>
        </section>
      )}
    </div>
  );
}

function NameInput({ value, onCommit }: { value: string; onCommit(name: string): void }) {
  const [draft, setDraft] = useState(value);
  useEffect(() => setDraft(value), [value]);
  const commit = () => {
    const name = draft.trim();
    if (name && name !== value) onCommit(name);
    else setDraft(value);
  };
  return (
    <input
      className="gr-panel__name"
      value={draft}
      aria-label="Data center name"
      spellCheck={false}
      onChange={(e) => setDraft(e.target.value)}
      onBlur={commit}
      onKeyDown={(e) => {
        if (e.key === 'Enter') e.currentTarget.blur();
        if (e.key === 'Escape') {
          setDraft(value);
          e.currentTarget.blur();
        }
      }}
    />
  );
}

function MwControl({ value, onChange }: { value: number; onChange(mw: number): void }) {
  const [draft, setDraft] = useState(String(value));
  useEffect(() => setDraft(String(value)), [value]);
  const commit = () => {
    const n = Number(draft);
    if (Number.isFinite(n) && draft.trim() !== '') {
      const mw = clampMw(n);
      if (mw !== value) onChange(mw);
      setDraft(String(mw));
    } else setDraft(String(value));
  };
  const pct = ((value - MW_MIN) / (MW_MAX - MW_MIN)) * 100;
  return (
    <div className="gr-mw">
      <div className="gr-mw__top">
        <label className="gr-label" htmlFor="gr-mw-input">Size</label>
        <div className="gr-mw__input">
          <input
            id="gr-mw-input"
            inputMode="numeric"
            value={draft}
            onChange={(e) => setDraft(e.target.value.replace(/[^\d]/g, ''))}
            onBlur={commit}
            onKeyDown={(e) => e.key === 'Enter' && e.currentTarget.blur()}
          />
          <span>MW</span>
        </div>
      </div>
      <input
        type="range"
        className="gr-range"
        min={MW_MIN}
        max={MW_MAX}
        step={MW_STEP}
        value={value}
        aria-label="Data center size in MW"
        style={{ '--fill': `${pct}%` } as CSSProperties}
        onChange={(e) => onChange(Number(e.target.value))}
      />
      <div className="gr-mw__scale">
        <span>{MW_MIN}</span>
        <span>{MW_MAX} MW</span>
      </div>
    </div>
  );
}

function PanelSkeleton() {
  return (
    <div className="gr-panel__body" aria-busy="true" aria-label="Assessing">
      <section className="gr-section">
        <div className="gr-skel" style={{ height: 64 }} />
      </section>
      <section className="gr-section">
        <div className="gr-skel" style={{ height: 28, width: '55%' }} />
        <div className="gr-skel" style={{ height: 10, marginTop: 14 }} />
      </section>
      <section className="gr-section">
        {[0, 1, 2].map((i) => (
          <div key={i} className="gr-skel" style={{ height: 44, marginTop: i ? 8 : 0 }} />
        ))}
      </section>
    </div>
  );
}

function PanelPlaceholder() {
  return (
    <div className="gr-panel__body">
      <section className="gr-section gr-placeholder">
        <IconBolt size={22} />
        <div>Set a size to check what the grid can carry here.</div>
      </section>
    </div>
  );
}
