import { useEffect, useMemo, useRef, useState } from 'react';
import { districtModel } from '../district';
import { DISTRICT_MIN_ZOOM, GridMap, type Basemap, type GridMapApi } from '../map';
import { WARNING_UTILIZATION, type FeasibilityReport, type SimulationResult } from '../types/grid';
import {
  Caption,
  ElementCard,
  FeasibilityPanel,
  Legend,
  ScenarioControls,
  Timeline,
  TopBar,
  UtilizationChart,
  fmtMw,
  fmtPct,
  utilColor,
  stepToTime,
} from '../ui';
import { Dock, DockSection, useDockExpanded } from './Dock';
import { Problems, problemsFromViolations, type Problem } from './Problems';
import { createDemoController } from './demoController';
import { advise, polish, type Advice } from '../assistant';
import { SiteCard } from './SiteCard';
import { useGridApp } from './useGridApp';
import './app.css';

/** Must match the phone layout media query in app.css. */
const PHONE_QUERY = '(max-width: 820px), (max-height: 500px) and (max-width: 1000px)';

type MobileTab = 'scene' | 'inspector' | 'problems' | 'chart';
const MOBILE_TABS: { id: MobileTab; label: string }[] = [
  { id: 'inspector', label: 'Data center' },
  { id: 'problems', label: 'Problems' },
  { id: 'chart', label: 'Chart' },
  { id: 'scene', label: 'Scene' },
];

const BASEMAPS: { id: Basemap; label: string }[] = [
  { id: 'dark', label: 'Dark' },
  { id: 'streets', label: 'Streets' },
  { id: 'satellite', label: 'Satellite' },
];

export function App() {
  const app = useGridApp();
  const appRef = useRef(app);
  appRef.current = app;
  const mapRef = useRef<GridMapApi | null>(null);
  const [basemap, setBasemap] = useState<Basemap>('dark');
  const [showDistrict, setShowDistrict] = useState(true);
  const [zoom, setZoom] = useState(10);
  const [caption, setCaption] = useState('');
  const [hoverIds, setHoverIds] = useState<string[] | null>(null);
  // Slow colour fades for a moment after fixes are applied or the before/after view flips.
  // Phones show one panel at a time under the map (see app.css); desktop ignores this.
  const [mobileTab, setMobileTab] = useState<MobileTab>('scene');
  const [slowColors, setSlowColors] = useState(false);
  useEffect(() => {
    setSlowColors(true);
    const t = setTimeout(() => setSlowColors(false), 1600);
    return () => clearTimeout(t);
  }, [app.fixesApplied, app.viewBefore]);

  const demo = useMemo(
    () => createDemoController({ app: appRef, map: mapRef, setCaption, setChartOpen: () => {} }),
    [],
  );
  useEffect(() => {
    // The scripted tour (T-07) and screen recording drive the app through this.
    (window as unknown as { gridDemo: typeof demo }).gridDemo = demo;
  }, [demo]);

  const { activeDc, report, selection, fixesApplied, stepResult } = app;
  useEffect(() => {
    if (selection) setMobileTab('inspector');
  }, [selection]);
  const districtView = zoom >= DISTRICT_MIN_ZOOM;
  const chartIds = useMemo(() => (report?.violations ?? []).slice(0, 3).map((v) => v.elementId), [report]);
  const selectedSite = selection?.kind === 'site' ? districtModel.sites.find((s) => s.id === selection.id) : undefined;
  // Rule-based advice (T-11) renders at once; an optional server-side rewrite replaces it when it validates.
  const rules = useMemo(() => {
    if (!activeDc || !report) return [];
    const local = activeDc.connectSiteId ? app.district.siteHosting?.[activeDc.connectSiteId] : undefined;
    return advise({ grid: app.baseGrid, dataCenter: activeDc, report, local: local && { availableMw: local.availableMw, limitedBy: (local as { limitedBy?: 'site' | 'feeder' | 'primary' | 'backbone' }).limitedBy ?? 'site' } });
  }, [activeDc, report, app.baseGrid, app.district.siteHosting]);
  const [polished, setPolished] = useState<{ for: Advice[]; bullets: Advice[] } | null>(null);
  useEffect(() => {
    if (!activeDc || !report || rules.length === 0) return;
    let current = true;
    const t = setTimeout(() => {
      polish(rules, { dcName: activeDc.name, capacityMw: activeDc.capacityMw, verdict: report.verdict }).then((r) => {
        if (current && r.source === 'llm') setPolished({ for: rules, bullets: r.bullets });
      });
    }, 900);
    return () => {
      current = false;
      clearTimeout(t);
    };
  }, [rules, activeDc, report]);
  const aiPolished = polished?.for === rules;
  const advice = aiPolished && polished ? polished.bullets : rules;

  // Bottom dock: the active data center's violations, or, with none, everything loaded at the current step.
  const problems: Problem[] = useMemo(() => {
    if (report) return problemsFromViolations(report.violations);
    if (!stepResult) return [];
    const rows: Problem[] = [
      ...Object.entries(stepResult.nodes).map(([id, s]) => ({ id, kind: 'node' as const, u: s.utilization })),
      ...Object.entries(stepResult.lines).map(([id, s]) => ({ id, kind: 'line' as const, u: s.utilization })),
    ]
      .filter((r) => r.u >= WARNING_UTILIZATION)
      .map((r) => ({ id: r.id, kind: r.kind, peak: r.u, severity: r.u > 1 ? ('overload' as const) : ('warning' as const), startStep: app.step, endStep: app.step }));
    return rows.sort((a, b) => b.peak - a.peak);
  }, [report, stepResult, app.step]);
  const overloads = problems.filter((p) => p.severity === 'overload').length;

  const highlightIds = hoverIds ?? app.highlightIds;
  const inspectorTitle =
    selection?.kind === 'node' || selection?.kind === 'line'
      ? 'Inspector · Network element'
      : selectedSite
        ? 'Inspector · Local substation'
        : activeDc
          ? 'Inspector · Data center'
          : 'Inspector';

  return (
    <div className="app" data-mtab={mobileTab}>
      <div className="app-menubar">
        <TopBar
          title="GridReady"
          subtitle={`CLP grid · ${app.dataCenters.length} data center${app.dataCenters.length === 1 ? '' : 's'} · ${districtView ? 'District view' : 'City view'}`}
          right={
            <>
              <button className="ui-btn" onClick={() => app.setPlacing(!app.placing)} aria-pressed={app.placing}>
                {app.placing ? 'Placing: click map' : 'Add data center'}
              </button>
              <button className="ui-btn" onClick={() => demo.reset()}>
                Reset
              </button>
            </>
          }
        />
      </div>

      <Dock title="Scene" className="app-left">
        <DockSection title="Scenario">
          <ScenarioControls
            dayType={app.dayType}
            demandScale={app.demandScale}
            onChange={(p) => {
              if (p.dayType) app.setDayType(p.dayType);
              if (p.demandScale !== undefined) app.setDemandScale(p.demandScale);
            }}
          />
        </DockSection>

        <DockSection title="Data centers" aside={<span className="mono dim">{app.dataCenters.length}</span>}>
          {app.dataCenters.length === 0 ? (
            <p className="dim small">None yet. Click the map to place one.</p>
          ) : (
            <ul className="outliner">
              {app.dataCenters.map((d) => (
                <li key={d.id}>
                  <button
                    className={d.id === activeDc?.id ? 'is-on' : ''}
                    onClick={() => {
                      app.setActiveDcId(d.id);
                      app.setSelection({ id: d.id, kind: 'datacenter' });
                      mapRef.current?.flyTo({ center: d.lngLat, zoom: Math.max(zoom, 11.5) }, 700);
                    }}
                  >
                    <span className="outliner-icon" />
                    <span className="outliner-name">{d.name}</span>
                    <span className="mono dim">{fmtMw(d.capacityMw)}</span>
                  </button>
                </li>
              ))}
            </ul>
          )}
        </DockSection>

        <DockSection title="View">
          <div className="field">
            <span className="field-label">Basemap</span>
            <div className="seg">
              {BASEMAPS.map((b) => (
                <button key={b.id} className={b.id === basemap ? 'is-on' : ''} onClick={() => setBasemap(b.id)}>
                  {b.label}
                </button>
              ))}
            </div>
          </div>
          <label className="check">
            <input type="checkbox" checked={showDistrict} onChange={(e) => setShowDistrict(e.target.checked)} />
            District detail (11kV sites, spare capacity) from zoom {DISTRICT_MIN_ZOOM}
          </label>
        </DockSection>

        <DockSection title="Legend">
          <Legend />
        </DockSection>
      </Dock>

      <main className="app-viewport">
        <GridMap
          grid={app.grid}
          step={stepResult}
          dataCenters={app.dataCenters}
          highlightIds={highlightIds}
          selectedId={selection?.id ?? null}
          basemap={basemap}
          district={showDistrict ? app.district : null}
          upgradedIds={app.viewBefore ? undefined : app.upgradedIds}
          colorTransitionMs={slowColors ? 420 : undefined}
          onReady={(api) => {
            mapRef.current = api;
            if (window.matchMedia(PHONE_QUERY).matches) api.fitGrid();
            setZoom(api.getZoom());
            api.onZoom(setZoom);
          }}
          onMapClick={(lngLat) => {
            if (app.placing) app.placeDataCenter(lngLat);
          }}
          onSelect={(id, kind) => {
            app.setSelection(id && kind ? { id, kind } : null);
            if (kind === 'datacenter' && id) app.setActiveDcId(id);
          }}
          onDataCenterMove={(id, lngLat) => app.updateDataCenter(id, { lngLat })}
        />
        <div className="viewport-bar">
          <span>{districtView ? 'District' : 'City'}</span>
          <span className="mono">z{zoom.toFixed(1)}</span>
          <span className="mono">{stepToTime(app.step)}</span>
          {app.placing && <span className="accent">Click to place a data center</span>}
          {app.after && (
            <span className="viewport-compare" role="group" aria-label="Compare grid">
              <button className={app.viewBefore ? 'is-on' : ''} onClick={() => app.setViewBefore(true)}>
                Before
              </button>
              <button className={!app.viewBefore ? 'is-on is-after' : ''} onClick={() => app.setViewBefore(false)}>
                After fixes
              </button>
            </span>
          )}
        </div>
        <Caption text={caption} />
      </main>

      <Dock title={inspectorTitle} className="app-right">
        {selection && (selection.kind === 'node' || selection.kind === 'line') ? (
          <ElementCard
            grid={app.grid}
            id={selection.id}
            step={stepResult}
            peak={(app.after ?? app.before).peakUtilization[selection.id]}
            onClose={() => app.setSelection(activeDc ? { id: activeDc.id, kind: 'datacenter' } : null)}
          />
        ) : selectedSite ? (
          <SiteCard site={selectedSite} grid={app.grid} state={app.district.states?.[selectedSite.id]} onClose={() => app.setSelection(null)} />
        ) : activeDc ? (
          <>
            <FeasibilityPanel
              grid={app.baseGrid}
              dataCenter={activeDc}
              report={report}
              loading={app.assessing && !report}
              fixesApplied={fixesApplied}
              onApplyFixes={() => app.setFixesApplied(true)}
              onResetFixes={() => app.setFixesApplied(false)}
              onSelectElement={(id) => app.setSelection({ id, kind: app.baseGrid.lines.some((l) => l.id === id) ? 'line' : 'node' })}
              onUseAlternative={(nodeId) => app.moveToAlternative(activeDc.id, nodeId)}
              onChangeDataCenter={(patch) => app.updateDataCenter(activeDc.id, patch)}
              onRemove={() => app.removeDataCenter(activeDc.id)}
              showViolations={false}
              advice={
                <>
                  {app.after && report && <FixResult report={report} before={app.before} after={app.after} upgraded={app.upgradedIds.length} />}
                  {advice.length > 0 && (
                  <section className="gr-section">
                    <h3 className="gr-h3">
                      Assistant
                      <span className="gr-h3__aside">{aiPolished ? 'rewritten by AI, numbers checked' : 'what to do'}</span>
                    </h3>
                    <ul className="advice">
                      {advice.map((a, i) => (
                        <li key={i} onMouseEnter={() => a.refIds && setHoverIds(a.refIds)} onMouseLeave={() => setHoverIds(null)}>
                          <span className="advice-n mono">{i + 1}</span>
                          <span>{a.text}</span>
                        </li>
                      ))}
                    </ul>
                  </section>
                  )}
                </>
              }
            />
            {activeDc.connectSiteId && <p className="inspector-note">Connects locally at 11kV (30 MW or less). Zoom in to see the district network.</p>}
          </>
        ) : (
          <div className="empty">
            <p>Nothing selected.</p>
            <ol>
              <li>Click the map to place a data center (300 MW by default).</li>
              <li>Read what breaks and when, then the fixes, here.</li>
              <li>Zoom into a district to see local substations and spare capacity.</li>
            </ol>
          </div>
        )}
      </Dock>

      <nav className="mobile-tabs" aria-label="Panels">
        {MOBILE_TABS.map((t) => (
          <button key={t.id} className={t.id === mobileTab ? 'is-on' : ''} onClick={() => setMobileTab(t.id)}>
            {t.label}
            {t.id === 'problems' && overloads > 0 && <span className="mobile-badge">{overloads}</span>}
          </button>
        ))}
      </nav>

      <section className="app-bottom">
        <div className="bottom-timeline">
          <Timeline
            step={app.step}
            playing={app.playing}
            onStepChange={(s) => {
              app.setPlaying(false);
              app.setStep(s);
            }}
            onTogglePlay={() => app.setPlaying(!app.playing)}
            demand={app.demand}
            violationsByStep={app.violationsByStep}
            dayLabel={app.dayType === 'summer_peak' ? 'Hot summer weekday' : app.dayType === 'winter' ? 'Winter weekday' : 'Typical weekday'}
          />
        </div>
        <div className="bottom-main">
          <Dock
            title={report ? 'What breaks' : `Loaded at ${stepToTime(app.step)}`}
            className="bottom-problems"
            aside={overloads > 0 ? <span className="bottom-count">{overloads} over rating</span> : undefined}
          >
            <Problems
              grid={app.grid}
              problems={problems}
              before={app.before}
              after={app.after}
              step={app.step}
              selectedId={selection?.id ?? null}
              onSelect={(id, kind) => app.setSelection({ id, kind })}
              onHover={(id) => setHoverIds(id ? [id] : null)}
              emptyText={report ? 'Nothing goes over its rating with this data center.' : `Nothing above 80% of its rating at ${stepToTime(app.step)}.`}
            />
          </Dock>
          <Dock title="Day chart" className="bottom-chart">
            <DayChart app={app} report={report} ids={chartIds} allIds={(report?.violations ?? []).map((v) => v.elementId)} />
          </Dock>
        </div>
      </section>
    </div>
  );
}

/** The day chart; expanded, it grows to fill the workspace and plots up to five elements. */
function DayChart({ app, report, ids, allIds }: { app: ReturnType<typeof useGridApp>; report: FeasibilityReport | null; ids: string[]; allIds: string[] }) {
  const expanded = useDockExpanded();
  const [height, setHeight] = useState(168);
  useEffect(() => {
    // Phones show the chart alone in a panel about 44% of the screen tall; fill it.
    const phone = () => window.matchMedia(PHONE_QUERY).matches;
    if (!expanded && !phone()) return setHeight(168);
    const fit = () => setHeight(expanded ? Math.max(240, window.innerHeight - 140) : Math.max(160, Math.round(window.innerHeight * 0.44) - 24));
    fit();
    window.addEventListener('resize', fit);
    return () => window.removeEventListener('resize', fit);
  }, [expanded]);
  if (!report || ids.length === 0) return <p className="dim pad">Load across the day for the elements a data center stresses.</p>;
  return (
    <div className="chart-wrap">
      <UtilizationChart
        grid={app.baseGrid}
        before={app.before}
        after={app.after}
        elementIds={expanded ? allIds.slice(0, 5) : ids}
        currentStep={app.step}
        height={height}
        onStepClick={app.setStep}
      />
    </div>
  );
}

/** Shown in the inspector once fixes are applied: what changed, in one glance. */
function FixResult({ report, before, after, upgraded }: { report: FeasibilityReport; before: SimulationResult; after: SimulationResult; upgraded: number }) {
  const ids = report.violations.map((v) => v.elementId);
  const worst = (sim: SimulationResult) => Math.max(0, ...ids.map((id) => sim.peakUtilization[id] ?? 0));
  const b = worst(before);
  const a = worst(after);
  const resolved = report.violations.filter((v) => v.severity === 'overload' && (after.peakUtilization[v.elementId] ?? 0) <= 1).length;
  const overloads = report.violations.filter((v) => v.severity === 'overload').length;
  const clear = a <= 1 && after.steps.every((s) => s.unservedMw <= 0);
  return (
    <section className={`gr-section fix-result ${clear ? 'is-clear' : 'is-partial'}`}>
      <h3 className="gr-h3">
        Fixes applied
        <span className="gr-h3__aside">{upgraded} assets changed, shown in teal</span>
      </h3>
      <div className="fix-result-row">
        <span className="dim">Worst peak</span>
        <span className="mono">
          <span style={{ color: utilColor(b) }}>{fmtPct(b)}</span>
          <span className="dim"> → </span>
          <span className="fix-result-after" style={{ color: utilColor(a) }}>
            {fmtPct(a)}
          </span>
        </span>
      </div>
      <div className="fix-result-row">
        <span className="dim">Overloads resolved</span>
        <span className="mono">
          {resolved} / {overloads}
        </span>
      </div>
      <p className="fix-result-note">{clear ? 'Every element stays within its rating all day.' : 'Some elements are still over their rating; see What breaks.'}</p>
    </section>
  );
}
