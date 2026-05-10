import { NextResponse } from "next/server";
import {
  buildLightingPoints,
  buildSummary,
  calculateRouteScore,
  getSafetyCategory,
  getSafetyColor,
  scoreSafety,
  seededRandom
} from "@/lib/route-utils";
import type { RouteMetrics, RouteOption, RouteResponse } from "@/types/routes";

type MapboxGeocodeResponse = {
  features: Array<{
    center: [number, number];
  }>;
};

type MapboxDirectionsResponse = {
  routes: Array<{
    distance: number;
    duration: number;
    geometry: GeoJSON.LineString;
  }>;
};

const MAPBOX_BASE_URL = "https://api.mapbox.com";

const getMapboxToken = () => process.env.MAPBOX_ACCESS_TOKEN ?? process.env.NEXT_PUBLIC_MAPBOX_TOKEN;

const geocodeAddress = async (query: string, token: string): Promise<[number, number]> => {
  const encoded = encodeURIComponent(query);
  const url = `${MAPBOX_BASE_URL}/geocoding/v5/mapbox.places/${encoded}.json?limit=1&access_token=${token}`;
  const response = await fetch(url);

  if (!response.ok) {
    throw new Error(`Failed to geocode "${query}"`);
  }

  const data = (await response.json()) as MapboxGeocodeResponse;
  const coordinates = data.features[0]?.center;
  if (!coordinates) {
    throw new Error(`No location found for "${query}"`);
  }

  return coordinates;
};

const getDirections = async (origin: [number, number], destination: [number, number], token: string) => {
  const coordinates = `${origin[0]},${origin[1]};${destination[0]},${destination[1]}`;
  const url =
    `${MAPBOX_BASE_URL}/directions/v5/mapbox/driving/${coordinates}` +
    `?alternatives=true&geometries=geojson&overview=full&steps=true&access_token=${token}`;
  const response = await fetch(url);

  if (!response.ok) {
    throw new Error("Could not fetch route alternatives");
  }

  const data = (await response.json()) as MapboxDirectionsResponse;
  if (!data.routes.length) {
    throw new Error("No routes found for the requested trip");
  }

  return data.routes;
};

const buildMetrics = (seed: number, routeIndex: number): RouteMetrics => {
  const roadPopulationBase = 35 + routeIndex * 12;
  return {
    roadQuality: Math.min(100, Math.max(0, 58 + (seededRandom(seed + 1) - 0.5) * 40)),
    lighting: Math.min(100, Math.max(0, 62 + (seededRandom(seed + 2) - 0.5) * 36)),
    roadPopulation: Math.min(100, Math.max(0, roadPopulationBase + (seededRandom(seed + 3) - 0.5) * 28)),
    ecoFriendly: Math.min(100, Math.max(0, 48 + (seededRandom(seed + 4) - 0.5) * 30)),
    helpReady: Math.min(100, Math.max(0, 50 + (seededRandom(seed + 5) - 0.5) * 26)),
    urbanPopulation: Math.min(100, Math.max(0, 44 + (seededRandom(seed + 6) - 0.5) * 32))
  };
};

export async function POST(request: Request) {
  try {
    const token = getMapboxToken();
    if (!token) {
      return NextResponse.json(
        {
          error: "MAPBOX_ACCESS_TOKEN is missing. Add it to your environment."
        },
        { status: 500 }
      );
    }

    const body = (await request.json()) as { origin?: string; destination?: string };
    const originInput = body.origin?.trim();
    const destinationInput = body.destination?.trim();

    if (!originInput || !destinationInput) {
      return NextResponse.json({ error: "Origin and destination are required." }, { status: 400 });
    }

    const [origin, destination] = await Promise.all([
      geocodeAddress(originInput, token),
      geocodeAddress(destinationInput, token)
    ]);

    const directionRoutes = await getDirections(origin, destination, token);
    const minDuration = Math.min(...directionRoutes.map((route) => route.duration));

    const routes: RouteOption[] = directionRoutes.map((route, index) => {
      const id = `route-${index + 1}`;
      const distanceKm = route.distance / 1000;
      const durationMin = route.duration / 60;
      const fastestScore = Math.min(100, (minDuration / route.duration) * 100);
      const seed = (route.distance + route.duration) / 100 + index * 17;
      const metrics = buildMetrics(seed, index);
      const safetyScore = scoreSafety(metrics);
      const routeScore = calculateRouteScore({ safetyScore, fastestScore, metrics });
      const safetyCategory = getSafetyCategory(safetyScore);
      const color = getSafetyColor(safetyCategory);
      const lightingPoints = buildLightingPoints(route.geometry, seed);

      const builtRoute: RouteOption = {
        id,
        name: `Route ${String.fromCharCode(65 + index)}`,
        distanceKm,
        durationMin,
        geometry: route.geometry,
        metrics,
        safetyScore,
        routeScore,
        safetyCategory,
        color,
        summary: "",
        lightingPoints
      };

      return {
        ...builtRoute,
        summary: buildSummary(builtRoute)
      };
    });

    routes.sort((a, b) => b.routeScore - a.routeScore);
    const response: RouteResponse = {
      origin,
      destination,
      routes,
      generatedAt: new Date().toISOString()
    };

    return NextResponse.json(response);
  } catch (error) {
    const message = error instanceof Error ? error.message : "Unexpected route generation error.";
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
