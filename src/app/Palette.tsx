import type { DataCenterProfileId } from '../types/grid';

export interface DcPreset {
  id: string;
  label: string;
  capacityMw: number;
  profile: DataCenterProfileId;
  note: string;
}

export const PRESETS: DcPreset[] = [
  { id: 'edge', label: 'Edge', capacityMw: 20, profile: 'cloud', note: '20 MW · 11kV' },
  { id: 'cloud', label: 'Cloud', capacityMw: 120, profile: 'cloud', note: '120 MW' },
  { id: 'ai', label: 'AI campus', capacityMw: 300, profile: 'ai_training', note: '300 MW' },
];

export const DRAG_TYPE = 'application/x-gridready-dc';

interface PaletteProps {
  armed: DcPreset | null;
  onArm(preset: DcPreset | null): void;
}

/**
 * Data center tiles in the map's corner. Drag one onto the map, or tap it and then tap the map (touch screens).
 */
export function Palette({ armed, onArm }: PaletteProps) {
  return (
    <div className="palette" role="toolbar" aria-label="Data centers">
      <div className="palette-title">{armed ? 'Tap the map to place' : 'Drag onto the map'}</div>
      <div className="palette-tiles">
        {PRESETS.map((p) => (
          <button
            key={p.id}
            className={`palette-tile ${armed?.id === p.id ? 'is-armed' : ''}`}
            draggable
            onDragStart={(e) => {
              e.dataTransfer.setData(DRAG_TYPE, p.id);
              e.dataTransfer.effectAllowed = 'copy';
              onArm(null);
            }}
            onClick={() => onArm(armed?.id === p.id ? null : p)}
            title={`${p.label}, ${p.capacityMw} MW. Drag onto the map, or tap then tap the map.`}
          >
            <span className="palette-icon" aria-hidden="true" />
            <span className="palette-label">{p.label}</span>
            <span className="palette-note mono">{p.note}</span>
          </button>
        ))}
      </div>
    </div>
  );
}
