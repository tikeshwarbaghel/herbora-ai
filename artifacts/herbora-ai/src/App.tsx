import { HerbDetailPanel } from "./herb-details-panel";
import type { IdentifyResponse } from "@/lib/herb-service";
import { type FormEvent, type ReactNode, useEffect, useMemo, useRef, useState } from "react";
import { QueryClient, QueryClientProvider, useQueryClient } from "@tanstack/react-query";
import { ErrorBoundary } from "@/components/error-boundary";
import { Toaster } from "@/components/ui/toaster";
import { TooltipProvider } from "@/components/ui/tooltip";
import { ArrowDownWideNarrow, ArrowLeft, ArrowRight, Bookmark, BookOpen, Check, ChevronDown, CircleAlert, FlaskConical, Grid2X2, ImagePlus, Info, Leaf, List, LoaderCircle, LogOut, Menu, Moon, Search, Settings, ShieldCheck, Sprout, Sun, Upload, UserRound, X } from "lucide-react";
import { Link, Redirect, Route, Switch, Router as WouterRouter, useLocation, useParams, useSearch } from "wouter";
import { ClerkProvider, SignIn, SignUp, useClerk, useUser } from "@clerk/react";
import { useSignIn } from "@clerk/react/legacy";
import { shadcn } from "@clerk/themes";
import { herbs, localNamesText, type Herb } from "@/lib/herb-data";
import { getEvidence, getHerbById, getHerbs, getRecommendations, getSafetyInformation, identifyHerb, searchHerbs } from "@/lib/herb-service";
import { useSavedHerbs } from "@/lib/use-saved-herbs";
import { AccountProfilePage, SavedHerbsPage, SettingsPage } from "@/AccountPages";
import { HerbVisual } from "@/components/herb-visual";

const queryClient = new QueryClient();
const basePath = import.meta.env.BASE_URL.replace(/\/$/, "");
// On localhost, skip Replit's host-based key derivation and use env var directly.
// proxyUrl is only set when explicitly provided (production/Replit), not on localhost.
const clerkPubKey = import.meta.env.VITE_CLERK_PUBLISHABLE_KEY as string | undefined;
const clerkProxyUrl = import.meta.env.VITE_CLERK_PROXY_URL as string | undefined;
function stripBase(path: string): string { return basePath && path.startsWith(basePath) ? path.slice(basePath.length) || "/" : path; }
if (!clerkPubKey) throw new Error("Missing VITE_CLERK_PUBLISHABLE_KEY in .env file");
const clerkAppearance = {
  theme: shadcn,
  cssLayerName: "clerk",
  options: { logoPlacement: "none" as const },
  variables: {
    colorPrimary: "#16834A",
    colorDanger: "#B42318",
    fontFamily: "DM Sans, sans-serif",
    borderRadius: "0.75rem",
  },
  elements: {
    rootBox: "w-full flex justify-center",
    cardBox: "!bg-transparent !shadow-none !border-0 w-full overflow-visible",
    card: "!shadow-none !border-0 !bg-transparent !rounded-none !p-0",
    footer: "!shadow-none !border-0 !bg-transparent !rounded-none !pt-2",
    headerTitle: "font-semibold text-2xl text-center tracking-tight",
    headerSubtitle: "text-sm text-center opacity-80 mt-1 mb-2",
    formFieldLabel: "text-xs font-semibold tracking-wide uppercase",
    formFieldInput: "rounded-xl text-sm transition-all",
    socialButtonsBlockButton: "rounded-xl font-medium transition-all text-sm py-2.5",
    formButtonPrimary: "rounded-xl font-semibold text-sm py-3 transition-all",
    footerActionLink: "font-semibold underline-offset-4 hover:underline",
    dividerLine: "opacity-40",
  },
};
const navItems = [
  { href: "/", label: "Overview", icon: Sprout },
  { href: "/identify", label: "Identify", icon: ImagePlus },
  { href: "/herbs", label: "Herb library", icon: BookOpen },
  { href: "/search", label: "Search", icon: Search },
  { href: "/recommendations", label: "Explore related", icon: ArrowDownWideNarrow },
  { href: "/evidence-safety", label: "Evidence & safety", icon: ShieldCheck },
  { href: "/about", label: "About & method", icon: Info },
];

const pageHints: Record<string, string> = {
  "/": "AI-based Ayurvedic herbal knowledge platform",
  "/identify": "Upload a leaf photo and get an AI identification",
  "/herbs": "Browse all herb records with filters",
  "/search": "Search herbs by name, family or property",
  "/recommendations": "Herbs linked by family and plant part",
  "/evidence-safety": "Sources, references and safety notes",
  "/about": "Methodology, dataset and model results",
  "/profile": "Your account details",
  "/saved-herbs": "Herbs you saved on this device",
  "/settings": "Account preferences",
};

const pageTitles: Record<string, string> = {
  "/": "Overview",
  "/identify": "Identify a herb",
  "/herbs": "Herbal library",
  "/search": "Search the library",
  "/recommendations": "Related herbs",
  "/evidence-safety": "Evidence & safety",
  "/about": "About the project",
  "/profile": "My profile",
  "/saved-herbs": "Saved herbs",
  "/settings": "Settings",
};

function PageMeta({ title, description }: { title: string; description: string }) {
  useEffect(() => {
    document.title = `${title} — HERBORA AI`;
    let meta = document.querySelector('meta[name="description"]') as HTMLMetaElement | null;
    if (!meta) { meta = document.createElement("meta"); meta.name = "description"; document.head.appendChild(meta); }
    meta.content = description;
  }, [title, description]);
  return null;
}

function maskEmail(email?: string): string {
  if (!email) return "";
  const parts = email.split("@");
  if (parts.length !== 2) return email;
  const [local, domain] = parts;
  if (local.length <= 2) return `${local[0]}***@${domain}`;
  return `${local.slice(0, 2)}***@${domain}`;
}

function Shell({ children }: { children: ReactNode }) {
  const [location] = useLocation();
  const [, setLocation] = useLocation();
  const [menuOpen, setMenuOpen] = useState(false);
  const [globalQuery, setGlobalQuery] = useState("");
  const [theme, setTheme] = useState<"light" | "dark">(() => { try { return localStorage.getItem("herbora-theme") === "dark" ? "dark" : "light"; } catch { return "light"; } });
  useEffect(() => {
    document.documentElement.setAttribute("data-theme", theme);
    document.documentElement.classList.toggle("dark", theme === "dark");
    try { localStorage.setItem("herbora-theme", theme); } catch { /* ignore */ }
  }, [theme]);
  const { user } = useUser();
  const { signOut } = useClerk();
  const globalSearchRef = useRef<HTMLInputElement>(null);
  const accountMenuRef = useRef<HTMLDetailsElement>(null);
  useEffect(() => {
    setMenuOpen(false);
    if (accountMenuRef.current) accountMenuRef.current.open = false;
  }, [location]);
  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key !== "/" || event.metaKey || event.ctrlKey || event.altKey) return;
      const target = event.target;
      if (target instanceof HTMLElement && (target.isContentEditable || ["INPUT", "TEXTAREA", "SELECT"].includes(target.tagName))) return;
      event.preventDefault();
      globalSearchRef.current?.focus();
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, []);
  const activePage = pageTitles[location] ?? (location.startsWith("/herbs/") ? "Herb profile" : "HERBORA");
  const displayName = [user?.firstName, user?.lastName].filter(Boolean).join(" ") || user?.username || user?.primaryEmailAddress?.emailAddress || "HERBORA member";
  const initials = displayName.split(/\s+/).map((part) => part[0]).join("").slice(0, 2).toUpperCase();
  const primaryItems = navItems.slice(0, 4);
  const studyItems = navItems.slice(4);
  return <div className="app-shell">
    {menuOpen && <button type="button" className="sidebar-backdrop" aria-label="Close navigation" onClick={() => setMenuOpen(false)}/>}
    <aside className={`sidebar ${menuOpen ? "is-open" : ""}`} id="primary-navigation">
      <Link href="/" className="brand" aria-label="HERBORA AI overview" onClick={() => { if (window.innerWidth < 881) setMenuOpen(false); }}>
        <span className="brand-mark"><Sprout size={23}/></span>
        <span><b>HERBORA</b><small>AYURVEDIC HERBAL AI</small></span>
      </Link>
      <div className="sidebar-rule"/>
      <p className="sidebar-label">Explore</p>
      <nav className="sidebar-nav" aria-label="Main navigation">
        {primaryItems.map(({ href, label, icon: Icon }) => {
          const active = location === href || (href === "/herbs" && location.startsWith("/herbs/"));
          return <Link key={href} href={href} onClick={() => { if (window.innerWidth < 881) setMenuOpen(false); }} className={`sidebar-link ${active ? "active" : ""}`} aria-current={active ? "page" : undefined} data-testid={`link-nav-${href === "/" ? "overview" : href.slice(1).replaceAll("/", "-")}`}><Icon size={18}/><span>{label}</span>{active && <span className="sidebar-active-mark"/>}</Link>;
        })}
      </nav>
      <p className="sidebar-label sidebar-label-spaced">Study & references</p>
      <nav className="sidebar-nav" aria-label="Study and reference navigation">
        {studyItems.map(({ href, label, icon: Icon }) => {
          const active = location === href;
          return <Link key={href} href={href} onClick={() => { if (window.innerWidth < 881) setMenuOpen(false); }} className={`sidebar-link ${active ? "active" : ""}`} aria-current={active ? "page" : undefined} data-testid={`link-nav-${href.slice(1)}`}><Icon size={18}/><span>{label}</span>{active && <span className="sidebar-active-mark"/>}</Link>;
        })}
      </nav>
      <div className="sidebar-bottom">
        <div className="sidebar-notice"><ShieldCheck size={17}/><p><strong>Learning reference</strong><br/>Educational use only. Not medical advice.</p></div>
        <div className="sidebar-caption">HERBORA AI <span>·</span> ACADEMIC PROJECT</div>
      </div>
    </aside>
    <div className="main-layout">
      <header className="topbar">
        <button type="button" className="mobile-menu" onClick={() => setMenuOpen(!menuOpen)} aria-expanded={menuOpen} aria-controls="primary-navigation" aria-label={menuOpen ? "Close navigation" : "Open navigation"} data-testid="button-mobile-navigation"><Menu size={21}/></button>
        <div className="topbar-title"><span>HERBORA AI</span><h1>{activePage}</h1></div>
        <form className="global-search" role="search" onSubmit={(event) => { event.preventDefault(); if (globalQuery.trim()) setLocation(`/search?q=${encodeURIComponent(globalQuery.trim())}`); }}>
          <Search size={18}/><input ref={globalSearchRef} value={globalQuery} onChange={(event) => setGlobalQuery(event.target.value)} placeholder="Search herbs and records" aria-label="Search the herb library" data-testid="input-global-search"/><kbd>/</kbd>
        </form>
        <div className="topbar-actions">
        <Link href="/identify" className="topbar-cta" data-testid="link-topbar-identify"><ImagePlus size={16}/><span>Identify a herb</span></Link>
        <button type="button" className="theme-toggle" onClick={() => setTheme(theme === "dark" ? "light" : "dark")} aria-label={theme === "dark" ? "Switch to light mode" : "Switch to dark mode"} title={theme === "dark" ? "Light mode" : "Dark mode"} data-testid="button-theme-toggle">{theme === "dark" ? <Sun size={18}/> : <Moon size={18}/>}</button>
        {user ? <details className="account-menu" ref={accountMenuRef}>
          <summary aria-label={`Account menu for ${displayName}`} data-testid="button-account-menu">
            <span className="account-avatar">{user.imageUrl ? <img src={user.imageUrl} alt=""/> : initials}</span><span className="account-menu-name">{displayName}</span><ChevronDown size={15}/>
          </summary>
          <div className="account-menu-panel">
            <div className="account-menu-identity"><strong>{displayName}</strong><span>{maskEmail(user.primaryEmailAddress?.emailAddress)}</span></div>
            <Link href="/profile" data-testid="link-profile"><UserRound size={16}/>My profile</Link>
            <Link href="/saved-herbs" data-testid="link-saved-herbs"><Bookmark size={16}/>Saved herbs</Link>
            <Link href="/settings" data-testid="link-settings"><Settings size={16}/>Settings</Link>
            
            <button type="button" onClick={() => void signOut({ redirectUrl: basePath || "/" })} data-testid="button-sign-out"><LogOut size={16}/>Sign out</button>
          </div>
        </details> : <Link href="/sign-in" className="account-signin" data-testid="link-sign-in"><UserRound size={17}/><span>Sign in</span></Link>}
        </div>
      </header>
      <main className="page-wrap">{children}</main>
      <footer className="footer"><div className="footer-copy"><span className="footer-brand">HERBORA AI</span><span>AI-Based Ayurvedic Herbal Knowledge and Recommendation System · academic project.</span><span>Plant images: Wikimedia Commons and iNaturalist (credited on each profile). Identification model: BioCLIP 2 trained on DIMPSAR.</span></div><nav className="footer-nav" aria-label="Footer navigation"><Link href="/herbs">Explore herbs</Link><Link href="/search">Search</Link><Link href="/about">About project</Link><Link href="/evidence-safety">Evidence & safety <ArrowRight size={14}/></Link></nav><p className="footer-disclaimer">Educational use only. Not medical advice.</p></footer>
    </div>
  </div>;
}

function PageIntro({ eyebrow, title, description, aside }: { eyebrow: string; title: string; description: string; aside?: ReactNode }) {
  return <div className="page-intro"><div><p className="eyebrow">{eyebrow}</p><h1>{title}</h1><p className="intro-copy">{description}</p></div>{aside && <div className="intro-aside">{aside}</div>}</div>;
}

function HerbCard({ herb, list = false }: { herb: Herb; list?: boolean }) {
  const [, setLocation] = useLocation();
  const { user } = useUser();
  const { saved, toggle } = useSavedHerbs(user?.id);
  const bookmarked = saved.includes(herb.id);
  const categories = [
    ...(herb.properties.length ? ["Properties"] : []),
    ...(herb.constituents.length ? ["Constituents"] : []),
    ...(herb.references.length ? ["References"] : []),
  ];
  const localNames = localNamesText(herb, 2);
  return <article className="saved-card" data-testid={`card-herb-${herb.id}`}>
    <Link href={`/herbs/${herb.id}`} className={`herb-card ${list ? "list-card" : ""}`}>
      <HerbVisual herb={herb}/><div className="herb-card-copy"><span className="micro-label">{herb.family || "Family not recorded"}</span><h3 title={herb.commonName}>{herb.commonName}</h3><p className="latin" title={herb.botanicalName}>{herb.botanicalName}</p><p className={`herb-card-local ${!localNames ? "is-empty" : ""}`} title={localNames || ""}>{localNames || "\u00A0"}</p><p className="herb-summary">{herb.overview || "No summary has been added to this record."}</p><div className="chip-row">{herb.plantParts.map((part) => <span className="chip" key={part}>{part}</span>)}{categories.map((item) => <span className="chip" key={item}>{item}</span>)}</div></div><span className="card-arrow" aria-hidden="true"><ArrowRight size={16}/></span>
    </Link>
    <button type="button" className="bookmark-button" aria-label={bookmarked ? `Remove ${herb.commonName} from saved herbs` : `Save ${herb.commonName}`} aria-pressed={bookmarked} onClick={() => user ? toggle(herb.id) : setLocation("/sign-in")}><Bookmark size={18} fill={bookmarked ? "currentColor" : "none"}/></button>
  </article>;
}

function HerbBookmark({ herbId, herbName }: { herbId: string; herbName: string }) {
  const [, setLocation] = useLocation();
  const { user } = useUser();
  const { saved, toggle } = useSavedHerbs(user?.id);
  const bookmarked = saved.includes(herbId);
  return <button type="button" className="button button-outline profile-bookmark" aria-pressed={bookmarked} onClick={() => user ? toggle(herbId) : setLocation("/sign-in")}><Bookmark size={16} fill={bookmarked ? "currentColor" : "none"}/>{bookmarked ? "Saved to your herbs" : `Save ${herbName}`}</button>;
}

function Overview() {
  const featured = herbs.slice(0, 4);
  return <><PageMeta title="Overview" description="A careful learning space for Ayurvedic herbal knowledge."/>
    <section className="hero">
      <div className="hero-content"><p className="eyebrow"><span className="eyebrow-line"/>AYURVEDIC HERBAL INTELLIGENCE</p><h1>Discover the intelligence<br/><em>within every leaf.</em></h1><p className="hero-copy">Explore medicinal plant identification, structured Ayurvedic herbal knowledge, related botanical properties, and research references through one intelligent platform.</p><div className="hero-actions"><Link href="/identify" className="button button-primary">Identify a Herb <ArrowRight size={16}/></Link><Link href="/herbs" className="button button-outline">Explore Herbal Library</Link></div><div className="hero-footnote"><span>A learning tool, not a clinical resource</span></div></div>
      <div className="hero-art" aria-hidden="true"><img className="hero-botanical-photo" src={`${import.meta.env.BASE_URL}botanical-hero.png`} alt=""/><div className="orbit orbit-one"/><div className="orbit orbit-two"/><div className="sun-disc"/><div className="hero-leaf leaf-large"/><div className="hero-leaf leaf-small"/><div className="hero-plant-line"/><span className="art-caption">BOTANICAL<br/>OBSERVATION</span><span className="art-index">H · 01</span><span className="hero-plant-label">A study starts<br/>with looking closer.</span></div>
    </section>
    <section className="overview-band"><div><span className="stat-number">{String(herbs.length).padStart(2, "0")}</span><span className="stat-label">herb records</span></div><p>Every profile separates traditional knowledge from research references, and leaves unsupported fields blank.</p><Link href="/evidence-safety" className="under-link">Our evidence boundaries <ArrowRight size={15}/></Link></section>
    <section className="section-block"><div className="section-heading"><div><p className="eyebrow">AYURVEDIC HERBAL INTELLIGENCE</p><h2>Begin with a question.</h2></div><Link className="text-link" href="/about">Our approach <ArrowRight size={15}/></Link></div>
      <div className="entry-grid">
        <Link href="/identify" className="entry-card entry-terracotta"><span className="entry-num">01</span><ImagePlus size={22}/><h3>AI Herb Identification</h3><p>Upload a leaf photo and get an AI-based identification with confidence, then open the full herb profile.</p><span className="entry-link">Open image study <ArrowRight size={15}/></span></Link>
        <Link href="/herbs" className="entry-card entry-sage"><span className="entry-num">02</span><BookOpen size={22}/><h3>Herbal Knowledge Library</h3><p>Browse botanical names, local names, families and plant parts for medicinal plants.</p><span className="entry-link">Explore the library <ArrowRight size={15}/></span></Link>
        <Link href="/recommendations" className="entry-card entry-ivory"><span className="entry-num">03</span><ArrowDownWideNarrow size={22}/><h3>Intelligent Recommendations</h3><p>Explore shared family and plant-part metadata; similarity does not imply health suitability.</p><span className="entry-link">Explore metadata <ArrowRight size={15}/></span></Link>
        <Link href="/evidence-safety" className="entry-card entry-sage"><span className="entry-num">04</span><ShieldCheck size={22}/><h3>Evidence & Safety</h3><p>Separate traditional context from traceable research and source-linked safety notes.</p><span className="entry-link">Read the boundaries <ArrowRight size={15}/></span></Link>
      </div>
    </section>
    <section className="overview-search"><div><p className="eyebrow">Search the herb library</p><h2>Find knowledge, naturally.</h2><p>Search names, plant families, parts and categories across all herb records.</p></div><OverviewSearch/></section>
    <section className="section-block featured-herbs"><div className="section-heading"><div><p className="eyebrow">Explore the botanical library</p><h2>Featured herbs.</h2></div><Link href="/herbs" className="text-link">See all {herbs.length} records <ArrowRight size={15}/></Link></div><div className="herb-grid">{featured.map((herb) => <HerbCard key={herb.id} herb={herb}/>)}</div><p className="dataset-footnote">Only fields available in each herb record are shown; blank sections are left out.</p></section>
    <section className="workflow-section"><div className="section-heading"><div><p className="eyebrow">A transparent workflow</p><h2>From observation to context.</h2></div><Link href="/about" className="text-link">Read our method <ArrowRight size={15}/></Link></div><div className="workflow-steps"><article><span>01</span><h3>Start with a record</h3><p>Search or filter botanical entries by their recorded name, family, plant part or study category.</p></article><article><span>02</span><h3>Review what exists</h3><p>Open a profile to see attributed traditional context and documented fields. Empty fields are not guessed into completeness.</p></article><article><span>03</span><h3>Follow the evidence</h3><p>Check linked references and safety notes where available, then read the limits of this educational dataset.</p></article></div></section>
    <section className="research-path"><div><p className="eyebrow">Research & safety</p><h2>Keep evidence and tradition distinct.</h2><p>HERBORA shows source-linked research and safety records only when the dataset includes them. No references or medical claims are invented to fill a gap.</p></div><Link href="/evidence-safety" className="button button-primary">Read evidence & safety <ArrowRight size={16}/></Link></section>
    <section className="note-strip"><div className="note-icon"><FlaskConical size={22}/></div><div><p className="eyebrow">A note on what this is</p><h2>Curiosity, with clear edges.</h2><p>Traditional use is not the same as clinical evidence. HERBORA is an educational project and does not provide diagnosis, treatment, or medical advice.</p></div><Link href="/evidence-safety" className="button button-outline">Read evidence & safety</Link></section>
  </>;
}

function OverviewSearch() {
  const [query, setQuery] = useState("");
  const [, setLocation] = useLocation();
  return <form className="overview-search-form" onSubmit={(event) => { event.preventDefault(); if (query.trim()) setLocation(`/search?q=${encodeURIComponent(query.trim())}`); }}>
    <Search size={19}/><input value={query} onChange={(event) => setQuery(event.target.value)} placeholder="Search a herb, botanical name, property, or formulation..." aria-label="Search a herb, botanical name, property, or formulation"/><button className="button button-primary" type="submit" disabled={!query.trim()}>Search <ArrowRight size={15}/></button>
  </form>;
}

function IdentifyPage() {
  const [file, setFile] = useState<File | null>(null);
  const [preview, setPreview] = useState("");
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(false);
  const [result, setResult] = useState<IdentifyResponse | null>(null);
  const inputRef = useRef<HTMLInputElement>(null);
  const processFile = (incoming?: File) => {
    setError(""); setResult(null);
    if (!incoming) return;
    const extension = incoming.name.toLocaleLowerCase().split(".").pop();
    const supportedMime = ["image/jpeg", "image/jpg", "image/png", "image/webp"].includes(incoming.type);
    const supportedExtensionWithoutMime = !incoming.type && ["jpg", "jpeg", "png", "webp"].includes(extension || "");
    if (!supportedMime && !supportedExtensionWithoutMime) { setError("Choose a JPG, JPEG, PNG or WEBP image."); if (inputRef.current) inputRef.current.value = ""; return; }
    if (incoming.size > 10 * 1024 * 1024) { setError("This image is larger than 10 MB. Choose a smaller file."); if (inputRef.current) inputRef.current.value = ""; return; }
    if (preview) URL.revokeObjectURL(preview);
    setFile(incoming); setPreview(URL.createObjectURL(incoming));
  };
  useEffect(() => () => { if (preview) URL.revokeObjectURL(preview); }, [preview]);
  const remove = () => { setFile(null); setResult(null); setError(""); if (preview) URL.revokeObjectURL(preview); setPreview(""); if (inputRef.current) inputRef.current.value = ""; };
  const analyze = async () => {
    if (!file) return;
    setLoading(true); setError("");
    try { const response = await identifyHerb(file); setResult(response); }
    catch { setError("Could not identify this image. Check that the ML service and API server are running."); }
    finally { setLoading(false); }
  };
  return <><PageMeta title="Identify a medicinal herb" description="Upload a plant image and get a possible match from the trained model, with a confidence score."/><PageIntro eyebrow="Image study · AI model" title="Identify a medicinal herb." description="Upload a clear leaf or plant image to explore a possible match. A trained image model suggests the most likely matches with a confidence score. Treat every result as a suggestion, not proof."/>
    <div className="identify-layout"><section className="upload-panel">
      <div className="panel-topline"><span className="eyebrow">01 / Upload</span><span className="file-limit">JPG · PNG · WEBP <i/> UP TO 10 MB</span></div>
      <input ref={inputRef} type="file" accept="image/jpeg,image/png,image/webp,.jpg,.jpeg,.png,.webp" hidden onChange={(e) => processFile(e.target.files?.[0])} data-testid="input-plant-image"/>
      {!file ? <div className="drop-zone" onDragOver={(e) => e.preventDefault()} onDrop={(e) => { e.preventDefault(); processFile(e.dataTransfer.files[0]); }} aria-label="Drop an image here">
        
        <div className="upload-icon"><Upload size={24}/></div><h2>Drop a plant image here</h2><p>or choose a file from your device</p><button type="button" className="button button-outline" onClick={(e) => { e.stopPropagation(); inputRef.current?.click(); }}>Browse files</button><small>The image is sent only to your own API server for identification.</small>
      </div> : <div className="preview-box"><img src={preview} alt={`Preview of ${file.name}`}/><div className="preview-caption"><span><b>{file.name}</b><small>{(file.size / 1024 / 1024).toFixed(2)} MB · ready to review</small></span><button className="icon-button" type="button" onClick={remove} aria-label="Remove image"><X size={18}/></button></div></div>}
      {error && <p className="form-error" role="alert"><CircleAlert size={16}/>{error}</p>}
       {file && <div className="upload-actions"><button type="button" className="text-link" onClick={() => inputRef.current?.click()}>Replace image</button><button type="button" className="button button-primary" disabled={loading} onClick={analyze}>{loading ? <><LoaderCircle className="spin" size={16}/> Analyzing image…</> : <>Analyze image <ArrowRight size={16}/></>}</button></div>}
      {result && (
        <div className="demo-result" role="status">
          <span className="result-stamp"><Info size={18}/></span>
          <div>
            {result.low_confidence ? <>
              <strong>No reliable match found</strong>
              <p>The model is not sure what this image shows. It may not be a plant, or the photo may be unclear. Try a clear, close-up photo of a single leaf on a plain background.</p>
              <p><small>Closest guesses (unreliable): {result.top3.map((t) => `${t.label.replace(/_/g, " ")} (${t.confidence.toFixed(1)}%)`).join(", ")}</small></p>
            </> : <>
              <strong>{result.predicted_plant.replace(/_/g, " ")} - {result.confidence_percent.toFixed(1)}% confidence</strong>
              <p>Other possible matches: {result.top3.slice(1).map((t) => `${t.label.replace(/_/g, " ")} (${t.confidence.toFixed(1)}%)`).join(", ")}</p>
              {result.herbal_information.local_names && <p><b>Local names:</b> {result.herbal_information.local_names}</p>}
              {result.herbal_information.scientific_name && <p><b>Scientific name:</b> {result.herbal_information.scientific_name}</p>}
              {result.herbal_information.traditional_uses && <p><b>Traditional use:</b> {result.herbal_information.traditional_uses}</p>}
              {result.herbal_information.safety_notes && <p><b>Safety:</b> {result.herbal_information.safety_notes}</p>}
              {herbs.find((h) => h.classLabel === result.predicted_plant) && <p><Link href={`/herbs/${herbs.find((h) => h.classLabel === result.predicted_plant)!.id}`} className="under-link">View full herb profile <ArrowRight size={14}/></Link></p>}
            </>}
            <button type="button" className="text-link" onClick={remove}>Analyze another image <ArrowRight size={14}/></button>
          </div>
        </div>
      )}
      </section><aside className="identify-aside"><div className="aside-mark"><Leaf size={23}/></div><p className="eyebrow">Before you begin</p><h2>A photograph is a starting point, not proof.</h2><p>Reliable plant identification can depend on leaves, flowers, fruit, habitat and season. Never rely on an image match to decide whether a plant is safe to use.</p><div className="fine-rule"/><p className="eyebrow">Image tips</p><ul className="clean-list"><li>Use a clear, focused leaf image.</li><li>Prefer natural lighting.</li><li>Avoid heavily blurred images.</li><li>Include one prominent leaf when possible.</li></ul><div className="fine-rule"/><p className="small-note">The chosen image is sent to the identification endpoint of this app and is not stored. Results come from a model with limited accuracy, so always verify before using any plant.</p><Link href="/about" className="under-link">Read the API notes <ArrowRight size={14}/></Link></aside></div>
  </>;
}

function LibraryPage() {
  const [query, setQuery] = useState(""); const [family, setFamily] = useState(""); const [part, setPart] = useState(""); const [category, setCategory] = useState(""); const [sort, setSort] = useState<"name" | "botanical">("name"); const [layout, setLayout] = useState<"grid" | "list">("grid");
  const [results, setResults] = useState<Herb[]>(herbs); const [loading, setLoading] = useState(false); const [failed, setFailed] = useState(false);
  const families = useMemo(() => [...new Set(herbs.map((h) => h.family).filter(Boolean))] as string[], []);
  const parts = useMemo(() => [...new Set(herbs.flatMap((h) => h.plantParts))].sort(), []);
  const categories = useMemo(() => [...new Set(herbs.map((h) => h.studyCategory).filter(Boolean))] as string[], []);
  useEffect(() => { let alive = true; setLoading(true); getHerbs({ query, family, part, category, sort }).then((data) => { if (alive) { setResults(data); setFailed(false); } }).catch(() => { if (alive) setFailed(true); }).finally(() => { if (alive) setLoading(false); }); return () => { alive = false; }; }, [query, family, part, category, sort]);
  const clear = () => { setQuery(""); setFamily(""); setPart(""); setCategory(""); };
  return <><PageMeta title="Explore the herbal library" description="Search and filter the HERBORA herb library."/><PageIntro eyebrow="Reference library" title="Explore the herbal library." description="Browse medicinal plants by common name, botanical name, family and plant part. Open a profile to review the details available for each herb; unavailable fields remain clearly marked." aside={<span className="collection-count"><b>{herbs.length}</b><small>herbs</small></span>}/>
    <section className="library-controls"><label className="search-field"><Search size={18}/><input value={query} onChange={(e) => setQuery(e.target.value)} placeholder="Search names, family, plant parts…" aria-label="Search herb library" data-testid="input-library-search"/>{query && <button type="button" onClick={() => setQuery("")} aria-label="Clear search"><X size={16}/></button>}</label>
      <div className="filter-row"><label>Family <span className="select-wrap"><select value={family} onChange={(e) => setFamily(e.target.value)} aria-label="Filter by family"><option value="">All families</option>{families.map((v) => <option key={v}>{v}</option>)}</select><ChevronDown size={14}/></span></label><label>Plant part <span className="select-wrap"><select value={part} onChange={(e) => setPart(e.target.value)} aria-label="Filter by plant part"><option value="">All parts</option>{parts.map((v) => <option key={v}>{v}</option>)}</select><ChevronDown size={14}/></span></label><label>Category <span className="select-wrap"><select value={category} onChange={(e) => setCategory(e.target.value)} aria-label="Filter by category"><option value="">All categories</option>{categories.map((v) => <option key={v}>{v}</option>)}</select><ChevronDown size={14}/></span></label><label className="sort-label"><span>Sort</span><span className="select-wrap"><select value={sort} onChange={(e) => setSort(e.target.value as "name" | "botanical")} aria-label="Sort herbs"><option value="name">Common name</option><option value="botanical">Botanical name</option></select><ChevronDown size={14}/></span></label><div className="view-toggle" aria-label="View layout"><button type="button" onClick={() => setLayout("grid")} className={layout === "grid" ? "selected" : ""} aria-label="Grid view" aria-pressed={layout === "grid"}><Grid2X2 size={17}/></button><button type="button" onClick={() => setLayout("list")} className={layout === "list" ? "selected" : ""} aria-label="List view" aria-pressed={layout === "list"}><List size={18}/></button></div></div>
      <div className="results-line"><span>{loading ? "Updating records…" : `${results.length} ${results.length === 1 ? "record" : "records"} found`}</span>{(query || family || part || category) && <button type="button" className="text-link" onClick={clear}>Clear filters <X size={14}/></button>}</div>
    </section>
    {failed ? <div className="empty-state"><CircleAlert size={26}/><h2>Library unavailable</h2><p>Something interrupted this lookup.</p><button className="button button-outline" onClick={() => { setFailed(false); void getHerbs({ query, family, part, category, sort }).then(setResults).catch(() => setFailed(true)); }}>Try again</button></div> :
      results.length ? <div className={`herb-grid ${layout === "list" ? "is-list" : ""}`}>{results.map((herb) => <HerbCard key={herb.id} herb={herb} list={layout === "list"}/>)}</div> :
      <div className="empty-state"><Search size={28}/><h2>No records match those filters.</h2><p>Try a different spelling or widen your selection.</p><button className="button button-outline" onClick={clear}>Clear all filters</button></div>}
    <p className="dataset-footnote">Educational reference only. The library is not a complete pharmacopeia.</p>
  </>;
}

function HerbProfilePage() {
  const { id = "" } = useParams<{ id: string }>();
  const [herb, setHerb] = useState<Herb | undefined>(); const [safety, setSafety] = useState<Awaited<ReturnType<typeof getSafetyInformation>>>([]); const [ready, setReady] = useState(false);
  useEffect(() => { setReady(false); Promise.all([getHerbById(id), getSafetyInformation(id)]).then(([record, records]) => { setHerb(record); setSafety(records); }).finally(() => setReady(true)); }, [id]);
  if (!ready) return <div className="skeleton-page" aria-label="Loading herb profile"><div/><div/><div/></div>;
  if (!herb) return <><PageMeta title="Record not found" description="No herb record found."/><div className="empty-state"><Leaf size={28}/><h1>That herb isn't in the library.</h1><p>This herb may not be in the library yet.</p><Link href="/herbs" className="button button-primary">Return to library <ArrowRight size={16}/></Link></div></>;
  const siblings = herbs.filter((item) => item.id !== herb.id && (item.family === herb.family || item.plantParts.some((part) => herb.plantParts.includes(part)))).slice(0, 3);
  return <><PageMeta title={herb.commonName} description={`Educational botanical profile for ${herb.commonName}.`}/><Link href="/herbs" className="back-link"><ArrowLeft size={15}/> Back to library</Link>
     <section className="profile-head"><HerbVisual herb={herb}/><div><p className="eyebrow">Herb profile</p><h1>{herb.commonName}</h1><p className="profile-latin">{herb.botanicalName}</p>{localNamesText(herb, 6) && <p className="profile-overview" style={{ margin: "0 0 10px" }}><b>Local names:</b> {localNamesText(herb, 6)}</p>}<div className="profile-tags"><span className="chip">{herb.family || "Family not recorded"}</span>{herb.plantParts.map((item) => <span className="chip" key={item}>{item}</span>)}</div><p className="profile-overview">{herb.overview || "No overview has been added to this record."}</p><HerbBookmark herbId={herb.id} herbName={herb.commonName}/></div></section>
    <HerbDetailPanel herb={herb}/><div className="profile-columns"><div className="profile-main">
      <section className="info-section"><p className="eyebrow">References</p><h2>Sources for this record</h2>
        {herb.references.length > 0 && <div className="profile-references"><h3>Source references</h3>{herb.references.map((reference) => <div key={reference.id}><span className="micro-label">{reference.category} · {reference.topic}</span><p>{reference.title}</p>{reference.sourceUrl && <a className="under-link" href={reference.sourceUrl} target="_blank" rel="noreferrer">View source <ArrowRight size={13}/></a>}</div>)}</div>}
        <p className="missing-note">An empty field means no entry is currently available here; it does not mean the information is unknown in the wider literature.</p></section>
    </div><aside className="profile-side"><div className="side-card safety-card"><ShieldCheck size={20}/><p className="eyebrow">Safety record</p>{safety.length ? <><h3>Safety notes (preliminary)</h3>{safety.map((record) => <div key={record.id}>{[...record.precautions, ...record.contraindications, ...record.interactions].map((note, index) => <p key={`${record.id}-${index}`}>{note}</p>)}{record.sourceUrl && <a className="under-link" href={record.sourceUrl} target="_blank" rel="noreferrer">Open safety source <ArrowRight size={14}/></a>}</div>)}</> : <><h3>No source-linked safety record</h3><p>No safety notes have been added for this herb yet. Do not interpret this as a safety assurance.</p></>}<Link href="/evidence-safety" className="under-link">Read the safety note <ArrowRight size={14}/></Link></div><div className="side-card"><p className="eyebrow">Record details</p><p>Plant family <b>{herb.family || "Not recorded"}</b></p><p>Plant parts <b>{herb.plantParts.join(", ") || "Not recorded"}</b></p><p>Image <b>{herb.imageUrl ? "Available" : "Not supplied"}</b></p>{herb.imageCredit && <p className="missing-note">{herb.imageCredit}</p>}<p>Record status <b>{herb.verificationStatus || "Not recorded"}</b></p>{herb.overviewSource && <p className="missing-note">Overview source: {herb.overviewSource}</p>}</div></aside></div>
    {siblings.length > 0 && <section className="section-block related-section"><div className="section-heading"><div><p className="eyebrow">Based on shared record features</p><h2>Related herbs</h2></div><Link className="text-link" href="/recommendations">How relationships are derived <ArrowRight size={15}/></Link></div><div className="herb-grid">{siblings.map((item) => <HerbCard key={item.id} herb={item}/>)}</div></section>}
  </>;
}

function DataRow({ label, count }: { label: string; count: number }) { return <div className="data-row"><span>{label}</span><span>{count ? `${count} recorded` : "Not available"}<ChevronDown size={14}/></span></div>; }
function RecordList({ title, items }: { title: string; items: string[] }) { return <div className="profile-record-list"><h3>{title}</h3><ul className="clean-list">{items.map((item) => <li key={item}>{item}</li>)}</ul></div>; }

function SearchPage() {
  // useSearch() wouter hook — URL ke ?q= param ko reactively track karta hai
  const searchString = useSearch();
  const urlQ = new URLSearchParams(searchString).get("q") ?? "";
  const [query, setQuery] = useState(urlQ); const [submitted, setSubmitted] = useState(""); const [results, setResults] = useState<Herb[]>([]); const [loading, setLoading] = useState(false);
  const [recent, setRecent] = useState<string[]>(() => { try { return JSON.parse(sessionStorage.getItem("herbora-recent-searches") || "[]") as string[]; } catch { return []; } });
  const run = async (value = query) => { const q = value.trim(); if (!q) return; setQuery(q); setSubmitted(q); setLoading(true); try { const found = await searchHerbs(q); setResults(found); const next = [q, ...recent.filter((item) => item.toLowerCase() !== q.toLowerCase())].slice(0, 5); setRecent(next); sessionStorage.setItem("herbora-recent-searches", JSON.stringify(next)); } finally { setLoading(false); } };
  // Jab bhi URL ka q param change ho (topbar search se navigate karne par), search bar sync karo aur search chalao
  useEffect(() => { if (urlQ.trim()) { setQuery(urlQ); void run(urlQ); } }, [urlQ]);
  const clearRecent = () => { setRecent([]); sessionStorage.removeItem("herbora-recent-searches"); };
  return <><PageMeta title="Intelligent search" description="Search across all herb records."/><PageIntro eyebrow="Search" title="Find knowledge, naturally." description="Search names, botanical names, families, plant parts and categories in the herb records, including Hindi, Kannada and Sanskrit names. Search is keyword-based and typo-tolerant."/>
    <form className="search-page-form" onSubmit={(e) => { e.preventDefault(); void run(); }}><Search size={21}/><input value={query} onChange={(e) => setQuery(e.target.value)} placeholder="Ask about a herb, plant part, property, or formulation..." aria-label="Search about a herb, plant part, property, or formulation" data-testid="input-search"/><button type="submit" className="button button-primary" disabled={!query.trim() || loading}>{loading ? "Searching…" : "Search"} <ArrowRight size={15}/></button></form>
     <div className="search-examples"><span className="micro-label">Try an example</span>{["Ashwagandha", "Ginger", "Licorice", "Amla"].map((item) => <button type="button" key={item} onClick={() => { setQuery(item); void run(item); }}>{item}</button>)}</div>
    <div className="search-columns"><section className="search-results">{submitted ? <><div className="section-heading"><div><p className="eyebrow">Search results</p><h2>{results.length} {results.length === 1 ? "match" : "matches"} for “{submitted}”</h2></div></div>{results.length ? <div className="herb-grid is-list">{results.map((herb) => {
      const terms = submitted.toLocaleLowerCase().replace(/[^a-z0-9\s]/g, " ").split(/\s+/).filter((term) => term.length > 2 && !["tell","about","explore","the","botanical","profile","show","herbs","with","documented","similar","find","formulations","associated"].includes(term));
      const searchable = [
        ["Common name", herb.commonName], ["Botanical name", herb.botanicalName], ["Family", herb.family || ""],
        ["Plant parts", herb.plantParts.join(" ")], ["Study category", herb.studyCategory || ""], ["Overview", herb.overview || ""],
        ["Traditional context", herb.traditionalUses.join(" ")], ["Properties", herb.properties.map((item) => `${item.name} ${item.description || ""}`).join(" ")],
        ["Constituents", herb.constituents.map((item) => `${item.name} ${item.note || ""}`).join(" ")],
        ["Formulations", herb.formulations.map((item) => `${item.name} ${item.note || ""}`).join(" ")],
      ];
      const matched = searchable.filter(([, value]) => terms.some((term) => String(value).toLocaleLowerCase().includes(term))).map(([label]) => label);
      return <div className="search-result-item" key={herb.id}><HerbCard herb={herb} list/><p className="match-fields"><span>Matched recorded fields</span>{matched.length ? matched.join(" · ") : "Close spelling match"}</p></div>;
    })}</div> : <div className="empty-state compact"><Search size={24}/><h3>No close matches.</h3><p>Try a common or botanical name, a documented family, or a plant part present in the herb records.</p></div>}</> : <div className="search-prompt"><div className="prompt-mark"><Leaf size={22}/></div><p className="eyebrow">Herb search</p><h2>One good question<br/>can open a field.</h2><p>Searches match the fields available in each herb record.</p></div>}</section>
      <aside className="recent-panel"><div className="section-heading"><div><p className="eyebrow">This session only</p><h3>Recent searches</h3></div>{recent.length > 0 && <button type="button" className="subtle-button" onClick={clearRecent}>Clear</button>}</div>{recent.length ? <ul>{recent.map((item) => <li key={item}><button type="button" onClick={() => void run(item)}><Search size={14}/>{item}<ArrowRight size={14}/></button></li>)}</ul> : <p className="missing-note">Search terms you run will appear here until this browser session ends.</p>}</aside></div>
  </>;
}

function RecommendationsPage() {
  const [selected, setSelected] = useState(""); const [items, setItems] = useState<Awaited<ReturnType<typeof getRecommendations>>>([]);
  useEffect(() => { getRecommendations(selected).then(setItems); }, [selected]);
  return <><PageMeta title="Explore related" description="Explore herbs that share a plant family or plant part."/><PageIntro eyebrow="Metadata exploration" title="Find shared ground." description="Explore related herbs through transparent overlap in recorded plant family and plant parts. Similarity is descriptive only—not a measure of efficacy or suitability."/>
    <section className="recommend-control"><label htmlFor="recommend-herb">Compare a record</label><span className="select-wrap"><select id="recommend-herb" value={selected} onChange={(e) => setSelected(e.target.value)}><option value="">Choose a herb to begin…</option>{herbs.map((herb) => <option key={herb.id} value={herb.id}>{herb.commonName} · {herb.botanicalName}</option>)}</select><ChevronDown size={14}/></span></section>
    {!selected ? <div className="recommend-empty"><div className="overlap-graphic"><span/><span/><span/></div><p className="eyebrow">No ranking without overlap</p><h2>Choose an entry to map its metadata.</h2><p>Only shared family and plant-part values currently support these links. No health outcomes, doshas, or treatment recommendations are inferred.</p></div> :
      items.length ? <div className="recommend-list"><div className="results-line"><span>{items.length} records share at least one documented feature</span><span className="micro-label">Sorted by overlap count</span></div>{items.map(({ herb, result }) => <article className="recommend-row" key={herb.id}><div className="recommend-index">0{herbs.indexOf(herb) + 1}</div><div className="recommend-title"><p className="eyebrow">Shared with {herbs.find((h) => h.id === selected)?.commonName}</p><Link href={`/herbs/${herb.id}`}><h3>{herb.commonName} <ArrowRight size={15}/></h3></Link><p className="latin">{herb.botanicalName}</p></div><div className="overlap-tags"><span className="micro-label">Documented overlap</span><div>{result.sharedFeatures.map((feature) => <span className="chip" key={feature}><Check size={12}/>{feature}</span>)}</div></div><p className="overlap-disclaimer">Metadata similarity only</p></article>)}</div> :
      <div className="empty-state"><p>No other herb shares a documented family or plant part with this entry.</p></div>}
  </>;
}

function refSource(ref: any): string {
  if (ref.authors?.length) return ref.authors.join(", ");
  const t = String(ref.title || "").toLowerCase();
  if (t.startsWith("kew")) return "Royal Botanic Gardens, Kew (online plant database)";
  if (ref.category === "Government health resource" || t.includes("nccih")) return "NCCIH, U.S. National Institutes of Health";
  return "Source lead (not yet verified)";
}
function refHerb(ref: any) { return ref.herbId ? herbs.find((h) => h.id === ref.herbId) : undefined; }

function EvidencePage() {
  const [evidence, setEvidence] = useState<Awaited<ReturnType<typeof getEvidence>>>([]); const [safety, setSafety] = useState<Awaited<ReturnType<typeof getSafetyInformation>>>([]); const [filter, setFilter] = useState("");
  useEffect(() => { Promise.all([getEvidence(), getSafetyInformation()]).then(([refs, records]) => { setEvidence(refs); setSafety(records); }); }, []);
  const filteredEvidence = evidence.filter((ref) => `${ref.title} ${ref.topic} ${ref.category} ${ref.authors?.join(" ") || ""}`.toLocaleLowerCase().includes(filter.toLocaleLowerCase()));
  return <><PageMeta title="Evidence & safety" description="Understand reference availability and limitations of this educational project."/><PageIntro eyebrow="Read with care" title="Evidence deserves context." description="Clear provenance matters. This page distinguishes traditional knowledge from scientific research, and makes gaps visible rather than filling them with assumptions."/>
    <div className="evidence-callout"><div className="callout-mark"><ShieldCheck size={23}/></div><div><p className="eyebrow">Educational disclaimer</p><h2>HERBORA AI is not medical advice.</h2><p>This platform is for educational and research purposes. It does not replace professional medical advice, diagnosis, or treatment. Herb identification may be uncertain, and absence of a listed interaction does not establish safety.</p></div></div>
    <div className="evidence-columns"><section className="evidence-panel"><span className="evidence-number">01</span><BookOpen size={21}/><p className="eyebrow">Traditional knowledge</p><h2>A cultural and historical record.</h2><p>Traditional-use notes describe knowledge traditions as attributed in the herb records. They do not establish clinical efficacy, dosage or safety.</p><div className="evidence-rule"/><span className="evidence-state">Traditional-use notes are preliminary</span></section><section className="evidence-panel evidence-research"><span className="evidence-number">02</span><FlaskConical size={21}/><p className="eyebrow">Scientific research</p><h2>References only when sourced.</h2><p>Research references should include traceable bibliographic details. Each herb lists its source leads (such as Kew, NCCIH and the DIMPSAR paper) where available. These are preliminary and should be verified.</p><div className="evidence-rule"/><span className="evidence-state">{evidence.length} verified references available</span></section></div>
    <section className="reference-list"><div className="section-heading"><div><p className="eyebrow">Source ledger</p><h2>Reference records</h2></div></div><label className="search-field evidence-search"><Search size={18}/><input value={filter} onChange={(event) => setFilter(event.target.value)} aria-label="Filter research references" placeholder="Search publication, topic, category, or author"/></label>{evidence.length ? filteredEvidence.length ? filteredEvidence.map((ref) => <article key={ref.id} className="reference-entry"><p className="eyebrow">{ref.category} · {ref.topic}</p><h3>{ref.title}</h3><p><b>Source:</b> {refSource(ref)}{ref.year ? ` · ${ref.year}` : ""}</p>{refHerb(ref) && <p><b>Herb:</b> <Link href={`/herbs/${refHerb(ref)!.id}`} className="under-link">{refHerb(ref)!.commonName}</Link> <i>({refHerb(ref)!.botanicalName})</i></p>}{ref.doi && <p>DOI: {ref.doi}</p>}{ref.sourceUrl && <a href={ref.sourceUrl} target="_blank" rel="noreferrer" className="under-link">Open source <ArrowRight size={14}/></a>}</article>) : <div className="reference-empty"><Info size={19}/><p>No references match that filter. Try a different title, topic, or author.</p></div> : <div className="reference-empty"><Info size={19}/><p><b>No evidence references supplied.</b><br/>No papers, authors, DOIs or clinical outcomes are shown because none are included in the dataset.</p></div>}</section>
    <section className="safety-section"><div><p className="eyebrow">Safety ledger</p><h2>Absence of a note is not assurance.</h2><p>Safety records are included only when source-linked data exists. This library has {safety.length} safety note{ safety.length === 1 ? "" : "s" }. Blank records do not imply that an herb is safe or free of interactions.</p></div><ShieldCheck size={24}/></section>
  </>;
}

function AboutPage() {
  return <><PageMeta title="About project" description="How HERBORA AI works: plant identification, herb knowledge, data sources and limitations."/><PageIntro eyebrow="About the project" title="HERBORA AI" description="An AI-based Ayurvedic herbal knowledge and plant identification system, built as an academic B.Tech minor project."/>
    <section className="about-lead"><span className="large-quote">“</span><div><p className="eyebrow">Project overview</p><h2>Know the plant,<br/>then read the context.</h2><p>Many people find it hard to recognise medicinal plants and to find reliable, well-organised information about them. HERBORA lets you upload a leaf photo, identify the plant with an AI model, and open a structured profile with traditional use, plant details, references and safety notes. It is a study tool, not a clinical authority.</p></div><div className="leaf-engraving" aria-hidden="true"><Sprout size={78}/></div></section>
    <section className="project-detail-grid"><article><span className="method-number">01</span><h3>Objectives</h3><ul><li>Identify medicinal plants from a photo.</li><li>Keep herb knowledge organised in one searchable library.</li><li>Show local names in Hindi, Kannada and Sanskrit.</li><li>Keep traditional context, references and safety notes visible and separate.</li></ul></article><article><span className="method-number">02</span><h3>Identification workflow</h3><p>Photo → image embedding (BioCLIP 2 vision model) → classifier over 80 medicinal plants plus a "Not a plant" class → top matches with confidence → herb profile.</p><p className="account-help">If the model is not confident, or the photo does not look like a plant, the app says "No reliable match found" instead of guessing.</p></article><article><span className="method-number">03</span><h3>Search workflow</h3><p>Text query → search across names, local names, family, plant parts, uses and properties → matching herb profiles.</p></article></section>
    <section className="method-grid"><article><span className="method-number">01</span><h3>Model and data</h3><p>The classifier is trained on the DIMPSAR medicinal leaf dataset (Pushpa BR and Rani NS, 2023), extended with openly licensed iNaturalist photos so that it also works on real-world pictures, not only plain-background leaf images.</p></article><article><span className="method-number">02</span><h3>Herb information</h3><p>Each profile is compiled from public sources such as Kew Plants of the World Online and NCCIH, and is marked as preliminary until verified. Plant images come from Wikimedia Commons and iNaturalist, credited on each profile.</p></article><article><span className="method-number">03</span><h3>Related herbs</h3><p>Related entries are ranked by shared plant family and plant parts. This shows botanical similarity only and does not predict suitability for any health purpose.</p></article></section>
    <section className="project-detail-grid project-detail-secondary"><article><h3>Methodology</h3><p>Photos are resized and converted to embeddings by a pretrained vision model; a lightweight classifier on top predicts the species. Accuracy is tested separately on dataset photos and on web photos.</p></article><article><h3>Known limitations</h3><p>The model knows only 80 plants. Blurry, cluttered or unusual photos can be misidentified, and similar-looking leaves can be confused. A few classes in the dataset have no published botanical name.</p></article><article><h3>Future work</h3><p>More plants and photos per plant, expert review of every herb record, saved identification history and a mobile-friendly camera flow.</p></article></section>
    <div className="about-disclaimer"><Info size={18}/><p><b>Disclaimer:</b> HERBORA is for education only. It does not diagnose, treat or give medical advice. Traditional knowledge and scientific research are different kinds of information. Verify anything important with primary sources and a qualified professional before using any herb.</p></div>
  </>;
}

function NotFound() { return <><PageMeta title="Page not found" description="The requested HERBORA page could not be found."/><div className="not-found"><span className="eyebrow">404 · off the path</span><h1>This page isn't<br/><em>on the map.</em></h1><p>It may have moved, or it may never have been recorded.</p><Link href="/" className="button button-primary"><ArrowLeft size={16}/> Return to overview</Link></div></>; }

function RoutedErrorBoundary({ children }: { children: ReactNode }) { const [location] = useLocation(); return <ErrorBoundary resetKey={location}>{children}</ErrorBoundary>; }
function SignInPage() {
  return (
    <>
      <PageMeta title="Sign in" description="Sign in to your HERBORA AI learning account." />
      <div className="auth-centered-screen">
        <div className="auth-ambient-glow" />
        <div className="auth-brand-header">
          <Link href="/" className="auth-brand-logo">
            <span className="auth-brand-icon"><Sprout size={26} /></span>
            <span className="auth-brand-title">HERBORA AI</span>
          </Link>
          <span className="auth-brand-badge">Ayurvedic Botanical Intelligence</span>
        </div>
        <div className="auth-glass-container">
          <SignIn routing="path" path={`${basePath}/sign-in`} signUpUrl={`${basePath}/sign-up`} />
          <div className="auth-card-links">
            <Link className="auth-forgot-link" href="/forgot-password">
              Forgot your password?
            </Link>
          </div>
        </div>
        <div className="auth-bottom-nav">
          <Link href="/herbs" className="auth-back-link">
            <ArrowLeft size={15} /> Return to herb library
          </Link>
          <p className="auth-footnote">Educational Reference · Academic Research Project</p>
        </div>
      </div>
    </>
  );
}

function SignUpPage() {
  return (
    <>
      <PageMeta title="Create account" description="Create a HERBORA AI account with Clerk." />
      <div className="auth-centered-screen">
        <div className="auth-ambient-glow" />
        <div className="auth-brand-header">
          <Link href="/" className="auth-brand-logo">
            <span className="auth-brand-icon"><Sprout size={26} /></span>
            <span className="auth-brand-title">HERBORA AI</span>
          </Link>
          <span className="auth-brand-badge">Create Academic Account</span>
        </div>
        <div className="auth-glass-container">
          <SignUp routing="path" path={`${basePath}/sign-up`} signInUrl={`${basePath}/sign-in`} />
        </div>
        <div className="auth-bottom-nav">
          <Link href="/herbs" className="auth-back-link">
            <ArrowLeft size={15} /> Return to herb library
          </Link>
          <p className="auth-footnote">Educational Reference · Academic Research Project</p>
        </div>
      </div>
    </>
  );
}
function LoginAlias() { return <Redirect to="/sign-in"/>; }
function SignupAlias() { return <Redirect to="/sign-up"/>; }

function ForgotPasswordPage() {
  const { isLoaded, signIn } = useSignIn();
  const [, setLocation] = useLocation();
  const [step, setStep] = useState<"email" | "code" | "password" | "done">("email");
  const [email, setEmail] = useState("");
  const [code, setCode] = useState("");
  const [password, setPassword] = useState("");
  const [confirmation, setConfirmation] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");

  const explainError = (reason: unknown) => {
    setError(reason instanceof Error ? reason.message : "Clerk could not complete this step. Check your details and try again.");
  };

  const requestCode = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (!signIn) return;
    setBusy(true); setError(""); setNotice("");
    try {
      const attempt = await signIn.create({ strategy: "reset_password_email_code", identifier: email.trim() });
      if (attempt.status === "needs_first_factor") {
        setStep("code");
        setNotice("If this account can reset by email, Clerk has sent a verification code.");
      } else if (attempt.status === "needs_new_password") {
        setStep("password");
      } else {
        setError("This account cannot continue through email-code password reset. Return to sign in and use an available sign-in method.");
      }
    } catch (reason) {
      explainError(reason);
    } finally {
      setBusy(false);
    }
  };

  const verifyCode = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (!signIn) return;
    setBusy(true); setError(""); setNotice("");
    try {
      const attempt = await signIn.attemptFirstFactor({ strategy: "reset_password_email_code", code: code.trim() });
      if (attempt.status === "needs_new_password") {
        setStep("password");
      } else if (attempt.status === "complete") {
        setError("Clerk completed the recovery step without requesting a new password. Return to sign in and try again.");
      } else {
        setError("Clerk needs another verification step before this password can be changed.");
      }
    } catch (reason) {
      explainError(reason);
    } finally {
      setBusy(false);
    }
  };

  const updatePassword = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (!signIn) return;
    if (password !== confirmation) {
      setError("The passwords do not match.");
      return;
    }
    setBusy(true); setError(""); setNotice("");
    try {
      const result = await signIn.resetPassword({ password });
      if (result.status === "complete") {
        setStep("done");
        setPassword(""); setConfirmation("");
        setNotice("Your password was updated by Clerk. Sign in with the new password to continue.");
      } else {
        setError("Clerk requires another step before the password can be updated.");
      }
    } catch (reason) {
      explainError(reason);
    } finally {
      setBusy(false);
    }
  };

  if (!isLoaded) return <div className="skeleton-page" aria-label="Loading password reset"><div/><div/><div/></div>;
  return (
    <>
      <PageMeta title="Reset password" description="Reset a HERBORA AI account password through Clerk's secure email-code flow." />
      <div className="auth-centered-screen">
        <div className="auth-ambient-glow" />
        <div className="auth-brand-header">
          <Link href="/" className="auth-brand-logo">
            <span className="auth-brand-icon"><Sprout size={26} /></span>
            <span className="auth-brand-title">HERBORA AI</span>
          </Link>
          <span className="auth-brand-badge">Password Recovery</span>
        </div>
        <div className="auth-glass-container">
          <section className="reset-card">
            <h2>{step === "email" ? "Request a reset code" : step === "code" ? "Check your email" : step === "password" ? "Choose a new password" : "Password reset complete"}</h2>
            {notice && <p className="account-success" role="status">{notice}</p>}
            {error && <p className="account-error" role="alert">{error}</p>}
            {step === "email" && <form className="account-form" onSubmit={(event) => void requestCode(event)}>
              <label htmlFor="reset-email">Email address</label><input className="account-input" id="reset-email" type="email" autoComplete="email" required value={email} onChange={(event) => setEmail(event.target.value)} data-testid="input-reset-email"/>
              <button type="submit" className="button button-primary" disabled={busy}>{busy ? "Sending…" : "Send reset code"} <ArrowRight size={16}/></button>
            </form>}
            {step === "code" && <form className="account-form" onSubmit={(event) => void verifyCode(event)}>
              <p className="account-help">Enter the code sent to {email}.</p>
              <label htmlFor="reset-code">Email verification code</label><input className="account-input" id="reset-code" inputMode="numeric" autoComplete="one-time-code" required maxLength={12} value={code} onChange={(event) => setCode(event.target.value)} data-testid="input-reset-code"/>
              <button type="submit" className="button button-primary" disabled={busy}>{busy ? "Verifying…" : "Verify code"} <ArrowRight size={16}/></button>
              <button type="button" className="text-link" onClick={() => { setStep("email"); setCode(""); setNotice(""); setError(""); }}>Use another email</button>
            </form>}
            {step === "password" && <form className="account-form" onSubmit={(event) => void updatePassword(event)}>
              <label htmlFor="reset-password">New password</label><input className="account-input" id="reset-password" type="password" autoComplete="new-password" required value={password} onChange={(event) => setPassword(event.target.value)} data-testid="input-new-password"/>
              <label htmlFor="reset-confirmation">Confirm new password</label><input className="account-input" id="reset-confirmation" type="password" autoComplete="new-password" required value={confirmation} onChange={(event) => setConfirmation(event.target.value)} data-testid="input-confirm-new-password"/>
              <button type="submit" className="button button-primary" disabled={busy}>{busy ? "Updating…" : "Update password"} <Check size={16}/></button>
            </form>}
            {step === "done" && <div className="reset-complete"><Check size={23}/><Link href="/sign-in" className="button button-primary" data-testid="link-reset-sign-in">Return to sign in <ArrowRight size={16}/></Link></div>}
            {step !== "done" && <div className="auth-card-links"><Link href="/sign-in" className="auth-forgot-link" data-testid="link-reset-back"><ArrowLeft size={14} style={{ display: "inline", verticalAlign: "middle", marginRight: 4 }} />Back to sign in</Link></div>}
          </section>
        </div>
        <div className="auth-bottom-nav">
          <Link href="/herbs" className="auth-back-link">
            <ArrowLeft size={15} /> Return to herb library
          </Link>
          <p className="auth-footnote">Educational Reference · Academic Research Project</p>
        </div>
      </div>
    </>
  );
}
function Router() {
  return <RoutedErrorBoundary><Shell><Switch>
    <Route path="/" component={Overview}/><Route path="/identify" component={IdentifyPage}/><Route path="/herbs" component={LibraryPage}/><Route path="/herbs/:id" component={HerbProfilePage}/>
    <Route path="/search" component={SearchPage}/><Route path="/recommendations" component={RecommendationsPage}/><Route path="/evidence-safety" component={EvidencePage}/><Route path="/about" component={AboutPage}/>
    <Route path="/profile" component={AccountProfilePage}/><Route path="/settings" component={SettingsPage}/><Route path="/saved-herbs" component={SavedHerbsPage}/>
    <Route path="/login" component={LoginAlias}/><Route path="/signup" component={SignupAlias}/>
    <Route component={NotFound}/>
  </Switch></Shell></RoutedErrorBoundary>;
}

function ClerkQueryClientCacheInvalidator() {
  const { addListener } = useClerk();
  const client = useQueryClient();
  const prevUserIdRef = useRef<string | null | undefined>(undefined);
  useEffect(() => {
    const unsubscribe = addListener(({ user }) => {
      const userId = user?.id ?? null;
      if (prevUserIdRef.current !== undefined && prevUserIdRef.current !== userId) client.clear();
      prevUserIdRef.current = userId;
    });
    return unsubscribe;
  }, [addListener, client]);
  return null;
}

function ClerkProviderWithRoutes() {
  const [, setLocation] = useLocation();
  return <ClerkProvider
    publishableKey={clerkPubKey}
    proxyUrl={clerkProxyUrl}
    appearance={clerkAppearance}
    signInUrl={`${basePath}/sign-in`}
    signUpUrl={`${basePath}/sign-up`}
    localization={{
      signIn: { start: { title: "Welcome back to HERBORA AI", subtitle: "Continue exploring botanical knowledge and your saved research." } },
      signUp: { start: { title: "Create your HERBORA account", subtitle: "Keep a personal reading list of herbs on this device." } },
    }}
    routerPush={(to) => setLocation(stripBase(to))}
    routerReplace={(to) => setLocation(stripBase(to), { replace: true })}
  >
    <ClerkQueryClientCacheInvalidator/>
    <Switch>
      <Route path="/sign-in/*?" component={SignInPage}/>
      <Route path="/sign-up/*?" component={SignUpPage}/>
      <Route path="/forgot-password" component={ForgotPasswordPage}/>
      <Route><Router/></Route>
    </Switch>
  </ClerkProvider>;
}

function App() { return <QueryClientProvider client={queryClient}><TooltipProvider><WouterRouter base={basePath}><ClerkProviderWithRoutes/></WouterRouter><Toaster/></TooltipProvider></QueryClientProvider>; }
export default App;
