"use client";

import { FormEvent, ReactNode, useEffect, useMemo, useState } from "react";
import { Activity, ArrowRight, AudioLines, BadgeCheck, Building2, Camera, CheckCircle2, CircleAlert, FileCheck2, LockKeyhole, Mic, MicOff, Printer, RefreshCw, Shield, Truck, Volume2, Recycle, ScanLine } from "lucide-react";
import { QRCodeSVG } from "qrcode.react";
import { API_BASE, collectionRequest, moduleRequest } from "@/lib/module-api";

type ModuleKey = "voice-assistant" | "municipality-portal" | "sorting-simulator" | "certificate-generator" | "security-center";
type LoginResult = { access_token: string; user: { username: string; role: string } };
const TOKEN_KEY = "sortsmart.collection.token";

const answers = [
  { keys: ["plastic", "bottle", "container"], answer: "The image classifier supports broad categories only. If the item is classified as recyclable, empty and rinse containers, then check your local authority's accepted plastics list. Plastic resin types are not individually identified by this model." },
  { keys: ["food", "organic", "compost", "vegetable"], answer: "Food scraps and garden waste may be suitable for a local compost or organic-waste stream. Keep packaging out, and follow your municipality's collection rules." },
  { keys: ["paper", "cardboard", "glass", "metal", "recycl"], answer: "Keep recyclable material clean and dry where practical. Separate different materials when your local service asks you to. Acceptance rules vary by location." },
  { keys: ["general", "trash", "residual"], answer: "General waste is the residual category in this project. Check local guidance for special drop-off options such as batteries, electronics, chemicals, or bulky items." },
  { keys: ["how", "sort", "segregat", "help"], answer: "Start by identifying the material, keep food residue away from dry recyclables, separate organics where a collection service exists, and check the local authority's rules before disposal." },
];
function answerQuestion(question: string) {
  const q = question.toLowerCase();
  return answers.find((item) => item.keys.some((key) => q.includes(key)))?.answer
    ?? "I can help with general sorting guidance for recyclable, organic, and general waste. The SortSmart model does not identify every material or verify local recycling acceptance, so check your local authority's instructions.";
}
function Heading({ eyebrow, title, description, badge }: { eyebrow: string; title: string; description: string; badge: string }) {
  return <div className="page-heading"><div><div className="eyebrow"><span className="eyebrow-line" />{eyebrow}</div><h1>{title}</h1><p>{description}</p></div><span className="tag">{badge}</span></div>;
}
function Notice({ children, warning = false }: { children: ReactNode; warning?: boolean }) {
  return <div className={`module-note ${warning ? "warning" : ""}`}><CircleAlert size={15}/><div><strong>{warning ? "Important boundary" : "Workspace information"}</strong><p>{children}</p></div></div>;
}
function LoginPanel({ onLogin }: { onLogin: (user: { username: string; role: string }) => void }) {
  const [username, setUsername] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  async function submit(event: FormEvent) {
    event.preventDefault(); setBusy(true); setError("");
    try {
      const result = await collectionRequest<LoginResult>("/auth/login", { method: "POST", body: JSON.stringify({ username, password }) });
      window.sessionStorage.setItem(TOKEN_KEY, result.access_token);
      onLogin(result.user);
    } catch (err) { setError(err instanceof Error ? err.message : "Sign-in failed."); }
    finally { setBusy(false); }
  }
  return <section className="panel advanced-panel"><div className="panel-heading"><div><h2>Authorized staff sign-in</h2><p>Use the administrator or dispatcher account configured by your project owner</p></div><LockKeyhole size={18}/></div><form className="module-form-grid advanced-form" onSubmit={submit}>
    <label>Username<input value={username} onChange={(e) => setUsername(e.target.value)} autoComplete="username" required /></label>
    <label>Password<input type="password" value={password} onChange={(e) => setPassword(e.target.value)} autoComplete="current-password" required /></label>
    {error && <p className="advanced-error field-span">{error}</p>}
    <div className="field-span"><button className="button button-primary" disabled={busy}>{busy ? "Signing in…" : "Sign in securely"} <ArrowRight size={14}/></button></div>
  </form></section>;
}
function useStaffSession() {
  const [staff, setStaff] = useState<{ username: string; role: string } | null>(null);
  const [checked, setChecked] = useState(false);
  useEffect(() => {
    const token = window.sessionStorage.getItem(TOKEN_KEY);
    if (!token) { setChecked(true); return; }
    collectionRequest<{ username: string; role: string }>("/auth/session").then(setStaff).catch(() => window.sessionStorage.removeItem(TOKEN_KEY)).finally(() => setChecked(true));
  }, []);
  return { staff, setStaff, checked };
}

function VoiceAssistant() {
  const [question, setQuestion] = useState("");
  const [messages, setMessages] = useState<{ role: "user" | "assistant"; text: string }[]>([
    { role: "assistant", text: "Hello! Ask me about recyclable, organic, or general waste. I provide educational guidance, not local-authority confirmation." },
  ]);
  const [listening, setListening] = useState(false);
  const [speechUnavailable, setSpeechUnavailable] = useState(false);
  function speak(text: string) {
    if (typeof window !== "undefined" && "speechSynthesis" in window) {
      window.speechSynthesis.cancel();
      const utterance = new SpeechSynthesisUtterance(text);
      utterance.rate = 0.96; window.speechSynthesis.speak(utterance);
    }
  }
  function ask(value = question) {
    const q = value.trim(); if (!q) return;
    const reply = answerQuestion(q);
    setMessages((old) => [...old, { role: "user", text: q }, { role: "assistant", text: reply }]);
    setQuestion(""); speak(reply);
  }
  function startListening() {
    const SpeechRecognitionCtor = (window as Window & { SpeechRecognition?: new () => any; webkitSpeechRecognition?: new () => any }).SpeechRecognition
      || (window as Window & { webkitSpeechRecognition?: new () => any }).webkitSpeechRecognition;
    if (!SpeechRecognitionCtor) { setSpeechUnavailable(true); return; }
    try {
      const recognition = new SpeechRecognitionCtor();
      recognition.lang = "en-IN"; recognition.interimResults = false; recognition.maxAlternatives = 1;
      recognition.onresult = (event: any) => { const transcript = event.results?.[0]?.[0]?.transcript || ""; setListening(false); if (transcript) ask(transcript); };
      recognition.onerror = () => setListening(false); recognition.onend = () => setListening(false);
      recognition.start(); setListening(true); setSpeechUnavailable(false);
    } catch { setListening(false); setSpeechUnavailable(true); }
  }
  return <><Heading eyebrow="MODULE 26 · ACCESSIBLE AI" title="AI Voice Waste Assistant" description="Ask practical waste-sorting questions and hear concise guidance using your browser's speech features." badge="VOICE + TEXT"/>
    <section className="panel advanced-panel"><div className="panel-heading"><div><h2>Sorting conversation</h2><p>English voice input and spoken responses when supported by your browser</p></div><AudioLines size={19}/></div>
      <div className="voice-thread" aria-live="polite">{messages.map((message, i) => <div className={`voice-message ${message.role}`} key={i}><span>{message.role === "assistant" ? "SORTSMART ASSISTANT" : "YOU"}</span><p>{message.text}</p>{message.role === "assistant" && <button className="text-button" onClick={() => speak(message.text)}><Volume2 size={13}/> Listen again</button>}</div>)}</div>
      <form className="voice-compose" onSubmit={(e) => { e.preventDefault(); ask(); }}><input value={question} onChange={(e) => setQuestion(e.target.value)} placeholder="Ask: How should I sort a plastic bottle?" aria-label="Ask a waste sorting question"/><button className="button button-primary" type="submit">Ask <ArrowRight size={14}/></button><button className={`icon-button ${listening ? "voice-active" : ""}`} type="button" onClick={startListening} aria-label={listening ? "Listening" : "Start voice input"}>{listening ? <MicOff size={17}/> : <Mic size={17}/>}</button></form>
      {speechUnavailable && <Notice warning>Speech recognition is unavailable or microphone permission was denied. You can still type questions; browser speech support varies.</Notice>}
      <div className="voice-quick-prompts">{["How do I sort food waste?","Can this model identify plastic types?","What goes in general waste?"].map((q) => <button key={q} onClick={() => ask(q)}>{q}</button>)}</div>
    </section>
    <Notice>The assistant uses a small built-in educational guidance set. It is not a generative AI service, does not inspect images, and does not replace the AI Scanner or local municipal rules.</Notice>
  </>;
}

type MunicipalityData = { data_mode: string; simulated: boolean; bins: any[]; collections: any[]; community_reports: any[]; summary: Record<string, number> };
function MunicipalityPortal() {
  const { staff, setStaff, checked } = useStaffSession();
  const [data, setData] = useState<MunicipalityData | null>(null);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  async function load() { setBusy(true); setError(""); try { setData(await moduleRequest<MunicipalityData>("/municipality/overview")); } catch (e) { setError(e instanceof Error ? e.message : "Could not load municipal records."); } finally { setBusy(false); } }
  useEffect(() => { if (staff && staff.role === "admin" || staff?.role === "dispatcher") void load(); }, [staff]);
  return <><Heading eyebrow="MODULE 27 · PUBLIC OPERATIONS" title="Government & Municipality Portal" description="A role-protected overview of collection operations, bin status, and community reports." badge="STAFF ACCESS"/>
    {!checked && <div className="module-loading">Checking staff session…</div>}
    {checked && !staff && <LoginPanel onLogin={setStaff}/>}
    {staff && <><div className="advanced-toolbar"><span className="tag">{staff.role.toUpperCase()} ACCESS</span><button className="button button-secondary" onClick={() => void load()} disabled={busy}><RefreshCw size={13}/> Refresh</button><button className="text-button" onClick={() => { window.sessionStorage.removeItem(TOKEN_KEY); setStaff(null); setData(null); }}>Sign out</button></div>
      {error && <div className="error-banner">{error}</div>}
      {data && <><Notice warning={data.simulated}>Data source: {data.data_mode}. {data.simulated ? "The local workspace contains simulated demonstration records." : "Connected collection database records are shown."} This portal is not connected to a government network.</Notice>
        <div className="module-stat-grid advanced-stats">{Object.entries(data.summary).map(([key, value]) => <div className="analytics-kpi module-stat" key={key}><span><Activity size={13}/>{key.replaceAll("_", " ")}</span><strong>{value}</strong><small>From current workspace records</small></div>)}</div>
        <section className="panel advanced-panel"><div className="panel-heading"><div><h2>Bin monitoring</h2><p>Fill level and category from stored bin records</p></div><Building2 size={18}/></div><div className="advanced-table-wrap"><table className="advanced-table"><thead><tr><th>Bin</th><th>Category</th><th>Fill</th><th>Status</th></tr></thead><tbody>{data.bins.map((bin) => <tr key={bin.id}><td>{bin.label || bin.id}</td><td>{bin.category}</td><td><div className="fill-cell"><span>{Number(bin.fill_pct || 0).toFixed(0)}%</span><i><b style={{ width: `${Math.min(100, Math.max(0, Number(bin.fill_pct || 0)))}%` }}/></i></div></td><td>{bin.status || (Number(bin.fill_pct || 0) >= 80 ? "Needs collection" : "Available")}</td></tr>)}</tbody></table>{!data.bins.length && <p className="module-muted-copy">No bins are registered.</p>}</div></section>
        <section className="panel advanced-panel"><div className="panel-heading"><div><h2>Recent collection tasks</h2><p>Latest 100 stored task records</p></div><Truck size={18}/></div><div className="advanced-table-wrap"><table className="advanced-table"><thead><tr><th>Task</th><th>Category</th><th>Status</th><th>Scheduled</th></tr></thead><tbody>{data.collections.map((task) => <tr key={task.id}><td>{task.id}</td><td>{task.category || "—"}</td><td>{task.status}</td><td>{task.scheduled_for || "—"}</td></tr>)}</tbody></table>{!data.collections.length && <p className="module-muted-copy">No collection tasks are recorded.</p>}</div></section>
        <section className="panel advanced-panel"><div className="panel-heading"><div><h2>Community reports</h2><p>Current report records and review status</p></div><Shield size={18}/></div><div className="advanced-table-wrap"><table className="advanced-table"><thead><tr><th>Report</th><th>Issue</th><th>Status</th><th>Created</th></tr></thead><tbody>{data.community_reports.map((r) => <tr key={r.id}><td>{r.id}</td><td>{r.issue_type || r.description || "Community report"}</td><td>{r.status || "pending_review"}</td><td>{String(r.created_at || "").slice(0,10) || "—"}</td></tr>)}</tbody></table>{!data.community_reports.length && <p className="module-muted-copy">No community reports are recorded.</p>}</div></section>
      </>}
    </>}
    <Notice>Only configured administrators and dispatchers can open this portal. Live database access is protected by the existing Collection Planner authentication.</Notice>
  </>;
}

type Prediction = { file: string; category: string; confidence: number; uncertain: boolean; guidance: string };
function SortingSimulator() {
  const [files, setFiles] = useState<File[]>([]);
  const [results, setResults] = useState<Prediction[]>([]);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  async function run() {
    if (!files.length) return; setBusy(true); setError(""); setResults([]);
    try {
      const output: Prediction[] = [];
      for (const file of files.slice(0, 8)) {
        const form = new FormData(); form.append("file", file);
        const response = await fetch(`${API_BASE}/api/predict`, { method: "POST", body: form });
        const payload = await response.json().catch(() => ({}));
        if (!response.ok) throw new Error(payload.detail?.message || `Analysis failed (${response.status}).`);
        output.push({ file: file.name, category: payload.predicted_class, confidence: payload.confidence, uncertain: payload.uncertain, guidance: payload.disposal_recommendation });
        setResults([...output]);
      }
    } catch (e) { setError(e instanceof Error ? e.message : "Could not analyze these items."); }
    finally { setBusy(false); }
  }
  const groups = useMemo(() => ({ recyclable: results.filter((r) => r.category === "recyclable"), organic: results.filter((r) => r.category === "organic"), general: results.filter((r) => r.category === "general") }), [results]);
  return <><Heading eyebrow="MODULE 28 · INTERACTIVE LEARNING" title="Automated Waste Sorting Simulator" description="Run supported image classifications and watch items get assigned to their broad sorting lanes." badge="MODEL-POWERED DEMO"/>
    <section className="panel advanced-panel"><div className="panel-heading"><div><h2>Conveyor input</h2><p>Choose up to eight images. Each image is analyzed by the configured SortSmart classifier.</p></div><Recycle size={18}/></div>
      <label className="advanced-upload"><Camera size={22}/><strong>Choose waste item images</strong><span>JPG, PNG, or WEBP · up to 8 images</span><input type="file" accept="image/jpeg,image/png,image/webp" multiple onChange={(e) => { setFiles(Array.from(e.target.files || []).slice(0,8)); setResults([]); setError(""); }}/></label>
      {files.length > 0 && <div className="selected-files">{files.map((f) => <span key={`${f.name}-${f.size}`}>{f.name}</span>)}</div>}
      <div className="module-action-row"><button className="button button-primary" onClick={() => void run()} disabled={busy || !files.length}>{busy ? "Analyzing items…" : "Run sorting simulation"} <ArrowRight size={14}/></button><span className="module-small-print">Requires the FastAPI model to be online</span></div>
      {error && <div className="error-banner">{error}</div>}
    </section>
    <section className="sorting-stage"><div className="sorting-stage-title"><span className="status-dot live"/><strong>CONVEYOR / SORTING LANES</strong><span>{results.length} / {files.length} analyzed</span></div><div className="conveyor-belt">{results.map((r,i) => <div className={`conveyor-item lane-${r.category}`} key={`${r.file}-${i}`}><span>{r.category === "organic" ? "ORG" : r.category === "recyclable" ? "REC" : "GEN"}</span><small>{r.file}</small></div>)}</div><div className="sorting-lanes">{(["recyclable","organic","general"] as const).map((category) => <div className={`sorting-lane lane-${category}`} key={category}><strong>{category.toUpperCase()}</strong><span>{groups[category].length} item(s)</span>{groups[category].map((r,i) => <small key={`${r.file}-${i}`}>{r.file} · {(r.confidence*100).toFixed(1)}%{r.uncertain ? " · uncertain" : ""}</small>)}</div>)}</div></section>
    {results.length > 0 && <section className="panel advanced-panel"><div className="panel-heading"><div><h2>Model results</h2><p>Confidence is the model score, not a guarantee of correctness</p></div><ScanLine size={18}/></div>{results.map((r,i) => <div className="sim-result" key={`${r.file}-${i}`}><div><strong>{r.file}</strong><span>{r.category} · {(r.confidence*100).toFixed(1)}% {r.uncertain ? "· uncertain" : ""}</span></div><p>{r.guidance}</p></div>)}</section>}
    <Notice warning>The conveyor and lanes are a visual simulation, not a physical robotic sorter. This classifier supports only Recyclable, Organic, and General categories; it does not detect multiple objects in one image or report industrial sorting accuracy.</Notice>
  </>;
}

function CertificateGenerator() {
  const [recipient, setRecipient] = useState("");
  const [activity, setActivity] = useState("");
  const [evidence, setEvidence] = useState("");
  const [certificate, setCertificate] = useState<any>(null);
  const [error, setError] = useState("");
  const [verifyId, setVerifyId] = useState("");
  const [verified, setVerified] = useState<any>(null);
  const { staff, setStaff, checked } = useStaffSession();
  useEffect(() => {
    const id = new URLSearchParams(window.location.search).get("verify");
    if (!id) return;
    setVerifyId(id);
    moduleRequest<any>(`/certificates/verify/${encodeURIComponent(id)}`).then(setVerified).catch((err) => setError(err instanceof Error ? err.message : "Certificate verification failed."));
  }, []);
  async function issue(e: FormEvent) {
    e.preventDefault(); setError(""); setCertificate(null);
    try {
      const result = await moduleRequest<{certificate:any}>("/certificates/issue", { method: "POST", body: JSON.stringify({ recipient_name: recipient, activity_title: activity, evidence_reference: evidence }) });
      setCertificate(result.certificate);
    } catch (err) { setError(err instanceof Error ? err.message : "Certificate issuance failed."); }
  }
  async function verify(e: FormEvent) {
    e.preventDefault(); setVerified(null); setError("");
    try { setVerified(await moduleRequest<any>(`/certificates/verify/${encodeURIComponent(verifyId.trim())}`)); }
    catch (err) { setError(err instanceof Error ? err.message : "Verification failed."); }
  }
  return <><Heading eyebrow="MODULE 29 · VERIFIED RECOGNITION" title="Sustainability Certificate Generator" description="Issue administrator-approved certificates with unique IDs and a public verification lookup." badge="ADMIN APPROVAL REQUIRED"/>
    {checked && !staff && <LoginPanel onLogin={setStaff}/>}
    {staff && staff.role === "admin" && <section className="panel advanced-panel"><div className="panel-heading"><div><h2>Approve and issue a certificate</h2><p>Issuance is recorded under your administrator account</p></div><FileCheck2 size={18}/></div><form className="module-form-grid advanced-form" onSubmit={issue}>
      <label>Recipient name<input value={recipient} onChange={(e)=>setRecipient(e.target.value)} required minLength={2}/></label>
      <label>Verified activity title<input value={activity} onChange={(e)=>setActivity(e.target.value)} placeholder="e.g. Approved recycling drive" required minLength={4}/></label>
      <label className="field-span">Evidence reference<input value={evidence} onChange={(e)=>setEvidence(e.target.value)} placeholder="Internal record ID or evidence reference" required minLength={4}/></label>
      <div className="field-span"><button className="button button-primary">Approve & issue certificate <BadgeCheck size={14}/></button></div>
    </form>{error && <div className="error-banner">{error}</div>}</section>}
    {staff && staff.role !== "admin" && <Notice warning>Dispatcher accounts cannot issue certificates. Sign in with an administrator account.</Notice>}
    {certificate && <section className="certificate-sheet" id="certificate-print"><div className="certificate-kicker">SORTSMART AI · SUSTAINABILITY RECOGNITION</div><div className="certificate-emblem"><LeafMark/></div><h2>Certificate of Participation</h2><p className="certificate-lead">This certificate is presented to</p><h3>{certificate.recipient_name}</h3><p>In recognition of the administrator-approved activity</p><strong>{certificate.activity_title}</strong><p className="certificate-meta">Certificate ID: {certificate.id}<br/>Issued: {new Date(certificate.issued_at).toLocaleDateString()}</p><QRCodeSVG value={`${typeof window !== "undefined" ? window.location.origin : ""}/certificate-generator?verify=${certificate.id}`} size={94}/><p className="certificate-meta">Scan to verify this certificate</p><button className="button button-primary no-print" onClick={()=>window.print()}><Printer size={14}/> Print / Save as PDF</button></section>}
    <section className="panel advanced-panel"><div className="panel-heading"><div><h2>Verify a certificate</h2><p>Check the certificate ID against the saved approval record</p></div><BadgeCheck size={18}/></div><form className="voice-compose" onSubmit={verify}><input value={verifyId} onChange={(e)=>setVerifyId(e.target.value)} placeholder="Enter certificate ID" required/><button className="button button-secondary">Verify ID</button></form>{verified && <div className={`verification-result ${verified.valid ? "valid" : "invalid"}`}><strong>{verified.valid ? "Certificate record found" : "Certificate not valid"}</strong><p>{verified.certificate?.recipient_name} · {verified.certificate?.activity_title}</p><small>{verified.certificate?.id} · {verified.certificate?.status}</small></div>}{error && !certificate && <div className="error-banner">{error}</div>}</section>
    <Notice warning>An administrator's approval is recorded as the verification basis. The system does not independently measure recycling or validate evidence files; administrators must review evidence before issuing. Certificates are not proof of measured environmental impact.</Notice>
  </>;
}
function LeafMark(){return <Recycle size={28}/>;}

function SecurityCenter() {
  const { staff, setStaff, checked } = useStaffSession();
  const [events, setEvents] = useState<any[]>([]);
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(false);
  async function load() { setLoading(true); setError(""); try { const result = await moduleRequest<{events:any[]}>("/security/audit"); setEvents(result.events); } catch(e) { setError(e instanceof Error ? e.message : "Could not load audit records."); } finally { setLoading(false); } }
  useEffect(() => { if (staff?.role === "admin") void load(); }, [staff]);
  return <><Heading eyebrow="MODULE 30 · GOVERNANCE" title="Security & Audit Center" description="Review administrator-recorded module actions and manage the current staff session." badge="ADMIN ONLY"/>
    {checked && !staff && <LoginPanel onLogin={setStaff}/>}
    {staff && staff.role !== "admin" && <Notice warning>This area is restricted to administrator accounts. Your current role is {staff.role}.</Notice>}
    {staff?.role === "admin" && <><div className="advanced-toolbar"><span className="tag">SIGNED IN · {staff.username}</span><button className="button button-secondary" onClick={()=>void load()} disabled={loading}><RefreshCw size={13}/> Refresh logs</button><button className="text-button" onClick={()=>{window.sessionStorage.removeItem(TOKEN_KEY);setStaff(null);setEvents([]);}}>Sign out</button></div>
      {error && <div className="error-banner">{error}</div>}
      <section className="panel advanced-panel"><div className="panel-heading"><div><h2>Audit event history</h2><p>Append-only records generated by this project's administrative module actions</p></div><Shield size={18}/></div>{loading ? <div className="module-loading">Loading audit events…</div> : events.length ? <div className="advanced-table-wrap"><table className="advanced-table"><thead><tr><th>Time (UTC)</th><th>Actor</th><th>Action</th><th>Target</th><th>Details</th></tr></thead><tbody>{events.map((event)=> <tr key={event.id}><td>{String(event.created_at||"").replace("T"," ").slice(0,19)}</td><td>{event.actor}</td><td>{event.action}</td><td>{event.target}</td><td>{event.details}</td></tr>)}</tbody></table></div> : <div className="module-empty-state"><Shield size={25}/><h2>No administrative events yet</h2><p>Certificate issuance actions are recorded here.</p></div>}</section>
      <section className="panel advanced-panel"><div className="panel-heading"><div><h2>Session controls</h2><p>Token stored in session storage for this browser tab</p></div><LockKeyhole size={18}/></div><div className="security-facts"><span><CheckCircle2 size={14}/> Role-based API authorization</span><span><CheckCircle2 size={14}/> Short-lived bearer session</span><span><CheckCircle2 size={14}/> Sign-out clears this browser token</span></div></section>
    </>}
    <Notice warning>This is an application audit view, not a full security information and event management system. It currently logs certificate issuance only; failed login attempts, all collection actions, and infrastructure events are not captured here. Do not store passwords, tokens, or secrets in audit details.</Notice>
  </>;
}

const advancedVisuals: Record<ModuleKey, { image: string; alt: string; label: string }> = {
  "voice-assistant": { image: "/smart-bins.jpg", alt: "Modern smart waste sorting bins in a public green space", label: "SMART WASTE GUIDANCE" },
  "municipality-portal": { image: "/municipality-control-room.jpg", alt: "Municipal waste operations control room", label: "CITY OPERATIONS" },
  "sorting-simulator": { image: "/recycling-plant.jpg", alt: "Industrial recycling plant conveyor and sorting equipment", label: "AUTOMATED SORTING" },
  "certificate-generator": { image: "/recyclables-materials.jpg", alt: "Sorted recyclable materials ready for recovery", label: "VERIFIED SUSTAINABILITY" },
  "security-center": { image: "/secure-server-room.jpg", alt: "Secure server room with access control", label: "SYSTEM SECURITY" },
};
export default function AdvancedModulesClient({ module }: { module: ModuleKey }) {
  const content = module === "voice-assistant" ? <VoiceAssistant/> :
    module === "municipality-portal" ? <MunicipalityPortal/> :
    module === "sorting-simulator" ? <SortingSimulator/> :
    module === "certificate-generator" ? <CertificateGenerator/> : <SecurityCenter/>;
  const visual = advancedVisuals[module];
  return <><section className="module-photo-hero"><img src={visual.image} alt={visual.alt}/><div><span>{visual.label}</span><h2>{visual.alt}</h2></div></section>{content}</>;
}
