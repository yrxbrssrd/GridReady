import type { GridModel, GridNode, LngLat } from '../types/grid';

const EARTH_RADIUS_KM = 6371.0088;

export function haversineKm(a: LngLat, b: LngLat): number {
  const toRad = Math.PI / 180;
  const dLat = (b[1] - a[1]) * toRad;
  const dLng = (b[0] - a[0]) * toRad;
  const h =
    Math.sin(dLat / 2) ** 2 + Math.cos(a[1] * toRad) * Math.cos(b[1] * toRad) * Math.sin(dLng / 2) ** 2;
  return 2 * EARTH_RADIUS_KM * Math.asin(Math.min(1, Math.sqrt(h)));
}

/** Nearest node with kind 'substation' (plants and imports are ignored). */
export function nearestSubstation(
  grid: GridModel,
  lngLat: LngLat,
): { node: GridNode; distanceKm: number } | null {
  let best: { node: GridNode; distanceKm: number } | null = null;
  for (const node of grid.nodes) {
    if (node.kind !== 'substation') continue;
    const distanceKm = haversineKm(lngLat, node.lngLat);
    if (!best || distanceKm < best.distanceKm) best = { node, distanceKm };
  }
  return best;
}

/** Drawn when there is no step data (StepResult is null). `--muted` in memory/design.md. */
export const NEUTRAL_COLOR = '#8a929b';

/**
 * Utilization colour scale (map and UI share it): green while healthy, amber near the limit, red over it.
 * (Grey for healthy was tried and dropped: it blended into the basemaps.) Linear in RGB between stops,
 * the same as MapLibre's `interpolate`. Amber at 0.8 (WARNING_UTILIZATION), red at 1.0 (OVERLOAD_UTILIZATION).
 */
export const UTILIZATION_COLOR_STOPS: ReadonlyArray<readonly [number, string]> = [
  [0, '#3fb950'],
  [0.6, '#9bc53d'],
  [0.8, '#e3a33a'],
  [1.0, '#f85149'],
  [1.2, '#b62324'],
];

function hexToRgb(hex: string): [number, number, number] {
  const n = parseInt(hex.slice(1), 16);
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
}

function rgbToHex([r, g, b]: [number, number, number]): string {
  return '#' + [r, g, b].map((c) => Math.round(c).toString(16).padStart(2, '0')).join('');
}

export function utilizationColor(u: number): string {
  const stops = UTILIZATION_COLOR_STOPS;
  if (!Number.isFinite(u)) return NEUTRAL_COLOR;
  if (u <= stops[0][0]) return stops[0][1];
  for (let i = 1; i < stops.length; i++) {
    const [u1, c1] = stops[i];
    if (u <= u1) {
      const [u0, c0] = stops[i - 1];
      const t = (u - u0) / (u1 - u0);
      const a = hexToRgb(c0);
      const b = hexToRgb(c1);
      return rgbToHex([a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t]);
    }
  }
  return stops[stops.length - 1][1];
}
