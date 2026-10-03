import { useEffect, useMemo, useRef, useState } from 'react';
import { districtModel } from '../district';
import { DISTRICT_MIN_ZOOM, GridMap, type Basemap, type GridMapApi } from '../map';
import {
  Caption,
  ElementCard,
  FeasibilityPanel,
  Legend,
  ScenarioControls,
  Timeline,
  TopBar,
  UtilizationChart,
} from '../ui';
import { createDemoController } from './demoController';
import { SiteCard } from './SiteCard';
import { useGridApp } from './useGridApp';
import './app.css';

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
  const [zoom, setZoom] = useState(10);
  const [chartOpen, setChartOpen] = useState(false);
  const [caption, setCaption] = useState('');

  const demo = useMemo(() => createDemoController({ app: appRef, map: mapRef, setCaption, setChartOpen }), []);
  useEffect(() => {
    // Exposed for the scripted tour (T-07) and for driving the app from the console while recording.
    (window as unknown as { gridDemo: typeof demo }).gridDemo = demo;
  }, [demo]);

  const { activeDc, report, selection, fixesApplied } = app;
  const districtView = zoom >= DISTRICT_MIN_ZOOM;
  const chartIds = useMemo(() => (report?.violations ?? []).slice(0, 5).map((v) => v.elementId), [report]);
  const selectedSite = selection?.kind === 'site' ? districtModel.sites.find((s) => s.id === selection.id) : undefined;
  const showPanel = activeDc && (selection?.kind === 'datacenter' || !selection || selection.id === activeDc.id);

  return (
    <div className="app">
      <GridMap
        grid={app.grid}
        step={app.stepResult}
        dataCenters={app.dataCenters}
        highlightIds={app.highlightIds}
        selectedId={selection?.id ?? null}
        basemap={basemap}
        district={app.district}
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

      <TopBar
        title="GridReady"
        subtitle={districtView ? 'District view · 11kV local network and spare capacity' : 'CLP grid · data-centre connection feasibility'}
        right={
          <div className="app-controls">
            <ScenarioControls
              dayType={app.dayType}
              demandScale={app.demandScale}
              onChange={(p) => {
                if (p.dayType) app.setDayType(p.dayType);
                if (p.demandScale !== undefined) app.setDemandScale(p.demandScale);
              }}
            />
            <div className="app-seg" role="group" aria-label="Basemap">
              {BASEMAPS.map((b) => (
                <button key={b.id} className={b.id === basemap ? 'is-on' : ''} onClick={() => setBasemap(b.id)}>
                  {b.label}
                </button>
              ))}
            </div>
            <button className={`app-btn ${app.placing ? 'is-on' : ''}`} onClick={() => app.setPlacing(!app.placing)}>
              {app.placing ? 'Click the map to place' : '+ Data centre'}
            </button>
            <button className="app-btn" onClick={() => setChartOpen(!chartOpen)} disabled={!report}>
              {chartOpen ? 'Hide chart' : 'Day chart'}
            </button>
          </div>
        }
      />

      {showPanel && activeDc && (
        <div className="app-panel">
          <FeasibilityPanel
            grid={app.baseGrid}
            dataCenter={activeDc}
            report={report}
            loading={app.assessing && !report}
            fixesApplied={fixesApplied}
            onApplyFixes={() => {
              app.setFixesApplied(true);
              setChartOpen(true);
            }}
            onResetFixes={() => app.setFixesApplied(false)}
            onSelectElement={(id) => app.setSelection({ id, kind: app.baseGrid.lines.some((l) => l.id === id) ? 'line' : 'node' })}
            onUseAlternative={(nodeId) => app.moveToAlternative(activeDc.id, nodeId)}
            onChangeDataCenter={(patch) => app.updateDataCenter(activeDc.id, patch)}
            onRemove={() => app.removeDataCenter(activeDc.id)}
          />
          {activeDc.connectSiteId && (
            <div className="app-note">Connects locally at 11kV (30 MW or less). Zoom in to see the district network.</div>
          )}
        </div>
      )}

      {selection && (selection.kind === 'node' || selection.kind === 'line') && (
        <div className="app-card">
          <ElementCard
            grid={app.grid}
            id={selection.id}
            step={app.stepResult}
            peak={(app.after ?? app.before).peakUtilization[selection.id]}
            onClose={() => app.setSelection(activeDc ? { id: activeDc.id, kind: 'datacenter' } : null)}
          />
        </div>
      )}
      {selectedSite && (
        <div className="app-card">
          <SiteCard site={selectedSite} grid={app.grid} state={app.district.states?.[selectedSite.id]} onClose={() => app.setSelection(null)} />
        </div>
      )}

      {!activeDc && (
        <div className="app-hint">
          <b>Click anywhere on the map</b> to drop a 300 MW AI campus. Zoom into a district to see local substations and where
          new load can connect.
        </div>
      )}

      <div className="app-legend">
        <Legend />
        {districtView && (
          <div className="app-legend-extra">
            <span className="sw sw-ok" /> Spare for {activeDc?.capacityMw ?? 20} MW
            <span className="sw sw-no" /> Not enough
          </div>
        )}
      </div>

      {chartOpen && report && (
        <div className="app-chart">
          <UtilizationChart
            grid={app.baseGrid}
            before={app.before}
            after={app.after}
            elementIds={chartIds}
            currentStep={app.step}
            height={240}
            onStepClick={app.setStep}
          />
        </div>
      )}

      <div className="app-timeline">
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

      <Caption text={caption} />
      <div className="app-source">Grid: OpenStreetMap 400kV routes and substation sites. Ratings and the 132/11kV network are estimates.</div>
    </div>
  );
}
