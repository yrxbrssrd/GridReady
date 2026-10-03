/**
 * Contract for the district (11kV) layer, src/district. Owned by the orchestrator.
 * The backbone (400/132kV) is simulated by src/engine. The district layer hangs radial 11kV networks
 * off each 132kV substation. Each parent's peakDemandMw equals the sum of its sites' peakDemandMw,
 * so the backbone engine needs no change.
 */
import type { LngLat, LoadProfileId } from './grid';

/** Largest data centre that connects at 11kV; anything bigger needs a direct 132kV connection. */
export const LOCAL_CONNECTION_MAX_MW = 30;

export interface LocalSite {
  id: string;
  /** OSM name if there is one. */
  name: string | null;
  lngLat: LngLat;
  district: string;
  /** The 132kV substation (GridNode id) that feeds this site. */
  parentId: string;
  /** Estimated firm capacity of the site. */
  capacityMw: number;
  peakDemandMw: number;
  demandProfile: LoadProfileId;
  /** 'osm': real site location (role and rating estimated). */
  source: 'osm' | 'synthetic';
}

/** Radial 11kV feeder from the parent substation to a site. */
export interface LocalFeeder {
  id: string;
  parentId: string;
  siteId: string;
  capacityMw: number;
  lengthKm: number;
}

export interface District {
  name: string;
  centroid: LngLat;
  /** 132kV substations serving this district. */
  primaryIds: string[];
}

export interface DistrictModel {
  sites: LocalSite[];
  feeders: LocalFeeder[];
  districts: District[];
}

export interface SiteState {
  loadMw: number;
  utilization: number;
  /** Spare MW at this site right now, limited by the site, its feeder and its parent. */
  headroomMw: number;
}

/** One cell of the capacity map: how much new load could connect here at the day's peak. */
export interface CapacityCell {
  /** Cell centre. */
  lngLat: LngLat;
  /** Polygon ring for drawing (closed). */
  ring: LngLat[];
  /** Best nearby site within reach. */
  siteId: string;
  availableMw: number;
  /** What limits it. */
  limitedBy: 'site' | 'feeder' | 'primary' | 'backbone';
}
