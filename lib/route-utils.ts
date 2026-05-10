import * as turf from "@turf/turf";
import type { LightingPoint, RouteMetrics, RouteOption, RouteSafetyCategory } from "@/types/routes";

const SAFETY_WEIGHTS = {
  safety: 0.45,
  fastest: 0.2,
  roadQuality: 0.12,
  lighting: 0.1,
  roadPopulation: 0.08,
  ecoFriendly: 0.03,
  helpReady: 0.015,
  urbanPopulation: 0.005
} as const;

const clamp = (value: number, min = 0, max = 100) => Math.min(max, Math.max(min, value));

export const seededRandom = (seed: number) => {
  const x = Math.sin(seed) * 10000;
  return x - Math.floor(x);
};

export const scoreSafety = (metrics: RouteMetrics) => {
  const score =
    metrics.roadQuality * 0.27 +
    metrics.lighting * 0.32 +
    (100 - metrics.roadPopulation) * 0.22 +
    metrics.helpReady * 0.11 +
    metrics.urbanPopulation * 0.08;
  return clamp(score);
};

export const getSafetyCategory = (safetyScore: number): RouteSafetyCategory => {
  if (safetyScore >= 70) {
    return "safe";
  }
  if (safetyScore >= 45) {
    return "moderate";
  }
  return "dangerous";
};

export const getSafetyColor = (category: RouteSafetyCategory) => {
  if (category === "safe") {
    return "#22c55e";
  }
  if (category === "moderate") {
    return "#eab308";
  }
  return "#ef4444";
};

type RouteScoreInput = {
  safetyScore: number;
  fastestScore: number;
  metrics: RouteMetrics;
};

export const calculateRouteScore = ({ safetyScore, fastestScore, metrics }: RouteScoreInput) => {
  return clamp(
    safetyScore * SAFETY_WEIGHTS.safety +
      fastestScore * SAFETY_WEIGHTS.fastest +
      metrics.roadQuality * SAFETY_WEIGHTS.roadQuality +
      metrics.lighting * SAFETY_WEIGHTS.lighting +
      (100 - metrics.roadPopulation) * SAFETY_WEIGHTS.roadPopulation +
      metrics.ecoFriendly * SAFETY_WEIGHTS.ecoFriendly +
      metrics.helpReady * SAFETY_WEIGHTS.helpReady +
      metrics.urbanPopulation * SAFETY_WEIGHTS.urbanPopulation
  );
};

export const buildLightingPoints = (geometry: GeoJSON.LineString, seed: number): LightingPoint[] => {
  const line = turf.lineString(geometry.coordinates);
  const distanceKm = turf.length(line, { units: "kilometers" });
  const pointCount = Math.max(4, Math.min(10, Math.round(distanceKm * 1.5)));
  const step = distanceKm / (pointCount + 1);

  const points: LightingPoint[] = [];
  for (let i = 1; i <= pointCount; i += 1) {
    const point = turf.along(line, step * i, { units: "kilometers" });
    const [lng, lat] = point.geometry.coordinates;
    const lit = seededRandom(seed + i * 11) > 0.35;
    points.push({ lng, lat, lit });
  }
  return points;
};

export const buildSummary = (route: Pick<RouteOption, "safetyScore" | "durationMin" | "distanceKm" | "metrics">) => {
  const crowdLevel = route.metrics.roadPopulation >= 60 ? "higher traffic" : "lighter traffic";
  const lighting = route.metrics.lighting >= 60 ? "well-lit sections" : "patchy lighting";
  return `${Math.round(route.safetyScore)} safety score, ${route.durationMin.toFixed(
    1
  )} min ETA, ${route.distanceKm.toFixed(1)} km, ${crowdLevel}, ${lighting}.`;
};

export const applyLiveSafetyShift = (route: RouteOption, tick: number): RouteOption => {
  const drift = seededRandom((tick + 1) * (route.id.length + 17));
  const roadPopulationShift = (drift - 0.5) * 8;
  const lightingShift = (seededRandom((tick + 3) * (route.id.length + 29)) - 0.5) * 6;

  const metrics: RouteMetrics = {
    ...route.metrics,
    roadPopulation: clamp(route.metrics.roadPopulation + roadPopulationShift),
    lighting: clamp(route.metrics.lighting + lightingShift)
  };

  const safetyScore = scoreSafety(metrics);
  const safetyCategory = getSafetyCategory(safetyScore);
  const color = getSafetyColor(safetyCategory);

  const lightingPoints = route.lightingPoints.map((point, index) => {
    const litChance = seededRandom(tick * (index + 3) + route.id.length);
    return { ...point, lit: litChance > 0.42 ? point.lit : !point.lit };
  });

  return {
    ...route,
    metrics,
    safetyScore,
    safetyCategory,
    color,
    summary: buildSummary({
      safetyScore,
      durationMin: route.durationMin,
      distanceKm: route.distanceKm,
      metrics
    }),
    lightingPoints
  };
};
