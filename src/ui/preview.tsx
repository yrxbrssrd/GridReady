// UI preview: every component over a fake dark map, driven by fixtures. Open /preview/ui.html under `npx vite`.
import { StrictMode, useEffect, useMemo, useState, type CSSProperties, type ReactNode } from 'react';
import { createRoot } from 'react-dom/client';
import './global.css';
import { OVERLOAD_UTILIZATION, STEPS_PER_DAY, type DataCenter, type DayType, type SimulationResult } from '../types/grid';
import {
  Caption,
  DAY_TYPE_LABELS,
  ElementCard,
  FeasibilityPanel,
  Legend,
  ScenarioControls,
  Timeline,
  TopBar,
  UtilizationChart,
  utilColor,
} from './index';
import {
  fixtureAfter,
  fixtureBefore,
  fixtureChartIds,
  fixtureDataCenter,
  fixtureGrid,
  fixtureReport,
  fixtureReportFixed,
} from './fixtures';

type PanelState = 'report' | 'loading' | 'empty';

const CAPTIONS = [
  '',
  'A 300 MW AI campus at San Tin overloads two circuits at the evening peak.',
  'Three fixes, HK$1.2bn, ready in 24 months. The map turns green.',
];

function FakeMap({ result, step, dc }: { result: SimulationResult; step: number; dc: DataCenter }) {
  const [lon0, lon1, lat0, lat1] = [113.86, 114.32, 22.26, 22.58];
  const W = 1000;
  const H = (W * (lat1 - lat0)) / ((lon1 - lon0) * Math.cos((22.4 * Math.PI) / 180));
  const px = ([lon, lat]: [number, number]) => [((lon - lon0) / (lon1 - lon0)) * W, H - ((lat - lat0) / (lat1 - lat0)) * H] as const;
  const s = result.steps[step];
  const byId = new Map(fixtureGrid.nodes.map((n) => [n.id, n]));
  const dcAt = px(dc.lngLat);
  return (
    <svg className="pv-map" viewBox={`0 0 ${W} ${H}`} preserveAspectRatio="xMidYMid slice">
      <defs>
        <pattern id="pv-dots" width="16" height="16" patternUnits="userSpaceOnUse">
          <circle cx="1" cy="1" r="0.8" fill="rgba(255,255,255,0.05)" />
        </pattern>
        <radialGradient id="pv-glow" cx="50%" cy="45%" r="70%">
          <stop offset="0%" stopColor="#14202d" />
          <stop offset="100%" stopColor="#0b0f14" />
        </radialGradient>
      </defs>
      <rect width={W} height={H} fill="url(#pv-glow)" />
      <rect width={W} height={H} fill="url(#pv-dots)" />
      {fixtureGrid.lines.map((l) => {
        const a = px(byId.get(l.from)!.lngLat);
        const b = px(byId.get(l.to)!.lngLat);
        const u = s.lines[l.id]?.utilization ?? 0;
        return (
          <line
            key={l.id}
            x1={a[0]}
            y1={a[1]}
            x2={b[0]}
            y2={b[1]}
            stroke={utilColor(u)}
            strokeWidth={l.voltageKv === 400 ? 3.2 : 1.8}
            strokeDasharray={l.planned ? '6 5' : undefined}
            strokeLinecap="round"
            opacity={0.9}
            style={{ transition: 'stroke 250ms' }}
          />
        );
      })}
      {fixtureGrid.nodes.map((n) => {
        const [x, y] = px(n.lngLat);
        const u = s.nodes[n.id]?.utilization ?? 0;
        const fill = n.kind === 'substation' ? utilColor(u) : '#e6edf3';
        if (n.kind === 'plant') return <rect key={n.id} x={x - 7} y={y - 7} width={14} height={14} rx={3} fill={fill} />;
        if (n.kind === 'import') return <rect key={n.id} x={x - 6} y={y - 6} width={12} height={12} rx={2} fill={fill} transform={`rotate(45 ${x} ${y})`} />;
        return n.voltageKv === 400 ? (
          <circle key={n.id} cx={x} cy={y} r={7} fill="#0b0f14" stroke={fill} strokeWidth={3} />
        ) : (
          <circle key={n.id} cx={x} cy={y} r={5} fill={fill} />
        );
      })}
      <g transform={`translate(${dcAt[0]} ${dcAt[1] - 24})`}>
        <circle r={13} fill="rgba(77,163,255,0.2)" />
        <circle r={7} fill="#4da3ff" stroke="#fff" strokeWidth={2} />
      </g>
    </svg>
  );
}

function Toggle({ label, options, value, onChange }: { label: string; options: [string, string][]; value: string; onChange(v: string): void }) {
  return (
    <div className="pv-toggle">
      <span className="gr-label">{label}</span>
      <div className="gr-segmented" style={{ gridTemplateColumns: `repeat(${options.length}, auto)` }}>
        {options.map(([v, l]) => (
          <button key={v} type="button" className={v === value ? 'is-active' : ''} onClick={() => onChange(v)}>
            {l}
          </button>
        ))}
      </div>
    </div>
  );
}

function Abs({ style, children }: { style: CSSProperties; children: ReactNode }) {
  return <div style={{ position: 'absolute', ...style }}>{children}</div>;
}

function Preview() {
  const [step, setStep] = useState(39);
  const [playing, setPlaying] = useState(false);
  const [dc, setDc] = useState(fixtureDataCenter);
  const [fixesApplied, setFixesApplied] = useState(false);
  const [panelState, setPanelState] = useState<PanelState>('report');
  const [selected, setSelected] = useState<string | null>(null);
  const [captionIndex, setCaptionIndex] = useState(1);
  const [showChart, setShowChart] = useState(true);
  const [scenario, setScenario] = useState<{ dayType: DayType; demandScale: number }>({ dayType: 'summer_peak', demandScale: 1 });

  useEffect(() => {
    if (!playing) return;
    const t = setInterval(() => setStep((s) => (s + 1) % STEPS_PER_DAY), 220);
    return () => clearInterval(t);
  }, [playing]);

  const current = fixesApplied ? fixtureAfter : fixtureBefore;
  const report = panelState === 'empty' ? null : fixesApplied ? fixtureReportFixed : fixtureReport;
  const demand = useMemo(() => current.steps.map((s) => s.totalDemandMw), [current]);
  const violationsByStep = useMemo(
    () =>
      current.steps.map(
        (s) =>
          Object.values(s.lines).filter((l) => l.utilization > OVERLOAD_UTILIZATION).length +
          Object.values(s.nodes).filter((n) => n.utilization > OVERLOAD_UTILIZATION).length,
      ),
    [current],
  );

  return (
    <div className="pv-root">
      <FakeMap result={current} step={step} dc={dc} />

      <Abs style={{ top: 0, left: 0, right: 0, zIndex: 5 }}>
        <TopBar
          title="GridReady"
          subtitle="Data-centre grid feasibility · CLP network, Kowloon and New Territories"
          right={<ScenarioControls {...scenario} onChange={(p) => setScenario((s) => ({ ...s, ...p }))} />}
        />
      </Abs>

      <Abs style={{ top: 72, left: 16, display: 'grid', gap: 12, zIndex: 4 }}>
        <Legend />
        <div className="gr-glass pv-devbox">
          <div className="gr-label" style={{ marginBottom: 2 }}>Preview controls</div>
          <Toggle label="Panel" value={panelState} onChange={(v) => setPanelState(v as PanelState)} options={[['report', 'Report'], ['loading', 'Loading'], ['empty', 'Empty']]} />
          <Toggle label="Chart" value={fixesApplied ? 'after' : 'before'} onChange={(v) => setFixesApplied(v === 'after')} options={[['before', 'Before'], ['after', 'Before + after']]} />
          <Toggle label="Chart card" value={showChart ? 'on' : 'off'} onChange={(v) => setShowChart(v === 'on')} options={[['on', 'Shown'], ['off', 'Hidden']]} />
          <Toggle label="Caption" value={String(captionIndex)} onChange={(v) => setCaptionIndex(Number(v))} options={[['0', 'Off'], ['1', 'Line 1'], ['2', 'Line 2']]} />
        </div>
      </Abs>

      {selected && (
        <Abs style={{ top: 72, left: 252, zIndex: 4 }}>
          <ElementCard
            grid={fixtureGrid}
            id={selected}
            step={current.steps[step]}
            peak={current.peakUtilization[selected]}
            onClose={() => setSelected(null)}
          />
        </Abs>
      )}

      <Abs style={{ top: 72, right: 16, bottom: 104, display: 'flex', alignItems: 'flex-start', zIndex: 4 }}>
        <FeasibilityPanel
          grid={fixtureGrid}
          dataCenter={dc}
          report={report}
          loading={panelState === 'loading'}
          fixesApplied={fixesApplied}
          onApplyFixes={() => setFixesApplied(true)}
          onResetFixes={() => setFixesApplied(false)}
          onSelectElement={setSelected}
          onUseAlternative={(nodeId) => setDc((d) => ({ ...d, connectNodeId: nodeId }))}
          onChangeDataCenter={(patch) => setDc((d) => ({ ...d, ...patch }))}
          onRemove={() => setPanelState('empty')}
        />
      </Abs>

      {showChart && (
        <Abs style={{ left: 252, right: 412, bottom: 104, zIndex: 3 }}>
          <div className="gr-glass pv-chartcard">
            <div className="pv-charttitle">
              Utilization across the day
              <span>{DAY_TYPE_LABELS[scenario.dayType]}</span>
            </div>
            <UtilizationChart
              grid={fixtureGrid}
              before={fixtureBefore}
              after={fixesApplied ? fixtureAfter : null}
              elementIds={fixtureChartIds}
              currentStep={step}
              height={260}
              onStepClick={setStep}
            />
          </div>
        </Abs>
      )}

      <Caption text={CAPTIONS[captionIndex]} bottom={showChart ? 430 : 120} />

      <Abs style={{ left: 16, right: 16, bottom: 16, zIndex: 4 }}>
        <Timeline
          step={step}
          playing={playing}
          onStepChange={setStep}
          onTogglePlay={() => setPlaying((p) => !p)}
          demand={demand}
          violationsByStep={violationsByStep}
          dayLabel={DAY_TYPE_LABELS[scenario.dayType]}
        />
      </Abs>
    </div>
  );
}

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <Preview />
  </StrictMode>,
);
