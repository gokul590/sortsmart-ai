"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useState } from "react";
import {
  Activity, ArrowUpRight, AudioLines, BarChart3, BookOpen, Building2, ChevronDown, CircleHelp,
  FileCheck2, History, LayoutDashboard, Leaf, Map, Menu, Moon, Recycle, ScanLine, Settings2, ShieldCheck, Sun, X,
} from "lucide-react";

const navItems = [
  { href: "/", label: "Overview", icon: LayoutDashboard },
  { href: "/command-center", label: "Command Center", icon: Activity, badge: "ALL" },
  { href: "/scanner", label: "AI scanner", icon: ScanLine, badge: "AI" },
  { href: "/analytics", label: "Analytics", icon: BarChart3 },
  { href: "/collection-planner", label: "Collection planner", icon: Map, badge: "15" },
  { href: "/history", label: "Scan history", icon: History },
  { href: "/learn", label: "Learn & sort", icon: BookOpen },
  { href: "/voice-assistant", label: "Voice assistant", icon: AudioLines, badge: "26" },
  { href: "/municipality-portal", label: "Municipality portal", icon: Building2, badge: "27" },
  { href: "/sorting-simulator", label: "Sorting simulator", icon: Recycle, badge: "28" },
  { href: "/certificate-generator", label: "Certificates", icon: FileCheck2, badge: "29" },
  { href: "/security-center", label: "Security & audit", icon: ShieldCheck, badge: "30" },
];

const pageNames: Record<string, string> = {
  "/": "Overview", "/scanner": "AI scanner", "/analytics": "Analytics",
  "/history": "Scan history", "/learn": "Learn & sort", "/about": "About SortSmart", "/privacy": "Privacy",
  "/collection-planner": "Collection planner", "/command-center": "Command Center",
  "/digital-twin": "Smart city digital twin", "/value-recovery": "Waste value recovery",
  "/quality-inspector": "Waste quality inspector", "/recycle-connect": "RecycleConnect",
  "/carbon-intelligence": "Carbon intelligence", "/waste-forecasting": "Waste forecasting",
  "/qr-disposal": "QR disposal assistant", "/community-ecowatch": "Community EcoWatch",
  "/voice-assistant": "AI Voice Waste Assistant", "/municipality-portal": "Government & Municipality Portal",
  "/sorting-simulator": "Automated Waste Sorting Simulator", "/certificate-generator": "Sustainability Certificate Generator", "/security-center": "Security & Audit Center",
  "/ai-research-lab": "Explainable AI research lab", "/eco-champion": "Eco Champion",
};

const workspaceVisuals: Record<string, { image: string; alt: string; label: string }> = {
  "/scanner": { image: "/smart-bins.jpg", alt: "Clearly separated smart waste bins ready for image-based sorting", label: "AI WASTE CLASSIFICATION" },
  "/analytics": { image: "/municipality-control-room.jpg", alt: "Waste operations analytics and city monitoring screens", label: "WASTE DATA & ANALYTICS" },
  "/history": { image: "/recyclables-materials.jpg", alt: "Recovered paper, glass and plastic sorted for recycling", label: "YOUR SCAN RECORDS" },
  "/learn": { image: "/smart-bins.jpg", alt: "Colour-coded waste separation stations", label: "LEARN TO SORT BETTER" },
  "/about": { image: "/recycling-plant.jpg", alt: "Modern material recovery and recycling facility", label: "ABOUT SORTSMART AI" },
  "/collection-planner": { image: "/collection-truck.jpg", alt: "Municipal waste collection vehicle on a city route", label: "SMART COLLECTION PLANNING" },
  "/privacy": { image: "/secure-server-room.jpg", alt: "Secure infrastructure and controlled access", label: "PRIVACY & DATA CARE" },
};

const API_BASE = process.env.NEXT_PUBLIC_API_BASE_URL || "http://localhost:8000";

export function AppShell({ children }: { children: React.ReactNode }) {
  const pathname = usePathname();
  const [theme, setTheme] = useState<"dark" | "light">("dark");
  const [menuOpen, setMenuOpen] = useState(false);
  const [modelStatus, setModelStatus] = useState<"checking" | "ready" | "missing" | "offline">("checking");

  useEffect(() => {
    const saved = window.localStorage.getItem("sortsmart.theme");
    if (saved === "light" || saved === "dark") setTheme(saved);
  }, []);

  useEffect(() => {
    document.documentElement.dataset.theme = theme;
    window.localStorage.setItem("sortsmart.theme", theme);
  }, [theme]);

  useEffect(() => setMenuOpen(false), [pathname]);

  useEffect(() => {
    let alive = true;
    const check = async () => {
      try {
        const response = await fetch(`${API_BASE}/health`, { cache: "no-store" });
        const health = await response.json();
        if (alive) setModelStatus(health.model_configured ? "ready" : "missing");
      } catch {
        if (alive) setModelStatus("offline");
      }
    };
    check();
    const timer = window.setInterval(check, 30000);
    return () => { alive = false; window.clearInterval(timer); };
  }, []);

  return (
    <div className="app-shell">
      <aside className={`sidebar ${menuOpen ? "sidebar-open" : ""}`}>
        <Link href="/" className="brand-lockup" aria-label="SortSmart home">
          <span className="brand-mark"><Leaf size={20} strokeWidth={2.2} /></span>
          <span className="brand-name">sort<span>smart</span><small>AI WASTE INTELLIGENCE</small></span>
        </Link>
        <div className="workspace-pill"><span className="status-dot live" /> LOCAL WORKSPACE <ChevronDown size={13} /></div>
        <div className="nav-caption">WORKSPACE</div>
        <nav className="side-nav" aria-label="Main navigation">
          {navItems.map(({ href, label, icon: Icon, badge }) => {
            const active = pathname === href;
            return <Link key={href} href={href} className={`nav-link ${active ? "active" : ""}`} aria-current={active ? "page" : undefined}>
              <Icon size={18} strokeWidth={1.8} /><span>{label}</span>{badge && <span className="nav-badge">{badge}</span>}
              {active && <span className="nav-active-mark" />}
            </Link>;
          })}
        </nav>
        <div className="sidebar-spacer" />
        <section className="sdg-card">
          <div className="sdg-topline"><span className="sdg-icon"><Leaf size={16} /></span><span>OUR NORTH STAR</span></div>
          <strong>Small actions.<br />Circular future.</strong>
          <p>Aligned with the UN Sustainable Development Goals.</p>
          <div className="sdg-footer"><span>SDG 12</span><ArrowUpRight size={14} /></div>
        </section>
        <Link href="/about" className={`nav-link about-link ${pathname === "/about" ? "active" : ""}`}>
          <CircleHelp size={18} strokeWidth={1.8} /><span>About the project</span>
        </Link>
        <div className="sidebar-foot"><span className="avatar">S</span><div><strong>Student workspace</strong><small>Local demo account</small></div><Settings2 size={16} /></div>
      </aside>

      {menuOpen && <button className="mobile-scrim" aria-label="Close navigation" onClick={() => setMenuOpen(false)} />}
      <div className="main-column">
        <header className="topbar">
          <button className="mobile-menu icon-button" aria-label={menuOpen ? "Close menu" : "Open menu"} onClick={() => setMenuOpen(!menuOpen)}>
            {menuOpen ? <X size={20} /> : <Menu size={20} />}
          </button>
          <div className="topbar-title"><span>SortSmart</span><span className="crumb-divider">/</span><strong>{pageNames[pathname] || "Workspace"}</strong></div>
          <div className="topbar-actions">
            <span className="system-status" title="Status read from the FastAPI /health endpoint"><span className={`status-dot ${modelStatus === "ready" ? "live" : modelStatus === "offline" ? "offline" : ""}`} /> MODEL <b>{modelStatus === "checking" ? "CHECKING" : modelStatus === "ready" ? "READY" : modelStatus === "offline" ? "API OFFLINE" : "NOT CONFIGURED"}</b></span>
            <button className="icon-button theme-toggle" aria-label={`Switch to ${theme === "dark" ? "light" : "dark"} mode`} title="Toggle theme" onClick={() => setTheme(theme === "dark" ? "light" : "dark")}>
              {theme === "dark" ? <Sun size={17} /> : <Moon size={17} />}
            </button>
            <Link href="/scanner" className="button button-primary topbar-cta"><ScanLine size={16} /> New scan</Link>
          </div>
        </header>
        <main className="page-content">
          {workspaceVisuals[pathname] && <section className="module-photo-hero workspace-photo-hero"><img src={workspaceVisuals[pathname].image} alt={workspaceVisuals[pathname].alt}/><div><span>{workspaceVisuals[pathname].label}</span><h2>{workspaceVisuals[pathname].alt}</h2></div></section>}
          {children}
        </main>
        <footer className="app-footer"><span>SortSmart AI <span className="footer-dot">•</span> A student deep learning project</span><span>Predictions are educational guidance. Local sorting rules vary. <Link href="/privacy" className="text-link">Privacy</Link></span></footer>
      </div>
      <nav className="mobile-bottom-nav" aria-label="Mobile navigation">
        {navItems.slice(0, 5).map(({ href, label, icon: Icon }) => <Link key={href} href={href} className={pathname === href ? "active" : ""}>
          <Icon size={18} /><span>{label === "Overview" ? "Home" : label === "Command Center" ? "Command" : label === "AI scanner" ? "Scan" : label === "Analytics" ? "Insights" : label === "Collection planner" ? "Plan" : "History"}</span>
        </Link>)}
      </nav>
    </div>
  );
}
