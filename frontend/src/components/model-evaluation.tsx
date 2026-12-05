"use client";

import { useEffect, useState } from "react";
import { Activity, BrainCircuit, CircleAlert } from "lucide-react";

const API_BASE = process.env.NEXT_PUBLIC_API_BASE_URL || "http://localhost:8000";
type ModelInfo = { model_configured: boolean; class_names: string[]; evaluation: null | { model?: string; evaluation_split?: string; accuracy?: number; macro_f1?: number; per_class?: Record<string, { precision: number; recall: number; f1: number; support: number }>; dataset_source?: { source?: string; source_url?: string; license?: string; citation?: string } } };

export function ModelEvaluation() {
  const [info, setInfo] = useState<ModelInfo | null>(null);
  const [unavailable, setUnavailable] = useState(false);

  useEffect(() => {
    let active = true;
    fetch(`${API_BASE}/api/model-info`, { cache: "no-store" })
      .then((response) => { if (!response.ok) throw new Error("API unavailable"); return response.json(); })
      .then((value: ModelInfo) => { if (active) setInfo(value); })
      .catch(() => { if (active) setUnavailable(true); });
    return () => { active = false; };
  }, []);

  return <section className="panel about-card model-evaluation-card"><div className="model-card-title"><div><h2><BrainCircuit size={15} /> Model and evaluation</h2><p>Only measured test results are shown here.</p></div><span className="mini-label">LIVE STATUS</span></div>
    {unavailable ? <div className="info-banner"><CircleAlert size={14} /> Start the FastAPI backend to show model status and test results.</div> : !info ? <div className="model-loading"><Activity size={15} className="spin" /> Checking model setup…</div> : !info.model_configured ? <div className="model-empty"><span className="status-dot" /><div><strong>Waiting for trained model weights</strong><p>Prepare the dataset and run the training script. The scanner won’t make predictions until a model is loaded.</p></div></div> : <>
      <div className="model-ready"><span className="status-dot live" /> Model loaded · {info.class_names.join(" / ")}</div>
      {info.evaluation ? <><div className="model-metrics-grid"><Metric label="TEST ACCURACY" value={formatMetric(info.evaluation.accuracy)} /><Metric label="MACRO F1" value={formatMetric(info.evaluation.macro_f1)} /></div><p className="privacy-note">{info.evaluation.evaluation_split || "Evaluation split"} · Values are from the saved evaluation report.</p>{info.evaluation.per_class && <div className="per-class-list">{Object.entries(info.evaluation.per_class).map(([name, metrics]) => <div className="per-class-row" key={name}><span>{name}</span><span>F1 <b>{formatMetric(metrics.f1)}</b></span><span>support <b>{metrics.support}</b></span></div>)}</div>}{info.evaluation.dataset_source?.source && <div className="dataset-source"><small>DATASET ATTRIBUTION</small><strong>{info.evaluation.dataset_source.source}</strong><span>{info.evaluation.dataset_source.license}</span><p>{info.evaluation.dataset_source.citation}</p>{info.evaluation.dataset_source.source_url && <a href={info.evaluation.dataset_source.source_url} target="_blank" rel="noreferrer">Open dataset page ↗</a>}</div>}</> : <div className="model-empty"><div><strong>Model is ready; no evaluation report found</strong><p>Run training with a held-out test split to generate evaluation metrics.</p></div></div>}
    </>}
  </section>;
}

function Metric({ label, value }: { label: string; value: string }) {
  return <div className="model-metric"><span>{label}</span><strong>{value}</strong></div>;
}

function formatMetric(value: number | undefined) {
  return typeof value === "number" && Number.isFinite(value) ? `${(value * 100).toFixed(1)}%` : "—";
}
