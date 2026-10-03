import { useEffect, useLayoutEffect, useRef } from 'react';
import type { DataCenter, GridModel, LngLat, StepResult } from '../types/grid';
import type { Basemap } from './basemap';
import type { DistrictOverlay } from './district';
import { GridMapController, type GridMapApi, type SelectKind } from './controller';
import './gridMap.css';

export type { Basemap, DistrictOverlay, GridMapApi, SelectKind };

export interface GridMapProps {
  grid: GridModel;
  /** States of every node/line at the current step; null = draw neutral. */
  step: StepResult | null;
  dataCenters: DataCenter[];
  /** Element ids (nodes or lines) to emphasise, e.g. current violations. They pulse/glow. */
  highlightIds?: string[];
  selectedId?: string | null;
  /** Click on empty map (used to place a data centre). */
  onMapClick?: (lngLat: LngLat) => void;
  /** Click on a node, line or data centre; null when clicking empty map. */
  onSelect?: (id: string | null, kind: SelectKind) => void;
  /** Data centre markers are draggable; called on drop. */
  onDataCenterMove?: (id: string, lngLat: LngLat) => void;
  /** Called once, when the first style (basemap or offline fallback) has loaded and the grid is drawn. */
  onReady?: (api: GridMapApi) => void;
  /** Basemap style. Default 'dark'. Offline, any of them falls back to a bundled HK outline. */
  basemap?: Basemap;
  /** Elements upgraded by applied fixes (node and line ids), drawn in teal. */
  upgradedIds?: string[];
  /** Colour transition time constant in ms; larger for one-off changes like applying fixes. Default 90. */
  colorTransitionMs?: number;
  /** District (11kV) layer, shown from DISTRICT_MIN_ZOOM. Pass a stable object (useMemo). */
  district?: DistrictOverlay | null;
  className?: string;
}

/** Full-size map of the grid. Fills its parent, which must have a height. */
export function GridMap(props: GridMapProps) {
  const { grid, step, dataCenters, highlightIds, selectedId, basemap = 'dark', district, upgradedIds, colorTransitionMs, className } = props;
  const containerRef = useRef<HTMLDivElement>(null);
  const tooltipRef = useRef<HTMLDivElement>(null);
  const ctrlRef = useRef<GridMapController | null>(null);
  const propsRef = useRef(props);

  useLayoutEffect(() => {
    propsRef.current = props;
  });

  useEffect(() => {
    // Created one tick late: MapLibre's shared worker pool stalls vector tiles for a map created right
    // after another was removed, which is exactly what the StrictMode mount/unmount/mount does.
    let ctrl: GridMapController | null = null;
    const timer = setTimeout(() => {
      const p = propsRef.current;
      ctrl = new GridMapController(containerRef.current!, tooltipRef.current!, () => propsRef.current, p.basemap ?? 'dark');
      ctrlRef.current = ctrl;
      ctrl.setGrid(p.grid);
      ctrl.setStep(p.step);
      ctrl.setDataCenters(p.dataCenters);
      ctrl.setHighlight(p.highlightIds);
      ctrl.setSelected(p.selectedId);
      ctrl.setDistrict(p.district ?? null);
      ctrl.setUpgraded(p.upgradedIds);
      ctrl.setTransitionMs(p.colorTransitionMs);
    }, 0);
    return () => {
      clearTimeout(timer);
      ctrl?.destroy();
      ctrlRef.current = null;
    };
  }, []);

  // Before setGrid/setStep, so a slower transition applies to the change it accompanies.
  useEffect(() => ctrlRef.current?.setTransitionMs(colorTransitionMs), [colorTransitionMs]);
  useEffect(() => ctrlRef.current?.setBasemap(basemap), [basemap]);
  useEffect(() => ctrlRef.current?.setGrid(grid), [grid]);
  useEffect(() => ctrlRef.current?.setStep(step), [step]);
  useEffect(() => ctrlRef.current?.setDataCenters(dataCenters), [dataCenters]);
  useEffect(() => ctrlRef.current?.setHighlight(highlightIds), [highlightIds]);
  useEffect(() => ctrlRef.current?.setSelected(selectedId), [selectedId]);
  useEffect(() => ctrlRef.current?.setDistrict(district ?? null), [district]);
  useEffect(() => ctrlRef.current?.setUpgraded(upgradedIds), [upgradedIds]);

  return (
    <div className={className ? `gm-root ${className}` : 'gm-root'}>
      <div ref={containerRef} className="gm-canvas" />
      <div ref={tooltipRef} className="gm-tooltip" role="tooltip" />
    </div>
  );
}
