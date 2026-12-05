"use client";

import { useEffect, useMemo } from "react";
import { CircleMarker, MapContainer, Polyline, Popup, TileLayer, Tooltip, useMap } from "react-leaflet";
import type { LatLngTuple } from "leaflet";

export type CollectionBinPin = {
  id: string;
  label: string;
  category: string;
  latitude: number;
  longitude: number;
  fill_pct: number;
  capacity_liters: number;
  simulated?: boolean;
  source?: string;
  priority?: { level?: string; score?: number };
};

export type CollectionRoutePoint = {
  id: string;
  label: string;
  kind: string;
  latitude: number;
  longitude: number;
};

type Props = {
  bins: CollectionBinPin[];
  routeGeometry?: number[][];
  routePoints?: CollectionRoutePoint[];
  tileUrl: string;
  tileAttribution: string;
  loadTiles: boolean;
  onLoadTiles: () => void;
};

function MapBounds({ points }: { points: LatLngTuple[] }) {
  const map = useMap();
  const key = points.map((point) => point.join(",")).join("|");
  useEffect(() => {
    if (points.length > 1) map.fitBounds(points, { padding: [30, 30], maxZoom: 15 });
    else if (points.length === 1) map.setView(points[0], 14);
  }, [key, map]);
  return null;
}

function priorityColor(level?: string) {
  switch (level?.toLowerCase()) {
    case "critical": return "#f47768";
    case "high": return "#f0ad63";
    case "medium": return "#e8cd71";
    default: return "#4ed6a0";
  }
}

export default function CollectionMap({ bins, routeGeometry = [], routePoints = [], tileUrl, tileAttribution, loadTiles, onLoadTiles }: Props) {
  const positions = useMemo<LatLngTuple[]>(() => {
    const binPositions = bins.map((bin) => [bin.latitude, bin.longitude] as LatLngTuple);
    const pathPositions = routeGeometry.map(([longitude, latitude]) => [latitude, longitude] as LatLngTuple);
    return [...binPositions, ...pathPositions];
  }, [bins, routeGeometry]);
  const routeLatLngs = useMemo<LatLngTuple[]>(() => routeGeometry.map(([longitude, latitude]) => [latitude, longitude] as LatLngTuple), [routeGeometry]);
  const orderedRoute = useMemo(() => new Map(routePoints.map((point, index) => [point.id, index + 1])), [routePoints]);
  const start: LatLngTuple = bins[0] ? [bins[0].latitude, bins[0].longitude] : [52.517037, 13.38886];

  return (
    <div className="collection-map-frame" role="region" aria-label="Collection bins map">
      <MapContainer center={start} zoom={13} scrollWheelZoom className="collection-map">
        {loadTiles && <TileLayer url={tileUrl} attribution={tileAttribution} />}
        <MapBounds points={positions} />
        {routeLatLngs.length > 1 && <Polyline positions={routeLatLngs} pathOptions={{ color: "#45d39a", weight: 5, opacity: 0.9 }} />}
        {bins.map((bin) => {
          const order = orderedRoute.get(bin.id);
          const color = priorityColor(bin.priority?.level);
          return <CircleMarker key={bin.id} center={[bin.latitude, bin.longitude]} radius={order ? 10 : 8} pathOptions={{ color: "#07110e", weight: 2, fillColor: color, fillOpacity: 0.96 }}>
            <Tooltip direction="top" offset={[0, -8]}>{order ? `${order}. ` : ""}{bin.id} · {bin.fill_pct}%</Tooltip>
            <Popup>
              <strong>{bin.id}</strong><br />{bin.label}<br />{bin.category} · {bin.fill_pct}% full<br />{bin.priority?.level || "Priority unavailable"} priority<br />
              <span>{bin.simulated ? "SIMULATED DEMO DATA" : `${bin.source || "manual"} record`}</span>
            </Popup>
          </CircleMarker>;
        })}
        {routePoints.filter((point) => point.kind !== "bin").map((point) => <CircleMarker key={point.id} center={[point.latitude, point.longitude]} radius={8} pathOptions={{ color: "#07110e", weight: 2, fillColor: point.kind === "destination" ? "#84a7f4" : "#f2ca74", fillOpacity: 0.96 }}>
          <Tooltip direction="top">{point.kind === "destination" ? "Collection centre" : "Vehicle start"}: {point.label}</Tooltip>
          <Popup><strong>{point.label}</strong><br />{point.kind === "destination" ? "Collection centre" : "Vehicle start"}</Popup>
        </CircleMarker>)}
      </MapContainer>
      {!loadTiles && <div className="map-tiles-gate"><div><strong>Map tiles are not loaded</strong><span>Loading shares this map area and zoom with OpenStreetMap.</span><button type="button" className="button button-primary map-load-tiles-button" onClick={onLoadTiles}>Load map tiles</button></div></div>}
      <div className="map-source-caption">{loadTiles ? "© OpenStreetMap contributors · Road route only appears after a routing-service response" : "Location pins are shown without sending a map viewport to a tile provider"}</div>
    </div>
  );
}
