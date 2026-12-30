import { useEffect, useMemo, useRef, useState } from "react";
import {
  ArrowDownToLine, ArrowRight, BadgeCheck, BarChart3, Bookmark, Building2, Check, Eye, EyeOff,
  ChevronRight, CircleHelp, ClipboardList, Compass, Factory, FileImage,
  Filter, HardHat, Home, Leaf, LogOut, MapPin, Menu, Plus, Recycle, Search, ShieldCheck,
  ShoppingBag, Store, Upload, UserRound, X
} from "lucide-react";
import { Link, Navigate, NavLink, Route, Routes, useLocation, useNavigate, useParams } from "react-router-dom";
import { MapContainer, TileLayer, Marker, Popup } from "react-leaflet";
import L from "leaflet";
import logoUrl from "./assets/punarnirmaan-logo.png";
import { api } from "./services/api.js";
import { getInitialLanguage, translateText } from "./i18n.js";
import { detectionRegionsBySample, getWasteImage, getWasteSample } from "./data/wasteSamples.js";

const homeNavigation = { to: "/", label: "Home", icon: Home, end: true };
const publicNavigation = [
  homeNavigation,
  { to: "/marketplace", label: "Explore Marketplace", icon: ShoppingBag },
  { to: "/map", label: "Nearby Resources", icon: MapPin },
  { to: "/about", label: "How it works", icon: CircleHelp }
];
const buyerNavigation = [
  homeNavigation,
  { to: "/dashboard", label: "Buyer Dashboard", icon: BarChart3 },
  { to: "/marketplace", label: "Explore Marketplace", icon: ShoppingBag },
  { to: "/saved", label: "Saved Materials", icon: Bookmark },
  { to: "/enquiries", label: "My Enquiries", icon: ClipboardList },
  { to: "/matches", label: "Material Match", icon: BadgeCheck },
  { to: "/map", label: "Nearby Resources", icon: MapPin },
  { to: "/about", label: "How it works", icon: CircleHelp }
];
const sellerNavigation = [
  homeNavigation,
  { to: "/dashboard", label: "Seller Dashboard", icon: BarChart3 },
  { to: "/analysis", label: "Analyse Waste", icon: FileImage },
  { to: "/quantification", label: "Quantification", icon: ClipboardList },
  { to: "/recommendations", label: "Recommendations", icon: Leaf },
  { to: "/marketplace", label: "My Listings", icon: Store },
  { to: "/marketplace?create=1", label: "Add Material Listing", icon: Plus },
  { to: "/marketplace?view=enquiries", label: "Buyer Enquiries", icon: UserRound },
  { to: "/marketplace?view=requests", label: "Open requests", icon: Search },
  { to: "/map", label: "Map & Resources", icon: MapPin },
  { to: "/impact", label: "Impact Report", icon: BarChart3 },
  { to: "/about", label: "How it works", icon: CircleHelp }
];

const SAVED_LISTINGS_KEY = "buildcycle_saved_listings";

function readStoredList(key) {
  try {
    const stored = JSON.parse(localStorage.getItem(key) || "[]");
    return Array.isArray(stored) ? stored : [];
  } catch {
    return [];
  }
}

function readSavedListingIds() {
  return readStoredList(SAVED_LISTINGS_KEY).filter((id) => typeof id === "string");
}

function RoleGate({ user, role, requiredRole, children }) {
  if (!user) return <Navigate to="/" replace />;
  return role === requiredRole ? children : <Navigate to="/dashboard" replace />;
}

function isNavigationActive(to, pathname, search) {
  const [targetPath, targetSearch] = to.split("?");
  if (pathname !== targetPath) return false;
  if (targetSearch) return search === `?${targetSearch}`;
  if (targetPath === "/marketplace") return search === "";
  return true;
}

function currentPageName(pathname, search, role) {
  if (pathname === "/") return "Home";
  if (pathname === "/dashboard") return role === "buyer" ? "Buyer Dashboard" : "Seller Dashboard";
  if (pathname === "/marketplace") {
    const params = new URLSearchParams(search);
    if (role === "seller" && params.get("view") === "enquiries") return "Buyer Enquiries";
    if (role === "seller" && params.get("view") === "requests") return "Open requests";
    if (role === "seller" && params.has("create")) return "Add Material Listing";
    return role === "buyer" ? "Explore Marketplace" : "My Listings";
  }
  if (pathname.startsWith("/marketplace/")) return "Material details";
  if (pathname === "/saved") return "Saved Materials";
  if (pathname === "/enquiries") return "My Enquiries";
  if (pathname === "/analysis") return "Analyse Waste";
  if (pathname.startsWith("/analysis/")) return "Sample analysis";
  if (pathname === "/quantification") return "Quantification";
  if (pathname.startsWith("/condition/")) return "Confirm material condition";
  if (pathname === "/recommendations") return "Recommendations";
  if (pathname === "/map") return "Nearby Resources";
  if (pathname === "/matches") return "Material Match";
  if (pathname === "/impact") return "Impact Report";
  if (pathname === "/about") return "How it works";
  return "Page not found";
}

const originalText = new WeakMap();
const localizedText = new WeakMap();
const originalAttributes = new WeakMap();
const localizedAttributes = new WeakMap();

function localizeTextNode(node, language) {
  if (node.parentElement?.closest("script, style, textarea, .language-select, [data-no-translate]")) return;
  const current = node.nodeValue || "";
  let source = originalText.get(node);
  if (!source || current !== localizedText.get(node)) {
    source = current;
    originalText.set(node, source);
  }
  const translated = translateText(source, language);
  localizedText.set(node, translated);
  if (current !== translated) node.nodeValue = translated;
}

function localizeAttribute(element, attribute, language) {
  if (element.closest?.(".language-select, [data-no-translate]")) return;
  let sources = originalAttributes.get(element);
  let localized = localizedAttributes.get(element);
  if (!sources) {
    sources = {};
    localized = {};
    originalAttributes.set(element, sources);
    localizedAttributes.set(element, localized);
  }
  const current = element.getAttribute(attribute);
  if (current === null) return;
  if (!sources[attribute] || current !== localized[attribute]) sources[attribute] = current;
  const translated = translateText(sources[attribute], language);
  localized[attribute] = translated;
  if (current !== translated) element.setAttribute(attribute, translated);
}

function localizeNode(node, language) {
  if (node.nodeType === Node.TEXT_NODE) {
    localizeTextNode(node, language);
    return;
  }
  if (node.nodeType !== Node.ELEMENT_NODE) return;
  const walker = document.createTreeWalker(node, NodeFilter.SHOW_TEXT);
  let textNode;
  while ((textNode = walker.nextNode())) localizeTextNode(textNode, language);
  if (node.matches?.("[placeholder], [aria-label], [title], [alt]")) {
    ["placeholder", "aria-label", "title", "alt"].forEach((attribute) => localizeAttribute(node, attribute, language));
  }
  node.querySelectorAll?.("[placeholder], [aria-label], [title], [alt]").forEach((element) => {
    ["placeholder", "aria-label", "title", "alt"].forEach((attribute) => localizeAttribute(element, attribute, language));
  });
}

function useApi(load, dependencies = [], refreshInterval = 0) {
  const [state, setState] = useState({ data: null, loading: true, error: "" });
  const [revision, setRevision] = useState(0);
  useEffect(() => {
    let active = true;
    setState({ data: null, loading: true, error: "" });
    load().then((data) => {
      if (active) setState({ data, loading: false, error: "" });
    }).catch((error) => {
      if (active) setState({ data: null, loading: false, error: error.message });
    });
    return () => { active = false; };
  }, [...dependencies, revision]);
  useEffect(() => {
    if (!refreshInterval) return undefined;
    let active = true;
    let pending = false;
    const timer = window.setInterval(() => {
      if (pending) return;
      pending = true;
      load().then((data) => {
        if (active) setState((current) => ({ ...current, data, loading: false, error: "" }));
      }).catch((error) => {
        if (active) setState((current) => ({ ...current, loading: false, error: error.message }));
      }).finally(() => { pending = false; });
    }, refreshInterval);
    return () => {
      active = false;
      window.clearInterval(timer);
    };
  }, [...dependencies, refreshInterval]);
  return { ...state, reload: () => setRevision((current) => current + 1) };
}

function currentAssessmentId() {
  return new URLSearchParams(window.location.search).get("assessmentId");
}

function App() {
  const [mobileOpen, setMobileOpen] = useState(false);
  const [session, setSession] = useState(null);
  const [authLoading, setAuthLoading] = useState(true);
  const [loggedOutMode, setLoggedOutMode] = useState("login");
  const [authModal, setAuthModal] = useState("");
  const [authLoadError, setAuthLoadError] = useState("");
  const role = session?.role || "buyer";
  const [language, setLanguageState] = useState(getInitialLanguage);
  const navigate = useNavigate();
  const location = useLocation();
  const navigation = !session ? publicNavigation : role === "buyer" ? buyerNavigation : sellerNavigation;
  useEffect(() => {
    let active = true;
    api.currentUser().then(({ user }) => {
      if (active) setSession(user);
    }).catch((error) => {
      if (active && error.status !== 401) setAuthLoadError(error.message);
    }).finally(() => {
      if (active) setAuthLoading(false);
    });
    return () => { active = false; };
  }, []);
  useEffect(() => {
    if (!authLoading && !session && location.pathname !== "/") {
      setLoggedOutMode("login");
      navigate("/", { replace: true });
    }
  }, [authLoading, location.pathname, navigate, session]);
  useEffect(() => {
    document.documentElement.lang = language;
    document.title = translateText("PunarNirmaan — Rebuilding again", language);
    document.querySelector('meta[name="description"]')?.setAttribute(
      "content",
      translateText("PunarNirmaan helps identify, quantify, reuse and recycle construction and demolition waste.", language)
    );
    document.querySelector('meta[name="theme-color"]')?.setAttribute(
      "content",
      getComputedStyle(document.documentElement).getPropertyValue("--primary").trim()
    );
    localizeNode(document.body, language);
    const observer = new MutationObserver((mutations) => {
      mutations.forEach((mutation) => {
        if (mutation.type === "characterData") {
          localizeTextNode(mutation.target, language);
        } else if (mutation.type === "attributes") {
          localizeAttribute(mutation.target, mutation.attributeName, language);
        } else {
          mutation.addedNodes.forEach((node) => localizeNode(node, language));
        }
      });
    });
    observer.observe(document.body, {
      attributes: true,
      attributeFilter: ["placeholder", "aria-label", "title", "alt"],
      characterData: true,
      childList: true,
      subtree: true
    });
    return () => observer.disconnect();
  }, [language]);
  function setLanguage(nextLanguage) {
    localStorage.setItem("buildcycle_language", nextLanguage);
    setLanguageState(nextLanguage);
  }
  function login(user) {
    setSession(user);
    setAuthModal("");
    setAuthLoadError("");
    navigate("/dashboard", { replace: true });
  }
  async function logout() {
    setAuthLoadError("");
    try {
      await api.logout();
    } catch (error) {
      setAuthLoadError(error.message);
    } finally {
      setSession(null);
      setAuthModal("");
      setMobileOpen(false);
      navigate("/", { replace: true });
    }
  }
  if (authLoading) {
    return <main className="session-loading"><span className="spinner" /><span>Loading your account…</span></main>;
  }
  if (!session) {
    return <LoggedOutPage
      mode={loggedOutMode}
      onModeChange={setLoggedOutMode}
      language={language}
      onLanguageChange={setLanguage}
      onAuthenticated={login}
      error={authLoadError}
    />;
  }
  return (
    <div className="app-shell">
      <aside className={`sidebar ${mobileOpen ? "sidebar-open" : ""}`}>
        <Link className="brand" to="/" onClick={() => setMobileOpen(false)}>
          <img className="brand-logo-image" src={logoUrl} alt="" />
          <span>PunarNirmaan<small>Rebuilding again</small></span>
        </Link>
        <nav className="side-nav">
          {navigation.map(({ to, label, icon: Icon, end }) => (
            <NavLink key={to} to={to} end={end} onClick={() => setMobileOpen(false)} className={() => `nav-link ${isNavigationActive(to, location.pathname, location.search) ? "active" : ""}`}>
              <Icon size={17} strokeWidth={1.8} /><span>{label}</span>
            </NavLink>
          ))}
        </nav>
      </aside>
      {mobileOpen && <button className="mobile-backdrop" onClick={() => setMobileOpen(false)} aria-label="Close navigation" />}
      <div className="main-area">
        <header className="topbar">
          <button className="mobile-menu icon-button" onClick={() => setMobileOpen(true)} aria-label="Open navigation"><Menu size={20} /></button>
          <div className="crumb"><span>PunarNirmaan</span><ChevronRight size={14} /><strong>{currentPageName(location.pathname, location.search, role)}</strong></div>
          <div className="top-actions">
            {session ? <>
              <span className={`role-mode-pill ${role}`}><span />{role === "buyer" ? "BUYER MODE" : "SELLER MODE"}</span>
              <button className="profile-trigger" onClick={() => setAuthModal("profile")} aria-label="Manage profile"><span className="top-avatar">{session.full_name?.trim().charAt(0).toUpperCase() || session.email?.charAt(0).toUpperCase() || "?"}</span><span>{session.full_name}</span></button>
              <button className="role-switch" onClick={logout}><LogOut size={13} /> Log out</button>
            </> : <>
              <button className="nav-auth-link" onClick={() => setAuthModal("login")}>Login</button>
              <button className="nav-auth-signup" onClick={() => setAuthModal("signup")}>Sign Up</button>
            </>}
            <LanguageSelect language={language} onChange={setLanguage} />
          </div>
        </header>
        <main className="page-content">
          {authLoadError && <p className="auth-load-error" role="alert">{authLoadError}</p>}
          <Routes>
            <Route path="/" element={<HomePage role={role} />} />
            <Route path="/login" element={<Navigate to="/" replace />} />
            <Route path="/dashboard" element={session ? <DashboardPage role={role} /> : <Navigate to="/" replace />} />
            <Route path="/saved" element={<RoleGate user={session} role={role} requiredRole="buyer"><SavedMaterialsPage /></RoleGate>} />
            <Route path="/enquiries" element={<RoleGate user={session} role={role} requiredRole="buyer"><MyEnquiriesPage /></RoleGate>} />
            <Route path="/analysis" element={<RoleGate user={session} role={role} requiredRole="seller"><AnalysisPage /></RoleGate>} />
            <Route path="/analysis/:sampleId" element={<RoleGate user={session} role={role} requiredRole="seller"><AnalysisResultPage /></RoleGate>} />
            <Route path="/quantification" element={<RoleGate user={session} role={role} requiredRole="seller"><QuantificationPage /></RoleGate>} />
            <Route path="/condition/:assessmentId" element={<RoleGate user={session} role={role} requiredRole="seller"><ConditionPage /></RoleGate>} />
            <Route path="/recommendations" element={<RoleGate user={session} role={role} requiredRole="seller"><RecommendationsPage /></RoleGate>} />
            <Route path="/marketplace" element={<MarketplacePage role={role} authenticated={Boolean(session)} onOpenLogin={() => setAuthModal("login")} />} />
            <Route path="/marketplace/:listingId" element={<ListingPage role={role} user={session} onOpenLogin={() => setAuthModal("login")} />} />
            <Route path="/map" element={<MapPage />} />
            <Route path="/matches" element={<RoleGate user={session} role={role} requiredRole="buyer"><MaterialMatchPage /></RoleGate>} />
            <Route path="/impact" element={<RoleGate user={session} role={role} requiredRole="seller"><ImpactPage /></RoleGate>} />
            <Route path="/about" element={<AboutPage />} />
            <Route path="*" element={<NotFound />} />
          </Routes>
          <footer className="footer"><span>PunarNirmaan · Rebuilding again</span><span>Prototype for evaluation · All records are illustrative</span></footer>
        </main>
      </div>
      {authModal && <AuthModal mode={authModal} user={session} onClose={() => setAuthModal("")} onProfileUpdated={(user) => { setSession(user); setAuthModal(""); }} />}
    </div>
  );
}

function PageTitle({ title, description, action }) {
  return <div className="page-title"><div><h1>{title}</h1>{description && <p>{description}</p>}</div>{action}</div>;
}

function Loading() { return <div className="state-card"><span className="spinner" />Loading sample data…</div>; }
function ErrorState({ error }) { return <div className="state-card error-state"><ShieldCheck size={19} /><div><strong>Could not load prototype data</strong><p>{error}. Check that the FastAPI backend is running; see README.md for commands.</p></div></div>; }
function DataState({ state, children }) {
  if (state.loading) return <Loading />;
  if (state.error && state.data == null) return <ErrorState error={state.error} />;
  return <>{state.error && <ErrorState error={state.error} />}{children(state.data)}</>;
}

function LanguageSelect({ language, onChange }) {
  return <select className="language-select" aria-label={language === "hi" ? "भाषा" : language === "mr" ? "भाषा" : "Language"} value={language} onChange={(event) => onChange(event.target.value)}>
    <option value="en">English</option><option value="hi">हिंदी</option><option value="mr">मराठी</option>
  </select>;
}

function LoggedOutPage({ mode, onModeChange, language, onLanguageChange, onAuthenticated, error }) {
  return <main className="login-shell">
    <section className="login-story">
      <Link className="login-brand" to="/" aria-label="PunarNirmaan home">
        <img className="brand-logo-image" src={logoUrl} alt="" />
        <span>PunarNirmaan</span>
      </Link>
      <div className="login-story-copy">
        <p className="login-kicker">Rebuilding again</p>
        <h1>{translateText("Yesterday's debris, tomorrow's building.", language)}</h1>
        <p>PunarNirmaan helps identify, quantify, reuse and recycle construction and demolition waste.</p>
      </div>
    </section>
    <section className="login-form-side">
      <div className="login-top-actions">
        <div className="login-mode-buttons" role="group" aria-label="Login or sign up">
          <button className={`login-mode-button ${mode === "login" ? "selected" : ""}`} type="button" aria-pressed={mode === "login"} onClick={() => onModeChange("login")}>Login</button>
          <button className={`login-mode-button ${mode === "signup" ? "selected" : ""}`} type="button" aria-pressed={mode === "signup"} onClick={() => onModeChange("signup")}>Sign Up</button>
        </div>
        <LanguageSelect language={language} onChange={onLanguageChange} />
      </div>
      <div className="login-card">
        {error && <p className="auth-load-error" role="alert">{error}</p>}
        <AuthForm mode={mode} embedded onAuthenticated={onAuthenticated} onModeChange={onModeChange} />
      </div>
    </section>
  </main>;
}

function AuthForm({ mode, user, onModeChange, onAuthenticated, onProfileUpdated, onBusyChange, embedded = false }) {
  const [form, setForm] = useState({
    full_name: user?.full_name || "",
    email: user?.email || "",
    phone_number: user?.phone_number || "",
    password: "",
    confirm_password: "",
    role: user?.role || "buyer",
    remember_me: false,
    terms_accepted: false
  });
  const [showPassword, setShowPassword] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [busy, setBusy] = useState(false);
  const isProfile = mode === "profile";
  const isSignup = mode === "signup";
  function updateBusy(value) {
    setBusy(value);
    onBusyChange?.(value);
  }
  useEffect(() => {
    setError("");
    setNotice("");
    setForm((current) => ({ ...current, password: "", confirm_password: "" }));
  }, [mode]);
  function changeMode(nextMode) {
    setError("");
    setNotice("");
    onModeChange(nextMode);
  }
  async function submit(event) {
    event.preventDefault();
    setError("");
    setNotice("");
    if (isProfile) {
      updateBusy(true);
      try {
        const result = await api.updateProfile({
          full_name: form.full_name,
          phone_number: form.phone_number
        });
        onProfileUpdated(result.user);
      } catch (requestError) {
        setError(requestError.message);
      } finally {
        updateBusy(false);
      }
      return;
    }
    if (isSignup && form.password !== form.confirm_password) {
      setError("Passwords do not match.");
      return;
    }
    if (isSignup && !form.terms_accepted) {
      setError("Accept the terms and conditions to create an account.");
      return;
    }
    updateBusy(true);
    try {
      const result = isSignup
        ? await api.signup({
          full_name: form.full_name,
          email: form.email,
          phone_number: form.phone_number,
          password: form.password,
          role: form.role,
          terms_accepted: form.terms_accepted
        })
        : await api.login({
          email: form.email,
          password: form.password,
          role: form.role,
          remember_me: form.remember_me
        });
      onAuthenticated(result.user);
    } catch (requestError) {
      setError(requestError.message);
    } finally {
      updateBusy(false);
    }
  }
  return <>
      {!embedded && <div className="auth-dialog-brand"><img className="brand-logo-image" src={logoUrl} alt="" /><span>PunarNirmaan</span></div>}
      <h2 id={embedded ? "login-title" : "auth-title"}>{isProfile ? "Manage profile" : isSignup ? "Create your account" : "Log in"}</h2>
      <p className="auth-description">{isProfile ? "Update your account details." : isSignup ? "Join the construction material recovery network." : "Log in to continue to your workspace."}</p>
      <form className="auth-form" onSubmit={submit}>
        {isProfile && <>
          <label>Full Name<input required minLength="1" maxLength="100" autoComplete="name" value={form.full_name} onChange={(event) => setForm({ ...form, full_name: event.target.value })} /></label>
          <label>Email Address<input value={form.email} readOnly /></label>
          <label>Phone Number<input required minLength="7" maxLength="20" autoComplete="tel" value={form.phone_number} onChange={(event) => setForm({ ...form, phone_number: event.target.value })} /></label>
          <div className="auth-role-summary">{user.role === "seller" ? "Seller account" : "Buyer account"}</div>
        </>}
        {!isProfile && isSignup && <>
          <label>Full Name<input required minLength="1" maxLength="100" autoComplete="name" value={form.full_name} onChange={(event) => setForm({ ...form, full_name: event.target.value })} /></label>
          <label>Email Address<input required type="email" maxLength="254" autoComplete="email" value={form.email} onChange={(event) => setForm({ ...form, email: event.target.value })} /></label>
          <label>Phone Number<input required minLength="7" maxLength="20" autoComplete="tel" value={form.phone_number} onChange={(event) => setForm({ ...form, phone_number: event.target.value })} /></label>
        </>}
        {!isProfile && <>
          {!isSignup && <label>Email Address<input required type="email" maxLength="254" autoComplete="email" value={form.email} onChange={(event) => setForm({ ...form, email: event.target.value })} /></label>}
          <label>Password<div className="auth-password-field"><input required type={showPassword ? "text" : "password"} minLength={isSignup ? 8 : undefined} maxLength="256" autoComplete={isSignup ? "new-password" : "current-password"} value={form.password} onChange={(event) => setForm({ ...form, password: event.target.value })} /><button type="button" onClick={() => setShowPassword((visible) => !visible)} aria-label={showPassword ? "Hide password" : "Show password"}>{showPassword ? <EyeOff size={16} /> : <Eye size={16} />}</button></div></label>
          {isSignup && <label>Confirm Password<input required type={showPassword ? "text" : "password"} minLength="8" maxLength="256" autoComplete="new-password" value={form.confirm_password} onChange={(event) => setForm({ ...form, confirm_password: event.target.value })} /></label>}
          <fieldset className="auth-role-fieldset">
            <legend>{isSignup ? "Account Type" : "Buyer / Seller"}</legend>
            <div className="auth-role-options">
              {["buyer", "seller"].map((role) => <button className={`auth-role-option ${form.role === role ? "selected" : ""}`} type="button" aria-pressed={form.role === role} onClick={() => setForm({ ...form, role })} key={role}>{role === "buyer" ? "Buyer" : "Seller"}</button>)}
            </div>
          </fieldset>
          {!isSignup && <div className="auth-form-options"><label className="auth-checkbox"><input type="checkbox" checked={form.remember_me} onChange={(event) => setForm({ ...form, remember_me: event.target.checked })} /> Remember Me</label><button className="auth-text-button" type="button" onClick={() => setNotice("Password recovery is not configured yet. Contact your administrator to reset your password.")}>Forgot Password</button></div>}
          {isSignup && <label className="auth-checkbox terms-checkbox"><input type="checkbox" required checked={form.terms_accepted} onChange={(event) => setForm({ ...form, terms_accepted: event.target.checked })} /> I agree to the Terms and Conditions</label>}
        </>}
        {notice && <p className="auth-notice" role="status">{notice}</p>}
        {error && <p className="inline-error" role="alert">{error}</p>}
        <button className="button button-primary auth-submit" type="submit" disabled={busy}>{busy ? "Please wait…" : isProfile ? "Save profile" : isSignup ? "Create Account" : "Login"} <ArrowRight size={14} /></button>
      </form>
      {!isProfile && !embedded && <div className="auth-switch">{isSignup ? "Already have an account?" : "New to PunarNirmaan?"} <button className="auth-text-button" type="button" onClick={() => changeMode(isSignup ? "login" : "signup")}>{isSignup ? "Login" : "Sign Up"}</button></div>}
    </>;
}

function AuthModal({ mode, user, onClose, onProfileUpdated }) {
  const [busy, setBusy] = useState(false);
  useEffect(() => {
    function onKeyDown(event) {
      if (event.key === "Escape" && !busy) onClose();
    }
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [busy, onClose]);
  return <div className="auth-overlay" role="presentation" onMouseDown={(event) => { if (event.target === event.currentTarget && !busy) onClose(); }}>
    <section className="auth-dialog" role="dialog" aria-modal="true" aria-labelledby="auth-title">
      <button className="auth-close" type="button" onClick={onClose} disabled={busy} aria-label="Close"><X size={18} /></button>
      <AuthForm mode={mode} user={user} onBusyChange={setBusy} onProfileUpdated={(updatedUser) => { onProfileUpdated(updatedUser); onClose(); }} />
    </section>
  </div>;
}

function HomePage({ role }) {
  const navigate = useNavigate();
  const features = role === "buyer" ? [
    { title: "Explore the marketplace", text: "Browse available reclaimed and surplus construction materials.", to: "/marketplace" },
    { title: "Find matching materials", text: "Compare sample materials with your project requirements.", to: "/matches" },
    { title: "Nearby resources", text: "Discover material listings and recycling resources on the map.", to: "/map" },
    { title: "Saved materials", text: "Return to listings you saved for later review.", to: "/saved" }
  ] : [
    { title: "Analyse construction waste", text: "Review a sample scan and its illustrative material detections.", to: "/analysis" },
    { title: "Quantify materials", text: "Review and update quantities associated with an assessment.", to: "/quantification" },
    { title: "Review recovery recommendations", text: "Explore preliminary reuse and recycling routes.", to: "/recommendations" },
    { title: "Manage material listings", text: "Publish recovered materials and respond to buyer enquiries.", to: "/marketplace" }
  ];
  return <>
    <section className="hero">
      <div className="hero-copy"><h1>{role === "buyer" ? <>Find materials for a more <em>circular build.</em></> : <>Turn site waste into <em>reusable resources.</em></>}</h1><p>{role === "buyer" ? "Explore available construction materials, compare listings, and find resources suited to your next project." : "Analyse sample waste, record material quantities, and create listings for recovered resources."}</p><div className="hero-actions"><button className="button button-primary" onClick={() => navigate(role === "buyer" ? "/marketplace" : "/dashboard")}>{role === "buyer" ? "Browse materials" : "Open seller dashboard"} <ArrowRight size={16} /></button><button className="button button-secondary" onClick={() => navigate(role === "buyer" ? "/matches" : "/analysis")}>{role === "buyer" ? "Find a match" : "Analyse waste"}</button></div><div className="hero-proof"><span><Check size={14} /> Predefined scenarios</span><span><Check size={14} /> Clearly marked demo data</span></div></div>
      <div className="hero-art"><div className="art-image" /></div>
    </section>
    <div className="section-heading"><div><div className="eyebrow">THE PLATFORM</div><h2>One journey, more value from materials.</h2></div><Link className="text-link" to="/about">How it works <ArrowRight size={14} /></Link></div>
    <section className="feature-grid">{features.map(({ title, text, to }) => <Link className="feature-card" key={title} to={to}><h3>{title}</h3><p>{text}</p><span className="feature-link">Explore <ArrowRight size={13} /></span></Link>)}</section>
    <div className="disclaimer"><ShieldCheck size={16} /><span><strong>Prototype, not a live service.</strong> Sample images, quantities, confidence scores, listings, and recommendations are for product evaluation only. No AI inference is performed.</span></div>
  </>;
}

function DashboardPage({ role }) {
  return role === "buyer" ? <BuyerDashboard /> : <SellerDashboard />;
}

function BuyerDashboard() {
  const [savedIds, setSavedIds] = useState(readSavedListingIds);
  const state = useApi(async () => {
    const [listings, enquiries, requests, map] = await Promise.all([api.listings(), api.enquiries(), api.materialRequests(), api.mapSummary()]);
    return { listings, enquiries, requests, map };
  }, [], 5000);
  function toggleSaved(listingId) {
    const next = savedIds.includes(listingId) ? savedIds.filter((id) => id !== listingId) : [...savedIds, listingId];
    setSavedIds(next);
    localStorage.setItem(SAVED_LISTINGS_KEY, JSON.stringify(next));
  }
  return <DataState state={state}>{({ listings, enquiries, requests, map }) => {
    const availableListings = listings.filter((item) => ["Available", "Limited"].includes(item.availability));
    const savedListings = availableListings.filter((item) => savedIds.includes(item.id));
    const myActivity = [...enquiries.map((item) => ({ ...item, type: "enquiry" })), ...requests.map((item) => ({ ...item, type: "request" }))]
      .sort((left, right) => right.created_at.localeCompare(left.created_at));
    const nearbyCount = map.material_listings + map.recycling_facilities + map.construction_sites;
    return <>
      <PageTitle eyebrow="BUYER WORKSPACE" title="Buyer Dashboard" description="Find available materials, keep track of your shortlist and follow up on enquiries." action={<Link className="button button-primary" to="/marketplace"><Search size={15} /> Browse materials</Link>} />
      <div className="stats-grid">
        <Metric icon={ShoppingBag} label="Available materials" value={availableListings.length} detail="Available and limited listings" />
        <Metric icon={Bookmark} label="Saved materials" value={savedListings.length} detail="Your saved listing shortlist" />
        <Metric icon={ClipboardList} label="Sent enquiries" value={myActivity.length} detail="Enquiries and material requests" />
        <Metric icon={MapPin} label="Nearby resources" value={nearbyCount} detail="Listings, facilities and sites" />
      </div>
      <div className="dashboard-columns">
        <section className="panel"><div className="panel-heading"><div><h2>My recent enquiries</h2><p>Follow the status of messages sent to sellers.</p></div><Link className="text-link" to="/enquiries">All enquiries <ArrowRight size={13} /></Link></div>
          {myActivity.length ? <div className="buyer-enquiry-list">{myActivity.slice(0, 4).map((item) => item.type === "request" ? <BuyerRequestCard key={item.reference} request={item} /> : <BuyerEnquiryCard key={item.reference} enquiry={item} />)}</div> : <div className="dashboard-empty"><span>You have not sent an enquiry or request yet.</span><Link className="text-link" to="/marketplace">Explore materials <ArrowRight size={13} /></Link></div>}
        </section>
        <section className="panel quick-panel"><div className="eyebrow">BUYER TOOLS</div><h2>Find the right next use.</h2><p>Search listings, compare possible matches and explore nearby resources.</p><div className="quick-access-grid">
          {[["/marketplace","Explore Marketplace",ShoppingBag],["/saved","Saved Materials",Bookmark],["/enquiries","My Enquiries",ClipboardList],["/matches","Find Matching Materials",BadgeCheck],["/map","Nearby Resources",MapPin]].map(([to,label,Icon]) => <Link className="quick-link" to={to} key={to}><span><Icon size={16} /></span>{label}<ArrowRight size={14} /></Link>)}
        </div></section>
      </div>
      <section className="saved-dashboard-section"><div className="section-heading"><div><div className="eyebrow">YOUR SHORTLIST</div><h2>Saved materials</h2></div><Link className="text-link" to="/saved">View saved materials <ArrowRight size={13} /></Link></div>
        {savedListings.length ? <div className="listing-grid buyer-dashboard-listings">{savedListings.slice(0, 4).map((listing) => <ListingCard key={listing.id} listing={listing} role="buyer" saved onToggleSaved={toggleSaved} />)}</div> : <div className="state-card"><span>Save a marketplace listing to see it here.</span></div>}
      </section>
    </>;
  }}</DataState>;
}

function SellerDashboard() {
  const state = useApi(async () => {
    const [dashboard, listings, enquiries, assessments] = await Promise.all([api.dashboard(), api.listings(), api.enquiries(), api.assessments()]);
    return { dashboard, listings, enquiries, assessments };
  }, [], 5000);
  return <DataState state={state}>{({ dashboard, listings, enquiries, assessments }) => {
    const ownListings = listings.filter((item) => item.created_by === "seller");
    const ownListingIds = new Set(ownListings.map((item) => item.id));
    const receivedEnquiries = enquiries.filter((item) => ownListingIds.has(item.listing_id));
    const pendingResponses = receivedEnquiries.filter((item) => item.status !== "Responded");
    const availableListings = ownListings.filter((item) => ["Available", "Limited"].includes(item.availability));
    const reusableMaterialRecords = assessments.flatMap((assessment) => assessment.materials || []).filter((material) => (material.assessment_condition || material.condition) === "Good / Reusable").length;
    return <>
      <PageTitle eyebrow="SELLER WORKSPACE" title="Seller Dashboard" description="Track your listings and buyer activity, and continue the assessment-to-listing workflow." action={<Link className="button button-primary" to="/analysis"><FileImage size={15} /> Analyse waste</Link>} />
      <div className="stats-grid">
        <Metric label="My listings" value={ownListings.length} detail="Seller-created shared records" />
        <Metric label="Available listings" value={availableListings.length} detail="Available or limited" />
        <Metric label="Received / pending enquiries" value={`${receivedEnquiries.length} / ${pendingResponses.length}`} detail="Total received / awaiting a reply" />
        <Metric label="Assessments / reusable records" value={`${dashboard.total_sample_analyses} / ${reusableMaterialRecords}`} detail="Saved assessments / records marked reusable" />
      </div>
      <div className="dashboard-columns">
        <section className="panel"><div className="panel-heading"><div><h2>Recent waste assessments</h2><p>Continue reviewing saved material records.</p></div><Link className="text-link" to="/analysis">Analyse waste <ArrowRight size={13} /></Link></div>
          {dashboard.recent_analyses.length ? <div className="recent-list">{dashboard.recent_analyses.map(({ assessment_id, sample, material_count, status }) => <Link to={`/analysis/${sample.id}?assessmentId=${assessment_id}`} className="recent-item" key={assessment_id}><img src={sample.image} alt="" /><span className="recent-name"><strong>{sample.name}</strong><small>{sample.location} · {material_count} material types · {status}</small></span><ChevronRight size={15} /></Link>)}</div> : <div className="dashboard-empty"><span>No saved waste assessments yet.</span><Link className="text-link" to="/analysis">Start an analysis <ArrowRight size={13} /></Link></div>}
        </section>
        <section className="panel quick-panel"><div className="eyebrow">SELLER WORKFLOW</div><h2>Analyse, record, list.</h2><p>Continue with the existing assessment and marketplace tools.</p><div className="quick-access-grid">
          {[["/analysis","Analyse Waste",FileImage],["/quantification","Quantification",ClipboardList],["/recommendations","Recommendations",Leaf],["/marketplace","My Listings",Store],["/marketplace?create=1","Add Material Listing",Plus],["/marketplace?view=enquiries","Buyer Enquiries",UserRound],["/impact","Impact Report",BarChart3],["/map","Map & Resources",MapPin]].map(([to,label,Icon]) => <Link className="quick-link" to={to} key={to}><span><Icon size={16} /></span>{label}<ArrowRight size={14} /></Link>)}
        </div></section>
      </div>
    </>;
  }}</DataState>;
}

function Metric({ label, value, detail }) {
  return <article className="metric-card"><div className="metric-value">{value}</div><div className="metric-label">{label}</div><div className="metric-detail">{detail}</div></article>;
}
function ScaleIcon(props) { return <Building2 {...props} />; }

function SavedMaterialsPage() {
  const state = useApi(() => api.listings(), []);
  const [savedIds, setSavedIds] = useState(readSavedListingIds);
  function toggleSaved(listingId) {
    const next = savedIds.filter((id) => id !== listingId);
    setSavedIds(next);
    localStorage.setItem(SAVED_LISTINGS_KEY, JSON.stringify(next));
  }
  return <DataState state={state}>{(listings) => {
    const savedListings = listings.filter((item) => savedIds.includes(item.id));
    return <>
      <PageTitle eyebrow="BUYER WORKSPACE" title="Saved Materials" description="Review the marketplace listings you saved for later." action={<Link className="button button-primary" to="/marketplace"><Search size={15} /> Explore Marketplace</Link>} />
      {savedListings.length ? <div className="listing-grid">{savedListings.map((listing) => <ListingCard key={listing.id} listing={listing} role="buyer" saved onToggleSaved={toggleSaved} />)}</div> : <div className="state-card empty-market"><Bookmark size={20} /><strong>No saved materials yet</strong><span>Save a listing from the marketplace to build your shortlist.</span><Link className="text-link" to="/marketplace">Browse materials <ArrowRight size={13} /></Link></div>}
    </>;
  }}</DataState>;
}

function MyEnquiriesPage() {
  const state = useApi(async () => {
    const [enquiries, requests] = await Promise.all([api.enquiries(), api.materialRequests()]);
    return [...enquiries.map((item) => ({ ...item, type: "enquiry" })), ...requests.map((item) => ({ ...item, type: "request" }))]
      .sort((left, right) => right.created_at.localeCompare(left.created_at));
  }, [], 5000);
  return <DataState state={state}>{(myEnquiries) => {
    return <>
      <PageTitle eyebrow="BUYER WORKSPACE" title="My Enquiries" description="Track the enquiries you have sent about marketplace listings." action={<Link className="button button-primary" to="/marketplace"><Search size={15} /> Explore Marketplace</Link>} />
      {myEnquiries.length ? <div className="buyer-enquiry-list">{myEnquiries.map((item) => item.type === "request" ? <BuyerRequestCard key={item.reference} request={item} /> : <BuyerEnquiryCard key={item.reference} enquiry={item} />)}</div> : <div className="state-card empty-market"><ClipboardList size={20} /><strong>No sent enquiries yet</strong><span>Send an enquiry or material request to see it here.</span><Link className="text-link" to="/marketplace">Browse materials <ArrowRight size={13} /></Link></div>}
    </>;
  }}</DataState>;
}

function BuyerEnquiryCard({ enquiry }) {
  return <article className="buyer-enquiry-card"><div className="enquiry-meta"><strong>{enquiry.listing?.material || "Material enquiry"}</strong><span>{enquiry.reference} · {enquiry.status}</span></div><p data-no-translate={enquiry.message ? "true" : undefined}>{enquiry.message || "No message included."}</p>{enquiry.seller_response ? <div className="enquiry-response"><strong>Seller response:</strong> <span data-no-translate="true">{enquiry.seller_response}</span></div> : <span className="pending-response">Waiting for a seller response</span>}</article>;
}

function BuyerRequestCard({ request }) {
  return <article className="buyer-enquiry-card">
    <div className="enquiry-meta"><strong>{request.material}</strong><span>{request.reference} · {request.status}</span></div>
    <p><strong><span>{request.quantity}</span><span> </span><span>{request.unit}</span></strong><span> · </span><span>{request.location || "Any location"}</span></p>
    {request.listing && <p><strong>{request.listing.material}</strong><span> · </span><span>{request.listing.location}</span></p>}
    {request.seller_response ? <div className="enquiry-response"><strong>Seller response:</strong> <span data-no-translate="true">{request.seller_response}</span></div> : <span className="pending-response">Waiting for a seller response</span>}
  </article>;
}

function AnalysisPage() {
  const state = useApi(() => api.samples(), []);
  const [file, setFile] = useState(null);
  const [preview, setPreview] = useState("");
  const [uploadMessage, setUploadMessage] = useState("");
  const [uploadError, setUploadError] = useState("");
  const [uploading, setUploading] = useState(false);
  const [selectedDemo, setSelectedDemo] = useState("sample-mixed-renovation");
  const navigate = useNavigate();

  function chooseFile(event) {
    const selected = event.target.files?.[0];
    setUploadError("");
    setUploadMessage("");
    if (!selected) return;
    if (!["image/jpeg", "image/png"].includes(selected.type)) {
      setFile(null); setPreview(""); setUploadError("Choose a JPG, JPEG, or PNG image."); return;
    }
    if (selected.size > 10 * 1024 * 1024) {
      setFile(null); setPreview(""); setUploadError("Image must be 10 MB or smaller."); return;
    }
    setFile(selected);
    setPreview(URL.createObjectURL(selected));
  }

  async function submitUpload() {
    if (!file) return;
    setUploading(true); setUploadError(""); setUploadMessage("");
    try {
      const receipt = await api.upload(file);
      setUploadMessage(receipt.message);
    } catch (error) {
      setUploadError(error.message);
    } finally {
      setUploading(false);
    }
  }

  async function openSample() {
    try {
      const assessment = await api.openAssessment(selectedDemo);
      navigate(`/analysis/${selectedDemo}?assessmentId=${assessment.assessment_id}`);
    } catch (error) {
      setUploadError(error.message);
    }
  }

  async function openUploadedSample() {
    try {
      const assessment = await api.openAssessment(selectedDemo);
      navigate(`/analysis/${selectedDemo}?assessmentId=${assessment.assessment_id}`);
    } catch (error) {
      setUploadError(error.message);
    }
  }

  return <DataState state={state}>{(samples) => {
    const displaySamples = samples.map(getWasteSample);
    return <>
    <PageTitle eyebrow="WASTE ANALYSIS" title="Explore a sample scan" description="Choose a predefined site image to see its fixed sample result, or preview your own image in demo mode." />
    <div className="analysis-layout">
      <section className="panel sample-picker"><div className="panel-heading"><div><h2>1. Choose a sample image</h2><p>Each image is paired with its own predefined analysis.</p></div><span className="step-count">01</span></div><div className="sample-grid">{displaySamples.map((sample) => <button key={sample.id} type="button" aria-pressed={selectedDemo === sample.id} className={`sample-card ${selectedDemo === sample.id ? "selected" : ""}`} onClick={() => setSelectedDemo(sample.id)}><div className="sample-photo"><img src={sample.image} alt={sample.name} /><span className="photo-tag">DEMO PHOTO</span><span className="selection-check"><Check size={13} /></span></div><span className="sample-card-copy"><strong>{sample.name}</strong><small>{sample.description}</small><span><MapPin size={12} />{sample.location}</span></span></button>)}</div><button className="button button-primary analyze-button" onClick={openSample}>Analyze with AI <ArrowRight size={16} /></button></section>
      <section className="panel upload-panel"><div className="panel-heading"><div><h2>2. Preview your own image</h2><p>Upload is validated locally and by the demo API.</p></div><span className="step-count">02</span></div><label className={`drop-zone ${preview ? "has-preview" : ""}`}><input type="file" accept=".jpg,.jpeg,.png,image/jpeg,image/png" onChange={chooseFile} /><span className="drop-copy"><span className="drop-icon"><Upload size={19} /></span><strong>Choose a site image</strong><small>JPG or PNG · up to 10 MB</small></span>{preview && <img className="upload-preview" src={preview} alt="Your selected image preview" />}</label>{file && <div className="file-line"><FileImage size={14} /><span>{file.name} · {(file.size / 1024 / 1024).toFixed(2)} MB</span><button aria-label="Remove image" onClick={() => { setFile(null); setPreview(""); setUploadMessage(""); }}> <X size={14} /></button></div>}<div className="demo-select"><label htmlFor="demo-result">Demo result to explore</label><select id="demo-result" value={selectedDemo} onChange={(event) => setSelectedDemo(event.target.value)}>{displaySamples.map((sample) => <option value={sample.id} key={sample.id}>{sample.name}</option>)}</select></div><button className="button button-outline upload-action" disabled={!file || uploading} onClick={submitUpload}>{uploading ? "Validating image…" : "Continue with demo analysis"} <ArrowRight size={15} /></button>{uploadError && <p className="inline-error">{uploadError}</p>}      {uploadMessage && <div className="inline-success"><Check size={15} /><span>{uploadMessage} <button className="inline-link-button" onClick={openUploadedSample}>View selected sample results</button></span></div>}<div className="small-notice"><ShieldCheck size={15} /><span>Important: your photo is not analyzed by AI. The result page shows the fixed sample result you select, not a prediction about your uploaded image.</span></div></section>
    </div>
    <div className="disclaimer"><CircleHelp size={16} /><span><strong>Simulated AI detection.</strong> Real image detection and annotated outputs are planned; this prototype uses predefined sample results and photo-specific illustrative overlays.</span></div>
  </>;
  }}</DataState>;
}

function AnalysisResultPage() {
  const { sampleId } = useParams();
  const assessmentId = currentAssessmentId();
  const state = useApi(() => assessmentId ? api.assessment(assessmentId) : api.openAssessment(sampleId), [sampleId, assessmentId]);
  const [imageMode, setImageMode] = useState("original");
  const [analysisRunning, setAnalysisRunning] = useState(false);
  const [scanProgress, setScanProgress] = useState(0);
  const [visibleBoxes, setVisibleBoxes] = useState(0);
  const progressTimer = useRef(null);
  const revealTimers = useRef([]);

  useEffect(() => () => {
    if (progressTimer.current) window.clearInterval(progressTimer.current);
    revealTimers.current.forEach((timer) => window.clearTimeout(timer));
  }, [sampleId]);

  function runAnalysis(materialCount) {
    if (progressTimer.current) window.clearInterval(progressTimer.current);
    revealTimers.current.forEach((timer) => window.clearTimeout(timer));
    revealTimers.current = [];
    setImageMode("detected");
    setAnalysisRunning(true);
    setScanProgress(0);
    setVisibleBoxes(0);

    progressTimer.current = window.setInterval(() => {
      setScanProgress((current) => {
        const next = Math.min(100, current + 5);
        if (next >= 100) {
          window.clearInterval(progressTimer.current);
          setAnalysisRunning(false);
        }
        return next;
      });
    }, 100);

    Array.from({ length: Math.max(materialCount, 1) }).forEach((_, index) => {
      revealTimers.current.push(window.setTimeout(() => setVisibleBoxes(index + 1), 430 + index * 420));
    });
  }

  return <DataState state={state}>{(result) => {
    const sample = getWasteSample(result.sample);
    const regions = detectionRegionsBySample[sample?.id] || [];
    const regionByMaterial = new Map(regions.map((region) => [region.materialId, region]));
    const detectedMaterials = result.materials.filter((material) => regionByMaterial.has(material.material_id));
    const visibleMaterialIds = new Set(detectedMaterials.slice(0, visibleBoxes).map((material) => material.material_id));
    return <>
    <div className="breadcrumbs"><Link to="/analysis">Waste analysis</Link><ChevronRight size={13} /><span>{sample?.name}</span></div>
    <PageTitle eyebrow="ANALYSIS RESULTS" title={sample?.name || "Sample analysis"} description={sample?.description} action={<div className="page-actions"><button className="button button-outline" disabled={analysisRunning} onClick={() => runAnalysis(detectedMaterials.length)}>{analysisRunning ? "Analyzing image…" : "Analyze with AI"}</button><Link className="button button-primary" to={`/quantification?assessmentId=${result.assessment_id}`}>Continue to Quantification <ArrowRight size={14} /></Link></div>} />
    <div className="result-banner yolo-demo-banner"><div><strong>Simulated AI detection · Prototype data</strong><span>Photo-specific boxes and confidence values are illustrative; no trained model is running.</span></div><span className="yolo-status" aria-live="polite">{analysisRunning ? `SCANNING ${scanProgress}%` : visibleBoxes > 0 ? "DETECTION COMPLETE" : "READY"}</span></div>
    <div className="result-layout">
      <div className="panel original-image">
        <div className="panel-heading">
        <div><h2>Visual detection preview</h2><p>{sample?.location}</p></div>
          <div className="image-toggle">
          <button type="button" aria-pressed={imageMode === "original"} className={imageMode === "original" ? "active" : ""} onClick={() => setImageMode("original")}>Original Image</button>
          <button type="button" aria-pressed={imageMode === "detected"} className={imageMode === "detected" ? "active" : ""} onClick={() => setImageMode("detected")}>AI Detection View</button>
          </div>
        </div>
        <div className={`annotated-image ${analysisRunning ? "is-scanning" : ""}`}>
        <img src={sample?.image} alt={sample?.name} />
        {analysisRunning && <div className="scan-overlay" aria-label="Simulated image analysis in progress"><span className="scan-line" style={{ top: `${scanProgress}%` }} /><div className="scan-progress"><span className="scan-spinner" /><strong>Analysing image…</strong><span>{scanProgress}%</span></div></div>}
        {imageMode === "detected" && detectedMaterials.map((material) => {
          const region = regionByMaterial.get(material.material_id);
          const position = { left: `${region.left}%`, top: `${region.top}%`, width: `${region.width}%`, height: `${region.height}%` };
          return visibleMaterialIds.has(material.material_id) ? <div className={`detection-box box-${material.material_id}`} style={position} key={material.material_id}><span>{material.name} · {material.confidence}%</span></div> : null;
        })}
        </div>
        <div className="image-caption"><MapPin size={14} />{sample?.location}<span>•</span>{imageMode === "detected" ? "Illustrative overlay" : "Predefined image record"}</div>
        {imageMode === "detected" && <div className="detection-legend">{result.materials.map((material) => <span key={material.material_id}><i className={`dot-${material.material_id}`} />{material.name}<b>{material.confidence}%</b></span>)}</div>}
        <div className="count-explainer"><ShieldCheck size={15} /><span>Illustrative AI Detection Preview – Results are predefined sample data. Actual model inference will be integrated in a future implementation.</span></div>
      </div>
      <section className="panel detection-panel">
        <div className="panel-heading">
          <div><h2>Detected material categories</h2><p>Illustrative confidence and object-count values</p></div>
          <div className="detection-totals"><span className="detected-count">{result.materials.length} types</span><span className="detected-count total-count">{result.materials.reduce((sum, material) => sum + material.count, 0)} objects</span></div>
        </div>
        <div className="detection-list">{result.materials.map((material) => <div className="detection-row" key={material.material_id}>
          <span className={`material-dot dot-${material.material_id}`} />
          <div className="detection-main"><strong>{material.name}</strong><small>{material.count} sample objects</small></div>
          {visibleBoxes > 0 && <div className="confidence-cell"><strong>{material.confidence}%</strong><div className="mini-bar"><span style={{ width: `${material.confidence}%` }} /></div><small>illustrative confidence</small></div>}
        </div>)}</div>
        <div className="count-explainer"><CircleHelp size={15} /><span>Object counts describe predefined sample detections only. Counts are not measurements of weight, volume, or material quality.</span></div>
      </section></div>
    <section className="panel result-table-panel"><div className="panel-heading"><div><h2>Material-wise breakdown</h2><p>Use the quantification page to explore editable sample quantities.</p></div><Link className="button button-outline small-button" to="/quantification">Edit quantities <ArrowRight size={14} /></Link></div><MaterialTable materials={result.materials} /></section>
  </>;
  }}</DataState>;
}

function AssessmentContext({ record }) {
  const sample = getWasteSample(record.sample || { id: record.sample_id });
  return <div className="assessment-context">
    <img src={sample.image} alt="" />
    <span>ASSESSMENT</span>
    <strong>{sample.name}</strong>
    <small>{sample.location}</small>
    <span className="workflow-status">{record.status}</span>
  </div>;
}

function MaterialTable({ materials, editable = false, onChange }) {
  const units = ["kg", "tonnes", "cubic metres", "pieces"];
  return <div className="table-scroll"><table className="data-table"><thead><tr><th>Material</th><th>Object count</th><th>Quantity</th><th>Unit</th><th>Material condition</th><th>Measurement source</th></tr></thead><tbody>{materials.map((material, index) => <tr key={material.material_id}><td><span className={`material-dot dot-${material.material_id}`} />{material.name}</td><td>{material.count}</td><td>{editable ? <input className="table-input" type="number" min="0" step="any" value={material.quantity} onChange={(event) => onChange(index, "quantity", event.target.value)} aria-label={`${material.name} quantity`} /> : material.quantity}</td><td>{editable ? <select className="table-select" value={material.unit} onChange={(event) => onChange(index, "unit", event.target.value)} aria-label={`${material.name} unit`}>{units.map((unit) => <option key={unit} value={unit}>{unit}</option>)}</select> : material.unit}</td><td>{material.assessment_condition || material.condition}</td><td><span className="source-tag">{editable && material.changed ? "User-confirmed record" : material.measurement_source}</span></td></tr>)}</tbody></table></div>;
}

function QuantificationPage() {
  const assessmentId = currentAssessmentId();
  const state = useApi(() => assessmentId ? api.assessment(assessmentId) : api.assessments().then((items) => items[0] || api.openAssessment("sample-mixed-renovation")), [assessmentId]);
  const [materials, setMaterials] = useState(null);
  const [reportStatus, setReportStatus] = useState("");
  useEffect(() => { if (state.data?.materials) setMaterials(state.data.materials.map((item) => ({ ...item, changed: false }))); }, [state.data]);
  function update(index, key, value) {
    setReportStatus("");
    setMaterials((current) => current.map((item, currentIndex) => currentIndex === index ? { ...item, [key]: key === "quantity" ? (value === "" ? "" : Number(value)) : value, changed: true, measurement_source: "Manual entry" } : item));
  }
  async function updateReport() {
    if (!state.data) return;
    try {
      await api.updateAssessment(state.data.assessment_id, { materials, status: "Quantification saved" });
      setReportStatus("Measured quantities saved to the assessment.");
    } catch (error) {
      setReportStatus(error.message);
    }
  }
  return <DataState state={state}>{() => <>
    <PageTitle eyebrow="MATERIAL RECORDS" title="Material quantification" description="Enter measured quantities separately from detected object counts." action={<div className="page-actions"><button className="button button-outline" onClick={() => { setMaterials(state.data.materials.map((item) => ({ ...item, changed: false }))); setReportStatus(""); }}><ArrowDownToLine size={15} /> Reset values</button><button className="button button-primary" onClick={updateReport} disabled={!materials}>Save Quantities</button></div>} />
    <AssessmentContext record={state.data} />
    <div className="quant-note"><ShieldCheck size={17} /><span><strong>Sample values are not measured weights.</strong> The table uses predefined quantities. Adjust them to explore the workflow; values you edit are marked as manual entry.</span></div>
    {reportStatus && <div className="inline-success"><Check size={15} />{reportStatus}</div>}
    <section className="panel result-table-panel"><div className="panel-heading"><div><h2>{getWasteSample(state.data.sample)?.name} — material record</h2><p>Quantities can use kg, tonnes, cubic metres, or pieces.</p></div><span className="sample-label">ASSESSMENT RECORD</span></div>{materials && <MaterialTable materials={materials} editable onChange={update} />}</section>
    <div className="quant-foot"><span><strong>Object count:</strong> illustrative visual count</span><span><strong>Quantity:</strong> sample / manually entered</span><span><strong>Condition:</strong> requires on-site verification</span></div>
    <div className="workflow-actions"><Link className="button button-outline" to={`/analysis/${state.data.sample_id}?assessmentId=${state.data.assessment_id}`}>Back to Detection</Link><Link className="button button-primary" to={`/condition/${state.data.assessment_id}`}>Continue to Condition Assessment <ArrowRight size={14} /></Link></div>
  </>}</DataState>;
}

function ConditionPage() {
  const { assessmentId } = useParams();
  const state = useApi(() => api.assessment(assessmentId), [assessmentId]);
  const [materials, setMaterials] = useState(null);
  const [status, setStatus] = useState("");
  useEffect(() => {
    if (state.data?.materials) setMaterials(state.data.materials.map((item) => ({ ...item })));
  }, [state.data]);

  function updateCondition(index, value) {
    setStatus("");
    setMaterials((current) => current.map((item, itemIndex) => itemIndex === index
      ? { ...item, assessment_condition: value, condition: value, changed: true, measurement_source: "User-confirmed record" }
      : item));
  }

  async function saveConditions() {
    try {
      await api.updateAssessment(assessmentId, { materials, status: "Condition assessment saved" });
      setStatus("Conditions saved to the same assessment.");
    } catch (error) {
      setStatus(error.message);
    }
  }

  return <DataState state={state}>{(record) => <>
    <PageTitle eyebrow="CONDITION ASSESSMENT" title="Confirm material condition" description="User-confirmed condition information for this assessment." />
    <AssessmentContext record={record} />
    <section className="panel condition-assessment-panel">
      <div className="panel-heading"><div><h2>Material condition records</h2><p>These selections are not damage detections.</p></div><span className="detected-count">{materials?.length || 0} materials</span></div>
      <div className="condition-list">{materials?.map((item, index) => <article className="condition-row" key={item.material_id}>
        <span className={`material-dot dot-${item.material_id}`} />
        <div><strong>{item.name}</strong><small>{item.count} objects · {item.quantity ?? "—"} {item.unit}</small></div>
        <select value={item.assessment_condition || "Requires Inspection"} onChange={(event) => updateCondition(index, event.target.value)}>
          {["Good / Reusable", "Damaged", "Mixed", "Contaminated", "Requires Inspection"].map((condition) => <option key={condition} value={condition}>{condition}</option>)}
        </select>
      </article>)}</div>
    </section>
    {status && <div className="inline-success"><Check size={15} />{status}</div>}
    <div className="workflow-actions"><Link className="button button-outline" to={`/quantification?assessmentId=${assessmentId}`}>Back to Quantification</Link><button className="button button-outline" onClick={saveConditions}>Save Material Report</button><Link className="button button-primary" to={`/recommendations?assessmentId=${assessmentId}`}>View Recommendations <ArrowRight size={14} /></Link></div>
  </>}</DataState>;
}

function RecommendationsPage() {
  const assessmentId = currentAssessmentId();
  const state = useApi(() => assessmentId
    ? api.recommendations(assessmentId)
    : api.assessments().then((items) => items[0]
      ? api.recommendations(items[0].assessment_id)
      : api.openAssessment("sample-mixed-renovation").then((record) => api.recommendations(record.assessment_id))), [assessmentId]);
  const assessmentState = useApi(() => assessmentId ? api.assessment(assessmentId) : api.assessments().then((items) => items[0] || api.openAssessment("sample-mixed-renovation")), [assessmentId]);
  return <DataState state={state}>{(items) => <>
    <PageTitle eyebrow="CIRCULAR ROUTES" title="Reuse & recycling recommendations" description="Preliminary educational ideas for possible material pathways—not professional certification." />
    <DataState state={assessmentState}>{(record) => <>
      <AssessmentContext record={record} />
      <div className="table-scroll recommendations-table"><table className="data-table"><thead><tr><th>Material</th><th>Recommendations</th><th>Description</th><th>Condition</th><th>Create reusable listing</th></tr></thead><tbody>{items.map((item) => { const createParams = new URLSearchParams({ assessmentId: item.assessment_id || record.assessment_id || assessmentId || "", sampleId: record.sample_id, materialId: item.material_id, material: item.material, quantity: item.quantity ?? "", unit: item.unit ?? "pieces", condition: item.condition || "Requires Inspection", create: "1" }); const conditionTone = item.condition === "Good / Reusable" ? "ready" : ["Damaged", "Contaminated", "Requires Inspection"].includes(item.condition) ? "needs-review" : "neutral"; return <tr key={item.material_id}><td className="recommendation-material"><strong>{item.material}</strong><small className="table-secondary-text">{item.quantity ?? "—"} {item.unit}</small></td><td><span className="recommendation-route">{item.route}</span></td><td className="recommendation-description">{item.explanation}</td><td><span className={`recommendation-condition ${conditionTone}`}>{item.condition}</span><small className="table-secondary-text recommendation-condition-note">{item.note}</small></td><td><Link className="button button-secondary recommendation-action" to={`/marketplace?${createParams.toString()}`}>Create reusable listing <ArrowRight size={13} /></Link></td></tr>; })}</tbody></table></div>
    </>}</DataState>
    <div className="disclaimer"><ShieldCheck size={16} /><span><strong>Not a professional assessment.</strong> Suitability depends on material composition, contamination, condition, applicable regulations, and receiving-facility criteria. Confirm with qualified professionals.</span></div>
  </>}</DataState>;
}

function MarketplacePage({ role, authenticated, onOpenLogin }) {
  const routeLocation = useLocation();
  const routeParams = new URLSearchParams(routeLocation.search);
  const viewEnquiries = role === "seller" && routeParams.get("view") === "enquiries";
  const viewRequests = role === "seller" && routeParams.get("view") === "requests";
  const state = useApi(() => api.listings(), []);
  const enquiryState = useApi(() => role === "seller" && viewEnquiries ? api.enquiries() : Promise.resolve([]), [role, viewEnquiries], viewEnquiries ? 5000 : 0);
  const requestState = useApi(() => role === "seller" && (viewEnquiries || viewRequests) ? api.materialRequests() : Promise.resolve([]), [role, viewEnquiries, viewRequests], viewEnquiries || viewRequests ? 5000 : 0);
  const [query, setQuery] = useState("");
  const [category, setCategory] = useState("All materials");
  const [location, setLocation] = useState("All locations");
  const [showCreate, setShowCreate] = useState(false);
  const [editingListingId, setEditingListingId] = useState("");
  const [createStatus, setCreateStatus] = useState("");
  const [createError, setCreateError] = useState("");
  const [enquiryStatus, setEnquiryStatus] = useState("");
  const [enquiryError, setEnquiryError] = useState("");
  const [savedIds, setSavedIds] = useState(readSavedListingIds);
  const [listingForm, setListingForm] = useState({
    material_id: "brick", material: "Salvaged red bricks", quantity: 300, unit: "pieces",
    condition: "Good / Reusable", location: "Vasai, Maharashtra", price: 8, price_unit: "piece",
    availability: "Available", description: "Illustrative reclaimed material listing."
  });
  const [createdListings, setCreatedListings] = useState([]);
  const sellerOnlyView = routeParams.has("create") || routeParams.has("view");
  useEffect(() => {
    const params = new URLSearchParams(routeLocation.search);
    if (role !== "seller" || viewEnquiries || !params.get("create")) {
      setShowCreate(false);
      return;
    }
    const materialId = params.get("materialId") || "brick";
    const names = { brick:"Salvaged red bricks", wood:"Reusable timber boards", concrete:"Crushed concrete aggregate", metal:"Mixed steel offcuts", plastic:"Clean plastic conduit offcuts", mixed:"Mixed construction material" };
    setListingForm((current) => ({
      ...current,
      assessment_id: params.get("assessmentId") || "",
      material_id: materialId,
      material: names[materialId] || params.get("material") || current.material,
      quantity: Number(params.get("quantity")) || current.quantity,
      unit: params.get("unit") || current.unit,
      condition: params.get("condition") || current.condition,
      image: getWasteImage(params.get("sampleId"), ""),
      description: `Reusable material from assessment ${params.get("assessmentId") || "demo"}.`
    }));
    setShowCreate(true);
  }, [routeLocation.search, role, viewEnquiries]);
  async function createListing(event) {
    event.preventDefault(); setCreateStatus(""); setCreateError("");
    try {
      const listing = editingListingId ? await api.updateListing(editingListingId, listingForm) : await api.createListing(listingForm);
      setCreatedListings((current) => [listing, ...current]);
      setCreateStatus(editingListingId ? `Listing updated: ${listing.material}` : `Demo listing created: ${listing.material}`);
      setEditingListingId("");
      setShowCreate(false);
    } catch (requestError) {
      setCreateError(requestError.message);
    }
  }
  async function updateListing(listingId, payload) {
    const updated = await api.updateListing(listingId, payload);
    setCreatedListings((current) => [updated, ...current.filter((item) => item.id !== listingId)]);
    setCreateStatus(`Listing updated: ${updated.material}`);
  }
  async function deleteListing(listingId) {
    await api.deleteListing(listingId);
    setCreatedListings((current) => current.filter((item) => item.id !== listingId));
    state.reload();
    setCreateStatus("Listing deleted.");
  }
  async function respondToEnquiry(reference, response) {
    setEnquiryError(""); setEnquiryStatus("");
    try {
      await api.respondToEnquiry(reference, response);
      setEnquiryStatus(`Response sent for ${reference}.`);
    } catch (requestError) { setEnquiryError(requestError.message); }
  }
  async function respondToMaterialRequest(reference, response) {
    await api.respondToMaterialRequest(reference, response);
  }
  function toggleSaved(listingId) {
    const next = savedIds.includes(listingId) ? savedIds.filter((id) => id !== listingId) : [...savedIds, listingId];
    setSavedIds(next);
    localStorage.setItem(SAVED_LISTINGS_KEY, JSON.stringify(next));
  }
  function editListing(listing) {
    setListingForm({
      material_id: listing.material_id, material: listing.material, quantity: listing.quantity,
      unit: listing.unit, condition: listing.condition, location: listing.location, price: listing.price,
      price_unit: listing.price_unit, availability: listing.availability, image: listing.image,
      description: listing.description, assessment_id: listing.assessment_id || null
    });
    setEditingListingId(listing.id);
    setShowCreate(true);
    window.scrollTo({ top: 0, behavior: "smooth" });
  }
  const categories = useMemo(() => state.data ? ["All materials", ...new Set([...createdListings, ...state.data].map((item) => item.material))] : ["All materials"], [state.data, createdListings]);
  const locations = useMemo(() => state.data ? ["All locations", ...new Set([...createdListings, ...state.data].map((item) => item.location))] : ["All locations"], [state.data, createdListings]);
  if (role === "buyer" && sellerOnlyView) return <Navigate to="/dashboard" replace />;
  return <DataState state={state}>{(listings) => {
    const combinedListings = [
      ...listings.map((item) => createdListings.find((updated) => updated.id === item.id) || item),
      ...createdListings.filter((item) => !listings.some((existing) => existing.id === item.id))
    ];
    const roleListings = role === "seller" ? combinedListings.filter((item) => item.created_by === "seller") : combinedListings.filter((item) => ["Available", "Limited"].includes(item.availability));
    const filtered = roleListings.filter((item) => (category === "All materials" || item.material === category) && (location === "All locations" || item.location === location) && `${item.material} ${item.condition} ${item.location}`.toLowerCase().includes(query.toLowerCase()));
    return <>
      <PageTitle eyebrow={viewEnquiries || viewRequests ? "SELLER WORKSPACE" : role === "seller" ? "SELLER WORKSPACE" : "CIRCULAR MARKETPLACE"} title={viewEnquiries ? "Buyer Enquiries" : viewRequests ? "Open requests" : role === "seller" ? "My Listings" : "Materials looking for a next use."} description={viewEnquiries ? "Review and respond to enquiries and matched requests for your listings." : viewRequests ? "Review buyer requests that do not have a matching listing yet." : role === "seller" ? "Manage your listings or add reusable material recovered from an assessment." : "Browse available reclaimed and surplus materials, compare listings and contact sellers."} action={role === "seller" && !viewEnquiries && !viewRequests ? <button className="button button-primary" onClick={() => { setEditingListingId(""); setShowCreate((current) => !current); }}><Plus size={14} /> Add material</button> : null} />
      {role === "buyer" ? <div className="market-role-links"><Link to="/map"><MapPin size={14} /> Map & nearby resources</Link><Link to="/matches"><Search size={14} /> Material Match</Link></div> : !viewEnquiries && !viewRequests && <div className="seller-summary"><span><Store size={15} />{roleListings.length} seller-created listings</span><small>Your listing controls apply only to materials owned by your account.</small></div>}
      {showCreate && role === "seller" && <form className="panel create-listing-form" onSubmit={createListing}>
        <div className="panel-heading"><div><h2>{editingListingId ? "Edit material listing" : "Create reusable material listing"}</h2><p>Listing updates are shared with the buyer marketplace and map resource</p></div><span className="step-count">{editingListingId ? "EDIT" : "NEW"}</span></div>
        <div className="create-listing-grid">
          <label>Material<select value={listingForm.material_id} onChange={(event) => { const id = event.target.value; const names = { brick:"Salvaged red bricks", wood:"Reusable timber boards", concrete:"Crushed concrete aggregate", metal:"Mixed steel offcuts", plastic:"Clean plastic conduit offcuts", brick_tile:"Surplus ceramic tiles" }; setListingForm({ ...listingForm, material_id: id, material: names[id] || "Sample material" }); }}><option value="brick">Bricks</option><option value="wood">Wood</option><option value="concrete">Concrete</option><option value="metal">Metal</option><option value="plastic">Plastic</option><option value="brick_tile">Tiles</option></select></label>
          <label>Quantity<input type="number" min="1" value={listingForm.quantity} onChange={(event) => setListingForm({ ...listingForm, quantity: Number(event.target.value) })} /></label>
          <label>Unit<select value={listingForm.unit} onChange={(event) => setListingForm({ ...listingForm, unit: event.target.value })}><option value="pieces">pieces</option><option value="kg">kg</option><option value="tonnes">tonnes</option><option value="cubic metres">cubic metres</option></select></label>
          <label>Condition<select value={listingForm.condition} onChange={(event) => setListingForm({ ...listingForm, condition: event.target.value })}><option value="Good / Reusable">Good / Reusable</option><option value="Damaged">Damaged</option><option value="Mixed">Mixed</option><option value="Contaminated">Contaminated</option><option value="Requires Inspection">Requires Inspection</option></select></label>
          <label>Location<select value={listingForm.location} onChange={(event) => setListingForm({ ...listingForm, location: event.target.value })}><option value="Vasai, Maharashtra">Vasai, Maharashtra</option><option value="Virar, Maharashtra">Virar, Maharashtra</option><option value="Nalasopara, Maharashtra">Nalasopara, Maharashtra</option><option value="Pune, Maharashtra">Pune, Maharashtra</option></select></label>
          <label>Indicative price<input type="number" min="1" value={listingForm.price} onChange={(event) => setListingForm({ ...listingForm, price: Number(event.target.value) })} /></label>
        </div>
        <label className="create-description">Description<textarea rows="2" value={listingForm.description} onChange={(event) => setListingForm({ ...listingForm, description: event.target.value })} /></label>
        <label className="availability-field">Availability<select value={listingForm.availability} onChange={(event) => setListingForm({ ...listingForm, availability: event.target.value })}><option value="Available">Available</option><option value="Limited">Limited</option><option value="On hold">On hold</option><option value="Unavailable">Unavailable</option></select></label>
        <button className="button button-primary" type="submit">{editingListingId ? "Save listing" : "Create sample listing"} <ArrowRight size={14} /></button>
        {createError && <p className="inline-error">{createError}</p>}
      </form>}
      {createStatus && <div className="inline-success"><Check size={15} />{createStatus}</div>}
      {role === "buyer" && <div className="market-controls"><label className="search-field"><Search size={16} /><input placeholder="Search materials or condition…" value={query} onChange={(event) => setQuery(event.target.value)} /></label><label className="filter-field"><Filter size={15} /><select value={category} onChange={(event) => setCategory(event.target.value)} aria-label="Filter by material">{categories.map((item) => <option key={item} value={item}>{item}</option>)}</select></label><label className="filter-field"><MapPin size={15} /><select value={location} onChange={(event) => setLocation(event.target.value)} aria-label="Filter by location">{locations.map((item) => <option key={item} value={item}>{item}</option>)}</select></label></div>}
      {!viewEnquiries && !viewRequests && (filtered.length ? <div className="listing-grid">{filtered.map((item) => <ListingCard listing={item} role={role} authenticated={authenticated} onOpenLogin={onOpenLogin} saved={savedIds.includes(item.id)} onToggleSaved={toggleSaved} onUpdate={updateListing} onEdit={editListing} onDelete={deleteListing} key={item.id} />)}</div> : <div className="state-card empty-market"><Search size={20} /><strong>{role === "seller" && !roleListings.length ? "No listings yet" : "No matching listings"}</strong><span>{role === "seller" && !roleListings.length ? "Add material to publish a listing that buyers can browse." : "Try another material or location filter."}</span></div>)}
      {viewEnquiries && <section className="seller-enquiries"><div className="section-heading"><div><div className="eyebrow">BUYER ACTIVITY</div><h2>Enquiries for your listings</h2></div></div>
        {enquiryStatus && <div className="inline-success"><Check size={15} />{enquiryStatus}</div>}{enquiryError && <p className="inline-error">{enquiryError}</p>}
        <DataState state={enquiryState}>{(enquiries) => {
          const ownIds = new Set(roleListings.map((item) => item.id));
          const ownEnquiries = enquiries.filter((item) => ownIds.has(item.listing_id));
          return ownEnquiries.length ? <div className="enquiry-inbox">{ownEnquiries.map((item) => <EnquiryCard key={item.reference} enquiry={item} onRespond={respondToEnquiry} />)}</div> : <div className="state-card"><span>No enquiries for your listings yet.</span></div>;
        }}</DataState>
      </section>}
      {viewEnquiries && <DataState state={requestState}>{(requests) => {
        const matched = requests.filter((item) => item.listing_id);
        return <section className="seller-enquiries"><div className="section-heading"><div><div className="eyebrow">MATERIAL MATCH</div><h2>Matched requests</h2></div></div>
          {matched.length ? <div className="enquiry-inbox">{matched.map((item) => <MaterialRequestCard key={item.reference} request={item} onRespond={respondToMaterialRequest} />)}</div> : <div className="state-card"><span>No matched requests yet.</span></div>}
        </section>;
      }}</DataState>}
      {viewRequests && <DataState state={requestState}>{(requests) => {
        const open = requests.filter((item) => !item.listing_id);
        return <section className="seller-enquiries"><div className="section-heading"><div><div className="eyebrow">BUYER ACTIVITY</div><h2>Open requests</h2></div></div>
          {open.length ? <div className="enquiry-inbox">{open.map((item) => <MaterialRequestCard key={item.reference} request={item} onRespond={respondToMaterialRequest} />)}</div> : <div className="state-card"><span>No open requests yet.</span></div>}
        </section>;
      }}</DataState>}
      {!viewEnquiries && !viewRequests && <div className="disclaimer"><CircleHelp size={16} /><span><strong>Sample marketplace only.</strong> Availability, prices, locations, and quantities are illustrative, not live offers. Verify details with suppliers before making decisions.</span></div>}
    </>;
  }}</DataState>;
}

function ListingCard({ listing, role, authenticated, onOpenLogin, saved, onToggleSaved, onUpdate, onEdit, onDelete }) {
  if (role === "seller") return <SellerListingCard listing={listing} onUpdate={onUpdate} onEdit={onEdit} onDelete={onDelete} />;
  return <article className="listing-card"><Link className="listing-card-link" to={`/marketplace/${listing.id}`}><div className="listing-photo"><img src={listing.image} alt={listing.material} loading="lazy" /><span className="availability">{listing.availability}</span><span className="listing-arrow"><ArrowRight size={15} /></span></div><div className="listing-copy"><div className="listing-category">{listing.material}</div><h2>{listing.material}</h2><div className="listing-quantity">{listing.quantity} {listing.unit}<span>·</span><MapPin size={12} />{listing.location}</div><div className="listing-bottom"><span className="condition-tag">{listing.condition}</span><strong>₹{listing.price}<small> / {listing.price_unit}</small></strong></div></div></Link><button className={`save-listing ${saved ? "saved" : ""}`} onClick={() => onToggleSaved(listing.id)} aria-label={saved ? "Unsave material" : "Save material"}><Bookmark size={14} />{saved ? "Saved" : "Save material"}</button>{!authenticated && <button className="listing-login-link" onClick={onOpenLogin}>Log in to enquire</button>}</article>;
}

function SellerListingCard({ listing, onUpdate, onEdit, onDelete }) {
  const [quantity, setQuantity] = useState(listing.quantity);
  const [availability, setAvailability] = useState(listing.availability);
  const [error, setError] = useState("");
  async function deleteOwnListing() {
    setError("");
    try { await onDelete(listing.id); }
    catch (requestError) { setError(requestError.message); }
  }
  async function saveChanges() {
    setError("");
    try {
      await onUpdate(listing.id, { ...listing, quantity: Number(quantity), availability });
    } catch (requestError) { setError(requestError.message); }
  }
  return <article className="listing-card seller-listing"><Link className="listing-card-link" to={`/marketplace/${listing.id}`}><div className="listing-photo"><img src={listing.image} alt={listing.material} loading="lazy" /><span className="availability">{listing.availability}</span></div><div className="listing-copy"><div className="listing-category">YOUR LISTING</div><h2>{listing.material}</h2><div className="listing-quantity">{listing.quantity} {listing.unit}<span>·</span><MapPin size={12} />{listing.location}</div><div className="listing-bottom"><span className="condition-tag">{listing.condition}</span><strong>₹{listing.price}<small> / {listing.price_unit}</small></strong></div></div></Link><div className="seller-listing-controls"><label>Quantity<input type="number" min="1" value={quantity} onChange={(event) => setQuantity(event.target.value)} /></label><label>Availability<select value={availability} onChange={(event) => setAvailability(event.target.value)}><option value="Available">Available</option><option value="Limited">Limited</option><option value="On hold">On hold</option><option value="Unavailable">Unavailable</option></select></label><button className="button button-secondary" onClick={saveChanges}>Save quantity & availability</button><button className="button button-outline" onClick={() => onEdit(listing)}>Edit listing details</button><button className="button button-outline" onClick={deleteOwnListing}>Delete listing</button>{error && <p className="inline-error">{error}</p>}</div></article>;
}

function EnquiryCard({ enquiry, onRespond }) {
  const [response, setResponse] = useState(enquiry.seller_response || "");
  const [error, setError] = useState("");
  const responseEdited = useRef(false);
  useEffect(() => {
    if (!responseEdited.current) setResponse(enquiry.seller_response || "");
  }, [enquiry.seller_response]);
  async function submitResponse(event) {
    event.preventDefault(); setError("");
    try { await onRespond(enquiry.reference, response); }
    catch (requestError) { setError(requestError.message); }
  }
  return <article className="enquiry-card"><div className="enquiry-meta"><strong>{enquiry.listing?.material || "Material enquiry"}</strong><span>{enquiry.reference} · {enquiry.status}</span></div><p><strong data-no-translate>{enquiry.name}</strong> · <span data-no-translate>{enquiry.email}</span></p><p data-no-translate={enquiry.message ? "true" : undefined}>{enquiry.message || "No message included."}</p>{enquiry.seller_response && <div className="enquiry-response"><strong>Your response:</strong> <span data-no-translate>{enquiry.seller_response}</span></div>}<form onSubmit={submitResponse}><label>Reply<textarea required maxLength="1000" rows="2" value={response} onChange={(event) => { responseEdited.current = true; setResponse(event.target.value); }} placeholder="Write a response to the buyer" /></label><button className="button button-secondary" type="submit">{enquiry.seller_response ? "Update response" : "Send response"}</button>{error && <p className="inline-error">{error}</p>}</form></article>;
}

function MaterialRequestCard({ request, onRespond }) {
  const [response, setResponse] = useState(request.seller_response || "");
  const [error, setError] = useState("");
  const [sent, setSent] = useState(false);
  const responseEdited = useRef(false);
  useEffect(() => {
    if (!responseEdited.current) setResponse(request.seller_response || "");
  }, [request.seller_response]);
  async function submitResponse(event) {
    event.preventDefault();
    setError("");
    try {
      await onRespond(request.reference, response);
      setSent(true);
    } catch (requestError) {
      setError(requestError.message);
    }
  }
  return <article className="enquiry-card">
    <div className="enquiry-meta"><strong>{request.material}</strong><span>{request.reference} · {request.status}</span></div>
    <p><strong><span>{request.quantity}</span><span> </span><span>{request.unit}</span></strong><span> · </span><span>{request.location || "Any location"}</span></p>
    {request.listing && <div className="enquiry-response"><strong>Matched listing:</strong> {request.listing.material} · {request.listing.quantity} {request.listing.unit} · {request.listing.location}</div>}
    <p><strong>Buyer:</strong> <span data-no-translate>{request.buyer_email}</span></p>
    {request.seller_response && <div className="enquiry-response"><strong>Your response:</strong> <span data-no-translate>{request.seller_response}</span></div>}
    <form onSubmit={submitResponse}>
      <label>Reply<textarea required maxLength="1000" rows="2" value={response} onChange={(event) => { responseEdited.current = true; setResponse(event.target.value); }} placeholder="Write a response to the buyer" /></label>
      <button className="button button-secondary" type="submit">{request.seller_response ? "Update response" : "Send response"}</button>
      {sent && <span className="inline-success"><Check size={14} />Response sent</span>}
      {error && <p className="inline-error">{error}</p>}
    </form>
  </article>;
}

function ListingPage({ role, user, onOpenLogin }) {
  const { listingId } = useParams();
  const state = useApi(() => api.listing(listingId), [listingId]);
  const [form, setForm] = useState({ name: user?.full_name || "", email: user?.email || "", message: "" });
  const [status, setStatus] = useState("");
  const [error, setError] = useState("");
  async function sendEnquiry(event, listing) {
    event.preventDefault(); setStatus(""); setError("");
    try {
      const result = await api.enquiry({ listing_id: listing.id, ...form });
      setStatus(`${result.message} Reference: ${result.reference}`);
      setForm({ name: "", email: "", message: "" });
    } catch (requestError) { setError(requestError.message); }
  }
  return <DataState state={state}>{(listing) => <>
    <div className="breadcrumbs"><Link to="/marketplace">Marketplace</Link><ChevronRight size={13} /><span>{listing.material}</span></div>
    <PageTitle eyebrow={role === "buyer" ? "BUYER MATERIAL DETAILS" : "SHARED MATERIAL DETAILS"} title={listing.material} description={`${listing.location} · ${listing.availability}`} action={<span className="sample-label large">DEMO LISTING</span>} />
    <div className="listing-detail-grid"><div className="panel listing-detail-image"><img src={listing.image} alt={listing.material} /><div className="detail-description"><h2>Material details</h2><p data-no-translate={listing.created_by === "seller" ? "true" : undefined}>{listing.description}</p><div className="quality-note"><ShieldCheck size={15} /><span><strong>Verify before reuse</strong>{listing.condition}</span></div></div></div><div className="panel listing-facts"><div className="eyebrow">ILLUSTRATIVE DETAILS</div><div className="fact-row"><span>Available quantity</span><strong>{listing.quantity} {listing.unit}</strong></div><div className="fact-row"><span>Condition</span><strong>{listing.condition}</strong></div><div className="fact-row"><span>Location</span><strong>{listing.location}</strong></div><div className="fact-row"><span>Indicative price</span><strong>₹{listing.price} / {listing.price_unit}</strong></div><div className="listing-notice">Demo listing only. Seller and inventory are not independently verified; no real transaction.</div>{role === "buyer" ? user ? <form className="enquiry-form" onSubmit={(event) => sendEnquiry(event, listing)}><h2>Send a sample enquiry</h2><label>Your name<input required maxLength="100" value={form.name} onChange={(event) => setForm({ ...form, name: event.target.value })} /></label><label>Email address<input required type="email" maxLength="254" value={form.email} onChange={(event) => setForm({ ...form, email: event.target.value })} /></label><label>Message<textarea rows="3" maxLength="1000" value={form.message} onChange={(event) => setForm({ ...form, message: event.target.value })} placeholder="Ask about dimensions, condition, or availability" /></label><button className="button button-primary" type="submit">Send enquiry <ArrowRight size={15} /></button>{status && <div className="inline-success"><Check size={15} />{status}</div>}{error && <p className="inline-error">{error}</p>}</form> : <div className="listing-notice"><p>Log in as a buyer to send an enquiry.</p><button className="button button-primary" onClick={onOpenLogin}>Login</button></div> : listing.created_by === "seller" ? <Link className="button button-secondary listing-manage-link" to="/marketplace">Manage in My Listings <ArrowRight size={14} /></Link> : <div className="listing-notice">Seller mode is for assessment and listing management. Buyer enquiry actions are available in Buyer Mode.</div>}</div></div>
  </>}</DataState>;
}

function markerIcon(type) {
  const symbols = { listing: "M", facility: "R", site: "C" };
  const markerClasses = { listing: "marker-listing", facility: "marker-facility", site: "marker-site" };
  return L.divIcon({
    className: "buildcycle-marker",
    html: `<span class="${markerClasses[type]}">${symbols[type]}</span>`,
    iconSize: [34, 34],
    iconAnchor: [17, 34],
    popupAnchor: [0, -34]
  });
}

function MapPage() {
  const locationsState = useApi(() => api.mapLocations(), []);
  const summaryState = useApi(() => api.mapSummary(), []);
  const listingsState = useApi(() => api.listings(), []);
  const [material, setMaterial] = useState("All materials");
  const [type, setType] = useState("All types");
  const [query, setQuery] = useState("");

  return <DataState state={locationsState}>{(locations) => {
    const listings = listingsState.data || [];
    const filtered = locations.filter((item) =>
      (material === "All materials" || item.material.toLowerCase().includes(material.toLowerCase()) || item.material_id === material.toLowerCase()) &&
      (type === "All types" || item.type === type) &&
      `${item.name} ${item.location} ${item.material}`.toLowerCase().includes(query.toLowerCase())
    );
    const nearby = listings.filter((item) =>
      `${item.material} ${item.location} ${item.condition}`.toLowerCase().includes(query.toLowerCase()) &&
      (material === "All materials" || item.material.toLowerCase().includes(material.toLowerCase()) || item.material_id === material.toLowerCase())
    );
    const typeNames = { listing: "Material listings", facility: "Recycling facilities", site: "Construction sites" };
    return <>
      <PageTitle eyebrow="GEOGRAPHIC VIEW" title="Map & Nearby Resources" description="Explore illustrative material supply, recovery, and waste-generation locations." action={<span className="sample-label large">DEMO MAP</span>} />
      <DataState state={summaryState}>{(summary) =>
        <div className="stats-grid map-summary-grid">
          <Metric icon={ShoppingBag} label="Material listings" value={summary.material_listings} detail="On the demo map" />
          <Metric icon={Factory} label="Recycling facilities" value={summary.recycling_facilities} detail="Illustrative resources" />
          <Metric icon={Building2} label="Construction sites" value={summary.construction_sites} detail="Sample locations" />
          <Metric icon={Recycle} label="Available categories" value={summary.available_material_categories} detail="Unique listing materials" />
        </div>
      }</DataState>
      <div className="map-filterbar">
        <label className="search-field"><Search size={16} /><input value={query} onChange={(event) => setQuery(event.target.value)} placeholder="Search location or material…" /></label>
        <select value={material} onChange={(event) => setMaterial(event.target.value)} aria-label="Filter map by material">
          {["All materials", "Bricks", "Concrete", "Wood", "Metal", "Plastic", "Tiles", "Mixed waste"].map((item) => <option key={item} value={item}>{item}</option>)}
        </select>
        <select value={type} onChange={(event) => setType(event.target.value)} aria-label="Filter map by location type">
          {["All types", "listing", "facility", "site"].map((item) => <option key={item} value={item}>{item === "All types" ? item : typeNames[item]}</option>)}
        </select>
      </div>
      <div className="map-layout">
        <section className="panel map-panel">
          <div className="map-legend"><span><i className="legend-listing" />Material listings</span><span><i className="legend-facility" />Recycling facilities</span><span><i className="legend-site" />Construction sites</span></div>
          <MapContainer center={[19.4200, 72.8200]} zoom={11} scrollWheelZoom className="buildcycle-map">
            <TileLayer attribution="&copy; OpenStreetMap contributors" url="https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png" />
            {filtered.map((item) => <Marker key={item.id} position={[item.latitude, item.longitude]} icon={markerIcon(item.type)}>
              <Popup>
                <div className="map-popup">
                  <div className="eyebrow">{typeNames[item.type]}</div>
                  <h3>{item.name}</h3>
                  <p>{item.location}</p>
                  <strong>{item.material}</strong>
                  {item.quantity && <span>{item.quantity} {item.unit}</span>}
                  {item.condition && <small>{item.condition}</small>}
                  {item.price && <small>Indicative price: ₹{item.price} / unit</small>}
                  {item.description && <p>{item.description}</p>}
                  {item.type === "listing" && item.listing_id && <Link className="text-link" to={`/marketplace/${item.listing_id}`}>View Details <ArrowRight size={12} /></Link>}
                </div>
              </Popup>
            </Marker>)}
          </MapContainer>
        </section>
        <section className="panel nearby-panel">
          <div className="panel-heading"><div><h2>Nearby Reusable Materials</h2><p>Filtered from marketplace demo listings</p></div><span className="nav-count">{nearby.length}</span></div>
          <div className="nearby-list">
            {nearby.length ? nearby.slice(0, 5).map((item) => <article className="nearby-card" key={item.id}>
              <img src={item.image} alt={item.material} />
              <div><h3>{item.material}</h3><p>{item.quantity} {item.unit} · {item.location}</p><small>{item.condition}</small><strong>₹{item.price} / {item.price_unit}</strong></div>
              <Link className="small-button button button-outline" to={`/marketplace/${item.id}`}>View Listing</Link>
            </article>) : <div className="state-card"><Search size={18} /><strong>No nearby demo materials</strong></div>}
          </div>
        </section>
      </div>
      <div className="disclaimer"><ShieldCheck size={16} /><span>Demo Map – Locations and facilities are illustrative sample data and are not verified operating sites.</span></div>
    </>;
  }}</DataState>;
}

function MaterialMatchPage() {
  const [form, setForm] = useState({
    material_id: "brick",
    material: "Bricks",
    quantity: 300,
    unit: "pieces",
    location: "Vasai, Maharashtra",
    condition: "Any"
  });
  const [matches, setMatches] = useState(null);
  const [error, setError] = useState("");
  const [requestStatus, setRequestStatus] = useState("");
  const [searching, setSearching] = useState(false);
  const [requesting, setRequesting] = useState("");
  const materialOptions = [
    ["brick", "Bricks"], ["wood", "Wood"], ["concrete", "Concrete"],
    ["metal", "Metal"], ["plastic", "Plastic"], ["brick_tile", "Tiles"]
  ];

  async function search(event) {
    event.preventDefault();
    setSearching(true); setError(""); setRequestStatus("");
    try {
      setMatches(await api.materialMatches(form));
    } catch (requestError) {
      setError(requestError.message);
    } finally {
      setSearching(false);
    }
  }

  async function createRequest(listingId = null) {
    setRequesting(listingId || "open");
    setError(""); setRequestStatus("");
    try {
      const request = await api.createMaterialRequest({ ...form, listing_id: listingId });
      setRequestStatus(request.status === "Matched" ? "Matched request sent." : "Open request saved.");
    } catch (requestError) {
      setError(requestError.message);
    } finally {
      setRequesting("");
    }
  }

  return <>
    <PageTitle eyebrow="BUYER REQUIREMENTS" title="Material Match" description="Use simple demo rules to compare buyer requirements with shared marketplace listings." action={<span className="sample-label large">RULE-BASED MATCHING</span>} />
    <div className="match-layout">
      <section className="panel match-form">
        <div className="panel-heading"><div><h2>Buyer requirements</h2><p>Find a potential next use for reusable materials</p></div><BadgeCheck size={18} /></div>
        <form onSubmit={search}>
          <label>Required material<select value={form.material_id} onChange={(event) => { const option = materialOptions.find(([id]) => id === event.target.value); setForm({ ...form, material_id: event.target.value, material: option[1] }); }}>{materialOptions.map(([id, label]) => <option key={id} value={id}>{label}</option>)}</select></label>
          <label>Required quantity<input type="number" min="1" value={form.quantity} onChange={(event) => setForm({ ...form, quantity: Number(event.target.value) })} /></label>
          <label>Unit<select value={form.unit} onChange={(event) => setForm({ ...form, unit: event.target.value })}><option value="pieces">pieces</option><option value="kg">kg</option><option value="tonnes">tonnes</option><option value="cubic metres">cubic metres</option></select></label>
          <label>Preferred location<select value={form.location} onChange={(event) => setForm({ ...form, location: event.target.value })}><option value="Vasai, Maharashtra">Vasai</option><option value="Virar, Maharashtra">Virar</option><option value="Nalasopara, Maharashtra">Nalasopara</option><option value="Pune, Maharashtra">Pune</option><option value="Mumbai, Maharashtra">Mumbai</option><option value="Nashik, Maharashtra">Nashik</option></select></label>
          <label>Acceptable condition<select value={form.condition} onChange={(event) => setForm({ ...form, condition: event.target.value })}><option value="Any">Any</option><option value="Good / Reusable">Good / Reusable</option><option value="Mixed">Mixed</option></select></label>
          <button className="button button-primary" type="submit" disabled={searching}>{searching ? "Matching…" : "Find sample matches"} <ArrowRight size={14} /></button>
        </form>
      </section>
      <section className="panel match-results">
        <div className="panel-heading"><div><h2>Potential matches</h2><p>Compatibility is determined by demo rules, not AI</p></div>{matches && <span className="detected-count">{matches.length} found</span>}</div>
        {error && <p className="inline-error">{error}</p>}
        {requestStatus && <div className="inline-success"><Check size={15} />{requestStatus}</div>}
        {matches === null && <div className="state-card"><BadgeCheck size={18} /><strong>Enter requirements and run a search</strong></div>}
        {matches && !matches.length && <div className="state-card empty-market"><Search size={20} /><strong>No matching material and unit found</strong><span>Save an open request so the seller can respond or match it to a later listing.</span><button className="button button-primary" disabled={Boolean(requesting || requestStatus)} onClick={() => createRequest()}>{requesting === "open" ? "Saving request…" : "Save Open request"} <ArrowRight size={14} /></button></div>}
        {matches && matches.length > 0 && <div className="match-grid">{matches.map((item) => <article className="match-card" key={item.id}>
          <img src={item.image} alt={item.material} />
          <div className="match-card-body"><div className="match-badges"><div className="eyebrow">MATCH SCORE {item.match_score}/4</div>{item.same_city && <span className="match-city-badge">Same city</span>}</div><h3>{item.material}</h3><p><span>{item.quantity}</span><span> </span><span>{item.unit}</span><span> · </span><span>{item.location}</span></p><div className="match-condition">{item.condition}</div><strong>₹{item.price} / {item.price_unit}</strong><p className="match-explanation"><span>{item.partial_coverage ? "Quantity only partly covers the request" : "Quantity covers the request"}</span><small><span>Available quantity</span><span>: </span><span>{item.quantity}</span><span> </span><span>{item.unit}</span><span> / </span><span>Required quantity</span><span>: </span><span>{form.quantity}</span><span> </span><span>{form.unit}</span></small></p><div className="match-actions"><Link className="button button-outline" to={`/marketplace/${item.id}`}>View Listing</Link><button className="button button-primary" disabled={Boolean(requesting || requestStatus)} onClick={() => createRequest(item.id)}>{requesting === item.id ? "Sending…" : "Send matched request"}</button></div></div>
        </article>)}</div>}
      </section>
    </div>
    <div className="disclaimer"><ShieldCheck size={16} /><span><strong>Rule-based matching only.</strong> These matches are illustrative and do not represent guaranteed availability, suitability, or buyer/seller verification.</span></div>
  </>;
}

const impactNumberFormatter = new Intl.NumberFormat(undefined, { maximumFractionDigits: 2 });
function formatImpactNumber(value) {
  if (value == null || value === "") return value ?? "—";
  const quantity = Number(value);
  return Number.isFinite(quantity) ? impactNumberFormatter.format(quantity) : value;
}

function ImpactPage() {
  const assessmentId = currentAssessmentId();
  const state = useApi(() => api.impact(assessmentId), [assessmentId]);
  const assessmentState = useApi(() => assessmentId ? api.assessment(assessmentId) : Promise.resolve(null), [assessmentId]);
  return <DataState state={state}>{(data) => {
    const maxQuantity = Math.max(...data.material_distribution.map((item) => Number(item.quantity) || 0), 1);
    return <>
      <PageTitle eyebrow="RECOVERY POTENTIAL" title="Impact Report" description={assessmentId ? "Individual assessment report" : "Overall project dashboard · all saved assessments"} action={<span className="sample-label large">ILLUSTRATIVE DATA</span>} />
      {assessmentId && <DataState state={assessmentState}>{(record) => <AssessmentContext record={record} />}</DataState>}
      <div className="stats-grid">
        <Metric icon={Recycle} label="Total sample waste" value={`${formatImpactNumber(data.total_sample_quantity)} t/kg`} detail="Mixed sample units" />
        <Metric icon={Leaf} label="Reusable quantity" value={formatImpactNumber(data.reusable_quantity)} detail="Illustrative sample value" />
        <Metric icon={Factory} label="Recyclable quantity" value={formatImpactNumber(data.recyclable_quantity)} detail="Illustrative sample value" />
        <Metric icon={ShieldCheck} label="Further assessment" value={formatImpactNumber(data.assessment_quantity)} detail="Requires confirmation" />
      </div>
      <div className="impact-grid">
        <section className="panel impact-chart">
          <div className="panel-heading"><div><h2>Material-wise quantity distribution</h2><p>Values use the units recorded in the source sample</p></div></div>
          <div className="bar-chart">{data.material_distribution.map((item) => <div className="bar-row" key={item.material}><span>{item.material}</span><div><i style={{ width: `${Math.max(6, Number(item.quantity) / maxQuantity * 100)}%` }} /></div><strong>{formatImpactNumber(item.quantity)} {item.unit}</strong></div>)}</div>
        </section>
        <section className="panel recovery-chart">
          <div className="panel-heading"><div><h2>Recovery breakdown</h2><p>Illustrative category split</p></div></div>
          <div className="donut" style={{ "--reuse": `${data.reusable_quantity / Math.max(data.total_sample_quantity, 1) * 100}%`, "--recycle": `${data.recyclable_quantity / Math.max(data.total_sample_quantity, 1) * 100}%` }}><div><strong>{formatImpactNumber(data.total_sample_quantity)}</strong><small>sample total</small></div></div>
          <div className="recovery-legend"><span><i className="reuse-dot" />Reusable <b>{formatImpactNumber(data.reusable_quantity)}</b></span><span><i className="recycle-dot" />Recyclable <b>{formatImpactNumber(data.recyclable_quantity)}</b></span><span><i className="assessment-dot" />Assessment <b>{formatImpactNumber(data.assessment_quantity)}</b></span></div>
        </section>
      </div>
      {data.condition_distribution?.length > 0 && <section className="panel condition-report"><div className="panel-heading"><div><h2>Condition-wise distribution</h2><p>Based on saved user-confirmed assessment conditions</p></div></div><div className="condition-chips">{data.condition_distribution.map((item) => <span key={item.condition}><strong>{item.condition}</strong>{formatImpactNumber(item.quantity)} recorded units</span>)}</div></section>}
      <div className="impact-summary"><Leaf size={18} /><div><strong>Illustrative recovery summary</strong><p>The sample record indicates that potentially reusable and recyclable material routes may be explored. This report does not calculate real environmental savings or verified carbon impact.</p></div></div>
      <div className="disclaimer"><CircleHelp size={16} /><span>Environmental claims are not calculated. Quantities are demo estimates from existing analysis records, and recovery suitability depends on professional assessment and local requirements.</span></div>
    </>;
  }}</DataState>;
}

function AboutPage() {
  const steps = [
    ["01", "Select or upload an image", "Choose a predefined construction-waste photograph or preview your own JPG / PNG."],
    ["02", "AI-based material detection", "A simulated scan shows photo-specific illustrative detections; a trained model is planned for a future release."],
    ["03", "Record material quantities", "Review counts separately from predefined or manually entered kg, tonnes, cubic metres, or piece quantities."],
    ["04", "Explore recovery routes", "See preliminary reuse and recycling suggestions alongside the quality checks they require."],
    ["05", "Find a next use", "Browse example marketplace listings and send a demo enquiry to the seller inbox; no external seller is contacted."]
  ];
  return <>
    <PageTitle eyebrow="About PunarNirmaan" title="A practical path from debris to resource." description="PunarNirmaan is a proposed digital workflow for construction and demolition material recovery." />
    <section className="about-hero"><div><div className="eyebrow">THE OPPORTUNITY</div><h2>Keep useful materials in circulation.</h2><p>Construction and demolition work produces diverse materials. PunarNirmaan sketches how teams might identify streams, record quantities, explore safe reuse pathways, and discover potential material matches in one place.</p></div></section>
    <div className="section-heading"><div><div className="eyebrow">HOW IT WORKS</div><h2>From site image to circular opportunity.</h2></div></div>
    <section className="workflow">{steps.map(([number, title, text], index) => <article className="workflow-step" key={number}><span className={`workflow-number ${index === 1 ? "planned" : ""}`}>{number}</span><div><h3>{title}{index === 1 && <> <span className="planned-tag">PLANNED</span></>}</h3><p>{text}</p></div>{index < steps.length - 1 && <span className="workflow-line" />}</article>)}</section>
    <div className="about-status"><span className="status-indicator" /><div><strong>Current stage: interactive evaluation prototype</strong><p>Frontend journeys, fixed JSON sample records, quantity editing, educational recommendations, listing search, demo login, and buyer-seller inboxes are available. Machine learning, secure authentication, persistent user history, live inventory, payments, and logistics are not implemented.</p></div></div>
  </>;
}

function NotFound() { return <div className="state-card"><strong>Page not found</strong><Link className="text-link" to="/">Return home <ArrowRight size={14} /></Link></div>; }

export default App;
