// Dev-only preview for the map layer: `npx vite --port 5174`, then open /preview/map.html.
import { StrictMode, useCallback, useEffect, useMemo, useState } from 'react';
import { createRoot } from 'react-dom/client';
import 'maplibre-gl/dist/maplibre-gl.css';
import '../ui/global.css';
import { hkGrid } from '../data/grid';
import { simulateDay } from '../engine';
import {
  OVERLOAD_UTILIZATION,
  STEPS_PER_DAY,
  STEP_MINUTES,
  type DataCenter,
  type LngLat,
  type Scenario,
  type StepResult,
} from '../types/grid';
import { GridMap, type Basemap, type GridMapApi, type SelectKind } from './GridMap';
import { UTILIZATION_COLOR_STOPS, nearestSubstation } from './geo';

const STEP_INTERVAL_MS = 110;
const BASEMAPS: Basemap[] = ['dark', 'streets', 'satellite'];

// URL params for screenshots: ?step=38&basemap=satellite&dc=114.07,22.5;114.2,22.33&select=san_tin
const params = new URLSearchParams(location.search);

function makeDataCenter(n: number, lngLat: LngLat): DataCenter | null {
  const snap = nearestSubstation(hkGrid, lngLat);
  if (!snap) return null;
  return { id: `dc-${n}`, name: `AI Campus ${n}`, lngLat, connectNodeId: snap.node.id, capacityMw: 300, profile: 'ai_training' };
}

function initialDataCenters(): DataCenter[] {
  const raw = params.get('dc');
  if (!raw) return [];
  return raw
    .split(';')
    .map((pair, i) => makeDataCenter(i + 1, pair.split(',').map(Number) as LngLat))
    .filter((d): d is DataCenter => d !== null);
}

/** The stub engine reports zero line flow. Fake it from the endpoint loads so line colours can be checked. */
function withSyntheticLineFlows(step: StepResult): StepResult {
  const lines: StepResult['lines'] = {};
  for (const line of hkGrid.lines) {
    const u = 0.85 * Math.max(step.nodes[line.from]?.utilization ?? 0, step.nodes[line.to]?.utilization ?? 0);
    lines[line.id] = { utilization: u, flowMw: u * line.capacityMw };
  }
  return { ...step, lines };
}

function timeLabel(step: number): string {
  const m = step * STEP_MINUTES;
  return `${String(Math.floor(m / 60)).padStart(2, '0')}:${String(m % 60).padStart(2, '0')}`;
}

const panel: React.CSSProperties = {
  position: 'absolute',
  background: 'rgba(14,20,28,0.86)',
  border: '1px solid rgba(148,178,210,0.18)',
  borderRadius: 12,
  backdropFilter: 'blur(10px)',
  color: 'var(--text)',
  font: '12px/1.4 Inter, system-ui, sans-serif',
  padding: '10px 14px',
};

function Preview() {
  const [step, setStep] = useState(Number(params.get('step') ?? 36));
  const [basemap, setBasemap] = useState<Basemap>((params.get('basemap') as Basemap | null) ?? 'dark');
  const [playing, setPlaying] = useState(false);
  const [synthetic, setSynthetic] = useState(true);
  const [neutral, setNeutral] = useState(false);
  const [dataCenters, setDataCenters] = useState<DataCenter[]>(initialDataCenters);
  const [selected, setSelected] = useState<{ id: string; kind: SelectKind } | null>(() => {
    const id = params.get('select');
    return id ? { id, kind: null } : null;
  });
  const [api, setApi] = useState<GridMapApi | null>(null);

  const scenario = useMemo<Scenario>(
    () => ({ dayType: 'summer_peak', demandScale: 1, dataCenters, outages: [] }),
    [dataCenters],
  );
  const result = useMemo(() => simulateDay(hkGrid, scenario), [scenario]);
  const current = useMemo(() => {
    if (neutral) return null;
    const s = result.steps[step];
    return synthetic ? withSyntheticLineFlows(s) : s;
  }, [result, step, synthetic, neutral]);

  const overloaded = useMemo(() => {
    if (!current) return [];
    const ids = [
      ...Object.entries(current.nodes).filter(([, s]) => s.utilization > OVERLOAD_UTILIZATION).map(([id]) => id),
      ...Object.entries(current.lines).filter(([, s]) => s.utilization > OVERLOAD_UTILIZATION).map(([id]) => id),
    ];
    return ids;
  }, [current]);

  useEffect(() => {
    if (!playing) return;
    const t = setInterval(() => setStep((s) => (s + 1) % STEPS_PER_DAY), STEP_INTERVAL_MS);
    return () => clearInterval(t);
  }, [playing]);

  const onMapClick = useCallback((lngLat: LngLat) => {
    setDataCenters((dcs) => {
      const dc = makeDataCenter(Math.max(0, ...dcs.map((d) => Number(d.id.slice(3)))) + 1, lngLat);
      return dc ? [...dcs, dc] : dcs;
    });
  }, []);

  const onDataCenterMove = useCallback((id: string, lngLat: LngLat) => {
    const snap = nearestSubstation(hkGrid, lngLat);
    setDataCenters((dcs) =>
      dcs.map((d) => (d.id === id ? { ...d, lngLat, connectNodeId: snap?.node.id ?? d.connectNodeId } : d)),
    );
  }, []);

  const onSelect = useCallback((id: string | null, kind: SelectKind) => {
    setSelected(id ? { id, kind } : null);
  }, []);

  return (
    <div style={{ position: 'fixed', inset: 0 }}>
      <GridMap
        grid={hkGrid}
        step={current}
        dataCenters={dataCenters}
        highlightIds={overloaded}
        selectedId={selected?.id ?? null}
        onMapClick={onMapClick}
        onSelect={onSelect}
        onDataCenterMove={onDataCenterMove}
        onReady={setApi}
        basemap={basemap}
      />

      <div style={{ ...panel, top: 16, left: 16, maxWidth: 280 }}>
        <div style={{ fontWeight: 600, fontSize: 13, marginBottom: 6 }}>GridMap preview</div>
        <div style={{ color: 'var(--muted)', marginBottom: 8 }}>
          Click the map to drop a 300 MW AI campus. Drag it to move. Selected: {selected ? `${selected.kind} ${selected.id}` : 'none'}
        </div>
        <label style={{ display: 'block' }}>
          <input type="checkbox" checked={synthetic} onChange={(e) => setSynthetic(e.target.checked)} /> Synthetic line flows
        </label>
        <label style={{ display: 'block' }}>
          <input type="checkbox" checked={neutral} onChange={(e) => setNeutral(e.target.checked)} /> Neutral (step = null)
        </label>
        <div style={{ display: 'flex', gap: 6, marginTop: 8 }}>
          {BASEMAPS.map((b) => (
            <button key={b} onClick={() => setBasemap(b)} style={{ fontWeight: b === basemap ? 700 : 400 }}>
              {b[0].toUpperCase() + b.slice(1)}
            </button>
          ))}
        </div>
        <div style={{ display: 'flex', gap: 6, marginTop: 8, flexWrap: 'wrap' }}>
          <button onClick={() => api?.fitGrid()}>Fit grid</button>
          <button onClick={() => api?.flyTo({ center: [114.07, 22.49], zoom: 12.4, pitch: 50, bearing: -20 }, 2500)}>
            Fly to San Tin
          </button>
          <button onClick={() => setDataCenters([])}>Clear DCs</button>
        </div>
        <div style={{ display: 'flex', marginTop: 10, height: 6, borderRadius: 3, overflow: 'hidden' }}>
          {UTILIZATION_COLOR_STOPS.slice(1).map(([u, c], i) => (
            <div key={u} style={{ flex: u - UTILIZATION_COLOR_STOPS[i][0], background: c }} />
          ))}
        </div>
        <div style={{ display: 'flex', justifyContent: 'space-between', color: 'var(--muted)', fontSize: 10 }}>
          <span>0%</span><span>60%</span><span>80%</span><span>100%</span>
        </div>
      </div>

      <div style={{ ...panel, left: '50%', bottom: 28, transform: 'translateX(-50%)', display: 'flex', alignItems: 'center', gap: 12, width: 'min(640px, calc(100% - 32px))' }}>
        <button onClick={() => setPlaying((p) => !p)} style={{ width: 64 }}>{playing ? 'Pause' : 'Play'}</button>
        <input
          type="range"
          min={0}
          max={STEPS_PER_DAY - 1}
          value={step}
          onChange={(e) => setStep(Number(e.target.value))}
          style={{ flex: 1 }}
        />
        <span style={{ fontVariantNumeric: 'tabular-nums', width: 44, textAlign: 'right' }}>{timeLabel(step)}</span>
        <span style={{ color: overloaded.length ? 'var(--bad)' : 'var(--muted)', width: 90 }}>
          {overloaded.length} overloaded
        </span>
      </div>
    </div>
  );
}

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <Preview />
  </StrictMode>,
);
