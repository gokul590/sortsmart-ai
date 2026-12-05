"use client";

import { useMemo, useState } from "react";
import { Download, FileText, History as HistoryIcon, Recycle, Sprout, Trash2, Trash, Search } from "lucide-react";
import { categoryInfo } from "@/lib/predictions";
import { clearHistory, ScanRecord, useScanHistory, WasteCategory } from "@/lib/scans";

function downloadReport(records: ScanRecord[]) {
  const header = ["filename", "category", "confidence", "created_at", "guidance"];
  const rows = records.map((r) => [r.filename, r.category, `${Math.round(r.confidence * 100)}%`, r.createdAt, r.guidance]);
  const csv = [header, ...rows].map((row) => row.map((value) => `"${String(value).replaceAll('"', '""')}"`).join(",")).join("\n");
  const url = URL.createObjectURL(new Blob([csv], { type: "text/csv;charset=utf-8" }));
  const link = document.createElement("a"); link.href = url; link.download = "sortsmart-classification-history.csv"; link.click(); URL.revokeObjectURL(url);
}

export default function HistoryPage() {
  const { records } = useScanHistory();
  const [filter, setFilter] = useState("all");
  const [query, setQuery] = useState("");
  const filtered = useMemo(() => records.filter((r) => (filter === "all" || r.category === filter) && `${r.filename} ${r.category} ${r.guidance}`.toLowerCase().includes(query.toLowerCase())), [records, filter, query]);

  function handleClear() {
    if (records.length && window.confirm("Clear model scan history saved in this browser? This cannot be undone.")) clearHistory();
  }

  return <>
    <div className="page-heading"><div><div className="eyebrow"><span className="eyebrow-line" /> PRIVATE TO THIS DEVICE</div><h1>Scan history</h1><p>Review, filter, or download predictions saved in this browser. Uploaded images are not included.</p></div><div className="heading-actions"><button className="button button-secondary" onClick={() => downloadReport(filtered)} disabled={!filtered.length}><Download size={14} /> Export CSV</button><button className="button button-quiet" onClick={handleClear} disabled={!records.length}><Trash size={14} /> Clear</button></div></div>
    <section className="panel">
      <div className="panel-heading"><div><h2>Saved model predictions</h2><p>{filtered.length} {filtered.length === 1 ? "record" : "records"} · stored locally in your browser</p></div><span className="tag"><HistoryIcon size={12} /> {records.length} total</span></div>
      <div className="history-toolbar"><label className="search-field"><Search size={14} /><input value={query} onChange={(e) => setQuery(e.target.value)} placeholder="Search by filename or category" aria-label="Search scan history" /></label><label className="select-field"><span className="sr-only">Filter by category</span><select value={filter} onChange={(e) => setFilter(e.target.value)}><option value="all">All categories</option><option value="recyclable">Recyclable</option><option value="organic">Organic</option><option value="general">General waste</option></select></label></div>
      {filtered.length ? (
        <div className="table-wrap">
          <table className="history-table">
            <thead><tr><th>ITEM</th><th>CATEGORY</th><th>CONFIDENCE</th><th>DATE</th><th className="history-hide-mobile">GUIDANCE</th></tr></thead>
            <tbody>{filtered.map((record) => <HistoryRow key={record.id} record={record} />)}</tbody>
          </table>
        </div>
      ) : (
        <div className="empty-state">
          <div><span className="empty-state-icon"><FileText size={18} /></span><h3>{records.length ? "No matching scans" : "No model scans saved yet"}</h3><p>{records.length ? "Try a different search or category filter." : "Run an image through the connected model. Real predictions will appear here."}</p></div>
        </div>
      )}
    </section>
    <p className="privacy-note">This history stays in local browser storage. Clearing browser data will remove it. The optional backend database stores prediction metadata only when configured.</p>
  </>;
}

function HistoryRow({ record }: { record: ScanRecord }) {
  const icon = record.category === "recyclable" ? <Recycle size={14} /> : record.category === "organic" ? <Sprout size={14} /> : <Trash2 size={14} />;
  const info = categoryInfo[record.category as WasteCategory];
  return <tr><td><span className="history-item"><span className="history-thumb">{icon}</span>{record.filename || "Uploaded item"}</span></td><td><span className={`tag ${info.color}`}>{info.label}</span></td><td>{Math.round(record.confidence * 100)}%</td><td>{new Date(record.createdAt).toLocaleString(undefined, { month: "short", day: "numeric", year: "numeric" })}</td><td className="history-hide-mobile">{record.guidance}</td></tr>;
}
