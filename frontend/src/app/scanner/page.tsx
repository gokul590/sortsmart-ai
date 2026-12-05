"use client";

import { ChangeEvent, DragEvent, useCallback, useEffect, useMemo, useRef, useState } from "react";
import { AlertCircle, ArrowRight, Boxes, Camera, FileImage, Info, Leaf, LoaderCircle, Recycle, ScanLine, ShieldCheck, Sparkles, Sprout, Trash2, Upload, X } from "lucide-react";
import { addHistory, getClientId, ScanRecord, WasteCategory } from "@/lib/scans";
import { categoryInfo, Prediction, sampleItems } from "@/lib/predictions";

const MAX_BYTES = 8 * 1024 * 1024;
const ALLOWED = ["image/jpeg", "image/png", "image/webp"];
const API_BASE = process.env.NEXT_PUBLIC_API_BASE_URL || "http://localhost:8000";

type ResultState = { prediction: Prediction; kind: "model" | "example"; filename?: string };

export default function ScannerPage() {
  const inputRef = useRef<HTMLInputElement>(null);
  const videoRef = useRef<HTMLVideoElement>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const cameraRequestRef = useRef(0);
  const [file, setFile] = useState<File | null>(null);
  const [preview, setPreview] = useState("");
  const [dragging, setDragging] = useState(false);
  const [cameraActive, setCameraActive] = useState(false);
  const [cameraStarting, setCameraStarting] = useState(false);
  const [cameraReady, setCameraReady] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [result, setResult] = useState<ResultState | null>(null);

  const fileSize = useMemo(() => file ? `${(file.size / (1024 * 1024)).toFixed(2)} MB` : "", [file]);

  useEffect(() => {
    return () => { if (preview) URL.revokeObjectURL(preview); };
  }, [preview]);

  useEffect(() => {
    if (!cameraActive || !videoRef.current || !streamRef.current) return;
    videoRef.current.srcObject = streamRef.current;
    return () => { if (videoRef.current) videoRef.current.srcObject = null; };
  }, [cameraActive]);

  useEffect(() => {
    return () => {
      cameraRequestRef.current += 1;
      streamRef.current?.getTracks().forEach((track) => track.stop());
      streamRef.current = null;
    };
  }, []);

  function resetResult() { setResult(null); setError(""); }
  const stopCamera = useCallback(() => {
    cameraRequestRef.current += 1;
    streamRef.current?.getTracks().forEach((track) => track.stop());
    streamRef.current = null;
    setCameraActive(false);
    setCameraStarting(false);
    setCameraReady(false);
  }, []);

  async function startCamera() {
    if (cameraStarting || cameraActive) return;
    if (!navigator.mediaDevices?.getUserMedia) {
      setError("Live camera needs browser camera support and a secure page (HTTPS or localhost). You can still choose an image file.");
      return;
    }
    resetResult();
    const requestId = cameraRequestRef.current + 1;
    cameraRequestRef.current = requestId;
    setCameraStarting(true);
    setCameraReady(false);
    setError("");
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: false, video: { facingMode: { ideal: "environment" } } });
      if (requestId !== cameraRequestRef.current) {
        stream.getTracks().forEach((track) => track.stop());
        return;
      }
      streamRef.current = stream;
      setCameraActive(true);
    } catch (reason) {
      if (requestId !== cameraRequestRef.current) return;
      const name = reason instanceof Error ? reason.name : "";
      setError(name === "NotAllowedError" || name === "PermissionDeniedError"
        ? "Camera access was not allowed. Enable camera permission in your browser, then try again."
        : name === "NotFoundError" || name === "DevicesNotFoundError"
          ? "No camera was found. Connect a camera or choose an image file instead."
          : "The camera could not be started. Check browser permission and try again, or choose an image file.");
    } finally {
      if (requestId === cameraRequestRef.current) setCameraStarting(false);
    }
  }

  function capturePhoto() {
    const video = videoRef.current;
    if (!video || video.videoWidth === 0 || video.videoHeight === 0) {
      setError("The camera is still starting. Wait a moment, then capture the photo.");
      return;
    }
    const canvas = document.createElement("canvas");
    canvas.width = video.videoWidth;
    canvas.height = video.videoHeight;
    const context = canvas.getContext("2d");
    if (!context) {
      setError("This browser could not capture the camera frame. Please choose an image file instead.");
      return;
    }
    context.drawImage(video, 0, 0, canvas.width, canvas.height);
    canvas.toBlob((blob) => {
      if (!blob) {
        setError("The camera photo could not be created. Please try again.");
        return;
      }
      const photo = new File([blob], `sortsmart-camera-${Date.now()}.jpg`, { type: blob.type || "image/jpeg" });
      stopCamera();
      chooseFile(photo);
    }, "image/jpeg", 0.9);
  }

  function chooseFile(next: File | undefined) {
    if (!next) return;
    stopCamera();
    resetResult();
    if (!ALLOWED.includes(next.type)) { setFile(null); setPreview(""); setError("Please choose a JPG, PNG, or WEBP image."); return; }
    if (next.size > MAX_BYTES) { setFile(null); setPreview(""); setError("This image is larger than 8 MB. Choose a smaller image to continue."); return; }
    setFile(next);
    setPreview(URL.createObjectURL(next));
  }
  function onInput(event: ChangeEvent<HTMLInputElement>) { chooseFile(event.target.files?.[0]); event.target.value = ""; }
  function onDrop(event: DragEvent<HTMLDivElement>) { event.preventDefault(); setDragging(false); chooseFile(event.dataTransfer.files?.[0]); }
  function removeFile() { stopCamera(); setFile(null); setPreview(""); resetResult(); if (inputRef.current) inputRef.current.value = ""; }

  async function analyze() {
    if (!file) { setError("Choose an image first."); return; }
    setBusy(true); setError(""); setResult(null);
    try {
      const body = new FormData();
      body.append("file", file);
      const response = await fetch(`${API_BASE}/api/predict`, { method: "POST", headers: { "X-Client-ID": getClientId() }, body });
      const payload = await response.json().catch(() => ({}));
      if (!response.ok) {
        const detail = payload.detail && typeof payload.detail === "object" ? payload.detail : {};
        if (response.status === 503 && detail.code === "model_not_configured") {
          throw new Error("MODEL_NOT_CONFIGURED");
        }
        throw new Error(detail.message || payload.detail || `The classifier returned an error (${response.status}).`);
      }
      const category = payload.predicted_class as WasteCategory;
      if (!["recyclable", "organic", "general"].includes(category)) throw new Error("The model returned an unknown category. Check its class order in the backend settings.");
      const confidence = Number(payload.confidence);
      if (!Number.isFinite(confidence) || confidence < 0 || confidence > 1) throw new Error("The API returned an invalid confidence value. Expected a number between 0 and 1.");
      const prediction: Prediction = {
        predicted_class: category,
        confidence,
        uncertain: Boolean(payload.uncertain),
        probabilities: payload.probabilities,
        disposal_recommendation: payload.disposal_recommendation || categoryInfo[category].guidance,
      };
      const id = typeof crypto !== "undefined" && "randomUUID" in crypto ? crypto.randomUUID() : `scan-${Date.now()}-${Math.random().toString(36).slice(2)}`;
      const record: ScanRecord = { id, category, confidence: prediction.confidence, guidance: prediction.disposal_recommendation, createdAt: new Date().toISOString(), filename: file.name, source: "model" };
      addHistory(record);
      setResult({ prediction, kind: "model", filename: file.name });
    } catch (reason) {
      const message = reason instanceof Error ? reason.message : "Something went wrong while analyzing this image.";
      setError(message === "MODEL_NOT_CONFIGURED"
        ? "The API is running, but trained model weights are not configured yet. Add your .keras model and class names in the backend folder, then restart the API. You can explore the clearly labeled examples below meanwhile."
        : message.includes("Failed to fetch") || message.includes("NetworkError")
          ? "Could not reach the FastAPI server. Start the backend and try again. No prediction was made."
          : message);
    } finally { setBusy(false); }
  }

  function showExample(category: WasteCategory, name: string) {
    const guidance = categoryInfo[category].guidance;
    setResult({ kind: "example", filename: name, prediction: { predicted_class: category, confidence: 0, disposal_recommendation: guidance } });
    setError("");
  }

  const info = result ? categoryInfo[result.prediction.predicted_class] : null;
  const CategoryIcon = result ? result.prediction.predicted_class === "recyclable" ? Recycle : result.prediction.predicted_class === "organic" ? Sprout : Trash2 : ScanLine;

  return <>
    <div className="page-heading"><div><div className="eyebrow"><span className="eyebrow-line" /> IMAGE CLASSIFIER</div><h1>AI waste scanner</h1><p>Take a live camera photo or choose a clear image of one item to explore a model prediction and sorting suggestion.</p></div><div className="heading-actions"><span className="tag"><Camera size={11} /> LIVE CAMERA · JPG · PNG · WEBP · MAX 8 MB</span></div></div>
    <div className="scanner-layout">
      <section className="panel upload-panel" aria-labelledby="upload-title">
        <div className="panel-heading" style={{ padding: "0 0 14px" }}><div><h2 id="upload-title">Capture or upload an item</h2><p>For best results, use a bright, uncluttered image.</p></div><span className="mini-label">MAX 8 MB</span></div>
        <div className={`upload-zone ${dragging ? "dragging" : ""} ${preview ? "has-file" : ""} ${cameraActive ? "camera-active" : ""}`} onDragOver={(e) => { e.preventDefault(); setDragging(true); }} onDragLeave={() => setDragging(false)} onDrop={onDrop}>
          {cameraActive ? <div className="camera-preview">
            <div className="camera-feed-wrap"><video ref={videoRef} className="camera-feed" autoPlay playsInline muted onLoadedMetadata={() => setCameraReady(true)} aria-label="Live camera preview" /><span className="camera-live-label"><span /> LIVE PREVIEW</span></div>
            <p className="camera-caption">The live preview stays in this browser. Capture a still photo to review it before analysis.</p>
            <div className="camera-actions"><button type="button" className="button button-primary" onClick={capturePhoto} disabled={!cameraReady}><Camera size={14} /> Capture photo</button><button type="button" className="button button-secondary" onClick={stopCamera}>Close camera</button></div>
          </div> : preview ? <>
            <div className="file-preview"><img src={preview} alt={`Preview of ${file?.name || "selected waste item"}`} /><div className="preview-overlay"><button className="icon-button" title="Remove image" aria-label="Remove image" onClick={removeFile}><X size={15} /></button></div></div>
            <div className="upload-meta"><span><FileImage size={13} style={{ verticalAlign: "-2px", marginRight: 5 }} />{file?.name}</span><span>{fileSize}</span></div>
            <div className="upload-choice-actions"><button type="button" className="button button-secondary" onClick={() => inputRef.current?.click()}><Upload size={13} /> Choose another</button><button type="button" className="button button-secondary" onClick={startCamera} disabled={cameraStarting}><Camera size={13} /> {cameraStarting ? "Requesting access…" : "Retake with camera"}</button></div>
          </> : <>
            <span className="upload-icon"><Upload size={21} /></span>
            <h2>Drop your image here</h2>
            <p>Take a photo now or browse files from your device</p>
            <div className="upload-choice-actions"><button type="button" className="button button-secondary" onClick={() => inputRef.current?.click()}><Upload size={14} /> Choose image</button><button type="button" className="button button-primary" onClick={startCamera} disabled={cameraStarting}><Camera size={14} /> {cameraStarting ? "Requesting access…" : "Use live camera"}</button></div>
            {cameraStarting && <span className="camera-request-note" role="status">Waiting for camera permission…</span>}
            <span className="mini-label" style={{ marginTop: 13 }}>JPG · PNG · WEBP</span>
          </>}
          <input className="upload-hidden" ref={inputRef} type="file" accept="image/jpeg,image/png,image/webp" capture="environment" onChange={onInput} aria-label="Choose a waste image" />
        </div>
        <div className="upload-bottom"><small><ShieldCheck size={13} style={{ verticalAlign: "-3px", marginRight: 5 }} />Camera stays on this device until you capture. The image is sent to the configured API only when you analyze it.</small><button className="button button-primary" disabled={!file || busy} onClick={analyze}>{busy ? <><LoaderCircle className="spin" size={15} /> Analyzing image…</> : <><ScanLine size={15} /> Analyze waste <ArrowRight size={14} /></>}</button></div>
        {error && <div className="error-banner" role="alert"><AlertCircle size={15} /> <span>{error}</span></div>}
        {busy && <div className="info-banner" role="status"><LoaderCircle size={14} className="spin" /> Sending image to the classifier. Please wait for the model response.</div>}
        {result && info && <div className="result-card" aria-live="polite">
          <div className="result-header"><div><span className="eyebrow"><span className="eyebrow-line" />{result.kind === "model" ? "MODEL PREDICTION" : "ILLUSTRATIVE EXAMPLE"}</span><h3 style={{ marginTop: 9 }}>{result.kind === "example" ? result.filename : info.label}</h3></div><span className={`category-icon ${info.color}`}><CategoryIcon size={18} /></span></div>
          <p className="result-lead">{info.title} {result.kind === "example" ? "This is a learning example, not a prediction from the trained model." : "Review the suggestion and check your local sorting rules."}</p>
          {result.kind === "model" && <><div className="confidence-row"><span>Model confidence</span><b>{Math.round(result.prediction.confidence * 100)}%</b></div><div className="confidence-track"><span style={{ width: `${Math.max(0, Math.min(100, result.prediction.confidence * 100))}%` }} /></div></>}
          {result.kind === "model" && result.prediction.uncertain && <div className="info-banner"><Info size={14} /> The model is unsure. Treat this as inconclusive and check the sorting guide or retake a clearer photo.</div>}
          <div className="result-guide"><Leaf size={15} /><span>{result.prediction.disposal_recommendation}</span></div>
          {result.kind === "model" && <p className="privacy-note">Prediction saved to this browser’s history. Uploaded image is not stored by the app.</p>}
        </div>}
      </section>

      <aside className="side-stack">
        <section className="panel side-note"><h3><Sparkles size={15} /> How to get a clearer result</h3><p>Photograph one item at a time in good light. Keep the item in focus and avoid busy backgrounds. The model can still make mistakes, especially with mixed materials.</p></section>
        <section className="panel"><div className="panel-heading"><div><h2>Explore examples</h2><p>Examples are educational only</p></div><span className="mini-label">DEMO</span></div>
          <div className="sample-list">{sampleItems.map((item) => {
            const Icon = item.icon === "leaf" ? Sprout : item.icon === "bottle" ? Recycle : Boxes;
            return <button key={item.name} className="sample-item" onClick={() => showExample(item.category, item.name)}><span className="sample-symbol"><Icon size={16} /></span><span><strong>{item.name}</strong><small>{categoryInfo[item.category].label} · example guide</small></span><ArrowRight size={14} /></button>;
          })}</div>
        </section>
        <section className="panel side-note"><h3><Info size={15} /> About this prototype</h3><p>SortSmart is a student deep learning project with a trained model and connected API for real predictions. Sorting guidelines differ by location, so use local council guidance for final decisions.</p></section>
      </aside>
    </div>
  </>;
}
