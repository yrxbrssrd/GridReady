import { LngLatBounds, Map as MlMap, Marker, type GeoJSONSource, type MapMouseEvent, type PointLike, type StyleSpecification } from 'maplibre-gl';
import './maplibreWorker';
import type { CameraTarget } from '../types/demo';
import type { DataCenter, GridModel, LngLat, StepResult } from '../types/grid';
import { FALLBACK_STYLE, addDistricts, firstLabelLayerId, styleFor, tuneBasemap, type Basemap } from './basemap';
import { addDistrictLayers, buildDistrictData, setDistrictData, SITE_HIT_LAYERS, siteTooltip, type DistrictOverlay } from './district';
import { nearestSubstation } from './geo';
import {
  INITIAL_BOUNDS,
  LINE_HIT_LAYERS,
  NODE_HIT_LAYERS,
  PULSE_LAYERS,
  SRC_DC_LINKS,
  SRC_LINES,
  SRC_NODES,
  addGridToStyle,
  buildDcLinks,
  buildGridGeometry,
  type GridGeometry,
} from './layers';
import { lineTooltip, nodeTooltip } from './tooltip';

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
}

export interface ControllerCallbacks {
  onMapClick?: (lngLat: LngLat) => void;
  onSelect?: (id: string | null, kind: SelectKind) => void;
  onDataCenterMove?: (id: string, lngLat: LngLat) => void;
  onReady?: (api: GridMapApi) => void;
}

const STYLE_TIMEOUT_MS = 4000;
const PULSE_PERIOD_MS = 1400;
/** Colour tween time constant when the step changes. */
const TWEEN_MS = 90;
const NEUTRAL = -1;

interface DcMarker {
  marker: Marker;
  el: HTMLDivElement;
  label: HTMLDivElement;
  dragging: boolean;
  moved: boolean;
}

/**
 * Owns one MapLibre map. Imperative so that the per-step hot path never touches React.
 * Sources and layers are created once per style load; steps only change feature-state.
 */
export class GridMapController {
  readonly api: GridMapApi;
  private map: MlMap;
  private styleReady = false;
  private usingFallback = false;
  private styleToken = 0;
  private destroyed = false;
  private readyFired = false;
  private styleTimer: ReturnType<typeof setTimeout> | undefined;
  private raf = 0;
  private lastPulse = 0;
  private lastFrame = 0;
  private resizeObserver: ResizeObserver;

  private grid: GridModel | null = null;
  private geom: GridGeometry | null = null;
  private step: StepResult | null = null;
  private dataCenters: DataCenter[] = [];
  private highlight = new Set<string>();
  private selected: string | null = null;
  private district: DistrictOverlay | null = null;

  /* Feature-state caches, indexed by numeric feature id. */
  private nodeTarget = new Float32Array(0);
  private nodeCur = new Float32Array(0);
  private lineTarget = new Float32Array(0);
  private lineCur = new Float32Array(0);
  private tweening = false;
  private appliedFlags = new Map<string, { hl: boolean; sel: boolean }>();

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
      bounds: INITIAL_BOUNDS,
      fitBoundsOptions: { padding: 24 },
      pitch: 28,
      maxPitch: 65,
      attributionControl: { compact: true },
      fadeDuration: 150,
    });
    this.api = {
      flyTo: (t, ms) => this.flyTo(t, ms),
      fitGrid: () => this.fitGrid(),
      getZoom: () => this.map.getZoom(),
      onZoom: (cb) => {
        const handler = () => cb(this.map.getZoom());
        this.map.on('zoomend', handler);
        return () => this.map.off('zoomend', handler);
      },
    };

    this.loadBasemap();
    this.map.on('error', (e) => {
      if (!this.styleReady) this.useFallback(e.error?.message ?? 'error');
    });
    this.map.on('style.load', () => this.onStyleLoad());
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
    clearTimeout(this.styleTimer);
    this.resizeObserver.disconnect();
    for (const m of this.markers.values()) m.marker.remove();
    this.markers.clear();
    this.map.remove();
  }

  /* ---------- inputs ---------- */

  setGrid(grid: GridModel): void {
    if (grid === this.grid) return;
    this.grid = grid;
    this.geom = buildGridGeometry(grid);
    this.resetStateCaches();
    if (!this.styleReady) return;
    (this.map.getSource(SRC_LINES) as GeoJSONSource).setData(this.geom.lines);
    (this.map.getSource(SRC_NODES) as GeoJSONSource).setData(this.geom.nodes);
    this.map.removeFeatureState({ source: SRC_LINES });
    this.map.removeFeatureState({ source: SRC_NODES });
    this.applyAll(true);
  }

  setStep(step: StepResult | null): void {
    this.step = step;
    if (this.styleReady) this.applyStep(false);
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
  }

  setSelected(id: string | null | undefined): void {
    this.selected = id ?? null;
    if (this.styleReady) this.applyFlags();
    this.applyMarkerClasses();
  }

  /** District (11kV) overlay: local sites, feeders and the capacity map. null hides it. */
  setDistrict(overlay: DistrictOverlay | null): void {
    this.district = overlay;
    this.applyDistrict();
  }

  private applyDistrict(): void {
    if (!this.styleReady || !this.grid) return;
    const empty = { model: { sites: [], feeders: [], districts: [] }, states: null, cells: [], requestMw: 0 };
    setDistrictData(this.map, buildDistrictData(this.grid, this.district ?? empty));
    if (this.hovered?.kind === 'site') this.refreshTooltip();
  }

  /** Switches the basemap. Grid sources and layers are re-added on the next style.load. */
  setBasemap(basemap: Basemap): void {
    if (basemap === this.basemap && !this.usingFallback) return;
    this.basemap = basemap;
    this.hideTooltip();
    this.loadBasemap();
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
      // moveend may not fire if the camera is already there.
      const safety = setTimeout(finish, Math.max(0, durationMs) + 600);
      this.map.once('moveend', finish);
      const camera = { center: target.center, zoom: target.zoom, pitch: target.pitch, bearing: target.bearing };
      if (durationMs <= 0) this.map.jumpTo(camera);
      else this.map.flyTo({ ...camera, duration: durationMs, essential: true });
    });
  }

  private fitGrid(): void {
    const nodes = this.grid?.nodes ?? [];
    if (nodes.length === 0) return;
    const bounds = new LngLatBounds();
    for (const n of nodes) bounds.extend(n.lngLat);
    this.map.fitBounds(bounds, { padding: 60, duration: 1200, pitch: this.map.getPitch(), essential: true });
  }

  /* ---------- style ---------- */

  /**
   * Fetches the style JSON ourselves so a slow network can't leave the map blank: after
   * STYLE_TIMEOUT_MS the offline outline shows, and the real style still replaces it if it arrives later.
   */
  private loadBasemap(): void {
    const token = ++this.styleToken;
    this.styleReady = false;
    this.usingFallback = false;
    clearTimeout(this.styleTimer);
    const style = styleFor(this.basemap);
    if (typeof style !== 'string') {
      this.map.setStyle(style, { diff: false });
      return;
    }
    this.styleTimer = setTimeout(() => this.useFallback('timed out'), STYLE_TIMEOUT_MS);
    fetch(style)
      .then((r) => {
        if (!r.ok) throw new Error(`HTTP ${r.status}`);
        return r.json() as Promise<StyleSpecification>;
      })
      .then((json) => {
        if (token !== this.styleToken || this.destroyed) return;
        clearTimeout(this.styleTimer);
        this.styleReady = false;
        this.usingFallback = false;
        this.map.setStyle(json, { diff: false });
      })
      .catch((err: Error) => {
        if (token === this.styleToken && !this.destroyed) this.useFallback(err.message);
      });
  }

  private useFallback(reason: string): void {
    if (this.styleReady || this.usingFallback) return;
    console.warn(`GridMap: basemap '${this.basemap}' unavailable (${reason}), using the offline HK outline`);
    this.usingFallback = true;
    this.map.setStyle(FALLBACK_STYLE, { diff: false });
  }

  private onStyleLoad(): void {
    if (!this.geom || this.map.getSource(SRC_LINES)) return;
    clearTimeout(this.styleTimer);
    this.styleReady = true;
    const fallback = this.map.getStyle().name === FALLBACK_STYLE.name;
    const labelsBefore = fallback ? undefined : firstLabelLayerId(this.map);
    if (!fallback) tuneBasemap(this.map, this.basemap);
    addDistricts(this.map, fallback ? 'fallback' : this.basemap, labelsBefore);
    addDistrictLayers(this.map, labelsBefore);
    addGridToStyle(this.map, this.geom, {
      labels: !fallback,
      lightBasemap: !fallback && this.basemap === 'streets',
      beforeId: labelsBefore,
    });
    this.resetStateCaches();
    this.applyAll(true);
    this.applyDistrict();
    if (!this.readyFired) {
      this.readyFired = true;
      this.callbacks().onReady?.(this.api);
    }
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
  }

  /** Moves current utilization toward the target and pushes changed values to feature-state. */
  private tween(dtMs: number): void {
    const k = Number.isFinite(dtMs) ? 1 - Math.exp(-dtMs / TWEEN_MS) : 1;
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
    const want = (id: string) => ({ hl: this.highlight.has(id), sel: this.selected === id });
    const push = (source: string, ids: Map<string, number>) => {
      for (const [id, i] of ids) {
        const key = `${source}:${i}`;
        const next = want(id);
        const prev = this.appliedFlags.get(key) ?? { hl: false, sel: false };
        if (prev.hl === next.hl && prev.sel === next.sel) continue;
        this.appliedFlags.set(key, next);
        this.map.setFeatureState({ source, id: i }, next);
      }
    };
    push(SRC_NODES, geom.nodeIds);
    push(SRC_LINES, geom.lineIds);
  }

  private pulseActive(): boolean {
    if (this.highlight.size > 0) return true;
    for (const u of this.lineTarget) if (u > 1) return true;
    for (const u of this.nodeTarget) if (u > 1) return true;
    return false;
  }

  private frame = (now: number): void => {
    this.raf = requestAnimationFrame(this.frame);
    if (!this.styleReady) return;
    const dt = this.lastFrame ? Math.min(100, now - this.lastFrame) : 16;
    this.lastFrame = now;
    if (this.tweening) this.tween(dt);
    if (now - this.lastPulse >= 33 && this.pulseActive()) {
      this.lastPulse = now;
      const p = 0.5 + 0.5 * Math.sin((now / PULSE_PERIOD_MS) * Math.PI * 2);
      for (const id of PULSE_LAYERS.line) this.map.setPaintProperty(id, 'line-opacity', 0.25 + 0.7 * p);
      for (const id of PULSE_LAYERS.node) this.map.setPaintProperty(id, 'circle-opacity', 0.2 + 0.7 * p);
    }
  };

  /* ---------- data centres ---------- */

  private applyDcLinks(override?: { id: string; from: LngLat; toNodeId: string }): void {
    if (!this.styleReady || !this.geom) return;
    const src = this.map.getSource(SRC_DC_LINKS) as GeoJSONSource | undefined;
    src?.setData(buildDcLinks(this.dataCenters, this.geom.nodeById, override));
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
      m.label.textContent = `${dc.name} · ${Math.round(dc.capacityMw).toLocaleString('en-US')} MW`;
    }
    for (const [id, m] of this.markers) {
      if (seen.has(id)) continue;
      m.marker.remove();
      this.markers.delete(id);
    }
    this.applyMarkerClasses();
  }

  private createMarker(id: string): DcMarker {
    const el = document.createElement('div');
    el.className = 'gm-dc';
    el.innerHTML =
      '<div class="gm-dc-pulse"></div><div class="gm-dc-pulse is-late"></div><div class="gm-dc-icon"></div>';
    const label = document.createElement('div');
    label.className = 'gm-dc-label';
    el.appendChild(label);

    const marker = new Marker({ element: el, draggable: true, anchor: 'center' });
    const entry: DcMarker = { marker, el, label, dragging: false, moved: false };

    marker.on('dragstart', () => {
      entry.dragging = true;
      entry.moved = false;
      this.hideTooltip();
    });
    marker.on('drag', () => {
      entry.moved = true;
      const p = marker.getLngLat();
      const from: LngLat = [p.lng, p.lat];
      const snap = this.grid ? nearestSubstation(this.grid, from) : null;
      if (snap) this.applyDcLinks({ id, from, toNodeId: snap.node.id });
    });
    marker.on('dragend', () => {
      entry.dragging = false;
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
      if (this.hoveredSiteProps) html = siteTooltip(this.hoveredSiteProps);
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
    const x = p.x + 16 + tw > cw ? p.x - 16 - tw : p.x + 16;
    const y = Math.min(Math.max(8, p.y - th / 2), ch - th - 8);
    this.tooltip.style.transform = `translate(${Math.round(x)}px, ${Math.round(y)}px)`;
  }
}
