export type RouteSafetyCategory = "safe" | "moderate" | "dangerous";

export type RouteMetrics = {
  roadQuality: number;
  lighting: number;
  roadPopulation: number;
  ecoFriendly: number;
  helpReady: number;
  urbanPopulation: number;
};

export type LightingPoint = {
  lng: number;
  lat: number;
  lit: boolean;
};

export type RouteOption = {
  id: string;
  name: string;
  distanceKm: number;
  durationMin: number;
  geometry: GeoJSON.LineString;
  metrics: RouteMetrics;
  safetyScore: number;
  routeScore: number;
  safetyCategory: RouteSafetyCategory;
  color: string;
  summary: string;
  lightingPoints: LightingPoint[];
};

export type RouteResponse = {
  origin: [number, number];
  destination: [number, number];
  routes: RouteOption[];
  generatedAt: string;
};
