"use client";

import Link from "next/link";
import { useMemo } from "react";
import { motion } from "framer-motion";
import { Area, AreaChart, CartesianGrid, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import { ArrowRight, ArrowUpRight, BarChart3, Leaf, Recycle, ScanLine, Sparkles, Sprout, Trash2 } from "lucide-react";
import { categoryInfo } from "@/lib/predictions";
import { ScanRecord, useScanHistory } from "@/lib/scans";

function formatTime(value: string) {
  const date = new Date(value);
  return Number.isNaN(date.valueOf()) ? "Recently" : date.toLocaleString(undefined, { month: "short", day: "numeric", hour: "numeric", minute: "2-digit" });
}

export default function OverviewPage() {
  const { records } = useScanHistory();
  const modelRecords = useMemo(() => records.filter((r) => r.source === "model"), [records]);
  const stats = useMemo(() => {
    const counts = { recyclable: 0, organic: 0, general: 0 };
    modelRecords.forEach((record) => counts[record.category]++);
    return { counts, total: modelRecords.length, recycleShare: modelRecords.length ? Math.round(counts.recyclable / modelRecords.length * 100) : 0 };
  }, [modelRecords]);
  const weekly = useMemo(() => {
    const today = new Date();
    return Array.from({ length: 7 }, (_, index) => {
      const date = new Date(today);
      date.setDate(today.getDate() - (6 - index));
      const key = date.toDateString();
      const dayRecords = modelRecords.filter((r) => new Date(r.createdAt).toDateString() === key);
      return { day: date.toLocaleDateString(undefined, { weekday: "short" }), scans: dayRecords.length };
    });
  }, [modelRecords]);
  const recent = modelRecords.slice(0, 4);

  return <>
    <motion.section className="overview-hero" initial={{ opacity: 0, y: 12 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: .45, ease: "easeOut" }}>
      <div className="hero-copy">
        <div className="hero-kicker"><Sparkles size={13} /> Smarter waste. Cleaner future.</div>
        <h1>Give your waste a <span>smarter destination.</span></h1>
        <p>SortSmart helps you explore how deep learning can make everyday waste sorting clearer, one image at a time.</p>
        <div className="hero-actions">
          <Link href="/scanner" className="button button-primary"><ScanLine size={15} /> Start scanning <ArrowRight size={14} /></Link>
          <Link href="/command-center" className="button button-secondary">Open Command Center <ArrowRight size={13} /></Link>
          <Link href="/learn" className="button button-secondary">Explore sorting guide</Link>
        </div>
      </div>
    </motion.section>

    <section className="stat-grid" aria-label="Your scan statistics">
      <div className="stat-card"><div className="stat-top"><span>MODEL SCANS</span><span className="stat-icon"><ScanLine size={14} /></span></div><div className="stat-value">{stats.total}</div><div className="stat-foot">Predictions saved in this browser</div></div>
      <div className="stat-card"><div className="stat-top"><span>RECYCLABLE</span><span className="stat-icon"><Recycle size={14} /></span></div><div className="stat-value">{stats.counts.recyclable}</div><div className="stat-foot">{stats.recycleShare}% of recorded model scans</div></div>
      <div className="stat-card"><div className="stat-top"><span>ORGANIC</span><span className="stat-icon"><Sprout size={14} /></span></div><div className="stat-value">{stats.counts.organic}</div><div className="stat-foot">Items classified as organic</div></div>
      <div className="stat-card"><div className="stat-top"><span>GENERAL</span><span className="stat-icon"><Trash2 size={14} /></span></div><div className="stat-value">{stats.counts.general}</div><div className="stat-foot">Items classified as general waste</div></div>
    </section>

    <section className="dashboard-grid">
      <div className="panel chart-panel">
        <div className="panel-heading"><div><h2>Your activity</h2><p>Model scans saved on this device</p></div><span className="mini-label">LAST 7 DAYS</span></div>
        <div className="chart-wrap">
          {stats.total === 0 ? <div className="empty-chart"><div><BarChart3 size={19} /><strong>Your activity will appear here</strong><span>Run a model scan to start your personal chart.</span></div></div> :
            <ResponsiveContainer width="100%" height="100%"><AreaChart data={weekly} margin={{ top: 12, right: 10, left: -21, bottom: 0 }}>
              <defs><linearGradient id="scanGradient" x1="0" y1="0" x2="0" y2="1"><stop offset="0%" stopColor="var(--green)" stopOpacity={.28} /><stop offset="100%" stopColor="var(--green)" stopOpacity={0} /></linearGradient></defs>
              <CartesianGrid vertical={false} stroke="var(--stroke)" strokeDasharray="3 5" />
              <XAxis dataKey="day" axisLine={false} tickLine={false} tick={{ fill: "var(--faint)", fontSize: 9 }} dy={8} />
              <YAxis allowDecimals={false} axisLine={false} tickLine={false} tick={{ fill: "var(--faint)", fontSize: 8 }} />
              <Tooltip contentStyle={{ background: "var(--surface-raised)", border: "1px solid var(--stroke-strong)", borderRadius: 8, color: "var(--text)", fontSize: 10 }} labelStyle={{ color: "var(--muted)" }} />
              <Area type="monotone" dataKey="scans" name="Model scans" stroke="var(--green)" strokeWidth={2} fill="url(#scanGradient)" activeDot={{ r: 4, fill: "var(--green)", stroke: "var(--surface)" }} />
            </AreaChart></ResponsiveContainer>}
        </div>
      </div>
      <div className="panel">
        <div className="panel-heading"><div><h2>Waste categories</h2><p>Breakdown of your model scans</p></div><span className="mini-label">ALL TIME</span></div>
        <div className="category-list">
          {(["recyclable", "organic", "general"] as const).map((key) => {
            const count = stats.counts[key];
            const percent = stats.total ? Math.round(count / stats.total * 100) : 0;
            const Icon = key === "recyclable" ? Recycle : key === "organic" ? Sprout : Trash2;
            return <div className="category-row" key={key}><span className={`category-icon ${categoryInfo[key].color}`}><Icon size={15} /></span><div><div className="category-name">{categoryInfo[key].label}</div><div className="category-sub">{count} {count === 1 ? "item" : "items"}</div></div><span className="category-number">{percent}%</span><div className="category-progress"><span style={{ width: `${percent}%` }} /></div></div>;
          })}
        </div>
      </div>
    </section>

    <section className="panel recent-panel">
      <div className="panel-heading"><div><h2>Recent scans</h2><p>Private to this browser unless you connect a database</p></div><Link href="/history" className="text-link">View history <ArrowUpRight size={13} /></Link></div>
      {recent.length ? <div className="recent-list">{recent.map((record) => <RecentRow key={record.id} record={record} />)}</div> : <div className="recent-empty">No model scans yet. Your results will show up here.</div>}
    </section>
  </>;
}

function RecentRow({ record }: { record: ScanRecord }) {
  const info = categoryInfo[record.category];
  const Icon = record.category === "recyclable" ? Recycle : record.category === "organic" ? Sprout : Trash2;
  return <div className="recent-row"><span className="scan-thumb"><Icon size={16} /></span><div><strong>{record.filename || info.label}</strong><small>{formatTime(record.createdAt)} · {Math.round(record.confidence * 100)}% confidence</small></div><span className={`tag ${info.color}`}>{info.label}</span></div>;
}
