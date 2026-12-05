"use client";

import { FormEvent, useCallback, useEffect, useMemo, useState } from "react";
import {
  Activity, AlertTriangle, ArrowDownToLine, CalendarClock, Check, CircleAlert,
  Clock3, Database, LockKeyhole, MapPin, RefreshCw, Route, ShieldCheck,
  Truck, UserRound, Wifi, WifiOff,
} from "lucide-react";
import {
  CartesianGrid, Line, LineChart, ResponsiveContainer, Tooltip as ChartTooltip, XAxis, YAxis,
} from "recharts";
import CollectionMap from "@/components/collection-map-loader";
import type { CollectionBinPin, CollectionRoutePoint } from "@/components/collection-map";
import "./collection-planner.css";

const API_BASE = process.env.NEXT_PUBLIC_API_BASE_URL || "http://localhost:8000";
const API_ROOT = `${API_BASE}/api/collection`;

type Role = "admin" | "dispatcher";
type PlannerConfig = {
  data_mode: string;
  simulated: boolean;
  auth_enabled: boolean;
  routing_configured: boolean;
  routing_host: string | null;
  routing_profile: string;
  map_tile_url: string;
  map_tile_attribution: string;
  database_backend: string;
  iot_ingestion_enabled: boolean;
  message: string;
};
type Priority = { level: string; score: number; reasons: string[]; simulated: boolean; method: string };
type FillPrediction = {
  threshold_pct: number;
  hours_until_threshold: number | null;
  estimated_at: string | null;
  fill_rate_pct_per_day: number | null;
  confidence_pct: number;
  basis: { reading_count: number; history_span_hours: number; sources: string[]; current_fill_pct: number; trend_fit_r2?: number };
  simulated: boolean;
  method: string;
  message: string;
};
type BinRecord = CollectionBinPin & { status: string; source: string; priority: Priority; prediction: FillPrediction; estimated_volume_liters: number; last_reading_at?: string; last_collected_at?: string };
type VehicleRecord = { id: string; label: string; vehicle_type: string; capacity_liters: number; available: boolean; availability_status?: string; latitude: number; longitude: number; location_label: string; assigned_volume_liters?: number; assigned_routes?: number; safe_capacity_liters?: number; simulated?: boolean; source?: string };
type CentreRecord = { id: string; label: string; latitude: number; longitude: number; simulated?: boolean };
type TaskRecord = { id: string; bin_id: string; category: string; priority?: string; priority_score?: number; priority_reasons?: string[]; volume_liters: number; status: string; scheduled_for: string; created_at: string; completed_at?: string; assigned_to?: string | null; vehicle_id?: string | null; route_id?: string | null; simulated?: boolean; source?: string };
type RouteRecord = { id: string; bin_ids: string[]; vehicle_id: string; destination_id: string; route_points: CollectionRoutePoint[]; distance_meters: number; duration_seconds: number; geometry: number[][]; provider: string; profile: string; optimized_by: string; capacity: { required_liters: number; vehicle_capacity_liters: number; safe_limit_liters: number; remaining_safe_liters: number }; status: string; simulated: boolean; created_at: string };
type StaffRecord = { id: string; username: string; role: Role; label?: string; simulated?: boolean };
type Analytics = { total_bins: number; requiring_collection: number; high_priority_bins: number; completed_collections: number; pending_collections: number; efficiency_pct: number | null; estimated_route_distance_km: number | null; distance_source?: string; trend: { date: string; completed: number; pending: number }[]; note: string; simulated: boolean };
type Recommendation = { bin_id: string; category: string; priority: string; priority_score: number; scheduled_for: string; volume_liters: number; simulated: boolean };
type TaskEdit = { status?: string; assigned_to?: string; vehicle_id?: string };

async function apiRequest<T>(path: string, token: string | null, init: RequestInit = {}): Promise<T> {
  const response = await fetch(`${API_ROOT}${path}`, {
    ...init,
    headers: {
      ...(init.body ? { "Content-Type": "application/json" } : {}),
      ...(token ? { Authorization: `Bearer ${token}` } : {}),
      ...init.headers,
    },
    cache: "no-store",
  });
  const payload = await response.json().catch(() => ({}));
  if (!response.ok) {
    const detail = payload?.detail;
    throw new Error(typeof detail === "string" ? detail : detail?.message || `Request failed (${response.status})`);
  }
  return payload as T;
}

function number(value: number, digits = 0) {
  return new Intl.NumberFormat(undefined, { maximumFractionDigits: digits }).format(value);
}

function priorityClass(level?: string) {
  return `priority-pill priority-${(level || "low").toLowerCase()}`;
}

function sourceLabel(record?: { simulated?: boolean; source?: string }) {
  return record?.simulated ? "SIMULATED DEMO" : record?.source === "iot" ? "IOT SENSOR" : "MANUAL RECORD";
}

function localDate(value: string) {
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? value : date.toLocaleDateString(undefined, { month: "short", day: "numeric" });
}

export default function CollectionPlannerPage() {
  const [config, setConfig] = useState<PlannerConfig | null>(null);
  const [bins, setBins] = useState<BinRecord[]>([]);
  const [vehicles, setVehicles] = useState<VehicleRecord[]>([]);
  const [centres, setCentres] = useState<CentreRecord[]>([]);
  const [collections, setCollections] = useState<TaskRecord[]>([]);
  const [routes, setRoutes] = useState<RouteRecord[]>([]);
  const [staff, setStaff] = useState<StaffRecord[]>([]);
  const [analytics, setAnalytics] = useState<Analytics | null>(null);
  const [recommendations, setRecommendations] = useState<Recommendation[]>([]);
  const [token, setToken] = useState<string | null>(null);
  const [user, setUser] = useState<{ username: string; role: Role } | null>(null);
  const [username, setUsername] = useState("");
  const [password, setPassword] = useState("");
  const [loadMapTiles, setLoadMapTiles] = useState(false);
  const [selectedBins, setSelectedBins] = useState<string[]>([]);
  const [vehicleId, setVehicleId] = useState("");
  const [centreId, setCentreId] = useState("");
  const [optimizeBy, setOptimizeBy] = useState("duration");
  const [routeConsent, setRouteConsent] = useState(false);
  const [route, setRoute] = useState<RouteRecord | null>(null);
  const [routeError, setRouteError] = useState("");
  const [cadence, setCadence] = useState("priority");
  const [edits, setEdits] = useState<Record<string, TaskEdit>>({});
  const [busy, setBusy] = useState(false);
  const [action, setAction] = useState("");
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [binForm, setBinForm] = useState({ id: "", label: "", category: "recyclable", latitude: "", longitude: "", capacity_liters: "660", fill_pct: "0" });
  const [vehicleForm, setVehicleForm] = useState({ id: "", label: "", vehicle_type: "collection_van", capacity_liters: "4000", latitude: "", longitude: "", location_label: "Depot" });
  const [centreForm, setCentreForm] = useState({ id: "", label: "", latitude: "", longitude: "" });

  const downloadReport = useCallback(async () => {
    try {
      const report = await apiRequest<{ simulated: boolean; bins: BinRecord[]; collections: TaskRecord[]; routes: RouteRecord[] }>("/reports", token);
      const rows = [
        ["record_type", "id", "status", "priority", "fill_pct", "capacity_liters", "volume_liters", "scheduled_for", "vehicle_id", "assigned_to", "source"],
        ...report.bins.map((bin) => ["bin", bin.id, bin.status, bin.priority.level, String(bin.fill_pct), String(bin.capacity_liters), String(bin.estimated_volume_liters), "", "", "", sourceLabel(bin)]),
        ...report.collections.map((task) => ["collection", task.id, task.status, task.priority || "", "", "", String(task.volume_liters), task.scheduled_for, task.vehicle_id || "", task.assigned_to || "", sourceLabel(task)]),
        ...report.routes.map((planned) => ["route", planned.id, planned.status, "", "", "", String(planned.capacity.required_liters), "", planned.vehicle_id, "", sourceLabel(planned)]),
      ];
      const csv = rows.map((row) => row.map((value) => `"${String(value).replaceAll('"', '""')}"`).join(",")).join("\n");
      const url = URL.createObjectURL(new Blob([csv], { type: "text/csv;charset=utf-8" }));
      const link = document.createElement("a");
      link.href = url;
      link.download = "sortsmart-collection-report.csv";
      link.click();
      URL.revokeObjectURL(url);
      setNotice(`Report downloaded${report.simulated ? " · simulated demo data" : ""}.`);
    } catch (err) {
      setError(err instanceof Error ? err.message : "The report could not be prepared.");
    }
  }, [token]);

  const refresh = useCallback(async (activeToken: string | null = token, selectedCadence = cadence) => {
    setBusy(true);
    setError("");
    try {
      const plannerConfig = await apiRequest<PlannerConfig>("/config", null);
      setConfig(plannerConfig);
      if (!plannerConfig.simulated && !activeToken) {
        setBins([]); setVehicles([]); setCentres([]); setCollections([]); setRoutes([]); setAnalytics(null); setRecommendations([]); setStaff([]);
        return;
      }
      const [binResult, vehicleResult, centreResult, taskResult, routeResult, analyticsResult, scheduleResult] = await Promise.all([
        apiRequest<{ bins: BinRecord[] }>("/bins", activeToken),
        apiRequest<{ vehicles: VehicleRecord[] }>("/vehicles", activeToken),
        apiRequest<{ centres: CentreRecord[] }>("/centres", activeToken),
        apiRequest<{ collections: TaskRecord[] }>("/collections", activeToken),
        apiRequest<{ routes: RouteRecord[] }>("/routes", activeToken),
        apiRequest<Analytics>("/analytics", activeToken),
        apiRequest<{ recommendations: Recommendation[] }>(`/schedule/recommendations?cadence=${selectedCadence}`, activeToken),
      ]);
      setBins(binResult.bins);
      setVehicles(vehicleResult.vehicles);
      setCentres(centreResult.centres);
      setCollections(taskResult.collections);
      setRoutes(routeResult.routes);
      setAnalytics(analyticsResult);
      setRecommendations(scheduleResult.recommendations);
      if (activeToken) {
        const staffResult = await apiRequest<{ staff: StaffRecord[] }>("/staff", activeToken);
        setStaff(staffResult.staff);
      } else setStaff([]);
      setSelectedBins((current) => current.length ? current.filter((id) => binResult.bins.some((bin) => bin.id === id)) : binResult.bins.filter((bin) => ["Critical", "High", "Medium"].includes(bin.priority.level)).slice(0, 3).map((bin) => bin.id));
      setVehicleId((current) => current || vehicleResult.vehicles.find((item) => item.available)?.id || "");
      setCentreId((current) => current || centreResult.centres[0]?.id || "");
    } catch (err) {
      setError(err instanceof Error ? err.message : "Collection planner data could not be loaded.");
    } finally {
      setBusy(false);
    }
  }, [token, cadence]);

  useEffect(() => {
    const savedToken = window.sessionStorage.getItem("sortsmart.collection.token");
    const savedUser = window.sessionStorage.getItem("sortsmart.collection.user");
    if (savedToken) {
      setToken(savedToken);
      try { setUser(JSON.parse(savedUser || "null")); } catch { setUser(null); }
    }
    void refresh(savedToken, cadence);
  }, []);

  useEffect(() => {
    if (config) void apiRequest<{ recommendations: Recommendation[] }>(`/schedule/recommendations?cadence=${cadence}`, token).then((result) => setRecommendations(result.recommendations)).catch(() => setRecommendations([]));
  }, [cadence, token, config]);

  const kpis = useMemo(() => analytics ? [
    { label: "REGISTERED BINS", value: number(analytics.total_bins), foot: "current planner inventory", icon: Database },
    { label: "NEED COLLECTION", value: number(analytics.requiring_collection), foot: "at or above 80% full", icon: AlertTriangle },
    { label: "HIGH PRIORITY", value: number(analytics.high_priority_bins), foot: "high + critical priority", icon: Activity },
    { label: "OPEN COLLECTIONS", value: number(analytics.pending_collections), foot: `${number(analytics.completed_collections)} completed`, icon: CalendarClock },
  ] : [], [analytics]);

  async function handleLogin(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setAction("login"); setError("");
    try {
      const result = await apiRequest<{ access_token: string; user: { username: string; role: Role } }>("/auth/login", null, { method: "POST", body: JSON.stringify({ username, password }) });
      window.sessionStorage.setItem("sortsmart.collection.token", result.access_token);
      window.sessionStorage.setItem("sortsmart.collection.user", JSON.stringify(result.user));
      setToken(result.access_token); setUser(result.user); setPassword("");
      await refresh(result.access_token, cadence);
      setNotice(`Signed in as ${result.user.role}.`);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Sign-in failed.");
    } finally { setAction(""); }
  }

  function logout() {
    window.sessionStorage.removeItem("sortsmart.collection.token");
    window.sessionStorage.removeItem("sortsmart.collection.user");
    setToken(null); setUser(null); setStaff([]); setNotice("Signed out. The planner is read-only.");
    if (config?.data_mode !== "simulated") void refresh(null, cadence);
  }

  async function planRoute(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setAction("route"); setError(""); setRouteError(""); setRoute(null);
    try {
      const result = await apiRequest<RouteRecord>("/routes/plan", token, {
        method: "POST",
        body: JSON.stringify({ bin_ids: selectedBins, vehicle_id: vehicleId, destination_id: centreId, optimize_by: optimizeBy, consent_to_send_coordinates: routeConsent }),
      });
      setRoute(result); setNotice(`Road-network route ${result.id} created${result.simulated ? " · simulated records" : ""}.`);
      await refresh(token, cadence);
    } catch (err) {
      const message = err instanceof Error ? err.message : "The route could not be created.";
      setRouteError(message); setError("");
    } finally { setAction(""); }
  }

  async function generateSchedule() {
    setAction("schedule"); setError("");
    try {
      const result = await apiRequest<{ created_count: number; simulated: boolean }>("/schedule/generate", token, { method: "POST", body: JSON.stringify({ cadence }) });
      setNotice(`${result.created_count} collection task${result.created_count === 1 ? "" : "s"} created${result.simulated ? " · simulated demo records" : ""}.`);
      await refresh(token, cadence);
    } catch (err) { setError(err instanceof Error ? err.message : "A schedule could not be created."); }
    finally { setAction(""); }
  }

  async function updateTask(task: TaskRecord) {
    const edit = edits[task.id] || {};
    setAction(task.id); setError("");
    try {
      await apiRequest(`/collections/${encodeURIComponent(task.id)}`, token, {
        method: "PATCH",
        body: JSON.stringify({
          status: edit.status ?? task.status,
          assigned_to: edit.assigned_to ?? task.assigned_to ?? null,
          vehicle_id: edit.vehicle_id ?? task.vehicle_id ?? null,
        }),
      });
      setNotice(`${task.id} updated.`); setEdits((current) => { const next = { ...current }; delete next[task.id]; return next; });
      await refresh(token, cadence);
    } catch (err) { setError(err instanceof Error ? err.message : "Collection status could not be updated."); }
    finally { setAction(""); }
  }

  async function createBin(event: FormEvent<HTMLFormElement>) {
    event.preventDefault(); setAction("bin"); setError("");
    try {
      await apiRequest("/bins", token, { method: "POST", body: JSON.stringify({ ...binForm, latitude: Number(binForm.latitude), longitude: Number(binForm.longitude), capacity_liters: Number(binForm.capacity_liters), fill_pct: Number(binForm.fill_pct) }) });
      setBinForm({ id: "", label: "", category: "recyclable", latitude: "", longitude: "", capacity_liters: "660", fill_pct: "0" });
      setNotice("Bin registered."); await refresh(token, cadence);
    } catch (err) { setError(err instanceof Error ? err.message : "Bin could not be registered."); }
    finally { setAction(""); }
  }

  async function createVehicle(event: FormEvent<HTMLFormElement>) {
    event.preventDefault(); setAction("vehicle"); setError("");
    try {
      await apiRequest("/vehicles", token, { method: "POST", body: JSON.stringify({ ...vehicleForm, capacity_liters: Number(vehicleForm.capacity_liters), latitude: Number(vehicleForm.latitude), longitude: Number(vehicleForm.longitude), available: true }) });
      setVehicleForm({ id: "", label: "", vehicle_type: "collection_van", capacity_liters: "4000", latitude: "", longitude: "", location_label: "Depot" });
      setNotice("Vehicle registered."); await refresh(token, cadence);
    } catch (err) { setError(err instanceof Error ? err.message : "Vehicle could not be registered."); }
    finally { setAction(""); }
  }

  async function createCentre(event: FormEvent<HTMLFormElement>) {
    event.preventDefault(); setAction("centre"); setError("");
    try {
      await apiRequest("/centres", token, { method: "POST", body: JSON.stringify({ ...centreForm, latitude: Number(centreForm.latitude), longitude: Number(centreForm.longitude) }) });
      setCentreForm({ id: "", label: "", latitude: "", longitude: "" });
      setNotice("Collection centre registered."); await refresh(token, cadence);
    } catch (err) { setError(err instanceof Error ? err.message : "Collection centre could not be registered."); }
    finally { setAction(""); }
  }

  async function setVehicleAvailability(vehicle: VehicleRecord) {
    setAction(`availability-${vehicle.id}`); setError("");
    try {
      await apiRequest(`/vehicles/${encodeURIComponent(vehicle.id)}`, token, { method: "PATCH", body: JSON.stringify({ available: !vehicle.available }) });
      setNotice(`${vehicle.id} availability updated.`); await refresh(token, cadence);
    } catch (err) { setError(err instanceof Error ? err.message : "Vehicle availability could not be updated."); }
    finally { setAction(""); }
  }

  const canDispatch = Boolean(token && user && ["admin", "dispatcher"].includes(user.role));
  const latestRoute = route || routes[0] || null;
  const mapBins = bins as CollectionBinPin[];
  const scheduledCount = recommendations.length;

  return <>
      <div className="page-heading collection-heading">
      <div><div className="eyebrow"><span className="eyebrow-line" /> OPERATIONS · MODULE 15</div><h1>Smart collection planner</h1><p>Coordinate bins, collection tasks, and vehicles using recorded readings and road-network estimates.</p></div>
      <div className="heading-actions"><button className="button button-secondary" onClick={() => void downloadReport()} disabled={busy}><ArrowDownToLine size={14} /> Export report</button><button className="button button-quiet" onClick={() => void refresh()} disabled={busy}><RefreshCw size={14} className={busy ? "spin" : ""} /> Refresh data</button></div>
    </div>

    {config && <div className={`planner-data-banner ${config.simulated ? "is-simulated" : "is-connected"}`}>
      <span className="planner-data-icon">{config.simulated ? <AlertTriangle size={16} /> : <Database size={16} />}</span>
      <div><strong>{config.simulated ? "SIMULATED DEMO DATA" : "CONNECTED COLLECTION DATABASE"}</strong><p>{config.message} {config.simulated ? "The pins and readings are examples in Berlin, not live bins or IoT sensors." : "Only saved records and authenticated sensor updates appear here."}</p></div>
      <span className="planner-store-tag">{config.database_backend}</span>
    </div>}

    {error && <div className="planner-alert error" role="alert"><CircleAlert size={15} /> {error}<button onClick={() => setError("")} aria-label="Dismiss error">×</button></div>}
    {notice && <div className="planner-alert success" role="status"><Check size={15} /> {notice}<button onClick={() => setNotice("")} aria-label="Dismiss notice">×</button></div>}

    <section className="collection-auth panel">
      <div className="collection-auth-intro"><span className="collection-auth-icon"><ShieldCheck size={17} /></span><div><strong>{user ? `${user.username} · ${user.role}` : "Read-only workspace"}</strong><p>{user ? "Authorized collection session · token held for this browser tab" : "Sign in with a configured admin or dispatcher account to plan routes and update tasks."}</p></div></div>
      {user ? <button className="button button-quiet" onClick={logout}>Sign out</button> : config?.auth_enabled ? <form className="collection-login-form" onSubmit={handleLogin}><input autoComplete="username" value={username} onChange={(event) => setUsername(event.target.value)} placeholder="Username" aria-label="Collection username" required /><input autoComplete="current-password" type="password" value={password} onChange={(event) => setPassword(event.target.value)} placeholder="Password" aria-label="Collection password" required /><button className="button button-primary" disabled={action === "login"}>{action === "login" ? "Signing in…" : <><LockKeyhole size={14} /> Sign in</>}</button></form> : <span className="planner-auth-pending"><LockKeyhole size={13} /> Configure accounts in backend/.env</span>}
    </section>

    {busy && !config ? <div className="collection-loading"><span className="spin-dot" /> Loading collection planner…</div> : <>
      <section className="planner-kpis">
        {kpis.map(({ label, value, foot, icon: Icon }) => <article className="planner-kpi" key={label}><div className="planner-kpi-top"><span>{label}</span><span className="planner-kpi-icon"><Icon size={15} /></span></div><strong>{value}</strong><small>{foot}</small></article>)}
        <article className="planner-kpi"><div className="planner-kpi-top"><span>ROUTED DISTANCE</span><span className="planner-kpi-icon"><Route size={15} /></span></div><strong>{analytics?.estimated_route_distance_km == null ? "—" : `${number(analytics.estimated_route_distance_km, 1)} km`}</strong><small>{analytics?.distance_source || "Only returned road routes are counted"}</small></article>
      </section>

      <div className="collection-main-grid">
        <section className="panel collection-map-panel">
          <div className="panel-heading"><div><h2><MapPin size={15} /> Bin monitor</h2><p>Fill level, category, and calculated priority for each registered bin</p></div><span className="mini-label">{bins.length} BINS</span></div>
          <div className="map-controls-row">
            <label className="map-consent-control"><input type="checkbox" checked={loadMapTiles} onChange={(event) => setLoadMapTiles(event.target.checked)} /><span>Load OpenStreetMap tiles for this view</span></label>
            <span className="map-disclosure">Map tile requests share the visible area and zoom with the tile provider.</span>
          </div>
          {bins.length ? <CollectionMap bins={mapBins} routeGeometry={latestRoute?.geometry} routePoints={latestRoute?.route_points} tileUrl={config?.map_tile_url || "https://tile.openstreetmap.org/{z}/{x}/{y}.png"} tileAttribution={config?.map_tile_attribution || "© OpenStreetMap contributors"} loadTiles={loadMapTiles} onLoadTiles={() => setLoadMapTiles(true)} /> : <div className="planner-empty"><MapPin size={19} /><strong>No registered bins</strong><span>Add bins after connecting a database and signing in as an admin.</span></div>}
          <div className="priority-legend"><span><i className="legend-critical" />Critical</span><span><i className="legend-high" />High</span><span><i className="legend-medium" />Medium</span><span><i className="legend-low" />Low</span></div>
        </section>

        <section className="panel collection-priority-panel">
          <div className="panel-heading"><div><h2><Activity size={15} /> Collection priority</h2><p>Transparent score using fill, trend risk, and collection history</p></div><span className="mini-label">85% TRIGGER</span></div>
          <div className="priority-list">
            {bins.slice(0, 6).map((bin) => <article className="priority-row" key={bin.id}>
              <div className="priority-row-top"><div><strong>{bin.id}</strong><span>{bin.category} · {number(bin.capacity_liters)} L</span></div><span className={priorityClass(bin.priority.level)}>{bin.priority.level}</span></div>
              <div className="fill-meter"><span className={priorityClass(bin.priority.level)} style={{ width: `${Math.min(100, bin.fill_pct)}%` }} /></div>
              <div className="priority-reason-line"><b>{number(bin.fill_pct)}% full</b><span>Score {number(bin.priority.score, 1)}</span></div>
              <p>{bin.priority.reasons.join(" ")}</p>
              <small className="source-line">{sourceLabel(bin)} · {bin.last_reading_at ? `last reading ${localDate(bin.last_reading_at)}` : "no measurement time"}</small>
            </article>)}
            {!bins.length && <div className="planner-empty compact">No priority results are available yet.</div>}
          </div>
          <div className="model-honesty-note"><ShieldCheck size={14} /><span>The priority score is a transparent rule-based calculation, not a trained collection model.</span></div>
        </section>
      </div>

      <section className="panel fill-prediction-panel">
        <div className="panel-heading"><div><h2><Activity size={15} /> Fill-level forecasts</h2><p>Threshold estimates from timestamped bin history</p></div><span className="mini-label">80% COLLECTION THRESHOLD</span></div>
        {bins.length ? <div className="prediction-grid">{bins.slice(0, 4).map((bin) => <article className="prediction-card" key={bin.id}>
          <div className="prediction-card-head"><strong>{bin.id}</strong><span className={priorityClass(bin.priority.level)}>{bin.priority.level}</span></div>
          {bin.prediction.hours_until_threshold == null ? <div className="prediction-no-data"><Clock3 size={16} /><span>No projection from the available readings</span></div> : <><strong className="prediction-time">{bin.prediction.hours_until_threshold < 48 ? `~${number(bin.prediction.hours_until_threshold)} h` : `~${number(bin.prediction.hours_until_threshold / 24, 1)} d`}</strong><span className="prediction-time-caption">to {bin.prediction.threshold_pct}% fill · {bin.prediction.confidence_pct}% trend confidence</span></>}
          <p>{bin.prediction.message}</p><small>{bin.prediction.basis.reading_count} readings over {number(bin.prediction.basis.history_span_hours)} h · sources: {bin.prediction.basis.sources.join(", ") || "none"}</small>
          <small className="source-line">{bin.prediction.simulated ? "SIMULATED FORECAST" : "RECORDED-READING FORECAST"} · linear trend, not a trained AI model</small>
        </article>)}</div> : <div className="planner-empty compact">No bin history is available to forecast fill levels.</div>}
      </section>

      <div className="collection-main-grid route-schedule-grid">
        <section className="panel route-planner-panel">
          <div className="panel-heading"><div><h2><Route size={15} /> Road-network route</h2><p>Order selected stops by the returned road-network matrix</p></div><span className={`routing-state ${config?.routing_configured ? "configured" : "unavailable"}`}>{config?.routing_configured ? <><Wifi size={12} /> {config.routing_host}</> : <><WifiOff size={12} /> unavailable</>}</span></div>
          <form className="route-controls" onSubmit={planRoute}>
            <label className="field-label">Vehicle<select value={vehicleId} onChange={(event) => setVehicleId(event.target.value)} required><option value="">Select vehicle</option>{vehicles.map((vehicle) => <option key={vehicle.id} value={vehicle.id}>{vehicle.id} · {vehicle.label} · {number(vehicle.safe_capacity_liters || vehicle.capacity_liters * 0.9)} L safe capacity</option>)}</select></label>
            <label className="field-label">Collection centre<select value={centreId} onChange={(event) => setCentreId(event.target.value)} required><option value="">Select destination</option>{centres.map((centre) => <option key={centre.id} value={centre.id}>{centre.label}{centre.simulated ? " · simulated" : ""}</option>)}</select></label>
            <label className="field-label">Optimize by<select value={optimizeBy} onChange={(event) => setOptimizeBy(event.target.value)}><option value="duration">Estimated travel time</option><option value="distance">Road distance</option></select></label>
            <div className="route-bin-choices"><strong>Stops ({selectedBins.length})</strong>{bins.map((bin) => <label key={bin.id}><input type="checkbox" checked={selectedBins.includes(bin.id)} onChange={(event) => setSelectedBins((current) => event.target.checked ? [...current, bin.id] : current.filter((id) => id !== bin.id))} /><span>{bin.id}</span><small>{number(bin.estimated_volume_liters)} L · {bin.priority.level}</small></label>)}</div>
            <label className="route-consent"><input type="checkbox" checked={routeConsent} onChange={(event) => setRouteConsent(event.target.checked)} /><span>I agree to send the selected bin, vehicle, and destination coordinates to <b>{config?.routing_host || "the configured routing service"}</b> for this route request.</span></label>
            <button className="button button-primary route-submit" disabled={!canDispatch || action === "route" || selectedBins.length < 1 || !routeConsent || !config?.routing_configured}>{action === "route" ? "Requesting road route…" : <><Route size={14} /> Plan road route</>}</button>
            {!canDispatch && <small className="route-locked"><LockKeyhole size={12} /> Sign in as an authorized dispatcher to plan a route.</small>}
          </form>
          {routeError && <div className="route-fallback" role="alert"><AlertTriangle size={15} /><div><strong>No route estimate was created</strong><p>{routeError} Distance and travel time stay blank until the routing service returns a road route.</p></div></div>}
          {latestRoute && <div className="route-result"><div><span>ROAD DISTANCE</span><strong>{number(latestRoute.distance_meters / 1000, 1)} km</strong></div><div><span>ESTIMATED DRIVE</span><strong>{number(latestRoute.duration_seconds / 60)} min</strong></div><div><span>LOAD / SAFE CAPACITY</span><strong>{number(latestRoute.capacity.required_liters)} / {number(latestRoute.capacity.safe_limit_liters)} L</strong></div><p>{latestRoute.id} · {latestRoute.profile} · optimized by {latestRoute.optimized_by}{latestRoute.simulated ? " · simulated records" : ""}. Road estimate returned by {latestRoute.provider}.</p></div>}
        </section>

        <section className="panel schedule-panel">
          <div className="panel-heading"><div><h2><CalendarClock size={15} /> Collection schedule</h2><p>Recommendations are previews until an authorized user creates tasks</p></div><span className="mini-label">{scheduledCount} SUGGESTED</span></div>
          <div className="schedule-controls"><label className="field-label">Schedule style<select value={cadence} onChange={(event) => setCadence(event.target.value)}><option value="priority">Priority based</option><option value="daily">Daily</option><option value="weekly">Weekly</option></select></label><button className="button button-secondary" disabled={!canDispatch || action === "schedule" || !scheduledCount} onClick={() => void generateSchedule()}>{action === "schedule" ? "Creating…" : "Create collection tasks"}</button></div>
          <div className="recommendation-list">{recommendations.map((item) => <div className="recommendation-row" key={item.bin_id}><span className={priorityClass(item.priority)}>{item.priority}</span><div><strong>{item.bin_id}</strong><small>{number(item.volume_liters)} L · {localDate(item.scheduled_for)}</small></div><CalendarClock size={14} /></div>)}{!recommendations.length && <div className="planner-empty compact">No bins match this schedule style.</div>}</div>
          {!canDispatch && <small className="route-locked"><LockKeyhole size={12} /> Sign in to turn these suggestions into collection tasks.</small>}
        </section>
      </div>

      <section className="panel task-panel">
        <div className="panel-heading"><div><h2><Check size={15} /> Collection tasks</h2><p>Pending, assigned, in progress, and completed work</p></div><span className="mini-label">{collections.length} RECORDS</span></div>
        {collections.length ? <div className="planner-table-wrap"><table className="planner-table"><thead><tr><th>BIN / TASK</th><th>PRIORITY</th><th>VOLUME</th><th>SCHEDULED</th><th>STATUS</th><th>ASSIGNMENT</th><th>SOURCE</th><th>UPDATE</th></tr></thead><tbody>{collections.map((task) => {
          const edit = edits[task.id] || {};
          return <tr key={task.id}>
            <td><strong>{task.bin_id}</strong><small>{task.id}</small></td><td><span className={priorityClass(task.priority)}>{task.priority || "—"}</span></td><td>{number(task.volume_liters)} L</td><td>{localDate(task.scheduled_for)}</td>
            <td><select className="task-status-select" disabled={!canDispatch} value={edit.status ?? task.status} onChange={(event) => setEdits((current) => ({ ...current, [task.id]: { ...current[task.id], status: event.target.value } }))}>{["pending", "assigned", "in_progress", "completed"].map((status) => <option key={status} value={status}>{status.replace("_", " ")}</option>)}</select></td>
            <td><div className="assignment-selects"><select aria-label={`Assign staff for ${task.id}`} disabled={!canDispatch} value={edit.assigned_to ?? task.assigned_to ?? ""} onChange={(event) => setEdits((current) => ({ ...current, [task.id]: { ...current[task.id], assigned_to: event.target.value } }))}><option value="">Select staff</option>{staff.map((member) => <option key={member.id} value={member.username}>{member.username} · {member.role}</option>)}</select><select aria-label={`Assign vehicle for ${task.id}`} disabled={!canDispatch} value={edit.vehicle_id ?? task.vehicle_id ?? ""} onChange={(event) => setEdits((current) => ({ ...current, [task.id]: { ...current[task.id], vehicle_id: event.target.value } }))}><option value="">Select vehicle</option>{vehicles.map((vehicle) => <option key={vehicle.id} value={vehicle.id}>{vehicle.id}</option>)}</select></div></td>
            <td><span className={`source-badge ${task.simulated ? "simulated" : ""}`}>{sourceLabel(task)}</span></td><td><button className="table-action" disabled={!canDispatch || action === task.id} onClick={() => void updateTask(task)}>{action === task.id ? "Saving…" : "Save"}</button></td>
          </tr>;
        })}</tbody></table></div> : <div className="planner-empty"><CalendarClock size={18} /><strong>No collection tasks</strong><span>Generate a recommendation after signing in, or wait for the next schedule cycle.</span></div>}
      </section>

      <div className="collection-main-grid fleet-analytics-grid">
        <section className="panel fleet-panel">
          <div className="panel-heading"><div><h2><Truck size={15} /> Vehicles & workforce</h2><p>Configured capacity, availability, and authorized operators</p></div><span className="mini-label">{vehicles.length} VEHICLES</span></div>
          {vehicles.length ? <div className="fleet-list">{vehicles.map((vehicle) => <article className="fleet-row" key={vehicle.id}><span className="fleet-icon"><Truck size={16} /></span><div><strong>{vehicle.label}</strong><small>{vehicle.id} · {vehicle.vehicle_type} · {vehicle.location_label} · {vehicle.assigned_routes || 0} assigned routes</small><div className="fleet-meter"><span style={{ width: `${Math.min(100, (vehicle.assigned_volume_liters || 0) / Math.max(1, vehicle.safe_capacity_liters || vehicle.capacity_liters * .9) * 100)}%` }} /></div><small>{number(vehicle.assigned_volume_liters || 0)} / {number(vehicle.safe_capacity_liters || vehicle.capacity_liters * .9)} L safe capacity assigned</small></div><div className="fleet-availability"><span className={`vehicle-state ${vehicle.available ? "available" : vehicle.availability_status === "offline" ? "offline" : "busy"}`}>{vehicle.availability_status || (vehicle.available ? "Available" : "Busy")}</span>{user?.role === "admin" && <button className="vehicle-toggle" disabled={action === `availability-${vehicle.id}` || (vehicle.available && (vehicle.assigned_routes || 0) > 0)} onClick={() => void setVehicleAvailability(vehicle)}>{action === `availability-${vehicle.id}` ? "Saving…" : vehicle.available ? "Set offline" : "Set available"}</button>}</div></article>)}</div> : <div className="planner-empty compact">No vehicles registered.</div>}
          <div className="workforce-summary"><UserRound size={15} /><span>{staff.length ? `${staff.length} authorized account${staff.length === 1 ? "" : "s"} available for assignments` : "Staff roster is only shown after an authorized sign-in."}</span></div>
          {user?.role === "admin" && <div className="fleet-admin-forms">
            <form onSubmit={createBin}><h3>Register a bin</h3><input required placeholder="Bin ID" value={binForm.id} onChange={(event) => setBinForm({ ...binForm, id: event.target.value })} /><input required placeholder="Location label" value={binForm.label} onChange={(event) => setBinForm({ ...binForm, label: event.target.value })} /><div className="admin-form-row"><input required type="number" step="any" min="-90" max="90" placeholder="Latitude" value={binForm.latitude} onChange={(event) => setBinForm({ ...binForm, latitude: event.target.value })} /><input required type="number" step="any" min="-180" max="180" placeholder="Longitude" value={binForm.longitude} onChange={(event) => setBinForm({ ...binForm, longitude: event.target.value })} /></div><div className="admin-form-row"><select value={binForm.category} onChange={(event) => setBinForm({ ...binForm, category: event.target.value })}><option value="recyclable">Recyclable</option><option value="organic">Organic</option><option value="general">General waste</option></select><input required type="number" min="0" max="100000" placeholder="Capacity (L)" value={binForm.capacity_liters} onChange={(event) => setBinForm({ ...binForm, capacity_liters: event.target.value })} /></div><div className="admin-form-row"><input required type="number" min="0" max="100" placeholder="Fill %" value={binForm.fill_pct} onChange={(event) => setBinForm({ ...binForm, fill_pct: event.target.value })} /><button className="button button-secondary" disabled={action === "bin"}>{action === "bin" ? "Saving…" : "Add bin"}</button></div></form>
            <form onSubmit={createVehicle}><h3>Register a vehicle</h3><input required placeholder="Vehicle ID" value={vehicleForm.id} onChange={(event) => setVehicleForm({ ...vehicleForm, id: event.target.value })} /><input required placeholder="Vehicle label" value={vehicleForm.label} onChange={(event) => setVehicleForm({ ...vehicleForm, label: event.target.value })} /><div className="admin-form-row"><input required type="number" min="1" max="1000000" placeholder="Capacity (L)" value={vehicleForm.capacity_liters} onChange={(event) => setVehicleForm({ ...vehicleForm, capacity_liters: event.target.value })} /><input required placeholder="Vehicle type" value={vehicleForm.vehicle_type} onChange={(event) => setVehicleForm({ ...vehicleForm, vehicle_type: event.target.value })} /></div><div className="admin-form-row"><input required type="number" step="any" min="-90" max="90" placeholder="Start latitude" value={vehicleForm.latitude} onChange={(event) => setVehicleForm({ ...vehicleForm, latitude: event.target.value })} /><input required type="number" step="any" min="-180" max="180" placeholder="Start longitude" value={vehicleForm.longitude} onChange={(event) => setVehicleForm({ ...vehicleForm, longitude: event.target.value })} /></div><button className="button button-secondary" disabled={action === "vehicle"}>{action === "vehicle" ? "Saving…" : "Add vehicle"}</button></form>
            <form onSubmit={createCentre}><h3>Register a collection centre</h3><input required placeholder="Centre ID" value={centreForm.id} onChange={(event) => setCentreForm({ ...centreForm, id: event.target.value })} /><input required placeholder="Centre label" value={centreForm.label} onChange={(event) => setCentreForm({ ...centreForm, label: event.target.value })} /><div className="admin-form-row"><input required type="number" step="any" min="-90" max="90" placeholder="Latitude" value={centreForm.latitude} onChange={(event) => setCentreForm({ ...centreForm, latitude: event.target.value })} /><input required type="number" step="any" min="-180" max="180" placeholder="Longitude" value={centreForm.longitude} onChange={(event) => setCentreForm({ ...centreForm, longitude: event.target.value })} /></div><button className="button button-secondary" disabled={action === "centre"}>{action === "centre" ? "Saving…" : "Add collection centre"}</button></form>
          </div>}
        </section>

        <section className="panel efficiency-panel">
          <div className="panel-heading"><div><h2><Activity size={15} /> Collection efficiency</h2><p>Task completion trend from saved collection records</p></div><span className="mini-label">{analytics?.efficiency_pct == null ? "NO COMPLETIONS" : `${number(analytics.efficiency_pct, 1)}% COMPLETE`}</span></div>
          {analytics?.trend.length ? <div className="collection-chart"><ResponsiveContainer width="100%" height="100%"><LineChart data={analytics.trend} margin={{ top: 8, right: 12, bottom: 0, left: -20 }}><CartesianGrid stroke="rgba(166,198,177,.10)" vertical={false} /><XAxis dataKey="date" tick={{ fill: "#8c9d92", fontSize: 9 }} tickFormatter={(value) => value.slice(5)} axisLine={false} tickLine={false} /><YAxis allowDecimals={false} tick={{ fill: "#8c9d92", fontSize: 9 }} axisLine={false} tickLine={false} /><ChartTooltip contentStyle={{ background: "#102019", border: "1px solid rgba(166,198,177,.2)", borderRadius: 8, color: "#eef6ef", fontSize: 11 }} /><Line type="monotone" dataKey="completed" name="Completed" stroke="#4ed6a0" strokeWidth={2.5} dot={{ r: 3 }} /><Line type="monotone" dataKey="pending" name="Pending" stroke="#e8cd71" strokeWidth={2} dot={{ r: 3 }} /></LineChart></ResponsiveContainer></div> : <div className="planner-empty compact"><Activity size={18} /><span>Trend appears after task records are saved. No route distance is inferred from straight-line measurements.</span></div>}
          <div className="efficiency-note">{analytics?.note || "Collection trends use recorded task states only."} {analytics?.simulated && "Simulated demo records."}</div>
        </section>
      </div>

      <section className="panel task-panel history-planner-panel">
        <div className="panel-heading"><div><h2><Clock3 size={15} /> Latest routed plans</h2><p>Road distance and drive-time values from saved routing responses only</p></div><span className="mini-label">{routes.length} ROUTES</span></div>
        {routes.length ? <div className="route-history-list">{routes.slice(0, 5).map((planned) => <div className="route-history-row" key={planned.id}><span className="route-history-icon"><Route size={15} /></span><div><strong>{planned.id}</strong><small>{planned.bin_ids.length} stops · {planned.vehicle_id} → {planned.destination_id} · {localDate(planned.created_at)}</small></div><b>{number(planned.distance_meters / 1000, 1)} km · {number(planned.duration_seconds / 60)} min</b><span className={`source-badge ${planned.simulated ? "simulated" : ""}`}>{sourceLabel(planned)}</span></div>)}</div> : <div className="planner-empty compact">No road-network route has been saved. Routing outages never create estimated distance or travel-time values.</div>}
      </section>

      <div className="planner-integrity-footer"><span><WifiOff size={13} /> Sensor readings are real only when marked IOT SENSOR.</span><span><MapPin size={13} /> Vehicle coordinates are configured start points, not live GPS.</span><span><Activity size={13} /> Fill projection uses a trend calculation, not a learned prediction model.</span></div>
    </>}
  </>;
}
