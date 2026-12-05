"use client";

import { useEffect } from "react";
import { CircleMarker, MapContainer, Popup, TileLayer, Tooltip, useMap } from "react-leaflet";
import type { LatLngBoundsExpression, LatLngTuple } from "leaflet";

export type PublicCommunityReport = {
  id: string;
  category: string;
  description: string;
  location?: { latitude: number; longitude: number } | null;
  created_at?: string;
};

function FitReports({ points }: { points: LatLngTuple[] }) {
  const map = useMap();
  useEffect(() => {
    if (points.length > 1) map.fitBounds(points as LatLngBoundsExpression, { padding: [28, 28], maxZoom: 15 });
    else if (points.length === 1) map.setView(points[0], 14);
  }, [map, points]);
  return null;
}

export default function CommunityReportMap({ reports, loadTiles }: { reports: PublicCommunityReport[]; loadTiles: boolean }) {
  const located = reports.filter((report) => report.location);
  if (!located.length) return <div className="module-map-empty">Approved reports with approximate locations will appear here after administrator review.</div>;
  const points = located.map((report) => [report.location!.latitude, report.location!.longitude] as LatLngTuple);
  const center = points[0];
  return <div className="community-report-map" role="region" aria-label="Approved community reports map">
    <MapContainer center={center} zoom={13} scrollWheelZoom className="community-map-canvas">
      {loadTiles && <TileLayer url="https://tile.openstreetmap.org/{z}/{x}/{y}.png" attribution="© OpenStreetMap contributors" />}
      <FitReports points={points} />
      {located.map((report) => {
        const color = report.category === "overflowing_bin" ? "#f47768" : report.category === "missed_collection" ? "#f0ad63" : "#4ed6a0";
        return <CircleMarker key={report.id} center={[report.location!.latitude, report.location!.longitude]} radius={9} pathOptions={{ color: "#07110e", weight: 2, fillColor: color, fillOpacity: .95 }}>
          <Tooltip direction="top">{report.category.replaceAll("_", " ")}</Tooltip>
          <Popup><strong>{report.category.replaceAll("_", " ")}</strong><br />{report.description}<br /><small>Administrator-approved report · approximate location</small></Popup>
        </CircleMarker>;
      })}
    </MapContainer>
    {!loadTiles && <div className="community-map-gate"><strong>Map tiles are off</strong><span>Loading shares the visible map area and zoom with OpenStreetMap.</span></div>}
    <div className="community-map-caption">Report locations are rounded to about 100 m before storage.</div>
  </div>;
}
