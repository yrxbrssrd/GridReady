import type { Violation } from '../types/grid';

/** Utilization colour scale shared with the map. Stops are [utilization ratio, hex]. */
export const UTIL_STOPS: ReadonlyArray<readonly [number, string]> = [
  [0, '#8f99a3'],
  [0.6, '#b4bcc4'],
  [0.8, '#e3a33a'],
  [1.0, '#f85149'],
  [1.2, '#b62324'],
];

export const SEVERITY_COLORS: Record<Violation['severity'], string> = {
  warning: '#d29922',
  overload: '#f85149',
};

/** Distinct series colours for chart lines. Kept clear of the green/amber/red utilization scale. */
export const SERIES_COLORS = ['#4c9eff', '#b48cff', '#2dd4bf', '#f472b6', '#d6dbe1'] as const;

function hexToRgb(hex: string): [number, number, number] {
  const n = parseInt(hex.slice(1), 16);
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
}

function rgbToHex([r, g, b]: [number, number, number]): string {
  return '#' + [r, g, b].map((c) => Math.round(c).toString(16).padStart(2, '0')).join('');
}

/** Colour for a utilization ratio, linearly interpolated between UTIL_STOPS and clamped at both ends. */
export function utilColor(u: number): string {
  if (!Number.isFinite(u) || u <= UTIL_STOPS[0][0]) return UTIL_STOPS[0][1];
  for (let i = 1; i < UTIL_STOPS.length; i++) {
    const [u1, c1] = UTIL_STOPS[i];
    if (u <= u1) {
      const [u0, c0] = UTIL_STOPS[i - 1];
      const t = (u - u0) / (u1 - u0);
      const a = hexToRgb(c0);
      const b = hexToRgb(c1);
      return rgbToHex([a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t]);
    }
  }
  return UTIL_STOPS[UTIL_STOPS.length - 1][1];
}
