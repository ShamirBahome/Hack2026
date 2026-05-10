"use client";

import { FormEvent, useEffect, useMemo, useRef, useState } from "react";
import mapboxgl from "mapbox-gl";
import * as turf from "@turf/turf";
import "mapbox-gl/dist/mapbox-gl.css";
import { applyLiveSafetyShift } from "@/lib/route-utils";
import type { RouteOption, RouteResponse, RouteSafetyCategory } from "@/types/routes";

const mapboxToken = process.env.NEXT_PUBLIC_MAPBOX_TOKEN;
const LIVE_UPDATE_MS = 12000;

const categoryLabel: Record<RouteSafetyCategory, string> = {
  safe: "Safe",
  moderate: "Moderate",
  dangerous: "Dangerous"
};

const formatTimestamp = (timestamp: string) =>
  new Date(timestamp).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit", second: "2-digit" });

export function SafeRouteApp() {
  const mapContainerRef = useRef<HTMLDivElement | null>(null);
  const mapRef = useRef<mapboxgl.Map | null>(null);
  const originMarkerRef = useRef<mapboxgl.Marker | null>(null);
  const destinationMarkerRef = useRef<mapboxgl.Marker | null>(null);
  const tickRef = useRef(0);

  const [origin, setOrigin] = useState("Union Square, New York");
  const [destination, setDestination] = useState("Times Square, New York");
  const [routes, setRoutes] = useState<RouteOption[]>([]);
  const [selectedRouteId, setSelectedRouteId] = useState<string | null>(null);
  const [originPoint, setOriginPoint] = useState<[number, number] | null>(null);
  const [destinationPoint, setDestinationPoint] = useState<[number, number] | null>(null);
  const [lastUpdated, setLastUpdated] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const displayedRoutes = useMemo(() => {
    if (!selectedRouteId) {
      return routes;
    }
    return routes.filter((route) => route.id === selectedRouteId);
  }, [routes, selectedRouteId]);

  useEffect(() => {
    if (!mapContainerRef.current || mapRef.current || !mapboxToken) {
      return;
    }

    mapboxgl.accessToken = mapboxToken;
    const map = new mapboxgl.Map({
      container: mapContainerRef.current,
      style: "mapbox://styles/mapbox/navigation-night-v1",
      center: [-73.98513, 40.7589],
      zoom: 11
    });

    map.addControl(new mapboxgl.NavigationControl(), "top-right");
    map.on("load", () => {
      map.addSource("routes-source", {
        type: "geojson",
        data: {
          type: "FeatureCollection",
          features: []
        }
      });
      map.addLayer({
        id: "routes-layer",
        type: "line",
        source: "routes-source",
        paint: {
          "line-color": ["get", "color"],
          "line-width": ["get", "width"],
          "line-opacity": ["get", "opacity"]
        }
      });
      map.addSource("lighting-source", {
        type: "geojson",
        data: {
          type: "FeatureCollection",
          features: []
        }
      });
      map.addLayer({
        id: "lighting-layer",
        type: "circle",
        source: "lighting-source",
        paint: {
          "circle-radius": 5,
          "circle-color": ["case", ["boolean", ["get", "lit"], false], "#fde047", "#1f2937"],
          "circle-stroke-width": 1,
          "circle-stroke-color": "#111827",
          "circle-opacity": 0.92
        }
      });
    });

    mapRef.current = map;
    return () => {
      map.remove();
      mapRef.current = null;
    };
  }, []);

  useEffect(() => {
    if (!mapRef.current || !originPoint || !destinationPoint) {
      return;
    }

    originMarkerRef.current?.remove();
    destinationMarkerRef.current?.remove();

    originMarkerRef.current = new mapboxgl.Marker({ color: "#22c55e" }).setLngLat(originPoint).addTo(mapRef.current);
    destinationMarkerRef.current = new mapboxgl.Marker({ color: "#ef4444" })
      .setLngLat(destinationPoint)
      .addTo(mapRef.current);
  }, [originPoint, destinationPoint]);

  useEffect(() => {
    if (!routes.length) {
      return;
    }

    const timer = window.setInterval(() => {
      tickRef.current += 1;
      setRoutes((current) => current.map((route) => applyLiveSafetyShift(route, tickRef.current)));
      setLastUpdated(new Date().toISOString());
    }, LIVE_UPDATE_MS);

    return () => window.clearInterval(timer);
  }, [routes.length]);

  useEffect(() => {
    const map = mapRef.current;
    if (!map || !map.getSource("routes-source") || !map.getSource("lighting-source")) {
      return;
    }

    const features: GeoJSON.Feature<GeoJSON.LineString>[] = displayedRoutes.map((route) => ({
      type: "Feature",
      properties: {
        id: route.id,
        color: route.color,
        width: selectedRouteId ? 7 : 5,
        opacity: 0.9
      },
      geometry: route.geometry
    }));

    const lightingFeatures: GeoJSON.Feature<GeoJSON.Point>[] = displayedRoutes.flatMap((route) =>
      route.lightingPoints.map((point, index) => ({
        type: "Feature",
        properties: { lit: point.lit, id: `${route.id}-${index}` },
        geometry: { type: "Point", coordinates: [point.lng, point.lat] }
      }))
    );

    const routeSource = map.getSource("routes-source") as mapboxgl.GeoJSONSource;
    routeSource.setData({ type: "FeatureCollection", features });
    const lightingSource = map.getSource("lighting-source") as mapboxgl.GeoJSONSource;
    lightingSource.setData({ type: "FeatureCollection", features: lightingFeatures });

    if (features.length) {
      const combined = turf.featureCollection(features);
      const [minLng, minLat, maxLng, maxLat] = turf.bbox(combined);
      map.fitBounds(
        [
          [minLng, minLat],
          [maxLng, maxLat]
        ],
        { padding: 60, duration: 800 }
      );
    }
  }, [displayedRoutes, selectedRouteId]);

  const fetchRoutes = async (event: FormEvent) => {
    event.preventDefault();
    setLoading(true);
    setError(null);
    setSelectedRouteId(null);

    try {
      const response = await fetch("/api/routes", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ origin, destination })
      });
      const data = (await response.json()) as RouteResponse | { error: string };

      if (!response.ok) {
        throw new Error("error" in data ? data.error : "Could not generate routes.");
      }

      const routeResponse = data as RouteResponse;
      setRoutes(routeResponse.routes);
      setOriginPoint(routeResponse.origin);
      setDestinationPoint(routeResponse.destination);
      setLastUpdated(routeResponse.generatedAt);
      tickRef.current = 0;
    } catch (caughtError) {
      const message = caughtError instanceof Error ? caughtError.message : "Route request failed.";
      setRoutes([]);
      setError(message);
    } finally {
      setLoading(false);
    }
  };

  return (
    <main className="layout">
      <section className="panel">
        <header className="panel-header">
          <h1>SafeRoute</h1>
          <p>Safety-first navigation with real-time route risk updates.</p>
        </header>

        {!mapboxToken && (
          <p className="error">
            NEXT_PUBLIC_MAPBOX_TOKEN is missing. Add your token in <code>.env.local</code>.
          </p>
        )}

        <form className="route-form" onSubmit={fetchRoutes}>
          <label>
            Point A (Start)
            <input value={origin} onChange={(event) => setOrigin(event.target.value)} placeholder="Starting point" />
          </label>
          <label>
            Point B (Destination)
            <input
              value={destination}
              onChange={(event) => setDestination(event.target.value)}
              placeholder="Destination"
            />
          </label>
          <button disabled={loading || !mapboxToken} type="submit">
            {loading ? "Analyzing safer routes..." : "Find Safe Routes"}
          </button>
        </form>

        <section className="priority-box">
          <h2>Routing Priorities</h2>
          <ol>
            <li>Safety</li>
            <li>Fastest Route</li>
            <li>Road Quality</li>
            <li>Lighting</li>
            <li>Road Population</li>
            <li>Eco-Friendly</li>
            <li>Help Ready</li>
            <li>Urban Population Areas</li>
          </ol>
        </section>

        {error && <p className="error">{error}</p>}

        {!!routes.length && (
          <section className="results">
            <div className="results-header">
              <h2>Possible Routes</h2>
              <span>Last update: {lastUpdated ? formatTimestamp(lastUpdated) : "Now"}</span>
            </div>

            <div className="results-actions">
              {selectedRouteId ? (
                <button className="secondary" onClick={() => setSelectedRouteId(null)} type="button">
                  Show all routes again
                </button>
              ) : (
                <p>Select a route to focus the map.</p>
              )}
            </div>

            <div className="route-cards">
              {routes.map((route) => {
                const selected = route.id === selectedRouteId;
                return (
                  <article className={`route-card ${selected ? "selected" : ""}`} key={route.id}>
                    <div className="route-title-row">
                      <h3>{route.name}</h3>
                      <span className="safety-pill" style={{ backgroundColor: route.color }}>
                        {categoryLabel[route.safetyCategory]}
                      </span>
                    </div>

                    <p>{route.summary}</p>

                    <ul>
                      <li>Safety score: {route.safetyScore.toFixed(1)}</li>
                      <li>Road quality: {route.metrics.roadQuality.toFixed(1)}</li>
                      <li>Lighting: {route.metrics.lighting.toFixed(1)}</li>
                      <li>Traffic/crowd: {route.metrics.roadPopulation.toFixed(1)}</li>
                    </ul>

                    <button onClick={() => setSelectedRouteId(route.id)} type="button">
                      {selected ? "Selected route" : "Use this route"}
                    </button>
                  </article>
                );
              })}
            </div>
          </section>
        )}
      </section>

      <section className="map-shell">
        <div className="map" ref={mapContainerRef} />
      </section>
    </main>
  );
}
