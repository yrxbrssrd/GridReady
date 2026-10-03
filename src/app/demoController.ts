import type { MutableRefObject } from 'react';
import type { GridMapApi } from '../map';
import type { DemoController } from '../types/demo';
import { STEPS_PER_DAY } from '../types/grid';
import type { GridApp } from './useGridApp';

export interface DemoHooks {
  app: MutableRefObject<GridApp>;
  map: MutableRefObject<GridMapApi | null>;
  setCaption(text: string): void;
  setChartOpen(open: boolean): void;
}

const wait = (ms: number) => new Promise((r) => setTimeout(r, ms));

/** Implements the DemoController contract (src/types/demo.ts) on top of the app state. */
export function createDemoController({ app, map, setCaption, setChartOpen }: DemoHooks): DemoController {
  return {
    async flyTo(target, durationMs) {
      await map.current?.flyTo(target, durationMs);
    },
    setStep(step) {
      app.current.setPlaying(false);
      app.current.setStep(Math.max(0, Math.min(STEPS_PER_DAY - 1, Math.round(step))));
    },
    async playTo(toStep, durationMs) {
      app.current.setPlaying(false);
      const from = app.current.step;
      const steps = Math.max(1, Math.abs(toStep - from));
      const dir = toStep >= from ? 1 : -1;
      for (let i = 1; i <= steps; i++) {
        app.current.setStep(from + dir * i);
        await wait(durationMs / steps);
      }
    },
    placeDataCenter(lngLat, capacityMw, profile, name) {
      return app.current.placeDataCenter(lngLat, capacityMw, profile, name);
    },
    setDataCenterMw(id, capacityMw) {
      app.current.updateDataCenter(id, { capacityMw });
    },
    showReport(id) {
      app.current.setActiveDcId(id);
      app.current.setSelection({ id, kind: 'datacenter' });
    },
    applyFixes(id) {
      app.current.setActiveDcId(id);
      app.current.setFixesApplied(true);
    },
    showChart(visible) {
      setChartOpen(visible);
    },
    caption(text) {
      setCaption(text);
    },
    reset() {
      app.current.reset();
      setCaption('');
      setChartOpen(false);
      map.current?.fitGrid();
    },
  };
}
