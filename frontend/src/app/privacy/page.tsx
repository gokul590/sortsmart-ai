import Link from "next/link";
import { ArrowLeft, Database, FileImage, HardDrive, ShieldCheck } from "lucide-react";

export default function PrivacyPage() {
  return <>
    <div className="page-heading"><div><div className="eyebrow"><span className="eyebrow-line" /> PRIVACY</div><h1>Your data, explained</h1><p>This page describes how the SortSmart student prototype handles information.</p></div><Link href="/" className="button button-secondary"><ArrowLeft size={14} /> Back to overview</Link></div>
    <div className="guide-grid privacy-grid">
      <section className="guide-card"><span className="guide-symbol"><FileImage size={18} /></span><h2>Images and live camera</h2><p>Live camera starts only after you choose “Use live camera” and allow browser permission. Preview stays in your browser. Captured or uploaded images are sent to the configured FastAPI endpoint only when you choose “Analyze waste.” The API holds the image in memory for classification and does not save the image file.</p></section>
      <section className="guide-card organic-card"><span className="guide-symbol"><HardDrive size={18} /></span><h2>Browser history</h2><p>Successful model predictions are saved in this browser’s local storage. The History page lets you export those records or clear them. Example cards are not saved as model scans.</p></section>
      <section className="guide-card general-card"><span className="guide-symbol"><Database size={18} /></span><h2>Optional database</h2><p>If a project owner configures MongoDB, the API may store prediction metadata such as category, confidence, time, filename, and guidance. It does not store the image bytes.</p></section>
    </div>
    <div className="guide-tip"><ShieldCheck size={16} /><div><strong>Prototype account and privacy limits</strong><p>SortSmart’s local workspace is not a sign-in account. Its browser ID is a demo identifier, not secure authentication. Do not use sensitive images. A public service needs real authentication, a reviewed privacy policy, and secure database access.</p></div></div>
  </>;
}
