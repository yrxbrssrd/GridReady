import { useEffect, useMemo, useRef, useState } from 'react';
import { districtModel } from '../district';
import { DISTRICT_MIN_ZOOM, GridMap, type Basemap, type GridMapApi } from '../map';
import { WARNING_UTILIZATION } from '../types/grid';
import {
  Caption,
  ElementCard,
  FeasibilityPanel,
  Legend,
  ScenarioControls,
  Timeline,
  TopBar,
  UtilizationChart,
  elementName,
  fmtMw,
  fmtPct,
  stepToTime,
  utilColor,
} from '../ui';
import { Dock, DockSection, Tabs } from './Dock';
import { createDemoController } from './demoController';
import { interimAdvice } from './interimAdvice';
import { SiteCard } from './SiteCard';
import { useGridApp } from './useGridApp';
import './app.css';

type BottomTab = 'chart' | 'assistant' | 'issues';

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
  const [tab, setTab] = useState<BottomTab>('assistant');
  const [caption, setCaption] = useState('');
  const [hoverIds, setHoverIds] = useState<string[] | null>(null);

  const demo = useMemo(
    () => createDemoController({ app: appRef, map: mapRef, setCaption, setChartOpen: (open) => setTab(open ? 'chart' : 'assistant') }),
    [],
  );
  useEffect(() => {
    // The scripted tour (T-07) and screen recording drive the app through this.
    (window as unknown as { gridDemo: typeof demo }).gridDemo = demo;
  }, [demo]);

  const { activeDc, report, selection, fixesApplied, stepResult } = app;
  const districtView = zoom >= DISTRICT_MIN_ZOOM;
  const chartIds = useMemo(() => (report?.violations ?? []).slice(0, 5).map((v) => v.elementId), [report]);
  const selectedSite = selection?.kind === 'site' ? districtModel.sites.find((s) => s.id === selection.id) : undefined;
  const advice = useMemo(() => (activeDc && report ? interimAdvice(app.baseGrid, activeDc, report) : []), [activeDc, report, app.baseGrid]);

  const issues = useMemo(() => {
    if (!stepResult) return [];
    const rows = [
      ...Object.entries(stepResult.nodes).map(([id, s]) => ({ id, kind: 'node' as const, u: s.utilization })),
      ...Object.entries(stepResult.lines).map(([id, s]) => ({ id, kind: 'line' as const, u: s.utilization })),
    ];
    return rows.filter((r) => r.u >= WARNING_UTILIZATION).sort((a, b) => b.u - a.u);
  }, [stepResult]);

  const highlightIds = hoverIds ?? app.highlightIds;
  const inspectorTitle =
    selection?.kind === 'node' || selection?.kind === 'line'
      ? 'Inspector · Network element'
      : selectedSite
        ? 'Inspector · Local substation'
        : activeDc
          ? 'Inspector · Data centre'
          : 'Inspector';

  return (
    <div className="app">
      <div className="app-menubar">
        <TopBar
          title="GridReady"
          subtitle={`CLP grid · ${app.dataCenters.length} data centre${app.dataCenters.length === 1 ? '' : 's'} · ${districtView ? 'District view' : 'City view'}`}
          right={
            <>
              <button className="ui-btn" onClick={() => app.setPlacing(!app.placing)} aria-pressed={app.placing}>
                {app.placing ? 'Placing: click map' : 'Add data centre'}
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

        <DockSection title="Data centres" aside={<span className="mono dim">{app.dataCenters.length}</span>}>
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
          onReady={(api) => {
            mapRef.current = api;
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
          {app.placing && <span className="accent">Click to place a data centre</span>}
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
              onApplyFixes={() => {
                app.setFixesApplied(true);
                setTab('chart');
              }}
              onResetFixes={() => app.setFixesApplied(false)}
              onSelectElement={(id) => app.setSelection({ id, kind: app.baseGrid.lines.some((l) => l.id === id) ? 'line' : 'node' })}
              onUseAlternative={(nodeId) => app.moveToAlternative(activeDc.id, nodeId)}
              onChangeDataCenter={(patch) => app.updateDataCenter(activeDc.id, patch)}
              onRemove={() => app.removeDataCenter(activeDc.id)}
            />
            {activeDc.connectSiteId && <p className="inspector-note">Connects locally at 11kV (30 MW or less). Zoom in to see the district network.</p>}
          </>
        ) : (
          <div className="empty">
            <p>Nothing selected.</p>
            <ol>
              <li>Click the map to place a data centre (300 MW by default).</li>
              <li>Read what breaks and when, then the fixes, here.</li>
              <li>Zoom into a district to see local substations and spare capacity.</li>
            </ol>
          </div>
        )}
      </Dock>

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
        <Tabs<BottomTab>
          tabs={[
            { id: 'assistant', label: 'Assistant' },
            { id: 'chart', label: 'Day chart' },
            { id: 'issues', label: 'Issues', badge: issues.length },
          ]}
          active={tab}
          onChange={setTab}
          right={<span className="dim small">Ratings and the 132/11kV network are estimates from public data.</span>}
        />
        <div className="bottom-body">
          {tab === 'assistant' &&
            (advice.length ? (
              <ul className="advice">
                {advice.map((a, i) => (
                  <li key={i} onMouseEnter={() => a.refIds && setHoverIds(a.refIds)} onMouseLeave={() => setHoverIds(null)}>
                    <span className="advice-n mono">{i + 1}</span>
                    {a.text}
                  </li>
                ))}
              </ul>
            ) : (
              <p className="dim pad">Place or select a data centre to get advice on what to fix.</p>
            ))}
          {tab === 'chart' &&
            (report ? (
              <div className="chart-wrap">
                <UtilizationChart grid={app.baseGrid} before={app.before} after={app.after} elementIds={chartIds} currentStep={app.step} height={150} onStepClick={app.setStep} />
              </div>
            ) : (
              <p className="dim pad">The chart shows the most loaded elements across the day once a data centre is placed.</p>
            ))}
          {tab === 'issues' &&
            (issues.length ? (
              <table className="issues">
                <thead>
                  <tr>
                    <th>Element</th>
                    <th>Type</th>
                    <th className="num">Load at {stepToTime(app.step)}</th>
                  </tr>
                </thead>
                <tbody>
                  {issues.map((r) => (
                    <tr key={r.id} onClick={() => app.setSelection({ id: r.id, kind: r.kind })} className={selection?.id === r.id ? 'is-on' : ''}>
                      <td>{elementName(app.grid, r.id)}</td>
                      <td className="dim">{r.kind === 'node' ? 'Substation / plant' : 'Line'}</td>
                      <td className="num mono" style={{ color: utilColor(r.u) }}>
                        {fmtPct(r.u)}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            ) : (
              <p className="dim pad">Nothing above 80% of its rating at {stepToTime(app.step)}.</p>
            ))}
        </div>
      </section>
    </div>
  );
}
