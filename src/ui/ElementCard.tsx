import type { GridModel, NodeKind, StepResult } from '../types/grid';
import { utilColor } from './colors';
import { elementName, fmtMw, fmtPct, stepToTime } from './format';
import { IconX } from './icons';

export interface ElementCardProps {
  grid: GridModel;
  id: string;
  step: StepResult | null;
  /** Highest utilization over the day. */
  peak?: number;
  onClose(): void;
  className?: string;
}

const KIND_LABEL: Record<NodeKind, string> = {
  plant: 'Power station',
  import: 'Import',
  substation: 'Substation',
};

export function ElementCard({ grid, id, step, peak, onClose, className }: ElementCardProps) {
  const node = grid.nodes.find((n) => n.id === id);
  const line = node ? undefined : grid.lines.find((l) => l.id === id);
  if (!node && !line) return null;

  const source = node?.source ?? line?.source;
  const planned = node?.planned ?? line?.planned;
  const voltage = (node ?? line)!.voltageKv;
  const capacity = (node ?? line)!.capacityMw;

  let kind: string;
  let flowLabel: string;
  let flowMw: number | null = null;
  let utilization: number | null = null;
  if (node) {
    kind = `${voltage}kV ${KIND_LABEL[node.kind].toLowerCase()}`;
    if (node.kind !== 'substation') kind = KIND_LABEL[node.kind];
    const state = step?.nodes[id];
    flowLabel = node.kind === 'substation' ? 'Load' : 'Output';
    if (state) {
      flowMw = node.kind === 'substation' ? state.loadMw : state.generationMw;
      utilization = node.kind === 'substation' ? state.utilization : capacity ? state.generationMw / capacity : 0;
    }
  } else {
    kind = `${voltage}kV line${line!.lengthKm ? ` · ${line!.lengthKm.toFixed(0)} km` : ''}`;
    flowLabel = 'Flow';
    const state = step?.lines[id];
    if (state) {
      flowMw = Math.abs(state.flowMw);
      utilization = state.utilization;
    }
  }

  const capLabel = node?.kind === 'substation' ? 'Firm capacity' : node ? 'Max output' : 'Rating';

  return (
    <div className={`gr-card ${className ?? ''}`}>
      <div className="gr-card__head">
        <div>
          <div className="gr-card__kind">{kind}</div>
          <div className="gr-card__name">{elementName(grid, id)}</div>
        </div>
        <button type="button" className="gr-icon-btn" onClick={onClose} aria-label="Close">
          <IconX />
        </button>
      </div>
      {(source === 'synthetic' || planned) && (
        <div className="gr-card__badges">
          {source === 'synthetic' && <span className="gr-badge">Synthetic estimate</span>}
          {planned && <span className="gr-badge gr-badge--planned">Planned</span>}
        </div>
      )}
      {utilization !== null && (
        <div className="gr-card__util">
          <span className="gr-card__util-value" style={{ color: utilColor(utilization) }}>{fmtPct(utilization)}</span>
          <span className="gr-card__util-label">of rating{step ? ` at ${stepToTime(step.step)}` : ''}</span>
          <div className="gr-card__util-bar">
            <div style={{ width: `${Math.min(100, utilization * 100)}%`, background: utilColor(utilization) }} />
          </div>
        </div>
      )}
      <dl className="gr-card__stats">
        <div>
          <dt>{capLabel}</dt>
          <dd>{fmtMw(capacity)}</dd>
        </div>
        {flowMw !== null && (
          <div>
            <dt>{flowLabel}</dt>
            <dd>{fmtMw(flowMw)}</dd>
          </div>
        )}
        {peak !== undefined && (
          <div>
            <dt>Day peak</dt>
            <dd style={{ color: utilColor(peak) }}>{fmtPct(peak)}</dd>
          </div>
        )}
      </dl>
    </div>
  );
}
