import type { LocalSite, SiteState } from '../types/district';
import { LOCAL_CONNECTION_MAX_MW } from '../types/district';
import type { GridModel } from '../types/grid';
import { fmtMw, fmtPct, utilColor } from '../ui';

interface SiteCardProps {
  site: LocalSite;
  grid: GridModel;
  state?: SiteState;
  onClose(): void;
}

export function SiteCard({ site, grid, state, onClose }: SiteCardProps) {
  const parent = grid.nodes.find((n) => n.id === site.parentId);
  return (
    <div className="site-card">
      <div className="site-card-head">
        <div>
          <div className="site-card-kind">11kV local substation · {site.district}</div>
          <div className="site-card-name">{site.name ?? 'Unnamed local substation'}</div>
        </div>
        <button className="site-card-close" onClick={onClose} aria-label="Close">×</button>
      </div>
      <dl>
        <dt>Fed from</dt>
        <dd>{parent?.name ?? site.parentId} (132kV)</dd>
        <dt>Load now</dt>
        <dd>{state ? fmtMw(state.loadMw) : '–'}</dd>
        <dt>Capacity</dt>
        <dd>{fmtMw(site.capacityMw)} <span className="site-card-est">est.</span></dd>
        <dt>Utilization</dt>
        <dd style={{ color: state ? utilColor(state.utilization) : undefined }}>{state ? fmtPct(state.utilization) : '–'}</dd>
        <dt>Spare now</dt>
        <dd>{state ? fmtMw(state.headroomMw) : '–'}</dd>
      </dl>
      <p className="site-card-foot">
        Loads up to {LOCAL_CONNECTION_MAX_MW} MW connect here. Location from OpenStreetMap; the feeding substation and rating are estimates.
      </p>
    </div>
  );
}
