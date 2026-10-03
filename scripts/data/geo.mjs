// Shared coarse CLP service-area mask, preserving build-district's Shenzhen/HK Electric exclusions.
// This is a modelling boundary, not a surveyed coastline or legal service-area boundary.
const border = [[113.85, 22.5], [114, 22.505], [114.06, 22.515], [114.09, 22.522],
  [114.11, 22.537], [114.15, 22.55], [114.2, 22.555], [114.26, 22.56], [114.5, 22.56]];
export const clpArea = [
  [113.8, 22.15], [114.08, 22.15], [114.08, 22.25], [114.1, 22.25],
  [114.1, 22.288], [114.27, 22.288], [114.27, 22.15], [114.5, 22.15],
  ...border.toReversed(), [113.8, 22.5], [113.8, 22.15],
];

export function inClpArea([x, y]) {
  let inside = false;
  for (let i = 0, j = clpArea.length - 1; i < clpArea.length; j = i++) {
    const [xi, yi] = clpArea[i], [xj, yj] = clpArea[j];
    if ((yi > y) !== (yj > y) && x < (xj - xi) * (y - yi) / (yj - yi) + xi) inside = !inside;
  }
  return inside;
}

export function km(a, b) {
  const r = Math.PI / 180;
  const dLat = (b[1] - a[1]) * r, dLon = (b[0] - a[0]) * r;
  const h = Math.sin(dLat / 2) ** 2 + Math.cos(a[1] * r) * Math.cos(b[1] * r) * Math.sin(dLon / 2) ** 2;
  return 2 * 6371 * Math.asin(Math.sqrt(Math.min(1, h)));
}

export const round = (value, digits = 5) => Number(value.toFixed(digits));
