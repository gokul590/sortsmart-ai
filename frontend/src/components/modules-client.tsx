"use client";

import dynamic from "next/dynamic";
import Link from "next/link";
import { ChangeEvent, FormEvent, useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Activity, ArrowDownToLine, ArrowRight, BarChart3, Camera, Check, CircleAlert, CircleHelp, CloudUpload, Database, FileImage, Leaf, MapPin, Recycle, ScanLine, Search, ShieldCheck, Sparkles, Sprout, Truck, Upload, WalletCards, X } from "lucide-react";
import { Area, AreaChart, CartesianGrid, ResponsiveContainer, Tooltip, XAxis, YAxis, Bar, BarChart } from "recharts";
import { QRCodeSVG } from "qrcode.react";
import { BrowserQRCodeReader, IScannerControls } from "@zxing/browser";
import { categoryInfo } from "@/lib/predictions";
import { addHistory, getClientId, ScanRecord, useScanHistory, WasteCategory } from "@/lib/scans";
import { API_BASE, BinRecord, CentreRecord, CollectionRecord, collectionRequest, collectionToken, moduleRequest, RouteRecord, VehicleRecord } from "@/lib/module-api";
import type { PublicCommunityReport } from "@/components/community-report-map";

const DigitalTwinScene = dynamic(() => import("@/components/digital-twin-scene"), { ssr: false, loading: () => <div className="module-map-empty">Preparing the interactive city scene…</div> });
const CommunityReportMap = dynamic(() => import("@/components/community-report-map"), { ssr: false, loading: () => <div className="module-map-empty">Loading moderated reports…</div> });

export type ModuleSlug = "command-center" | "digital-twin" | "value-recovery" | "quality-inspector" | "recycle-connect" | "carbon-intelligence" | "waste-forecasting" | "qr-disposal" | "community-ecowatch" | "ai-research-lab" | "eco-champion";

const modules: { slug: ModuleSlug; number: string; title: string; description: string; href: string }[] = [
  { slug: "digital-twin", number: "16", title: "Smart city digital twin", description: "Explore bins, vehicles and collection centres in an interactive 3D city view.", href: "/digital-twin" },
  { slug: "value-recovery", number: "17", title: "Waste value recovery", description: "Review collected volumes and material recovery data without inventing prices or weights.", href: "/value-recovery" },
  { slug: "quality-inspector", number: "18", title: "Waste quality inspector", description: "Use the supported image classifier and see where contamination checks are not available.", href: "/quality-inspector" },
  { slug: "recycle-connect", number: "19", title: "RecycleConnect marketplace", description: "Search admin-approved recycler listings and send a facility enquiry.", href: "/recycle-connect" },
  { slug: "carbon-intelligence", number: "20", title: "Carbon impact intelligence", description: "Review collection records and the factors needed for a defensible impact estimate.", href: "/carbon-intelligence" },
  { slug: "waste-forecasting", number: "21", title: "Waste generation forecasting", description: "Check available historical records and forecasting model readiness.", href: "/waste-forecasting" },
  { slug: "qr-disposal", number: "22", title: "QR smart disposal assistant", description: "Create a scannable disposal guide or scan a SortSmart QR code.", href: "/qr-disposal" },
  { slug: "community-ecowatch", number: "23", title: "Community EcoWatch", description: "Submit a report for review and view approved reports on a privacy-aware map.", href: "/community-ecowatch" },
  { slug: "ai-research-lab", number: "24", title: "Explainable AI research lab", description: "Explore genuine held-out classification results and the model’s limits.", href: "/ai-research-lab" },
  { slug: "eco-champion", number: "25", title: "Eco Champion", description: "Learn through short sorting challenges and keep progress on this device.", href: "/eco-champion" },
  { slug: "voice-assistant" as ModuleSlug, number: "26", title: "AI Voice Waste Assistant", description: "Ask waste-sorting questions with optional voice input and spoken guidance.", href: "/voice-assistant" },
  { slug: "municipality-portal" as ModuleSlug, number: "27", title: "Government & Municipality Portal", description: "Role-protected monitoring for bins, collections, and community reports.", href: "/municipality-portal" },
  { slug: "sorting-simulator" as ModuleSlug, number: "28", title: "Automated Waste Sorting Simulator", description: "Classify uploaded items and visualize their broad sorting lanes.", href: "/sorting-simulator" },
  { slug: "certificate-generator" as ModuleSlug, number: "29", title: "Sustainability Certificate Generator", description: "Issue admin-approved certificates with public ID verification.", href: "/certificate-generator" },
  { slug: "security-center" as ModuleSlug, number: "30", title: "Security & Audit Center", description: "Review recorded administrative actions and manage staff sessions.", href: "/security-center" },
];

const moduleVisuals: Record<ModuleSlug, { image: string; alt: string; label: string }> = {
  "command-center": { image: "/municipality-control-room.jpg", alt: "Waste operations monitoring centre", label: "OPERATIONS OVERVIEW" },
  "digital-twin": { image: "/collection-truck.jpg", alt: "Municipal collection truck serving a clean city", label: "SMART CITY OPERATIONS" },
  "value-recovery": { image: "/recyclables-materials.jpg", alt: "Recovered paper, glass and plastic materials sorted for recycling", label: "CIRCULAR MATERIAL RECOVERY" },
  "quality-inspector": { image: "/recycling-plant.jpg", alt: "Industrial waste inspection and sorting conveyor", label: "WASTE QUALITY" },
  "recycle-connect": { image: "/smart-bins.jpg", alt: "Modern recycling stations in a landscaped public space", label: "RECYCLING NETWORK" },
  "carbon-intelligence": { image: "/collection-truck.jpg", alt: "Low-emission municipal waste collection vehicle", label: "ENVIRONMENTAL INTELLIGENCE" },
  "waste-forecasting": { image: "/municipality-control-room.jpg", alt: "Operations dashboard for city waste planning", label: "DATA & FORECASTING" },
  "qr-disposal": { image: "/smart-bins.jpg", alt: "Clearly marked smart waste bins", label: "SMART DISPOSAL" },
  "community-ecowatch": { image: "/collection-truck.jpg", alt: "Community waste collection in a green city", label: "COMMUNITY REPORTING" },
  "ai-research-lab": { image: "/recycling-plant.jpg", alt: "Waste materials moving through a modern sorting facility", label: "MODEL RESEARCH" },
  "eco-champion": { image: "/recyclables-materials.jpg", alt: "Clean separated recyclable materials", label: "SUSTAINABILITY LEARNING" },
};
export default function ModulesClient({ module }: { module: ModuleSlug }) {
  const content = module === "command-center" ? <CommandCenter /> :
    module === "digital-twin" ? <DigitalTwinPage /> :
    module === "value-recovery" ? <ValueRecoveryPage /> :
    module === "quality-inspector" ? <QualityInspectorPage /> :
    module === "recycle-connect" ? <RecycleConnectPage /> :
    module === "carbon-intelligence" ? <CarbonImpactPage /> :
    module === "waste-forecasting" ? <ForecastPage /> :
    module === "qr-disposal" ? <QrDisposalPage /> :
    module === "community-ecowatch" ? <CommunityEcoWatchPage /> :
    module === "ai-research-lab" ? <ResearchLabPage /> : <EcoChampionPage />;
  const visual = moduleVisuals[module];
  return <><section className="module-photo-hero"><img src={visual.image} alt={visual.alt}/><div><span>{visual.label}</span><h2>{visual.alt}</h2></div></section>{content}</>;
}

function ModuleHeading({ eyebrow, title, description, badge }: { eyebrow: string; title: string; description: string; badge?: string }) {
  return <div className="page-heading"><div><div className="eyebrow"><span className="eyebrow-line" /> {eyebrow}</div><h1>{title}</h1><p>{description}</p></div>{badge && <span className="tag">{badge}</span>}</div>;
}

function ModuleStat({ label, value, detail, icon: Icon = Activity }: { label: string; value: string | number; detail: string; icon?: typeof Activity }) {
  return <div className="analytics-kpi module-stat"><span><Icon size={13} /> {label}</span><strong>{value}</strong><small>{detail}</small></div>;
}

function ModuleNote({ title, children, tone = "info" }: { title: string; children: React.ReactNode; tone?: "info" | "warning" }) {
  return <div className={`module-note ${tone}`}><CircleHelp size={15} /><div><strong>{title}</strong><p>{children}</p></div></div>;
}

function ModuleError({ message }: { message: string }) {
  return <div className="error-banner" role="alert"><CircleAlert size={15} /><span>{message}</span></div>;
}

function LoadingCard({ text = "Loading recorded data…" }: { text?: string }) {
  return <div className="module-loading"><span className="status-dot" />{text}</div>;
}

function downloadCsv(filename: string, rows: string[][]) {
  const csv = rows.map((row) => row.map((cell) => `"${String(cell ?? "").replace(/"/g, '""')}"`).join(",")).join("\n");
  const url = URL.createObjectURL(new Blob([csv], { type: "text/csv;charset=utf-8" }));
  const link = document.createElement("a");
  link.href = url; link.download = filename; link.click();
  window.setTimeout(() => URL.revokeObjectURL(url), 1000);
}

type CollectionAnalytics = {
  data_mode: "simulated" | "connected"; simulated: boolean; total_bins: number; requiring_collection: number;
  high_priority_bins: number; completed_collections: number; pending_collections: number; efficiency_pct: number | null;
};

function CommandCenter() {
  const { records } = useScanHistory();
  const [collection, setCollection] = useState<CollectionAnalytics | null>(null);
  const [modelInfo, setModelInfo] = useState<{ model_configured?: boolean; evaluation?: { accuracy?: number; macro_f1?: number } } | null>(null);
  const [approvedReports, setApprovedReports] = useState<number | null>(null);
  const [collectionUnavailable, setCollectionUnavailable] = useState(false);
  useEffect(() => {
    void collectionRequest<CollectionAnalytics>("/analytics").then(setCollection).catch(() => setCollectionUnavailable(true));
    void fetch(`${API_BASE}/api/model-info`, { cache: "no-store" }).then((response) => response.ok ? response.json() : null).then(setModelInfo).catch(() => setModelInfo(null));
    void moduleRequest<{ count: number }>("/community/reports").then((value) => setApprovedReports(value.count)).catch(() => setApprovedReports(null));
  }, []);
  const scanCounts = useMemo(() => {
    const counts: Record<WasteCategory, number> = { recyclable: 0, organic: 0, general: 0 };
    records.forEach((record) => { counts[record.category] += 1; });
    return { total: records.length, counts };
  }, [records]);
  return <>
    <ModuleHeading eyebrow="CENTRAL OPERATIONS" title="SortSmart AI Command Center" description="A shared view of classifier, collection, and community data available to this workspace." badge="CONNECTED MODULES" />
    <section className="module-stat-grid">
      <ModuleStat label="Model scans on this device" value={scanCounts.total} detail="Browser scan history" icon={ScanLine} />
      <ModuleStat label="Registered bins" value={collectionUnavailable ? "—" : collection?.total_bins ?? "…"} detail={collection?.simulated ? "Simulated collection records" : collection ? "Connected collection records" : "Waiting for collection API"} icon={Recycle} />
      <ModuleStat label="Open collections" value={collection?.pending_collections ?? "—"} detail="Pending, assigned, or in progress" icon={Truck} />
      <ModuleStat label="High-priority bins" value={collection?.high_priority_bins ?? "—"} detail="High and critical priority" icon={Activity} />
      <ModuleStat label="Completed collections" value={collection?.completed_collections ?? "—"} detail="Completion status only" icon={Check} />
      <ModuleStat label="Approved community reports" value={approvedReports ?? "—"} detail="Only moderated reports appear here" icon={MapPin} />
      <ModuleStat label="Held-out model accuracy" value={modelInfo?.evaluation?.accuracy != null ? `${(modelInfo.evaluation.accuracy * 100).toFixed(1)}%` : "—"} detail="Saved classifier evaluation report" icon={BarChart3} />
      <ModuleStat label="Waste forecasts" value="Not configured" detail="No trained time-series model" icon={CircleHelp} />
      <ModuleStat label="Carbon impact" value="—" detail="Verified regional factors are not configured" icon={Leaf} />
    </section>
    <section className="panel command-category-panel"><div className="panel-heading"><div><h2>Classification results</h2><p>Actual model predictions saved in this browser</p></div><span className="mini-label">{scanCounts.total} SCANS</span></div><div className="command-category-mix">{(["recyclable", "organic", "general"] as const).map((category) => <div key={category}><span>{categoryInfo[category].label}</span><strong>{scanCounts.counts[category]}</strong><div className="category-progress"><span style={{ width: `${scanCounts.total ? scanCounts.counts[category] / scanCounts.total * 100 : 0}%` }} /></div></div>)}</div></section>
    {collection?.simulated && <ModuleNote title="Demo collection records are simulated">Bin and collection activity comes from the local SQLite sample workspace. It is not live IoT or workforce data.</ModuleNote>}
    {collectionUnavailable && <ModuleNote title="Collection API unavailable" tone="warning">Collection statistics are hidden until the FastAPI service is reachable and, in connected mode, an authorized user signs in.</ModuleNote>}
    <section className="panel module-section">
      <div className="panel-heading"><div><h2>Project modules</h2><p>Open a workspace to inspect its data, tools, and current limits.</p></div><span className="mini-label">16—30</span></div>
      <div className="module-link-grid">{modules.map((item) => <Link key={item.slug} href={item.href} className="module-link-card"><span className="module-link-number">MODULE {item.number}</span><strong>{item.title}<ArrowRight size={14} /></strong><p>{item.description}</p></Link>)}</div>
    </section>
  </>;
}

function DigitalTwinPage() {
  const [bins, setBins] = useState<BinRecord[]>([]);
  const [vehicles, setVehicles] = useState<VehicleRecord[]>([]);
  const [centres, setCentres] = useState<CentreRecord[]>([]);
  const [routes, setRoutes] = useState<RouteRecord[]>([]);
  const [mode, setMode] = useState("");
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const refresh = useCallback(async () => {
    setLoading(true); setError("");
    try {
      const [binData, vehicleData, centreData, routeData] = await Promise.all([
        collectionRequest<{ bins: BinRecord[]; data_mode: string }>("/bins"),
        collectionRequest<{ vehicles: VehicleRecord[] }>("/vehicles"),
        collectionRequest<{ centres: CentreRecord[] }>("/centres"),
        collectionRequest<{ routes: RouteRecord[] }>("/routes"),
      ]);
      setBins(binData.bins); setVehicles(vehicleData.vehicles); setCentres(centreData.centres); setRoutes(routeData.routes);
      setMode(binData.data_mode);
    } catch (reason) { setError(reason instanceof Error ? reason.message : "Could not load collection records."); }
    finally { setLoading(false); }
  }, []);
  useEffect(() => { void refresh(); }, [refresh]);
  const critical = bins.filter((bin) => bin.fill_pct >= 90).length;
  const twinRoutes = routes.filter((route) => (route.geometry?.coordinates?.length || 0) > 1);
  return <>
    <ModuleHeading eyebrow="MODULE 16 · OPERATIONS VIEW" title="Smart city digital twin" description="Explore collection records in an orbitable 3D view. Only recorded bins, vehicles, centres, and saved routes are shown as operational assets." badge={mode === "simulated" ? "SIMULATED DEMO DATA" : mode === "connected" ? "CONNECTED RECORDS" : "DATA SOURCE CHECKING"} />
    <section className="module-stat-grid twin-stats"><ModuleStat label="Bins" value={loading ? "…" : bins.length} detail="Recorded planner inventory" icon={Recycle} /><ModuleStat label="At critical fill" value={loading ? "…" : critical} detail="90%+ of configured capacity" icon={Activity} /><ModuleStat label="Vehicles" value={loading ? "…" : vehicles.length} detail="Configured start points, not GPS" icon={Truck} /><ModuleStat label="Saved road routes" value={loading ? "…" : twinRoutes.length} detail="Only actual routing responses" icon={MapPin} /></section>
    <section className="panel digital-twin-panel"><div className="panel-heading"><div><h2>Interactive 3D city view</h2><p>Drag to orbit · scroll to zoom · drag a bin or vehicle into view</p></div><button type="button" className="button button-secondary" onClick={() => void refresh()}>Refresh data</button></div>
      {loading ? <LoadingCard text="Loading bins, vehicles, centres, and saved routes…" /> : error ? <ModuleError message={error} /> : bins.length || vehicles.length || centres.length ? <DigitalTwinScene bins={bins} vehicles={vehicles} centres={centres} routes={twinRoutes} /> : <div className="module-map-empty">No city assets are registered in the current collection workspace.</div>}
      <div className="twin-legend"><span><i className="legend-dot critical-dot" /> Critical fill</span><span><i className="legend-dot high-dot" /> High fill</span><span><i className="legend-dot medium-dot" /> Medium fill</span><span><i className="legend-dot low-dot" /> Lower fill</span><span><i className="legend-dot vehicle-dot" /> Vehicle record</span><span><i className="legend-dot centre-dot" /> Collection centre</span></div>
    </section>
    <ModuleNote title="How to read this twin">The street grid and buildings are schematic visual context, not road GIS or city footprints. Bin colors show the recorded fill percentage. Vehicle positions are configured start points, not live GPS. {mode === "simulated" ? "Current assets are clearly marked as local simulated samples." : "Live assets require an authorized connected collection workspace."}</ModuleNote>
  </>;
}

type RecoverySummary = {
  data_mode: string; completed_collection_count: number; completed_collection_volume_liters: number;
  volume_by_category_liters: Record<string, number>; estimated_recovered_kg: number | null;
  material_value: number | null; market_price_source: string | null; note: string;
};

type PeriodSummary = { period: string; completed_collections: number; volume_liters: number };

function ValueRecoveryPage() {
  const [summary, setSummary] = useState<RecoverySummary | null>(null);
  const [error, setError] = useState("");
  useEffect(() => { void moduleRequest<RecoverySummary>("/recovery-summary").then(setSummary).catch((reason) => setError(reason instanceof Error ? reason.message : "Could not load recorded collections.")); }, []);
  const chartData = useMemo(() => Object.entries(summary?.volume_by_category_liters || {}).map(([category, liters]) => ({ category: categoryInfo[category as keyof typeof categoryInfo]?.label || category, liters })), [summary]);
  return <>
    <ModuleHeading eyebrow="MODULE 17 · MATERIALS" title="Waste value recovery engine" description="Review completed collection volumes and the extra records needed before estimating recovered mass or material value." badge={summary?.data_mode === "simulated" ? "SIMULATED COLLECTIONS" : "RECORDED COLLECTIONS"} />
    {error && <ModuleError message={error} />}
    {!summary && !error ? <LoadingCard /> : <>
      <section className="module-stat-grid"><ModuleStat label="Completed collections" value={summary?.completed_collection_count ?? "—"} detail="Recorded as completed" icon={Truck} /><ModuleStat label="Collected volume" value={summary ? `${summary.completed_collection_volume_liters.toLocaleString()} L` : "—"} detail="Liters from collection records" icon={Recycle} /><ModuleStat label="Verified recovered mass" value="Not available" detail="Weighed material data is not configured" icon={Database} /><ModuleStat label="Market value" value="Not available" detail="No verified local price source configured" icon={WalletCards} /></section>
      <div className="analytics-grid module-section">
        <section className="panel"><div className="panel-heading"><div><h2>Completed volume by category</h2><p>Collection volume does not confirm recycling or recovery.</p></div><span className="mini-label">LITERS</span></div>
          {chartData.some((item) => item.liters > 0) ? <div className="chart-large"><ResponsiveContainer width="100%" height="100%"><BarChart data={chartData} margin={{ top: 10, right: 12, left: -16, bottom: 0 }}><CartesianGrid vertical={false} stroke="var(--stroke)" strokeDasharray="3 5" /><XAxis dataKey="category" axisLine={false} tickLine={false} tick={{ fill: "var(--faint)", fontSize: 9 }} /><YAxis axisLine={false} tickLine={false} tick={{ fill: "var(--faint)", fontSize: 9 }} /><Tooltip contentStyle={{ background: "var(--surface-raised)", border: "1px solid var(--stroke-strong)", borderRadius: 8, color: "var(--text)", fontSize: 10 }} /><Bar dataKey="liters" name="Completed volume (L)" fill="var(--green)" radius={[5, 5, 0, 0]} /></BarChart></ResponsiveContainer></div> : <div className="module-map-empty">No completed collection volumes are available.</div>}
        </section>
        <section className="panel module-copy-panel"><div className="panel-heading"><div><h2>Materials supported</h2><p>Current classifier output classes</p></div><span className="mini-label">3 CLASSES</span></div><div className="material-supported-list"><span><Recycle size={16} /> Recyclable · broad category</span><span><Sprout size={16} /> Organic · broad category</span><span><X size={16} /> General · broad category</span></div><p className="module-muted-copy">This model does not identify individual polymer, paper, metal, or glass types. A market estimate needs material-specific measured mass and a dated local price source.</p></section>
      </div>
      {summary && <ModuleNote title={summary.data_mode === "simulated" ? "Source: simulated local collection records" : "Source: connected collection records"}>{summary.note}</ModuleNote>}
      {summary && <div className="module-action-row"><button className="button button-secondary" onClick={() => downloadCsv("sortsmart-material-recovery.csv", [["category", "completed_collection_volume_liters", "recovered_kg", "market_value", "market_price_source"], ...chartData.map((item) => [item.category, String(summary.volume_by_category_liters[Object.keys(categoryInfo).find((key) => categoryInfo[key as keyof typeof categoryInfo].label === item.category) || item.category] || 0), "not configured", "not configured", "not configured"])] )}><ArrowDownToLine size={14} /> Download recovery summary</button></div>}
    </>}
  </>;
}

function CarbonImpactPage() {
  const [summary, setSummary] = useState<{ data_mode: string; completed_collection_count: number; completed_collection_volume_liters: number; unattributed_completed_count: number; monthly_report: PeriodSummary[]; yearly_report: PeriodSummary[]; estimated_avoided_emissions_kg_co2e: number | null; emission_factor_source: string | null; method: string } | null>(null);
  const [period, setPeriod] = useState<"monthly" | "yearly">("monthly");
  const [error, setError] = useState("");
  useEffect(() => { void moduleRequest<NonNullable<typeof summary>>("/carbon-summary").then(setSummary).catch((reason) => setError(reason instanceof Error ? reason.message : "Could not load collection records.")); }, []);
  const periodRows = period === "monthly" ? summary?.monthly_report || [] : summary?.yearly_report || [];
  return <>
    <ModuleHeading eyebrow="MODULE 20 · SUSTAINABILITY" title="Carbon impact intelligence" description="Track completed collection records and see whether verified factors are available for an environmental estimate." badge={summary?.data_mode === "simulated" ? "SIMULATED COLLECTIONS" : "RECORDED COLLECTIONS"} />
    {error && <ModuleError message={error} />}
    {!summary && !error ? <LoadingCard /> : <>
      <section className="module-stat-grid"><ModuleStat label="Completed collection records" value={summary?.completed_collection_count ?? "—"} detail="Recorded activity only" icon={Truck} /><ModuleStat label="Completed volume" value={summary ? `${summary.completed_collection_volume_liters.toLocaleString()} L` : "—"} detail="Volume is not converted to mass" icon={Recycle} /><ModuleStat label="Avoided emissions" value="Not calculated" detail="No verified factor set configured" icon={Leaf} /><ModuleStat label="Emission-factor source" value="Not configured" detail="No source is attached to this workspace" icon={Database} /></section>
      <section className="panel module-section"><div className="panel-heading"><div><h2>Collection records by period</h2><p>Monthly and yearly totals; carbon is not calculated.</p></div><div className="period-toggle"><button className={period === "monthly" ? "active" : ""} onClick={() => setPeriod("monthly")}>Monthly</button><button className={period === "yearly" ? "active" : ""} onClick={() => setPeriod("yearly")}>Yearly</button></div></div><div className="table-wrap"><table className="history-table"><thead><tr><th>PERIOD</th><th>COMPLETED COLLECTIONS</th><th>RECORDED VOLUME</th><th>AVOIDED CO₂e</th></tr></thead><tbody>{periodRows.map((row) => <tr key={row.period}><td>{row.period}</td><td>{row.completed_collections}</td><td>{row.volume_liters.toLocaleString()} L</td><td>Not calculated</td></tr>)}</tbody></table>{periodRows.length === 0 && <div className="module-map-empty">No completed collection timestamps are available for period reporting.</div>}</div></section>
      <section className="panel module-section"><div className="panel-heading"><div><h2>Calculation readiness</h2><p>Required inputs before this project can report an environmental impact.</p></div><span className="mini-label">NO CO₂e ESTIMATE</span></div><div className="readiness-list"><ReadinessItem done={Boolean(summary?.completed_collection_count)} title="Completed collection activity" text="Read from collection task records." /><ReadinessItem done={false} title="Recovered material mass" text="Weighed material quantities are not stored in the current collection records." /><ReadinessItem done={false} title="Verified regional emission factor" text="No factor value, geography, version, or source citation is configured." />{Boolean(summary?.unattributed_completed_count) && <ReadinessItem done={false} title="Completed records missing a completion date" text={`${summary?.unattributed_completed_count} records cannot be assigned to a reporting month or year.`} />}</div></section>
      {summary && <ModuleNote title="Method and source">{summary.method} {summary.data_mode === "simulated" ? "The current collection records are simulated examples." : "The collection records are from the connected workspace."}</ModuleNote>}
      {summary && <div className="module-action-row"><button className="button button-secondary" onClick={() => downloadCsv(`sortsmart-carbon-${period}-report.csv`, [["period", "completed_collections", "recorded_collection_volume_liters", "avoided_emissions_kg_co2e", "emission_factor_source"], ...periodRows.map((row) => [row.period, String(row.completed_collections), String(row.volume_liters), "not calculated", "not configured"]), ["method", summary.method, "", "", ""]])}><ArrowDownToLine size={14} /> Download {period} report</button><span className="module-small-print">Reports include collection totals and state that carbon savings are not calculated.</span></div>}
    </>}
  </>;
}

function ReadinessItem({ done, title, text }: { done: boolean; title: string; text: string }) {
  return <div className="readiness-item"><span className={done ? "ready-check" : "ready-missing"}>{done ? <Check size={13} /> : <CircleHelp size={13} />}</span><div><strong>{title}</strong><p>{text}</p></div><span className="readiness-status">{done ? "AVAILABLE" : "MISSING"}</span></div>;
}

function ForecastPage() {
  const [ready, setReady] = useState<{ data_mode: string; trained_forecast_model_available: boolean; available_completed_records: number; forecast: null; message: string } | null>(null);
  const [collections, setCollections] = useState<CollectionRecord[]>([]);
  const [error, setError] = useState("");
  useEffect(() => {
    void Promise.all([moduleRequest<typeof ready extends infer T ? NonNullable<T> : never>("/forecast-readiness"), collectionRequest<{ collections: CollectionRecord[] }>("/collections")]).then(([result, tasks]) => { setReady(result); setCollections(tasks.collections); }).catch((reason) => setError(reason instanceof Error ? reason.message : "Could not load collection history."));
  }, []);
  const completed = collections.filter((row) => row.status === "completed");
  return <>
    <ModuleHeading eyebrow="MODULE 21 · TIME SERIES" title="Waste generation forecasting" description="Review the historical collection records that could support a forecast and check whether a trained forecasting model exists." badge={ready?.data_mode === "simulated" ? "SIMULATED HISTORY" : "RECORDED HISTORY"} />
    {error && <ModuleError message={error} />}
    {!ready && !error ? <LoadingCard /> : <>
      <section className="module-stat-grid"><ModuleStat label="Completed history rows" value={ready?.available_completed_records ?? "—"} detail="Rows with completion timestamps" icon={Database} /><ModuleStat label="Trained forecast model" value="Not configured" detail="No time-series model is installed" icon={Activity} /><ModuleStat label="Daily forecast" value="Unavailable" detail="No model output generated" icon={BarChart3} /><ModuleStat label="Confidence interval" value="Unavailable" detail="No forecast to quantify" icon={CircleHelp} /></section>
      <section className="panel module-section"><div className="panel-heading"><div><h2>Recorded collection history</h2><p>Actual or simulated status is retained for every row.</p></div><span className="mini-label">{completed.length} COMPLETED</span></div><div className="table-wrap"><table className="history-table"><thead><tr><th>RECORD</th><th>CATEGORY</th><th>VOLUME</th><th>COMPLETED</th><th>SOURCE</th></tr></thead><tbody>{completed.map((row) => <tr key={row.id}><td>{row.id}</td><td>{row.category || "—"}</td><td>{row.volume_liters != null ? `${row.volume_liters.toLocaleString()} L` : "—"}</td><td>{row.completed_at ? new Date(row.completed_at).toLocaleDateString() : "—"}</td><td>{row.simulated ? "Simulated" : "Recorded"}</td></tr>)}</tbody></table>{completed.length === 0 && <div className="module-map-empty">No completed collection history is available to review.</div>}</div></section>
      <ModuleNote title="No forecast is being shown">{ready?.message || "A trained forecasting model is required. The current image classifier predicts waste categories and is not a waste-generation forecasting model."}</ModuleNote>
    </>}
  </>;
}

type EvaluationReport = { model?: string; evaluation_split?: string; accuracy?: number; macro_f1?: number; class_names?: string[]; per_class?: Record<string, { precision: number; recall: number; f1: number; support: number }>; confusion_matrix?: number[][]; dataset_source?: { source?: string; source_url?: string; license?: string; total_images?: number } };

function ResearchLabPage() {
  const [modelInfo, setModelInfo] = useState<{ model_configured?: boolean; class_names?: string[]; evaluation?: EvaluationReport | null } | null>(null);
  const [error, setError] = useState("");
  useEffect(() => { void fetch(`${API_BASE}/api/model-info`, { cache: "no-store" }).then((response) => { if (!response.ok) throw new Error(`Model API returned ${response.status}.`); return response.json(); }).then(setModelInfo).catch((reason) => setError(reason instanceof Error ? reason.message : "Model evaluation could not be loaded.")); }, []);
  const evaluation = modelInfo?.evaluation;
  const names = evaluation?.class_names || [];
  return <>
    <ModuleHeading eyebrow="MODULE 24 · MODEL EVALUATION" title="Explainable AI research lab" description="Inspect the saved held-out classification report and distinguish measured evaluation metrics from unsupported research features." badge="CLASSIFICATION MODEL" />
    {error && <ModuleError message={error} />}
    {!modelInfo && !error ? <LoadingCard /> : evaluation ? <>
      {!modelInfo?.model_configured && <ModuleNote title="Evaluation file loaded; live inference model is not configured" tone="warning">The metrics below are from the saved held-out evaluation report. They do not prove that a model is currently available for new scans.</ModuleNote>}
      <section className="module-stat-grid"><ModuleStat label="Held-out test accuracy" value={evaluation.accuracy != null ? `${(evaluation.accuracy * 100).toFixed(1)}%` : "—"} detail={evaluation.evaluation_split || "Saved evaluation report"} icon={Check} /><ModuleStat label="Macro F1" value={evaluation.macro_f1 != null ? `${(evaluation.macro_f1 * 100).toFixed(1)}%` : "—"} detail="Mean across the three classes" icon={Activity} /><ModuleStat label="Object detection mAP" value="Not applicable" detail="This is an image classifier, not detector" icon={CircleHelp} /><ModuleStat label="Inference speed" value="Not recorded" detail="No latency benchmark in evaluation file" icon={Activity} /></section>
      <div className="analytics-grid module-section"><section className="panel"><div className="panel-heading"><div><h2>Per-class test metrics</h2><p>Precision, recall, F1, and held-out support.</p></div><span className="mini-label">REAL EVALUATION</span></div><div className="table-wrap"><table className="history-table"><thead><tr><th>CLASS</th><th>PRECISION</th><th>RECALL</th><th>F1</th><th>SUPPORT</th></tr></thead><tbody>{names.map((name) => { const row = evaluation.per_class?.[name]; return <tr key={name}><td>{categoryInfo[name as keyof typeof categoryInfo]?.label || name}</td><td>{row ? `${(row.precision * 100).toFixed(1)}%` : "—"}</td><td>{row ? `${(row.recall * 100).toFixed(1)}%` : "—"}</td><td>{row ? `${(row.f1 * 100).toFixed(1)}%` : "—"}</td><td>{row?.support ?? "—"}</td></tr>; })}</tbody></table></div></section>
        <section className="panel"><div className="panel-heading"><div><h2>Confusion matrix</h2><p>Rows are true labels; columns are predicted labels.</p></div><span className="mini-label">COUNT</span></div>{evaluation.confusion_matrix?.length ? <div className="table-wrap"><table className="history-table confusion-table"><thead><tr><th>TRUE ↓ / PREDICTED →</th>{names.map((name) => <th key={name}>{categoryInfo[name as keyof typeof categoryInfo]?.label || name}</th>)}</tr></thead><tbody>{evaluation.confusion_matrix.map((row, index) => <tr key={names[index] || index}><td>{categoryInfo[names[index] as keyof typeof categoryInfo]?.label || names[index]}</td>{row.map((count, column) => <td key={column} className={index === column ? "matrix-correct" : ""}>{count}</td>)}</tr>)}</tbody></table></div> : <div className="module-map-empty">No confusion matrix in the evaluation file.</div>}</section></div>
      <section className="panel module-section"><div className="panel-heading"><div><h2>Model card</h2><p>Architecture and evaluation provenance</p></div><span className="mini-label">VERSION NOT TAGGED</span></div><div className="model-card-grid"><div><small>ARCHITECTURE</small><strong>{evaluation.model || "Not recorded"}</strong></div><div><small>DATASET</small><strong>{evaluation.dataset_source?.source || "Not recorded"}</strong></div><div><small>LICENSE</small><strong>{evaluation.dataset_source?.license || "Not recorded"}</strong></div><div><small>GRAD-CAM</small><strong>Not implemented</strong></div><div><small>MODEL VERSION</small><strong>Not recorded in model card</strong></div><div><small>TEST SOURCE</small><strong>{evaluation.dataset_source?.total_images ? `${evaluation.dataset_source.total_images.toLocaleString()} source images; held-out split metrics shown above` : evaluation.evaluation_split || "Not recorded"}</strong></div></div>{evaluation.dataset_source?.source_url && <a className="text-link module-source-link" href={evaluation.dataset_source.source_url} target="_blank" rel="noreferrer">View dataset source <ArrowRight size={13} /></a>}</section>
      <ModuleNote title="Interpretation limit">Confidence is the model’s score for one of three broad classes. It is not a calibrated probability of successful recycling, and the metrics describe the held-out dataset rather than every local waste stream.</ModuleNote>
    </> : <ModuleNote title="No evaluation report available" tone="warning">The API returned no saved evaluation data. Train and evaluate the classifier before displaying model-performance metrics.</ModuleNote>}
  </>;
}

type QualityResult = { predicted_class: WasteCategory; confidence: number; uncertain: boolean; probabilities?: Record<string, number>; disposal_recommendation?: string };

function QualityInspectorPage() {
  const [file, setFile] = useState<File | null>(null);
  const [preview, setPreview] = useState("");
  const [result, setResult] = useState<QualityResult | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const inputRef = useRef<HTMLInputElement>(null);
  useEffect(() => () => { if (preview) URL.revokeObjectURL(preview); }, [preview]);
  function chooseImage(next?: File) {
    if (!next) return;
    setResult(null); setError("");
    if (!["image/jpeg", "image/png", "image/webp"].includes(next.type)) { setFile(null); setPreview(""); setError("Choose a JPG, PNG, or WEBP image."); return; }
    if (next.size > 8 * 1024 * 1024) { setFile(null); setPreview(""); setError("Choose an image smaller than 8 MB."); return; }
    setFile(next); setPreview(URL.createObjectURL(next));
  }
  async function analyze(event: FormEvent) {
    event.preventDefault();
    if (!file) { setError("Choose an image first."); return; }
    setBusy(true); setError(""); setResult(null);
    try {
      const body = new FormData(); body.append("file", file);
      const response = await fetch(`${API_BASE}/api/predict`, { method: "POST", headers: { "X-Client-ID": getClientId() }, body });
      const payload = await response.json().catch(() => ({}));
      if (!response.ok) {
        const detail = payload.detail && typeof payload.detail === "object" ? payload.detail.message : payload.detail;
        throw new Error(typeof detail === "string" ? detail : `The classifier returned ${response.status}.`);
      }
      if (!["recyclable", "organic", "general"].includes(payload.predicted_class) || !Number.isFinite(Number(payload.confidence))) throw new Error("The model returned an invalid classification.");
      const prediction: QualityResult = { predicted_class: payload.predicted_class, confidence: Number(payload.confidence), uncertain: Boolean(payload.uncertain), probabilities: payload.probabilities, disposal_recommendation: payload.disposal_recommendation };
      const guidance = prediction.disposal_recommendation || categoryInfo[prediction.predicted_class].guidance;
      const record: ScanRecord = { id: crypto.randomUUID?.() || `scan-${Date.now()}`, category: prediction.predicted_class, confidence: prediction.confidence, guidance, createdAt: new Date().toISOString(), filename: file.name, source: "model" };
      addHistory(record);
      setResult(prediction);
    } catch (reason) { setError(reason instanceof Error ? reason.message : "The image could not be analyzed."); }
    finally { setBusy(false); }
  }
  const classification = result ? categoryInfo[result.predicted_class] : null;
  return <>
    <ModuleHeading eyebrow="MODULE 18 · PHOTO REVIEW" title="Waste quality inspector" description="Run the supported three-class image model and review its limits before assessing a waste stream." badge="CLASSIFIER: RECYCLABLE · ORGANIC · GENERAL" />
    <form className="quality-layout" onSubmit={analyze}>
      <section className="panel quality-form-panel"><div className="panel-heading"><div><h2>Choose a waste image</h2><p>One item in clear light gives the broad classifier the best chance.</p></div><span className="mini-label">MAX 8 MB</span></div>
        <input className="module-file-input" ref={inputRef} type="file" accept="image/jpeg,image/png,image/webp" onChange={(event: ChangeEvent<HTMLInputElement>) => chooseImage(event.target.files?.[0])} aria-label="Choose a waste image" />
        {preview ? <div className="quality-image-preview"><img src={preview} alt="Selected waste for quality review" /><button type="button" className="button button-secondary" onClick={() => { setFile(null); setPreview(""); setResult(null); }}>Remove image</button></div> : <button type="button" className="quality-dropzone" onClick={() => inputRef.current?.click()}><span className="upload-icon"><CloudUpload size={20} /></span><strong>Choose an image</strong><small>JPG, PNG, or WEBP · 8 MB maximum</small></button>}
        <div className="module-action-row"><button type="submit" className="button button-primary" disabled={!file || busy}>{busy ? "Analyzing image…" : "Run image classification"}<ArrowRight size={14} /></button></div>
        {error && <ModuleError message={error} />}
        {result && classification && <div className="quality-result-card" aria-live="polite"><div className="eyebrow"><span className="eyebrow-line" /> MODEL CLASSIFICATION</div><h2>{classification.label}</h2><p>{classification.title}</p><div className="confidence-row"><span>Model confidence</span><b>{Math.round(result.confidence * 100)}%</b></div><div className="confidence-track"><span style={{ width: `${Math.max(0, Math.min(100, result.confidence * 100))}%` }} /></div>{result.uncertain && <ModuleNote title="Low-confidence prediction" tone="warning">Treat this result as inconclusive. Retake a clearer photo or consult local sorting guidance.</ModuleNote>}<div className="result-guide"><Leaf size={15} /><span>{result.disposal_recommendation || classification.guidance}</span></div></div>}
      </section>
      <aside className="panel quality-limit-panel"><div className="panel-heading"><div><h2>Quality checks available</h2><p>Capabilities are limited to actual model outputs.</p></div><span className="mini-label">LIMITS</span></div><div className="quality-capability-list"><ReadinessItem done={Boolean(result)} title="Broad waste category" text="Provided by the trained image classifier after analysis." /><ReadinessItem done={false} title="Contamination detection" text="Not trained or evaluated in the current model." /><ReadinessItem done={false} title="Mixed-material detection" text="The classifier does not localize or separate materials." /><ReadinessItem done={false} title="Segregation quality score" text="No supported quality label or evaluation dataset is configured." /></div><ModuleNote title="What this result means">A category prediction can help with learning, but it does not inspect contamination, identify every component, or guarantee acceptance by a local facility.</ModuleNote></aside>
    </form>
  </>;
}

type Recycler = { id: string; name: string; location: string; accepted_materials: string[]; services: string; contact_email?: string | null; website?: string | null; status?: string; verified?: boolean };
type EnquiryState = { id: string; message: string; facility_id: string } | null;

function RecycleConnectPage() {
  const [facilities, setFacilities] = useState<Recycler[]>([]);
  const [adminFacilities, setAdminFacilities] = useState<Recycler[]>([]);
  const [role, setRole] = useState("");
  const [query, setQuery] = useState("");
  const [material, setMaterial] = useState("");
  const [selected, setSelected] = useState<Recycler | null>(null);
  const [notice, setNotice] = useState("");
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(true);
  const [formBusy, setFormBusy] = useState(false);
  const [enquiry, setEnquiry] = useState<EnquiryState>(null);
  const [enquiryMessage, setEnquiryMessage] = useState("");
  const [contactEmail, setContactEmail] = useState("");
  const [facilityDraft, setFacilityDraft] = useState({ name: "", location: "", accepted_materials: "", services: "", contact_email: "", website: "" });
  const refresh = useCallback(async () => {
    setLoading(true); setError("");
    try { const result = await moduleRequest<{ facilities: Recycler[] }>("/recyclers"); setFacilities(result.facilities); }
    catch (reason) { setError(reason instanceof Error ? reason.message : "Recycler directory could not be loaded."); }
    finally { setLoading(false); }
  }, []);
  useEffect(() => {
    void refresh();
    const token = collectionToken();
    if (token) void collectionRequest<{ username: string; role: string }>("/auth/session").then((session) => {
      setRole(session.role);
      if (session.role === "admin") void moduleRequest<{ facilities: Recycler[] }>("/recyclers/admin").then((result) => setAdminFacilities(result.facilities)).catch(() => undefined);
    }).catch(() => setRole(""));
  }, [refresh]);
  const filtered = useMemo(() => facilities.filter((facility) => {
    const haystack = `${facility.name} ${facility.location} ${facility.services}`.toLowerCase();
    return haystack.includes(query.trim().toLowerCase()) && (!material || facility.accepted_materials.some((item) => item.toLowerCase() === material.toLowerCase()));
  }), [facilities, query, material]);
  async function submitEnquiry(event: FormEvent) {
    event.preventDefault(); if (!enquiry) return;
    setFormBusy(true); setError(""); setNotice("");
    try {
      const result = await moduleRequest<{ accepted: boolean; message: string }>("/recyclers/enquiries", { method: "POST", body: JSON.stringify({ facility_id: enquiry.facility_id, message: enquiryMessage, contact_email: contactEmail || null }) });
      setNotice(result.message); setEnquiry(null); setEnquiryMessage(""); setContactEmail("");
    } catch (reason) { setError(reason instanceof Error ? reason.message : "Enquiry could not be sent."); }
    finally { setFormBusy(false); }
  }
  async function submitFacility(event: FormEvent) {
    event.preventDefault(); setFormBusy(true); setError(""); setNotice("");
    try {
      await moduleRequest("/recyclers", { method: "POST", body: JSON.stringify({ ...facilityDraft, accepted_materials: facilityDraft.accepted_materials.split(",").map((item) => item.trim()).filter(Boolean) }) });
      setNotice("Facility submitted for review. It will appear in public search only after approval.");
      setFacilityDraft({ name: "", location: "", accepted_materials: "", services: "", contact_email: "", website: "" });
      const result = await moduleRequest<{ facilities: Recycler[] }>("/recyclers/admin"); setAdminFacilities(result.facilities);
    } catch (reason) { setError(reason instanceof Error ? reason.message : "Facility could not be saved."); }
    finally { setFormBusy(false); }
  }
  async function reviewFacility(facility: Recycler, status: string) {
    try { await moduleRequest(`/recyclers/${encodeURIComponent(facility.id)}`, { method: "PATCH", body: JSON.stringify({ status }) }); const result = await moduleRequest<{ facilities: Recycler[] }>("/recyclers/admin"); setAdminFacilities(result.facilities); await refresh(); }
    catch (reason) { setError(reason instanceof Error ? reason.message : "Facility review failed."); }
  }
  return <>
    <ModuleHeading eyebrow="MODULE 19 · VERIFIED DIRECTORY" title="RecycleConnect marketplace" description="Search approved recycling facilities and accepted material categories. Listings are hidden until an administrator verifies them." badge="VERIFIED LISTINGS ONLY" />
    <section className="panel directory-toolbar"><label className="search-field"><Search size={13} /><input value={query} onChange={(event) => setQuery(event.target.value)} placeholder="Search facility or location" aria-label="Search recycler facilities" /></label><label className="select-field"><Recycle size={13} /><select value={material} onChange={(event) => setMaterial(event.target.value)} aria-label="Filter by accepted material"><option value="">All materials</option><option value="paper">Paper</option><option value="plastic">Plastic</option><option value="glass">Glass</option><option value="metal">Metal</option><option value="organic">Organic</option><option value="textile">Textile</option></select></label><span className="mini-label">{filtered.length} APPROVED</span></section>
    {error && <ModuleError message={error} />}{notice && <div className="success-banner"><Check size={14} />{notice}</div>}
    {loading ? <LoadingCard text="Loading approved recycling facilities…" /> : filtered.length ? <section className="recycler-grid">{filtered.map((facility) => <article key={facility.id} className="panel recycler-card"><div className="recycler-card-top"><span className="recycler-verified"><ShieldCheck size={14} /> ADMIN VERIFIED</span><h2>{facility.name}</h2><span className="recycler-location"><MapPin size={13} />{facility.location}</span></div><div className="material-chip-list">{facility.accepted_materials.map((item) => <span key={item}>{item}</span>)}</div><p>{facility.services}</p><div className="recycler-card-actions">{facility.website && <a className="button button-secondary" href={facility.website} target="_blank" rel="noreferrer">Facility website <ArrowRight size={13} /></a>}<button className="button button-primary" onClick={() => { setEnquiry({ id: "", message: "", facility_id: facility.id }); setEnquiryMessage(""); setNotice(""); }}>Send enquiry</button></div></article>)}</section> : <div className="panel module-empty-state"><span className="upload-icon"><Recycle size={19} /></span><h2>No verified facilities are listed yet</h2><p>Public results contain only facilities reviewed and approved by a project administrator. Try another search or ask an administrator to configure the directory.</p></div>}
    {enquiry && <section className="panel module-form-panel"><div className="panel-heading"><div><h2>Enquire with {facilities.find((facility) => facility.id === enquiry.facility_id)?.name}</h2><p>Share only the details needed for this enquiry. Email is optional.</p></div><button type="button" className="icon-button" aria-label="Close enquiry form" onClick={() => setEnquiry(null)}><X size={15} /></button></div><form className="module-form-grid" onSubmit={submitEnquiry}><label className="field-span">Message<textarea minLength={10} maxLength={2000} required value={enquiryMessage} onChange={(event) => setEnquiryMessage(event.target.value)} placeholder="Ask about accepted items or service availability." /></label><label>Optional email<input type="email" maxLength={254} value={contactEmail} onChange={(event) => setContactEmail(event.target.value)} placeholder="Only if you want a reply" /></label><div className="field-actions"><button className="button button-primary" disabled={formBusy}>{formBusy ? "Sending…" : "Submit enquiry"}</button></div></form></section>}
    {role === "admin" && <section className="panel module-form-panel"><div className="panel-heading"><div><h2>Admin: add a facility for review</h2><p>New records remain hidden from public search until approved.</p></div><span className="mini-label">ADMIN</span></div><form className="module-form-grid" onSubmit={submitFacility}><label>Facility name<input required minLength={2} maxLength={120} value={facilityDraft.name} onChange={(event) => setFacilityDraft({ ...facilityDraft, name: event.target.value })} /></label><label>Location / service area<input required minLength={2} maxLength={160} value={facilityDraft.location} onChange={(event) => setFacilityDraft({ ...facilityDraft, location: event.target.value })} /></label><label>Accepted materials<input required placeholder="paper, metal, glass" value={facilityDraft.accepted_materials} onChange={(event) => setFacilityDraft({ ...facilityDraft, accepted_materials: event.target.value })} /></label><label>Optional website<input type="url" placeholder="https://…" value={facilityDraft.website} onChange={(event) => setFacilityDraft({ ...facilityDraft, website: event.target.value })} /></label><label>Optional facility email<input type="email" value={facilityDraft.contact_email} onChange={(event) => setFacilityDraft({ ...facilityDraft, contact_email: event.target.value })} /></label><label className="field-span">Services<textarea required minLength={2} maxLength={600} value={facilityDraft.services} onChange={(event) => setFacilityDraft({ ...facilityDraft, services: event.target.value })} /></label><div className="field-actions"><button className="button button-primary" disabled={formBusy}>Add pending facility</button></div></form><AdminFacilityQueue facilities={adminFacilities} onReview={reviewFacility} /></section>}
    {!role && <ModuleNote title="Administrator workflow">Sign in with an authorized admin account on the <Link href="/collection-planner" className="text-link">Collection Planner</Link> to add and review facility records. No listings are seeded as real.</ModuleNote>}
  </>;
}

function AdminFacilityQueue({ facilities, onReview }: { facilities: Recycler[]; onReview: (facility: Recycler, status: string) => void }) {
  const pending = facilities.filter((facility) => facility.status === "pending");
  return <div className="admin-queue"><h3>Pending facility verification <span>{pending.length}</span></h3>{pending.length ? pending.map((facility) => <div className="admin-queue-row" key={facility.id}><div><strong>{facility.name}</strong><small>{facility.location} · {facility.accepted_materials.join(", ")}</small></div><button className="button button-secondary" onClick={() => onReview(facility, "approved")}>Approve</button><button className="button button-secondary" onClick={() => onReview(facility, "rejected")}>Reject</button></div>) : <p className="module-muted-copy">No facilities are pending review.</p>}</div>;
}

type AdminReport = PublicCommunityReport & { status: string; evidence_available?: boolean };

function CommunityEcoWatchPage() {
  const [reports, setReports] = useState<PublicCommunityReport[]>([]);
  const [adminReports, setAdminReports] = useState<AdminReport[]>([]);
  const [role, setRole] = useState("");
  const [category, setCategory] = useState("overflowing_bin");
  const [description, setDescription] = useState("");
  const [image, setImage] = useState<File | null>(null);
  const [locationConsent, setLocationConsent] = useState(false);
  const [location, setLocation] = useState<{ latitude: number; longitude: number } | null>(null);
  const [locationMessage, setLocationMessage] = useState("");
  const [loadTiles, setLoadTiles] = useState(false);
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState("");
  const [error, setError] = useState("");
  const refresh = useCallback(async () => {
    try { const result = await moduleRequest<{ reports: PublicCommunityReport[] }>("/community/reports"); setReports(result.reports); }
    catch (reason) { setError(reason instanceof Error ? reason.message : "Community reports could not be loaded."); }
  }, []);
  const refreshAdmin = useCallback(async () => {
    try { const result = await moduleRequest<{ reports: AdminReport[] }>("/community/reports/admin"); setAdminReports(result.reports); }
    catch (reason) { setError(reason instanceof Error ? reason.message : "Administrator review queue is unavailable."); }
  }, []);
  useEffect(() => {
    void refresh();
    if (collectionToken()) void collectionRequest<{ username: string; role: string }>("/auth/session").then((session) => { setRole(session.role); if (session.role === "admin") void refreshAdmin(); }).catch(() => setRole(""));
  }, [refresh, refreshAdmin]);
  function requestLocation() {
    setLocationMessage("");
    if (!locationConsent) { setLocationMessage("First confirm that you want to attach an approximate location to this report."); return; }
    if (!navigator.geolocation) { setLocationMessage("This browser does not provide location. You can submit without it."); return; }
    navigator.geolocation.getCurrentPosition((position) => {
      setLocation({ latitude: Math.round(position.coords.latitude * 1000) / 1000, longitude: Math.round(position.coords.longitude * 1000) / 1000 });
      setLocationMessage("Approximate location ready. It is rounded to about 100 m and submitted only with this report.");
    }, (reason) => setLocationMessage(reason.code === 1 ? "Location permission was not granted. You can submit without location." : "Location is unavailable. You can submit without it."), { enableHighAccuracy: false, timeout: 10000, maximumAge: 60000 });
  }
  async function submitReport(event: FormEvent) {
    event.preventDefault(); setBusy(true); setError(""); setNotice("");
    try {
      const body = new FormData(); body.set("category", category); body.set("description", description); body.set("location_consent", String(locationConsent));
      if (locationConsent && location) { body.set("latitude", String(location.latitude)); body.set("longitude", String(location.longitude)); }
      if (image) body.set("image", image);
      const result = await moduleRequest<{ accepted: boolean; status: string; message: string }>("/community/reports", { method: "POST", body });
      setNotice(result.message); setDescription(""); setImage(null); setLocation(null); setLocationConsent(false); setLocationMessage("");
      const fileInput = document.getElementById("community-evidence") as HTMLInputElement | null; if (fileInput) fileInput.value = "";
      await refresh(); if (role === "admin") await refreshAdmin();
    } catch (reason) { setError(reason instanceof Error ? reason.message : "Report could not be submitted."); }
    finally { setBusy(false); }
  }
  async function reviewReport(report: AdminReport, status: string) {
    try { await moduleRequest(`/community/reports/${encodeURIComponent(report.id)}`, { method: "PATCH", body: JSON.stringify({ status }) }); await refreshAdmin(); await refresh(); }
    catch (reason) { setError(reason instanceof Error ? reason.message : "Report review failed."); }
  }
  return <>
    <ModuleHeading eyebrow="MODULE 23 · COMMUNITY REPORTS" title="Community EcoWatch" description="Submit a report for review. Only approved reports with approximate locations appear on the public map." badge="REPORTS REQUIRE MODERATION" />
    {notice && <div className="success-banner"><Check size={14} />{notice}</div>}{error && <ModuleError message={error} />}
    <div className="community-layout">
      <section className="panel module-form-panel"><div className="panel-heading"><div><h2>Submit a community report</h2><p>Do not include faces, private addresses, or sensitive information in a photo.</p></div><span className="mini-label">PUBLIC REVIEW</span></div><form className="module-form-grid" onSubmit={submitReport}><label>Report type<select value={category} onChange={(event) => setCategory(event.target.value)}><option value="overflowing_bin">Overflowing bin</option><option value="litter">Litter</option><option value="missed_collection">Missed collection</option></select></label><label className="field-span">Description<textarea required minLength={10} maxLength={1000} value={description} onChange={(event) => setDescription(event.target.value)} placeholder="Describe what happened and where, without posting private details." /></label><label className="field-span upload-evidence-label"><span>Photo evidence (optional · max 4 MB)</span><input id="community-evidence" type="file" accept="image/jpeg,image/png,image/webp" onChange={(event) => setImage(event.target.files?.[0] || null)} />{image && <small>{image.name} · {(image.size / (1024 * 1024)).toFixed(2)} MB</small>}</label><div className="field-span location-consent-box"><label className="check-row"><input type="checkbox" checked={locationConsent} onChange={(event) => { setLocationConsent(event.target.checked); setLocation(null); setLocationMessage(""); }} /><span>I want to attach an approximate location. It will be rounded before saving and shared only with this report.</span></label><button type="button" className="button button-secondary" onClick={requestLocation} disabled={!locationConsent}><MapPin size={13} /> Use my approximate location</button>{location && <span className="location-ready"><Check size={12} />{location.latitude.toFixed(3)}, {location.longitude.toFixed(3)}</span>}{locationMessage && <small role="status">{locationMessage}</small>}</div><div className="field-span privacy-small">Location permission is optional. A photo and description are sent only when you submit the report. Unapproved reports are not public.</div><div className="field-actions"><button className="button button-primary" disabled={busy}>{busy ? "Submitting…" : "Submit for review"}<ArrowRight size={14} /></button></div></form></section>
      <section className="panel"><div className="panel-heading"><div><h2>Approved report map</h2><p>{reports.length} approved reports with approximate locations</p></div><button className="button button-secondary" onClick={() => setLoadTiles(!loadTiles)}>{loadTiles ? "Hide map tiles" : "Load map tiles"}</button></div><CommunityReportMap reports={reports} loadTiles={loadTiles} /></section>
    </div>
    {role === "admin" && <section className="panel module-section"><div className="panel-heading"><div><h2>Administrator review queue</h2><p>Approve appropriate reports before map publication.</p></div><span className="mini-label">{adminReports.filter((report) => report.status === "pending_review").length} PENDING</span></div><div className="admin-report-list">{adminReports.map((report) => <AdminReportCard key={report.id} report={report} onReview={reviewReport} />)}{!adminReports.length && <div className="module-map-empty">No reports are waiting for review.</div>}</div></section>}
    {!role && <ModuleNote title="Reports are moderated">Administrator review uses the authorized account configured for the Collection Planner. New reports remain pending and are not shown publicly until approved.</ModuleNote>}
  </>;
}

function AdminReportCard({ report, onReview }: { report: AdminReport; onReview: (report: AdminReport, status: string) => void }) {
  const [showEvidence, setShowEvidence] = useState(false);
  return <article className="admin-report-row"><div className="admin-report-main"><strong>{report.category.replace(/_/g, " ")}</strong><span className={`status-pill ${report.status}`}>{report.status.replace(/_/g, " ")}</span><p>{report.description}</p><small>{report.location ? `Approx. ${report.location.latitude.toFixed(3)}, ${report.location.longitude.toFixed(3)}` : "No location attached"} · {report.created_at ? new Date(report.created_at).toLocaleString() : "date unavailable"}</small>{report.evidence_available && <button className="text-link evidence-toggle" onClick={() => setShowEvidence(!showEvidence)}><FileImage size={13} />{showEvidence ? "Hide evidence" : "View evidence photo"}</button>}{showEvidence && report.evidence_available && <AdminEvidence reportId={report.id} />}</div><div className="admin-report-actions"><button className="button button-secondary" onClick={() => onReview(report, "approved")}>Approve</button><button className="button button-secondary" onClick={() => onReview(report, "rejected")}>Reject</button></div></article>;
}

function AdminEvidence({ reportId }: { reportId: string }) {
  const [url, setUrl] = useState("");
  const [error, setError] = useState("");
  useEffect(() => {
    let objectUrl = "";
    const token = collectionToken();
    if (!token) { setError("Admin sign-in is required to view evidence."); return; }
    void fetch(`${API_BASE}/api/modules/community/reports/${encodeURIComponent(reportId)}/evidence`, { headers: { Authorization: `Bearer ${token}` } }).then(async (response) => { if (!response.ok) throw new Error("Evidence could not be loaded."); objectUrl = URL.createObjectURL(await response.blob()); setUrl(objectUrl); }).catch((reason) => setError(reason instanceof Error ? reason.message : "Evidence could not be loaded."));
    return () => { if (objectUrl) URL.revokeObjectURL(objectUrl); };
  }, [reportId]);
  if (error) return <small className="module-error-text">{error}</small>;
  return url ? <img className="admin-evidence-image" src={url} alt="Evidence attached to this community report" /> : <small>Loading photo…</small>;
}

const DISPOSAL_CATEGORIES: WasteCategory[] = ["recyclable", "organic", "general"];
function parseDisposalCode(text: string): WasteCategory | null {
  const prefix = "SORTSMART|";
  if (text.startsWith(prefix)) {
    const category = text.slice(prefix.length).trim().toLowerCase();
    return DISPOSAL_CATEGORIES.includes(category as WasteCategory) ? category as WasteCategory : null;
  }
  try {
    const url = new URL(text);
    if (!url.pathname.endsWith("/qr-disposal")) return null;
    const category = url.searchParams.get("category")?.toLowerCase();
    return DISPOSAL_CATEGORIES.includes(category as WasteCategory) ? category as WasteCategory : null;
  } catch { return null; }
}

function QrDisposalPage() {
  const [category, setCategory] = useState<WasteCategory>("recyclable");
  const [origin, setOrigin] = useState("");
  const [cameraActive, setCameraActive] = useState(false);
  const [scanMessage, setScanMessage] = useState("");
  const [error, setError] = useState("");
  const videoRef = useRef<HTMLVideoElement>(null);
  const controlsRef = useRef<IScannerControls | null>(null);
  const readerRef = useRef<BrowserQRCodeReader | null>(null);
  useEffect(() => {
    setOrigin(window.location.origin);
    const fromUrl = new URLSearchParams(window.location.search).get("category");
    if (DISPOSAL_CATEGORIES.includes(fromUrl as WasteCategory)) setCategory(fromUrl as WasteCategory);
    return () => { controlsRef.current?.stop(); controlsRef.current = null; };
  }, []);
  const guide = categoryInfo[category];
  const qrValue = origin ? `${origin}/qr-disposal?category=${category}` : `SORTSMART|${category}`;
  async function startQrCamera() {
    setError(""); setScanMessage("Point the camera at a SortSmart disposal QR code.");
    try {
      if (!videoRef.current) throw new Error("Camera preview is unavailable.");
      const reader = new BrowserQRCodeReader(); readerRef.current = reader;
      const controls = await reader.decodeFromConstraints({ audio: false, video: { facingMode: { ideal: "environment" } } }, videoRef.current, (result, _error, callbackControls) => {
        if (!result) return;
        const parsed = parseDisposalCode(result.getText());
        callbackControls.stop(); controlsRef.current = null; setCameraActive(false);
        if (parsed) { setCategory(parsed); setScanMessage("SortSmart disposal guide found."); setError(""); }
        else setError("This QR code is not a supported SortSmart disposal guide. No external link was opened.");
      });
      controlsRef.current = controls; setCameraActive(true);
    } catch (reason) { setCameraActive(false); setError(reason instanceof Error ? reason.message : "QR scanning could not start. Check camera permission or use the manual guide below."); }
  }
  function stopQrCamera() { controlsRef.current?.stop(); controlsRef.current = null; setCameraActive(false); setScanMessage(""); }
  return <>
    <ModuleHeading eyebrow="MODULE 22 · SCAN TO SORT" title="QR smart disposal assistant" description="Generate a code for a broad SortSmart guide or scan a SortSmart QR with a camera." badge="3 CLASSIFIER CATEGORIES" />
    <div className="qr-layout"><section className="panel qr-generator-panel"><div className="panel-heading"><div><h2>Create a disposal QR code</h2><p>Select one of the categories supported by the current model.</p></div><span className="mini-label">LOCAL GUIDE</span></div><label className="module-select-label">Guide category<select value={category} onChange={(event) => setCategory(event.target.value as WasteCategory)}><option value="recyclable">Recyclable</option><option value="organic">Organic</option><option value="general">General waste</option></select></label><div className="generated-qr"><QRCodeSVG value={qrValue} size={224} bgColor="#ffffff" fgColor="#102019" level="M" includeMargin /></div><code className="qr-value">{qrValue}</code><div className="qr-guide-copy"><strong>{guide.label}</strong><p>{guide.guidance}</p></div><ModuleNote title="QR destination">The code opens this app’s QR Disposal page. It must be hosted at a network address the scanning device can reach; a localhost preview is limited to the current device.</ModuleNote></section>
      <section className="panel qr-scan-panel"><div className="panel-heading"><div><h2>Scan a SortSmart code</h2><p>Camera starts only when you press the scan button.</p></div><span className="mini-label">CAMERA OPTIONAL</span></div><div className="qr-camera-box"><video ref={videoRef} autoPlay muted playsInline aria-label="Live QR scanner camera preview" className={cameraActive ? "active" : ""} />{cameraActive ? <button className="button button-secondary" onClick={stopQrCamera}>Stop camera</button> : <div className="qr-camera-empty"><Camera size={23} /><p>Allow camera access to read a code in this browser.</p><button className="button button-primary" onClick={() => void startQrCamera()}>Start QR camera</button></div>}</div>{scanMessage && <div className="success-banner"><Check size={14} />{scanMessage}</div>}{error && <ModuleError message={error} />}<div className="qr-guide-copy"><strong>Scanned guide: {guide.label}</strong><p>{guide.guidance}</p></div><Link className="button button-secondary" href="/learn">Open material sorting guide <ArrowRight size={13} /></Link></section></div>
  </>;
}

const quizQuestions = [
  { question: "A package has food residue. What is the safest next step before recycling it?", options: ["Check local rules and clean it if required", "Assume every facility accepts it"], correct: 0, explanation: "Acceptance rules vary, so check your local guide and prepare the item as requested." },
  { question: "What should you do when a material is unclear?", options: ["Use the broad model guess as a guarantee", "Check local council or facility guidance"], correct: 1, explanation: "A broad image classifier can be wrong, and local rules differ." },
  { question: "Which categories does the current SortSmart model predict?", options: ["Recyclable, organic, and general", "Every plastic resin and package layer"], correct: 0, explanation: "The current model predicts three broad categories only." },
  { question: "A paper item is wet or greasy. What should you do?", options: ["Follow the local paper-recycling rules", "Put it in recycling everywhere"], correct: 0, explanation: "Paper rules vary; contamination can affect acceptance." },
  { question: "Does a collection record prove the material was recycled?", options: ["Yes, a completed pickup proves recovery", "No, collection and verified recovery are different"], correct: 1, explanation: "Collection data alone cannot confirm downstream material recovery." },
];

function EcoChampionPage() {
  const [questionIndex, setQuestionIndex] = useState(0);
  const [answer, setAnswer] = useState<number | null>(null);
  const [score, setScore] = useState(0);
  const [savedPoints, setSavedPoints] = useState(0);
  const [completed, setCompleted] = useState(false);
  const { records } = useScanHistory();
  useEffect(() => { const value = Number(window.localStorage.getItem("sortsmart.ecochampion.points") || 0); setSavedPoints(Number.isFinite(value) ? value : 0); }, []);
  const current = quizQuestions[questionIndex];
  function selectAnswer(option: number) {
    if (answer !== null) return;
    setAnswer(option);
    if (option === current.correct) setScore((value) => value + 10);
  }
  function nextQuestion() {
    if (questionIndex + 1 < quizQuestions.length) { setQuestionIndex((value) => value + 1); setAnswer(null); return; }
    const total = savedPoints + score;
    window.localStorage.setItem("sortsmart.ecochampion.points", String(total)); setSavedPoints(total); setCompleted(true);
  }
  function restartQuiz() { setQuestionIndex(0); setAnswer(null); setScore(0); setCompleted(false); }
  return <>
    <ModuleHeading eyebrow="MODULE 25 · LEARN AND PLAY" title="Eco Champion" description="Practice sorting decisions with a short quiz. Points are local learning progress, not proof of recycling activity." badge="LOCAL LEARNING POINTS" />
    <section className="module-stat-grid"><ModuleStat label="Learning points" value={savedPoints} detail="Stored on this browser only" icon={Sparkles} /><ModuleStat label="Quiz questions" value={quizQuestions.length} detail="Educational checks" icon={Check} /><ModuleStat label="Model scans" value={records.length} detail="Personal browser history" icon={ScanLine} /><ModuleStat label="Community leaderboard" value="Not connected" detail="No shared verified activity service" icon={Activity} /></section>
    <div className="eco-layout"><section className="panel eco-quiz-panel"><div className="panel-heading"><div><h2>{completed ? "Challenge complete" : "Sorting basics challenge"}</h2><p>{completed ? "Your score was saved on this device." : `Question ${questionIndex + 1} of ${quizQuestions.length}`}</p></div><span className="mini-label">+10 POINTS PER CORRECT ANSWER</span></div>{completed ? <div className="quiz-complete"><span className="upload-icon"><Sparkles size={20} /></span><h2>You earned {score} learning points</h2><p>Total local learning points: {savedPoints}. These points are not shared or verified environmental activity.</p><button className="button button-primary" onClick={restartQuiz}>Try the challenge again</button></div> : <div className="quiz-question"><h3>{current.question}</h3><div className="quiz-options">{current.options.map((option, index) => <button key={option} className={`quiz-option ${answer === index ? index === current.correct ? "correct" : "incorrect" : ""}`} disabled={answer !== null} onClick={() => selectAnswer(index)}>{option}</button>)}</div>{answer !== null && <div className={`quiz-feedback ${answer === current.correct ? "correct" : "incorrect"}`}><strong>{answer === current.correct ? "Correct" : "Review"}</strong><p>{current.explanation}</p><button className="button button-primary" onClick={nextQuestion}>{questionIndex === quizQuestions.length - 1 ? "Finish challenge" : "Next question"}<ArrowRight size={13} /></button></div>}</div>}</section>
      <aside className="panel eco-challenges"><div className="panel-heading"><div><h2>Monthly learning challenges</h2><p>Educational prompts; activities are not tracked as verified actions.</p></div><span className="mini-label">SUGGESTED</span></div><div className="challenge-list"><div><span>01</span><strong>Check one item against your local sorting guide.</strong><small>Learning activity · no physical action verification</small></div><div><span>02</span><strong>Try the QR disposal guide with a supported category.</strong><small>App activity · no environmental metric</small></div><div><span>03</span><strong>Retake one unclear image with better lighting.</strong><small>Model practice · predictions can still be wrong</small></div></div><ModuleNote title="Achievements">Badges for measured reuse or recycling actions need a verification source. This version awards points only for quiz answers.</ModuleNote></aside></div>
  </>;
}
