import { AlertTriangle, CircleHelp, Droplets, Recycle, Sprout, Trash2 } from "lucide-react";

const categories = [
  { key: "recyclable" as const, icon: Recycle, className: "", heading: "Recyclable", text: "Materials that may be collected and processed into new products when accepted locally.", tips: ["Clean paper", "Cardboard", "Glass bottles", "Metal cans"] },
  { key: "organic" as const, icon: Sprout, className: "organic-card", heading: "Organic", text: "Food and garden scraps that may be composted through a local program.", tips: ["Fruit peels", "Vegetable scraps", "Coffee grounds", "Garden trimmings"] },
  { key: "general" as const, icon: Trash2, className: "general-card", heading: "General waste", text: "Items that are not accepted in common recycling or organics collections.", tips: ["Soiled wrappers", "Used tissues", "Mixed materials", "Non-recyclable packaging"] },
];

export default function LearnPage() {
  return <>
    <div className="page-heading"><div><div className="eyebrow"><span className="eyebrow-line" /> SORT WITH CONFIDENCE</div><h1>Learn & sort</h1><p>A practical guide to common waste categories. Always follow your local collection rules.</p></div></div>
    <div className="guide-grid">{categories.map(({ key, icon: Icon, className, heading, text, tips }) => <article className={`guide-card ${className}`} key={key}><span className="guide-symbol"><Icon size={19} /></span><h2>{heading}</h2><p>{text}</p><div className="chip-list">{tips.map((tip) => <span key={tip} className="chip">{tip}</span>)}</div></article>)}</div>
    <div className="guide-tip"><Droplets size={16} /><div><strong>Prep before you sort</strong><p>Empty containers, keep recyclables dry where required, and separate food scraps from packaging. Local programs can have specific preparation rules.</p></div></div>
    <div className="panel" style={{ marginTop: 15 }}><div className="panel-heading"><div><h2>Common sorting mistakes</h2><p>Small checks can help keep materials usable.</p></div><AlertTriangle size={16} color="var(--amber)" /></div><div className="mistake-grid"><div><span className="mistake-number">01</span><strong>Recycling dirty containers</strong><p>Food residue can affect sorting and processing. Empty and rinse when local guidance asks.</p></div><div><span className="mistake-number">02</span><strong>Putting mixed materials together</strong><p>Some packaging combines materials that need different disposal routes. Check the label and local guide.</p></div><div><span className="mistake-number">03</span><strong>Assuming every item is accepted</strong><p>Collection programs differ. A material marked recyclable may not be accepted in your curbside bin.</p></div></div></div>
    <div className="panel" style={{ marginTop: 15 }}><div className="panel-heading"><div><h2>Frequently asked questions</h2><p>About SortSmart and waste classification.</p></div><CircleHelp size={16} color="var(--green)" /></div><div className="faq-list" style={{ margin: "0 14px 14px" }}>
      <details className="faq-item"><summary>What does SortSmart classify?</summary><p>The prototype is designed to classify one item image into recyclable, organic, or general waste. Its results depend on the model and training data connected by the project owner.</p></details>
      <details className="faq-item"><summary>Can I rely on the result for local disposal?</summary><p>Use the result as educational guidance only. Local council or collection-provider rules are the authority for what goes in each bin.</p></details>
      <details className="faq-item"><summary>Are example cards real predictions?</summary><p>No. The sample cards show illustrative sorting guidance. Only the connected trained model can return a model prediction.</p></details>
      <details className="faq-item"><summary>What image formats can I upload?</summary><p>JPG, PNG, and WEBP images up to 8 MB are accepted by the web interface.</p></details>
    </div></div>
  </>;
}
