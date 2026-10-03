import { LngLatBounds, Map as MlMap, Marker, type GeoJSONSource, type MapMouseEvent, type PointLike } from 'maplibre-gl';
import './maplibreWorker';
import type { LocalSite } from '../types/district';
import type { CameraTarget } from '../types/demo';
import type { DataCenter, GridModel, LngLat, StepResult } from '../types/grid';
import {
  ANCHOR_LABELS,
  FALLBACK_BASEMAP,
  addBasemap,
  addDistricts,
  baseStyle,
  fadeOutAndRemove,
  fetchBasemapStyle,
  styleDistricts,
  waterLayer,
  whenSourcesLoaded,
  type AddedBasemap,
  type Basemap,
} from './basemap';
import {
  addDistrictLayers,
  buildDistrictData,
  setDistrictData,
  setSelectedSite,
  siteStateValues,
  SITE_HIT_LAYERS,
  siteTooltip,
  SRC_FEEDERS,
  SRC_SITES,
  type DistrictOverlay,
} from './district';
import {
  BLINK_LAYERS,
  INITIAL_BOUNDS,
  LAYER,
  LINE_HIT_LAYERS,
  WARM_OPACITY,
  NODE_HIT_LAYERS,
  SRC_DC_LINKS,
  SRC_LINES,
  SRC_NODES,
  addGridToStyle,
  buildGridGeometry,
  setPaint,
  styleGridForBasemap,
  type GridGeometry,
} from './layers';
import { addContextLayers } from './context';
import { buildDcLinks, previewConnection, type LinkOverride } from './links';
import { lineTooltip, nodeTooltip } from './tooltip';

function sameIds(a: Map<string, number>, b: Map<string, number>): boolean {
  if (a.size !== b.size) return false;
  for (const [id, i] of a) if (b.get(id) !== i) return false;
  return true;
}

export type SelectKind = 'node' | 'line' | 'datacenter' | 'site' | null;

export interface GridMapApi {
  /** Animated camera move. Resolves on moveend (or when interrupted by another move). */
  flyTo(target: CameraTarget, durationMs: number): Promise<void>;
  /** Fit the camera to all grid nodes. */
  fitGrid(): void;
  /** Current zoom, for level-of-detail decisions in the app. */
  getZoom(): number;
  /** Subscribe to camera zoom changes. Returns an unsubscribe function. */
  onZoom(cb: (zoom: number) => void): () => void;
  /** Map coordinates under a point given in client (viewport) pixels, e.g. a drop position. */
  lngLatAt(clientX: number, clientY: number): LngLat;
}

export interface ControllerCallbacks {
  onMapClick?: (lngLat: LngLat) => void;
  onSelect?: (id: string | null, kind: SelectKind) => void;
  onDataCenterMove?: (id: string, lngLat: LngLat) => void;
  onReady?: (api: GridMapApi) => void;
}

/** Overload blink period, and the minimum time between blink paint updates (about 15 fps is plenty). */
const BLINK_PERIOD_MS = 1200;
const BLINK_STEP_MS = 66;
/** Colour tween time constant when the step changes. */
const TWEEN_MS = 90;
/** Grid fade-in on first paint, and the basemap crossfade. */
const GRID_FADE_MS = 400;
const CROSSFADE_MS = 350;
/** How long a new basemap may take to load its first tiles before the crossfade runs anyway. */
const TILE_WAIT_MS = 8000;
const NEUTRAL = -1;
const EMPTY_DISTRICT: DistrictOverlay = { model: { sites: [], feeders: [], districts: [] }, states: null, cells: [], requestMw: 0 };
/** The colour tween pushes feature-state at most this often (about 30 fps); each push re-uploads paint arrays. */
const TWEEN_STEP_MS = 33;
/** Steps closer together than this (timeline playing) snap instead of tweening. */
const FAST_STEP_MS = 400;

const easeInOutCubic = (t: number) => (t < 0.5 ? 4 * t * t * t : 1 - (-2 * t + 2) ** 3 / 2);

function prefersReducedMotion(): boolean {
  return typeof matchMedia === 'function' && matchMedia('(prefers-reduced-motion: reduce)').matches;
}

interface DcMarker {
  marker: Marker;
  el: HTMLDivElement;
  name: HTMLSpanElement;
  mw: HTMLSpanElement;
  dragging: boolean;
  moved: boolean;
}

/**
 * Owns one MapLibre map. Imperative so that the per-step hot path never touches React.
 *
 * The map is created with a bundled offline style (HK outline), so the grid draws on the first frame without
 * any network. Grid, district and data-centre layers are added once and never re-added. Real basemaps
 * (CARTO, Esri) are inserted underneath them when their style JSON arrives and crossfade over the outline,
 * so switching basemaps keeps every source, feature-state and marker.
 */
export class GridMapController {
  readonly api: GridMapApi;
  private map: MlMap;
  private reducedMotion = prefersReducedMotion();
  private baseLoaded = false;
  private styleReady = false;
  private styleToken = 0;
  private destroyed = false;
  private readyFired = false;
  private raf = 0;
  private lastBlink = 0;
  private lastFrame = 0;
  private lastStepAt = -Infinity;
  private blinkActive = false;
  private blinkShown = false;
  private resizeObserver: ResizeObserver;
  private currentBasemap: AddedBasemap = FALLBACK_BASEMAP;

  private grid: GridModel | null = null;
  private geom: GridGeometry | null = null;
  private step: StepResult | null = null;
  private dataCenters: DataCenter[] = [];
  private highlight = new Set<string>();
  private selected: string | null = null;
  private district: DistrictOverlay | null = null;
  private districtGeomKey: unknown[] = [];
  private siteU = new Float32Array(0);
  private feederU = new Float32Array(0);
  private siteApplied = new Float32Array(0);
  private feederApplied = new Float32Array(0);
  private siteById = new Map<string, LocalSite>();

  /* Feature-state caches, indexed by numeric feature id. */
  private nodeTarget = new Float32Array(0);
  private nodeCur = new Float32Array(0);
  private lineTarget = new Float32Array(0);
  private lineCur = new Float32Array(0);
  private tweening = false;
  private appliedFlags = new Map<string, { hl: boolean; sel: boolean; up: boolean }>();
  private upgraded = new Set<string>();
  private tweenMs = TWEEN_MS;

  private markers = new Map<string, DcMarker>();
  private hovered: { kind: 'node' | 'line' | 'site'; id: string } | null = null;
  private lastPointer: { x: number; y: number } | null = null;

  constructor(
    private container: HTMLElement,
    private tooltip: HTMLElement,
    private callbacks: () => ControllerCallbacks,
    private basemap: Basemap = 'dark',
  ) {
    this.map = new MlMap({
      container,
      style: baseStyle(this.reducedMotion),
      bounds: INITIAL_BOUNDS,
      fitBoundsOptions: { padding: 24 },
      pitch: 28,
      maxPitch: 65,
      attributionControl: { compact: true },
      fadeDuration: this.reducedMotion ? 0 : 150,
    });
    // Dev-only handle for console debugging and headless screenshot scripts.
    if (import.meta.env.DEV) (window as unknown as { __gridMap?: MlMap }).__gridMap = this.map;
    this.api = {
      flyTo: (t, ms) => this.flyTo(t, ms),
      fitGrid: () => this.fitGrid(),
      getZoom: () => this.map.getZoom(),
      lngLatAt: (clientX, clientY) => {
        const rect = this.container.getBoundingClientRect();
        const p = this.map.unproject([clientX - rect.left, clientY - rect.top]);
        return [p.lng, p.lat];
      },
      onZoom: (cb) => {
        const handler = () => cb(this.map.getZoom());
        this.map.on('zoomend', handler);
        return () => this.map.off('zoomend', handler);
      },
    };

    this.map.once('style.load', () => {
      this.baseLoaded = true;
      this.addOverlays();
    });
    this.map.on('click', (e) => this.onClick(e));
    this.map.on('mousemove', (e) => this.onHover(e));
    this.map.on('mouseout', () => this.clearHover());
    this.map.on('movestart', () => this.hideTooltip());

    this.resizeObserver = new ResizeObserver(() => this.map.resize());
    this.resizeObserver.observe(container);
    this.raf = requestAnimationFrame(this.frame);
  }

  destroy(): void {
    this.destroyed = true;
    cancelAnimationFrame(this.raf);
    this.resizeObserver.disconnect();
    for (const m of this.markers.values()) m.marker.remove();
    this.markers.clear();
    this.map.remove();
  }

  /* ---------- inputs ---------- */

  setGrid(grid: GridModel): void {
    if (grid === this.grid) return;
    const prev = this.geom;
    this.grid = grid;
    this.geom = buildGridGeometry(grid);
    // Same elements with new ratings (e.g. fixes applied): keep feature state and tween colours smoothly.
    if (prev && this.styleReady && sameIds(prev.nodeIds, this.geom.nodeIds) && sameIds(prev.lineIds, this.geom.lineIds)) {
      (this.map.getSource(SRC_LINES) as GeoJSONSource).setData(this.geom.lines);
      (this.map.getSource(SRC_NODES) as GeoJSONSource).setData(this.geom.nodes);
      this.applyAll(false);
      this.applyDistrict();
      return;
    }
    this.resetStateCaches();
    if (!this.styleReady) return this.addOverlays();
    (this.map.getSource(SRC_LINES) as GeoJSONSource).setData(this.geom.lines);
    (this.map.getSource(SRC_NODES) as GeoJSONSource).setData(this.geom.nodes);
    this.map.removeFeatureState({ source: SRC_LINES });
    this.map.removeFeatureState({ source: SRC_NODES });
    this.applyAll(true);
    this.applyDistrict();
  }

  setStep(step: StepResult | null): void {
    this.step = step;
    // While the timeline plays, steps arrive faster than a tween settles: snap instead, which pushes
    // feature-state once per step rather than every tween tick.
    const now = performance.now();
    const fast = now - this.lastStepAt < FAST_STEP_MS;
    this.lastStepAt = now;
    if (this.styleReady) this.applyStep(fast || this.reducedMotion);
    this.refreshTooltip();
  }

  setDataCenters(dataCenters: DataCenter[]): void {
    this.dataCenters = dataCenters;
    this.syncMarkers();
    this.applyDcLinks();
  }

  setHighlight(ids: string[] | undefined): void {
    this.highlight = new Set(ids ?? []);
    if (this.styleReady) this.applyFlags();
    this.applyMarkerClasses();
    this.updateBlinkActive();
  }

  setSelected(id: string | null | undefined): void {
    this.selected = id ?? null;
    if (this.styleReady) {
      this.applyFlags();
      setSelectedSite(this.map, this.selected);
    }
    this.applyMarkerClasses();
  }

  /**
   * Elements upgraded by applied fixes: blue parallel line / ring with a glow, fading in.
   * Fading in uses a paint transition, so there is no per-frame work.
   */
  setUpgraded(ids: string[] | undefined): void {
    this.upgraded = new Set(ids ?? []);
    if (!this.styleReady) return;
    this.applyFlags();
    const visible = this.upgraded.size > 0 ? 1 : WARM_OPACITY;
    if (this.map.getLayer(LAYER.lineUpgrade)) this.map.setPaintProperty(LAYER.lineUpgrade, 'line-opacity', visible * 0.95);
    if (this.map.getLayer(LAYER.nodeUpgrade)) this.map.setPaintProperty(LAYER.nodeUpgrade, 'circle-stroke-opacity', visible);
    if (this.map.getLayer(LAYER.lineUpgradeGlow)) this.map.setPaintProperty(LAYER.lineUpgradeGlow, 'line-opacity', visible * 0.55);
    if (this.map.getLayer(LAYER.nodeUpgradeGlow)) this.map.setPaintProperty(LAYER.nodeUpgradeGlow, 'circle-opacity', visible * 0.45);
  }

  /** Colour tween time constant; slow it down for one-off changes such as applying fixes. */
  setTransitionMs(ms: number | undefined): void {
    this.tweenMs = ms ?? TWEEN_MS;
  }

  /** District (11kV) overlay: local sites, feeders and the capacity heatmap. null hides it. */
  setDistrict(overlay: DistrictOverlay | null): void {
    const modelChanged = overlay?.model !== this.district?.model;
    this.district = overlay;
    if (modelChanged) {
      // Locally connected data centres end their connector at a site, so links depend on the model too.
      this.siteById = new Map((overlay?.model.sites ?? []).map((s) => [s.id, s]));
      this.applyDcLinks();
    }
    this.applyDistrict();
  }

  /**
   * District geometry is rebuilt only when its inputs change (model, grid, capacity, request), not when
   * `states` changes each step; per-step utilization is pushed as feature-state, changed values only.
   */
  private applyDistrict(): void {
    if (!this.styleReady || !this.grid) return;
    const o = this.district ?? EMPTY_DISTRICT;
    const key = [this.grid, o.model, o.cells, o.siteHosting, o.requestMw];
    if (key.some((k, i) => k !== this.districtGeomKey[i])) {
      this.districtGeomKey = key;
      setDistrictData(this.map, buildDistrictData(this.grid, o));
      this.siteU = new Float32Array(o.model.sites.length);
      this.feederU = new Float32Array(o.model.feeders.length);
      this.siteApplied = new Float32Array(o.model.sites.length).fill(Number.NaN);
      this.feederApplied = new Float32Array(o.model.feeders.length).fill(Number.NaN);
    }
    siteStateValues(o, this.siteU, this.feederU);
    this.pushChanged(SRC_SITES, this.siteU, this.siteApplied);
    this.pushChanged(SRC_FEEDERS, this.feederU, this.feederApplied);
    if (this.hovered?.kind === 'site') this.refreshTooltip();
  }

  private pushChanged(source: string, next: Float32Array, applied: Float32Array): void {
    for (let i = 0; i < next.length; i++) {
      const v = next[i];
      if (Math.abs(v - applied[i]) < 0.002) continue; // NaN compares false, so the first push always happens
      applied[i] = v;
      this.map.setFeatureState({ source, id: i }, { u: v });
    }
  }


  /** Switches the basemap. The new one crossfades in under the grid; nothing else is touched. */
  setBasemap(basemap: Basemap): void {
    if (basemap === this.basemap) return;
    this.basemap = basemap;
    this.hideTooltip();
    if (this.styleReady) this.loadBasemap();
  }

  /* ---------- camera ---------- */

  private flyTo(target: CameraTarget, durationMs: number): Promise<void> {
    return new Promise((resolve) => {
      let done = false;
      const finish = () => {
        if (done) return;
        done = true;
        clearTimeout(safety);
        resolve();
      };
      const duration = this.reducedMotion ? 0 : Math.max(0, durationMs);
      // moveend may not fire if the camera is already there.
      const safety = setTimeout(finish, duration + 600);
      this.map.once('moveend', finish);
      const camera = { center: target.center, zoom: target.zoom, pitch: target.pitch, bearing: target.bearing };
      if (duration === 0) this.map.jumpTo(camera);
      else this.map.flyTo({ ...camera, duration, curve: 1.3, easing: easeInOutCubic, essential: true });
    });
  }

  private fitGrid(): void {
    const nodes = this.grid?.nodes ?? [];
    if (nodes.length === 0) return;
    const bounds = new LngLatBounds();
    for (const n of nodes) bounds.extend(n.lngLat);
    this.map.fitBounds(bounds, {
      padding: 60,
      duration: this.reducedMotion ? 0 : 1200,
      easing: easeInOutCubic,
      pitch: this.map.getPitch(),
      essential: true,
    });
  }

  /* ---------- style ---------- */

  /** Adds district and grid layers to the base style, once both the style and the grid are present. */
  private addOverlays(): void {
    if (this.styleReady || !this.baseLoaded || !this.geom || this.destroyed) return;
    const map = this.map;
    addDistrictLayers(map, ANCHOR_LABELS);
    const fades = addGridToStyle(map, this.geom, {
      lightBasemap: false,
      beforeId: ANCHOR_LABELS,
      fadeMs: this.reducedMotion ? 0 : GRID_FADE_MS,
    });
    addDistricts(map);
    styleDistricts(map, 'fallback', 'fb-sea');
    // Neighbouring grids (Shenzhen, HK Electric) in grey under the CLP grid; loads after first paint.
    void addContextLayers(map, LAYER.lineHalo, true);
    this.styleReady = true;
    this.resetStateCaches();
    this.applyAll(true);
    this.applyDistrict();
    this.setUpgraded([...this.upgraded]);
    setSelectedSite(map, this.selected);
    // Restore the opacities on the next frame, so the paint transition runs from 0 (GPU-side, no JS per frame).
    if (fades.length) requestAnimationFrame(() => {
      if (this.destroyed) return;
      for (const [id, prop, value] of fades) setPaint(map, id, prop, value);
    });
    map.once('render', () => performance.mark('gm-first-grid-paint'));
    if (!this.readyFired) {
      this.readyFired = true;
      this.callbacks().onReady?.(this.api);
    }
    this.loadBasemap();
  }

  /**
   * Adds the selected basemap under the grid (style JSON is prefetched at module load), waits for its first
   * tiles, then fades out whatever was there before (the offline outline or the previous basemap).
   * Offline, the outline simply stays.
   */
  private loadBasemap(): void {
    const token = ++this.styleToken;
    const basemap = this.basemap;
    fetchBasemapStyle(basemap)
      .then(async (style) => {
        if (token !== this.styleToken || this.destroyed) return;
        const added = addBasemap(this.map, basemap, style, `bm${token}:`, this.currentBasemap);
        await whenSourcesLoaded(this.map, added.sources, TILE_WAIT_MS);
        if (this.destroyed) return;
        if (token !== this.styleToken) {
          // Superseded by a newer switch while loading: drop it without a fade.
          fadeOutAndRemove(this.map, added, 0);
          return;
        }
        const prev = this.currentBasemap;
        this.currentBasemap = added;
        styleDistricts(this.map, basemap, waterLayer(added));
        styleGridForBasemap(this.map, false);
        fadeOutAndRemove(this.map, prev, this.reducedMotion ? 0 : CROSSFADE_MS);
        performance.mark(`gm-basemap:${basemap}`);
      })
      .catch((err: Error) => {
        if (token === this.styleToken && !this.destroyed) {
          console.warn(`GridMap: basemap '${basemap}' unavailable (${err.message}), keeping the current one`);
        }
      });
  }

  private resetStateCaches(): void {
    const n = this.geom?.nodes.features.length ?? 0;
    const l = this.geom?.lines.features.length ?? 0;
    this.nodeTarget = new Float32Array(n).fill(NEUTRAL);
    this.nodeCur = new Float32Array(n).fill(Number.NaN);
    this.lineTarget = new Float32Array(l).fill(NEUTRAL);
    this.lineCur = new Float32Array(l).fill(Number.NaN);
    this.appliedFlags.clear();
  }

  private applyAll(snap: boolean): void {
    this.applyStep(snap);
    this.applyFlags();
    this.applyDcLinks();
  }

  /* ---------- per-step state ---------- */

  private applyStep(snap: boolean): void {
    const geom = this.geom;
    if (!geom) return;
    const step = this.step;
    for (const [id, i] of geom.nodeIds) this.nodeTarget[i] = step?.nodes[id]?.utilization ?? NEUTRAL;
    for (const [id, i] of geom.lineIds) this.lineTarget[i] = step?.lines[id]?.utilization ?? NEUTRAL;
    this.tweening = true;
    if (snap) this.tween(Infinity);
    this.updateBlinkActive();
  }

  /** Moves current utilization toward the target and pushes changed values to feature-state. */
  private tween(dtMs: number): void {
    const k = Number.isFinite(dtMs) ? 1 - Math.exp(-dtMs / this.tweenMs) : 1;
    const a = this.tweenSource(SRC_NODES, this.nodeTarget, this.nodeCur, k);
    const b = this.tweenSource(SRC_LINES, this.lineTarget, this.lineCur, k);
    this.tweening = a || b;
  }

  private tweenSource(source: string, target: Float32Array, cur: Float32Array, k: number): boolean {
    let moving = false;
    for (let i = 0; i < target.length; i++) {
      const t = target[i];
      const c = cur[i];
      if (c === t) continue;
      let next: number;
      if (Number.isNaN(c) || t === NEUTRAL || c === NEUTRAL || k >= 1) next = t;
      else {
        next = c + (t - c) * k;
        if (Math.abs(t - next) < 0.003) next = t;
      }
      cur[i] = next;
      if (next !== t) moving = true;
      this.map.setFeatureState({ source, id: i }, { u: next });
    }
    return moving;
  }

  private applyFlags(): void {
    const geom = this.geom;
    if (!geom || !this.styleReady) return;
    const want = (id: string) => ({ hl: this.highlight.has(id), sel: this.selected === id, up: this.upgraded.has(id) });
    const push = (source: string, ids: Map<string, number>) => {
      for (const [id, i] of ids) {
        const key = `${source}:${i}`;
        const next = want(id);
        const prev = this.appliedFlags.get(key) ?? { hl: false, sel: false, up: false };
        if (prev.hl === next.hl && prev.sel === next.sel && prev.up === next.up) continue;
        this.appliedFlags.set(key, next);
        this.map.setFeatureState({ source, id: i }, next);
      }
    };
    push(SRC_NODES, geom.nodeIds);
    push(SRC_LINES, geom.lineIds);
  }

  /** Recomputed when the step or highlight changes, not per frame. */
  private updateBlinkActive(): void {
    let active = this.highlight.size > 0;
    if (!active) for (const u of this.lineTarget) if (u > 1) { active = true; break; }
    if (!active) for (const u of this.nodeTarget) if (u > 1) { active = true; break; }
    this.blinkActive = active;
  }

  private setBlink(lineOpacity: number, nodeOpacity: number): void {
    for (const id of BLINK_LAYERS.line) this.map.setPaintProperty(id, 'line-opacity', lineOpacity);
    for (const id of BLINK_LAYERS.node) this.map.setPaintProperty(id, 'circle-stroke-opacity', nodeOpacity);
  }

  private frame = (now: number): void => {
    this.raf = requestAnimationFrame(this.frame);
    if (!this.styleReady) return;
    if (this.tweening && now - this.lastFrame >= TWEEN_STEP_MS) {
      this.tween(this.lastFrame ? Math.min(100, now - this.lastFrame) : TWEEN_STEP_MS);
      this.lastFrame = now;
    }
    if (!this.blinkActive) {
      if (this.blinkShown) {
        this.blinkShown = false;
        this.setBlink(0, 0);
      }
      return;
    }
    if (this.reducedMotion) {
      // Static: the overload ring stays on, the lines keep their colour.
      if (!this.blinkShown) this.setBlink(0, 1);
      this.blinkShown = true;
      return;
    }
    if (now - this.lastBlink < BLINK_STEP_MS) return;
    this.lastBlink = now;
    this.blinkShown = true;
    const p = 0.5 + 0.5 * Math.sin((now / BLINK_PERIOD_MS) * Math.PI * 2);
    this.setBlink(0.55 * p, 0.2 + 0.8 * p);
  };

  /* ---------- data centres ---------- */

  private applyDcLinks(override?: LinkOverride): void {
    if (!this.styleReady || !this.geom) return;
    const src = this.map.getSource(SRC_DC_LINKS) as GeoJSONSource | undefined;
    src?.setData(buildDcLinks(this.dataCenters, this.geom.nodeById, this.siteById, override));
  }

  private syncMarkers(): void {
    const seen = new Set<string>();
    for (const dc of this.dataCenters) {
      seen.add(dc.id);
      let m = this.markers.get(dc.id);
      if (!m) {
        m = this.createMarker(dc.id);
        this.markers.set(dc.id, m);
        m.marker.setLngLat(dc.lngLat).addTo(this.map);
      } else if (!m.dragging) {
        const cur = m.marker.getLngLat();
        if (cur.lng !== dc.lngLat[0] || cur.lat !== dc.lngLat[1]) m.marker.setLngLat(dc.lngLat);
      }
      m.name.textContent = dc.name;
      m.mw.textContent = `${Math.round(dc.capacityMw).toLocaleString('en-US')} MW`;
    }
    for (const [id, m] of this.markers) {
      if (seen.has(id)) continue;
      m.marker.remove();
      this.markers.delete(id);
    }
    this.applyMarkerClasses();
  }

  private createMarker(id: string): DcMarker {
    // The marker element is the square itself. MapLibre positions it absolutely with its centre on the
    // lngLat; the label is absolutely positioned inside it, so it never changes the element's box or anchor.
    const el = document.createElement('div');
    el.className = 'gm-dc';
    const label = document.createElement('div');
    label.className = 'gm-dc-label';
    const name = document.createElement('span');
    const sep = document.createElement('span');
    sep.className = 'gm-dc-sep';
    sep.textContent = ' · ';
    const mw = document.createElement('span');
    mw.className = 'gm-dc-mw';
    label.append(name, sep, mw);
    el.appendChild(label);

    const marker = new Marker({ element: el, draggable: true, anchor: 'center', subpixelPositioning: true });
    const entry: DcMarker = { marker, el, name, mw, dragging: false, moved: false };

    marker.on('dragstart', () => {
      entry.dragging = true;
      entry.moved = false;
      el.classList.add('is-dragging');
      this.hideTooltip();
    });
    marker.on('drag', () => {
      entry.moved = true;
      const p = marker.getLngLat();
      const from: LngLat = [p.lng, p.lat];
      const dc = this.dataCenters.find((d) => d.id === id);
      const snap = this.grid ? previewConnection(this.grid, this.district?.model.sites ?? [], from, dc?.capacityMw ?? Infinity) : null;
      if (snap) this.applyDcLinks({ id, from, to: snap.to, local: snap.local });
    });
    marker.on('dragend', () => {
      entry.dragging = false;
      el.classList.remove('is-dragging');
      const p = marker.getLngLat();
      this.callbacks().onDataCenterMove?.(id, [p.lng, p.lat]);
    });
    el.addEventListener('click', (ev) => {
      ev.stopPropagation();
      if (entry.moved) {
        entry.moved = false;
        return;
      }
      this.callbacks().onSelect?.(id, 'datacenter');
    });
    return entry;
  }

  private applyMarkerClasses(): void {
    for (const [id, m] of this.markers) {
      m.el.classList.toggle('is-selected', this.selected === id);
      m.el.classList.toggle('is-highlighted', this.highlight.has(id));
    }
  }

  /* ---------- pointer ---------- */

  private hoveredSiteProps: Record<string, unknown> | null = null;

  private hitTest(point: { x: number; y: number }): { kind: 'node' | 'line' | 'site'; id: string } | null {
    if (!this.styleReady) return null;
    const box = (pad: number): [PointLike, PointLike] => [
      [point.x - pad, point.y - pad],
      [point.x + pad, point.y + pad],
    ];
    const node = this.map.queryRenderedFeatures(box(6), { layers: NODE_HIT_LAYERS })[0];
    if (node) return { kind: 'node', id: String(node.properties.id) };
    const site = this.map.queryRenderedFeatures(box(5), { layers: SITE_HIT_LAYERS })[0];
    if (site) {
      this.hoveredSiteProps = site.properties;
      return { kind: 'site', id: String(site.properties.id) };
    }
    const line = this.map.queryRenderedFeatures(box(2), { layers: LINE_HIT_LAYERS })[0];
    if (line) return { kind: 'line', id: String(line.properties.id) };
    return null;
  }

  private onClick(e: MapMouseEvent): void {
    const target = e.originalEvent.target as HTMLElement | null;
    if (target?.closest?.('.gm-dc')) return;
    const cb = this.callbacks();
    const hit = this.hitTest(e.point);
    if (hit) {
      cb.onSelect?.(hit.id, hit.kind);
      return;
    }
    cb.onSelect?.(null, null);
    cb.onMapClick?.([e.lngLat.lng, e.lngLat.lat]);
  }

  private onHover(e: MapMouseEvent): void {
    if (this.map.isMoving()) return;
    const hit = this.hitTest(e.point);
    this.map.getCanvas().style.cursor = hit ? 'pointer' : '';
    this.lastPointer = { x: e.point.x, y: e.point.y };
    if (!hit) {
      this.hideTooltip();
      return;
    }
    if (!this.hovered || this.hovered.id !== hit.id || this.hovered.kind !== hit.kind) {
      this.hovered = hit;
      this.refreshTooltip();
    }
    this.positionTooltip();
  }

  private clearHover(): void {
    this.map.getCanvas().style.cursor = '';
    this.hideTooltip();
  }

  private hideTooltip(): void {
    this.hovered = null;
    this.tooltip.classList.remove('is-visible');
  }

  private refreshTooltip(): void {
    const h = this.hovered;
    if (!h || !this.grid || !this.geom) return;
    let html = '';
    if (h.kind === 'site') {
      if (this.hoveredSiteProps) html = siteTooltip(this.hoveredSiteProps, this.district?.states?.[h.id]);
    } else if (h.kind === 'node') {
      const node = this.geom.nodeById.get(h.id);
      if (node) html = nodeTooltip(node, this.step);
    } else {
      const line = this.grid.lines.find((l) => l.id === h.id);
      if (line) html = lineTooltip(line, this.geom.nodeById.get(line.from), this.geom.nodeById.get(line.to), this.step);
    }
    if (!html) return this.hideTooltip();
    this.tooltip.innerHTML = html;
    this.tooltip.classList.add('is-visible');
  }

  private positionTooltip(): void {
    const p = this.lastPointer;
    if (!p) return;
    const { clientWidth: cw, clientHeight: ch } = this.container;
    const { offsetWidth: tw, offsetHeight: th } = this.tooltip;
    const x = p.x + 14 + tw > cw ? p.x - 14 - tw : p.x + 14;
    const y = Math.min(Math.max(8, p.y - th / 2), ch - th - 8);
    this.tooltip.style.transform = `translate(${Math.round(x)}px, ${Math.round(y)}px)`;
  }
}
