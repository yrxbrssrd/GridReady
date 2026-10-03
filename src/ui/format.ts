import { STEPS_PER_DAY, STEP_MINUTES, type GridModel } from '../types/grid';

const pad2 = (n: number) => String(n).padStart(2, '0');

/** Start time of a step, e.g. 37 -> "18:30". Step 48 gives "24:00", the end of the day. */
export function stepToTime(step: number): string {
  const s = Math.max(0, Math.min(STEPS_PER_DAY, Math.round(step)));
  const minutes = s * STEP_MINUTES;
  return `${pad2(Math.floor(minutes / 60))}:${pad2(minutes % 60)}`;
}

/** Time window for an inclusive step range, e.g. (36, 42) -> "18:00–21:30". */
export function fmtWindow(startStep: number, endStep: number): string {
  return `${stepToTime(startStep)}–${stepToTime(endStep + 1)}`;
}

function grouped(n: number, digits = 0): string {
  return n.toLocaleString('en-US', { minimumFractionDigits: digits, maximumFractionDigits: digits });
}

/** "300 MW", "1,240 MW", "4.5 MW". Pass unit=false for the bare number. */
export function fmtMw(mw: number, unit = true): string {
  if (!Number.isFinite(mw)) return '–';
  const abs = Math.abs(mw);
  const text = abs > 0 && abs < 10 ? grouped(mw, 1) : grouped(Math.round(mw));
  return unit ? `${text} MW` : text;
}

/** Utilization ratio to percent: 1.124 -> "112%". */
export function fmtPct(ratio: number): string {
  if (!Number.isFinite(ratio)) return '–';
  return `${Math.round(ratio * 100)}%`;
}

/** HK$ millions: 350 -> "HK$350M", 1240 -> "HK$1.2bn", 2000 -> "HK$2bn", 4.5 -> "HK$4.5M". */
export function fmtHkdM(millions: number): string {
  if (!Number.isFinite(millions)) return '–';
  if (Math.abs(millions) >= 1000) {
    const bn = Math.round(millions / 100) / 10;
    return `HK$${Number.isInteger(bn) ? bn : bn.toFixed(1)}bn`;
  }
  if (Math.abs(millions) < 10 && !Number.isInteger(millions)) return `HK$${millions.toFixed(1)}M`;
  return `HK$${Math.round(millions)}M`;
}

/** Lead time: 1 -> "1 month", 18 -> "18 months". */
export function fmtMonths(months: number): string {
  const m = Math.round(months);
  return m === 1 ? '1 month' : `${m} months`;
}

/** Display name for a node or line id. Lines read "{from} – {to}". Unknown ids fall back to the id. */
export function elementName(grid: GridModel, id: string): string {
  const node = grid.nodes.find((n) => n.id === id);
  if (node) return node.name;
  const line = grid.lines.find((l) => l.id === id);
  if (line) {
    const name = (nodeId: string) => grid.nodes.find((n) => n.id === nodeId)?.name ?? nodeId;
    return `${name(line.from)} – ${name(line.to)}`;
  }
  return id;
}
