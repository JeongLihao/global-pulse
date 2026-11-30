export type CategoryType = "trends" | "finance" | "tech";
export type CategoryFilter = "all" | CategoryType;
export type EffectMode = "ultra" | "standard";
/** live：本次抓取成功；stale：本次失败，沿用上次真实数据；sample：内置示例 */
export type Freshness = "live" | "stale" | "sample";

export interface HotspotItem {
  title: string;
  summary: string;
  url: string;
  source: string;
  heat: number;
  published_at: string;
}

export interface HotspotPoint {
  id: string;
  category: CategoryType;
  region: string;
  country_code: string;
  lat: number;
  lng: number;
  heat: number;
  change_pct?: number | null;
  headline: string;
  summary: string;
  items: HotspotItem[];
  freshness?: Freshness;
  as_of?: string;
}

export interface SatelliteRelatedRegion {
  region: string;
  lat: number;
  lng: number;
  role: string;
}

export interface SatelliteNode {
  id: string;
  category: CategoryType;
  tag: string;
  title: string;
  summary: string;
  url: string;
  source: string;
  heat: number;
  orbit_index: number;
  phase: number;
  primary_lat: number;
  primary_lng: number;
  primary_region: string;
  related_regions: SatelliteRelatedRegion[];
  freshness?: Freshness;
  as_of?: string;
}

export interface ArcLink {
  id: string;
  source_id: string;
  from_lat: number;
  from_lng: number;
  to_lat: number;
  to_lng: number;
  category: CategoryType;
  label: string;
}

export interface MarketTicker {
  symbol: string;
  name: string;
  price: string;
  change_pct: number;
  region_id: string;
  lat: number;
  lng: number;
  freshness?: Freshness;
  as_of?: string;
}

export interface DashboardResponse {
  updated_at: string;
  ai_enabled: boolean;
  hotspots: HotspotPoint[];
  satellites: SatelliteNode[];
  arcs: ArcLink[];
  tickers: MarketTicker[];
}

export type SelectionState =
  | { kind: "hotspot"; data: HotspotPoint }
  | { kind: "satellite"; data: SatelliteNode }
  | null;

export type WeatherCondition = "clear" | "cloudy" | "fog" | "rain" | "snow" | "storm";
export type TimeOfDayPhase = "dawn" | "day" | "dusk" | "night";

export interface CityWeather {
  temperature_c: number;
  weather_code: number;
  condition: WeatherCondition;
  condition_label: string;
  wind_kmh: number;
  timezone: string;
  utc_offset_seconds: number;
  is_live: boolean;
}

