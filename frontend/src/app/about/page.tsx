import Link from "next/link";
import { ArrowRight, BrainCircuit, Leaf, ScanLine, ShieldCheck, Target } from "lucide-react";
import { ModelEvaluation } from "@/components/model-evaluation";

export default function AboutPage() {
  return <>
    <div className="page-heading"><div><div className="eyebrow"><span className="eyebrow-line" /> PROJECT OVERVIEW</div><h1>About SortSmart</h1><p>A student application exploring how computer vision can support clearer everyday waste sorting.</p></div><Link href="/scanner" className="button button-primary"><ScanLine size={14} /> Try the scanner <ArrowRight size={13} /></Link></div>
    <div className="about-grid">
      <section className="panel about-card"><div className="eyebrow"><span className="eyebrow-line" /> THE CHALLENGE</div><h2 style={{ marginTop: 12 }}>Making waste sorting easier to understand</h2><p>People may be unsure where everyday items belong, especially when packaging uses mixed materials. SortSmart is a learning prototype that explores whether an image classification model can offer a useful first suggestion.</p><p>The project is application-based and sits in the environment and computer vision domain. Its first scope is deliberately small: recyclable, organic, and general waste.</p><div className="project-facts"><div className="fact-box"><small>Project type</small><strong>Application-based</strong></div><div className="fact-box"><small>Domain</small><strong>Environment & computer vision</strong></div><div className="fact-box"><small>Model task</small><strong>3-class image classification</strong></div><div className="fact-box"><small>Architecture</small><strong>MobileNetV2 transfer learning</strong></div></div></section>
      <section className="sdg-large"><span className="sdg-number">SUSTAINABLE DEVELOPMENT GOAL 12</span><h2>Responsible consumption and production.</h2><p>SortSmart supports learning about responsible waste handling. Better sorting can contribute to more sustainable material use, while this prototype itself measures image predictions—not recycling outcomes or environmental impact.</p><span className="sdg-art"><Leaf size={30} /></span></section>
    </div>
    <section className="panel" style={{ marginTop: 14 }}><div className="panel-heading"><div><h2>How the system is intended to work</h2><p>A simple computer vision pipeline</p></div><BrainCircuit size={16} color="var(--green)" /></div><div className="steps-grid" style={{ padding: "0 15px 15px" }}>
      <div className="step-card"><span className="step-num">STEP 01 · IMAGE</span><h3>Capture or upload</h3><p>The user provides a single waste-item image in a supported format.</p></div>
      <div className="step-card"><span className="step-num">STEP 02 · MODEL</span><h3>Prepare and classify</h3><p>The API validates and resizes the image, then passes it to a configured trained model.</p></div>
      <div className="step-card"><span className="step-num">STEP 03 · GUIDANCE</span><h3>Show a suggestion</h3><p>The app displays the predicted category, confidence, and general disposal guidance.</p></div>
    </div></section>
    <div style={{ marginTop: 14 }}><ModelEvaluation /></div>
    <div className="about-grid" style={{ marginTop: 14 }}>
      <section className="panel about-card"><h2><Target size={15} style={{ color: "var(--green)", verticalAlign: "-3px", marginRight: 7 }} />Project objective</h2><p>Build a working web application that accepts an image, connects to a deep learning classifier, and presents a clear category result with a practical next step.</p><p><strong style={{ color: "var(--text)" }}>Outcome:</strong> an end-to-end prototype with held-out test results, per-class metrics, and a clear route for future improvement.</p></section>
      <section className="panel about-card"><h2><ShieldCheck size={15} style={{ color: "var(--green)", verticalAlign: "-3px", marginRight: 7 }} />Limitations and privacy</h2><p>Predictions can be wrong, especially for blurry images, mixed-material packaging, or items not represented in the training data. The app does not replace local disposal guidance.</p><p>Uploaded images are sent to the configured API for inference and are not saved by the frontend. Scan metadata is stored in this browser; an optional backend database can store metadata only.</p></section>
    </div>
    <p className="privacy-note">The scores above come from this model’s held-out test split and describe performance on that dataset. Results may differ for real-world photos; the project also does not measure whether an item was actually recycled. The RealWaste images are downloaded separately and cited above.</p>
  </>;
}
