"use client";

import { useMemo } from "react";
import { Area, AreaChart, CartesianGrid, Cell, Pie, PieChart, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import { Activity, BarChart3, CheckCircle2, Leaf } from "lucide-react";
import { categoryInfo } from "@/lib/predictions";
import { useScanHistory } from "@/lib/scans";

const COLORS = ["#4ed6a0", "#c8bf78", "#78877e"];

export default function AnalyticsPage() {
  const { records } = useScanHistory();
  const data = useMemo(() => {
    const counts = { recyclable: 0, organic: 0, general: 0 };
    records.forEach((r) => counts[r.category]++);
    const total = records.length;
    const average = total ? records.reduce((sum, r) => sum + r.confidence, 0) / total : 0;
    const today = new Date();
    const weekly = Array.from({ length: 14 }, (_, i) => {
      const date = new Date(today); date.setDate(today.getDate() - (13 - i));
      return { label: date.toLocaleDateString(undefined, { month: "short", day: "numeric" }), scans: records.filter((r) => new Date(r.createdAt).toDateString() === date.toDateString()).length };
    });
    return { counts, total, average, weekly };
  }, [records]);

  const pieData = (["recyclable", "organic", "general"] as const).map((key, index) => ({ name: categoryInfo[key].label, value: data.counts[key], color: COLORS[index] }));

  return <>
    <div className="page-heading"><div><div className="eyebrow"><span className="eyebrow-line" /> YOUR ACTIVITY</div><h1>Analytics</h1><p>Explore actual model predictions saved on this device. Example cards are not included.</p></div><span className="tag"><Activity size={12} /> LOCAL DATA</span></div>
    <div className="analytics-kpis">
      <div className="analytics-kpi"><span>Total model predictions</span><strong>{data.total}</strong></div>
      <div className="analytics-kpi"><span>Average model confidence</span><strong>{data.total ? `${Math.round(data.average * 100)}%` : "—"}</strong></div>
      <div className="analytics-kpi"><span>Recyclable predictions</span><strong>{data.total ? `${Math.round(data.counts.recyclable / data.total * 100)}%` : "—"}</strong></div>
    </div>
    <div className="analytics-grid">
      <section className="panel">
        <div className="panel-heading"><div><h2>Scan activity</h2><p>Daily model predictions over the past 14 days</p></div><span className="mini-label">14 DAYS</span></div>
        {data.total ? <div className="chart-large"><ResponsiveContainer width="100%" height="100%"><AreaChart data={data.weekly} margin={{ top: 12, right: 14, left: -17, bottom: 0 }}>
          <defs><linearGradient id="activityGradient" x1="0" y1="0" x2="0" y2="1"><stop offset="0%" stopColor="var(--green)" stopOpacity={.25} /><stop offset="100%" stopColor="var(--green)" stopOpacity={0} /></linearGradient></defs>
          <CartesianGrid vertical={false} stroke="var(--stroke)" strokeDasharray="3 5" />
          <XAxis dataKey="label" axisLine={false} tickLine={false} tick={{ fill: "var(--faint)", fontSize: 8 }} interval={2} dy={8} />
          <YAxis allowDecimals={false} axisLine={false} tickLine={false} tick={{ fill: "var(--faint)", fontSize: 8 }} />
          <Tooltip contentStyle={{ background: "var(--surface-raised)", border: "1px solid var(--stroke-strong)", borderRadius: 8, color: "var(--text)", fontSize: 10 }} />
          <Area type="monotone" dataKey="scans" name="Predictions" stroke="var(--green)" strokeWidth={2} fill="url(#activityGradient)" activeDot={{ r: 4, fill: "var(--green)", stroke: "var(--surface)" }} />
        </AreaChart></ResponsiveContainer></div> : <EmptyChart title="No scan data yet" text="Connect the backend model and run a scan. This chart will use your saved predictions." />}
      </section>
      <section className="panel">
        <div className="panel-heading"><div><h2>Category mix</h2><p>Share of saved model predictions</p></div><span className="mini-label">ALL TIME</span></div>
        {data.total ? <>
          <div className="donut-wrap"><ResponsiveContainer width="100%" height={220}><PieChart><Pie data={pieData} dataKey="value" nameKey="name" innerRadius={66} outerRadius={88} paddingAngle={3} stroke="none">{pieData.map((entry) => <Cell key={entry.name} fill={entry.color} />)}</Pie><Tooltip contentStyle={{ background: "var(--surface-raised)", border: "1px solid var(--stroke-strong)", borderRadius: 8, color: "var(--text)", fontSize: 10 }} /></PieChart></ResponsiveContainer><div className="donut-center"><strong>{data.total}</strong><span>MODEL SCANS</span></div></div>
          <div className="chart-legend">{pieData.map((entry, i) => <div key={entry.name} className="legend-row"><span className={`legend-swatch ${i === 1 ? "organic" : i === 2 ? "general" : ""}`} />{entry.name}<b>{entry.value}</b></div>)}</div>
        </> : <EmptyChart title="Your category mix will appear here" text="No model predictions have been saved on this device yet." />}
      </section>
    </div>
    <section className="panel progress-panel" style={{ marginTop: 14 }}><div className="panel-heading"><div><h2>Learning milestones</h2><p>Progress from model predictions, not measured environmental impact</p></div><span className="mini-label">PERSONAL PROGRESS</span></div><div className="milestone-grid"><Milestone title="First model scan" done={data.total >= 1} current={Math.min(data.total, 1)} target={1} /><Milestone title="Explore all categories" done={data.counts.recyclable > 0 && data.counts.organic > 0 && data.counts.general > 0} current={[data.counts.recyclable, data.counts.organic, data.counts.general].filter((count) => count > 0).length} target={3} suffix="categories" /><Milestone title="Five model scans" done={data.total >= 5} current={Math.min(data.total, 5)} target={5} /></div></section>
    <div className="guide-tip"><Leaf size={16} /><div><strong>About environmental impact</strong><p>These charts count predictions only. They do not measure how much waste was recycled or estimate carbon savings.</p></div></div>
  </>;
}

function EmptyChart({ title, text }: { title: string; text: string }) {
  return <div className="empty-state"><div><span className="empty-state-icon"><BarChart3 size={19} /></span><h3>{title}</h3><p>{text}</p></div></div>;
}

function Milestone({ title, done, current, target, suffix = "scans" }: { title: string; done: boolean; current: number; target: number; suffix?: string }) {
  return <div className={`milestone ${done ? "complete" : ""}`}><span className="milestone-check"><CheckCircle2 size={16} /></span><div><strong>{title}</strong><small>{done ? "Completed" : `${current} / ${target} ${suffix}`}</small></div><div className="milestone-track"><span style={{ width: `${Math.min(100, current / target * 100)}%` }} /></div></div>;
}
