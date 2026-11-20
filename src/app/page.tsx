"use client";

import {
  Activity, AlertTriangle, ArrowDownRight, ArrowRight, Bell, Camera, Check,
  ChevronDown, CircleHelp, Clock3, Download, Eye, LayoutDashboard, LogOut,
  Menu, RefreshCw, Search, ShieldCheck, Video, Wifi, WifiOff, X,
} from "lucide-react";
import { FormEvent, useCallback, useEffect, useMemo, useRef, useState } from "react";
import { LiveCameraPreview } from "@/components/live-camera-preview";

type Role = "administrator" | "security_officer" | "supervisor" | "ai_engineer" | "facility_manager";
type User = { id: string; email: string; role: Role; isActive: boolean };
type Page<T> = { items: T[]; total: number; limit: number; offset: number };
type Incident = {
  id: string; cameraId: string; eventType: string; riskScore: number; modelVersionId: string;
  modelVersion: string; status: string; detectedAt: string; receivedAt: string; reasons: string[];
  quality: Record<string, unknown>; latencyMs: number; humanReviewRequired: boolean;
};
type Review = { id: string; incidentId: string; reviewerId: string; decision: string; reviewedAt: string; notes: string };
type IncidentDetail = Incident & { reviews: Review[] };
type CameraRecord = {
  id: string; name: string; locationLabel: string; status: string; isEnabled: boolean;
  lastHeartbeatAt: string | null; createdAt: string; updatedAt: string;
};
type Alert = {
  id: number; incidentId: string; cameraId: string; eventType: string; riskScore: number;
  incidentStatus: string; severity: string; createdAt: string; deliveredAt: string | null;
  acknowledgedAt: string | null; acknowledgedBy: string | null;
};
type Analytics = {
  start: string; end: string; cameras: { total: number; online: number };
  incidents: { total: number; pending: number; confirmed: number; rejected: number; uncertain: number };
  alerts: { total: number; reviewedFalseAlerts: number; observedCameraHours: number; falseAlertsPerCameraHour: number | null; rateUnavailableReason: string | null; rateBasis: string };
  review: { decided: number; acceptanceRate: number | null };
  latencyMs: { count: number; median: number | null; p95: number | null; basis: string };
  evaluation: { runCount: number; split: string; truePositives: number; falsePositives: number; falseNegatives: number; precision: number | null; recall: number | null; f1: number | null; missRate: number | null; basis: string; unavailableReason: string | null };
};
type NavPage = "overview" | "incidents" | "cameras" | "analytics";
type LiveState = "connecting" | "connected" | "reconnecting" | "offline";

const operationalRoles: Role[] = ["administrator", "security_officer", "supervisor"];
const roleNames: Record<Role, string> = {
  administrator: "Administrator", security_officer: "Security officer", supervisor: "Supervisor",
  ai_engineer: "AI engineer", facility_manager: "Facility manager",
};

async function api<T>(path: string, init?: RequestInit): Promise<T> {
  const response = await fetch(path, { ...init, cache: "no-store", credentials: "same-origin", headers: { "Content-Type": "application/json", ...init?.headers } });
  if (!response.ok) {
    let message = `Request failed (${response.status})`;
    try { const body = await response.json(); if (typeof body.detail === "string") message = body.detail; } catch { /* Keep the status message. */ }
    throw new Error(message);
  }
  if (response.status === 204) return undefined as T;
  return response.json() as Promise<T>;
}

function dateLabel(value: string | null | undefined) {
  if (!value) return "No heartbeat yet";
  const date = new Date(value);
  return Number.isNaN(date.valueOf()) ? "Unknown time" : new Intl.DateTimeFormat(undefined, { dateStyle: "medium", timeStyle: "short" }).format(date);
}
function percent(value: number | null | undefined) { return value == null ? "—" : `${(value * 100).toFixed(1)}%`; }
function number(value: number | null | undefined, digits = 1) { return value == null ? "—" : value.toLocaleString(undefined, { maximumFractionDigits: digits }); }
function titleCase(value: string) { return value.replaceAll("_", " ").replace(/\b\w/g, (letter) => letter.toUpperCase()); }

export default function Home() {
  const [user, setUser] = useState<User | null>(null);
  const [sessionReady, setSessionReady] = useState(false);
  const [page, setPage] = useState<NavPage>("overview");
  const [incidents, setIncidents] = useState<Incident[]>([]);
  const [pendingTotal, setPendingTotal] = useState(0);
  const [cameras, setCameras] = useState<CameraRecord[]>([]);
  const [alerts, setAlerts] = useState<Alert[]>([]);
  const [analytics, setAnalytics] = useState<Analytics | null>(null);
  const [loading, setLoading] = useState(false);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [search, setSearch] = useState("");
  const [selected, setSelected] = useState<IncidentDetail | null>(null);
  const [decision, setDecision] = useState("confirmed");
  const [reviewNotes, setReviewNotes] = useState("");
  const [savingReview, setSavingReview] = useState(false);
  const [liveState, setLiveState] = useState<LiveState>("offline");
  const [showCameraForm, setShowCameraForm] = useState(false);
  const [savingCamera, setSavingCamera] = useState(false);
  const [stoppingCameraId, setStoppingCameraId] = useState<string | null>(null);
  const [mobileNav, setMobileNav] = useState(false);
  const [evaluationSplit, setEvaluationSplit] = useState<"test" | "validation">("test");
  const [cameraForm, setCameraForm] = useState({ name: "", locationLabel: "", streamUrl: "", isEnabled: true });
  const cursor = useRef<number | null>(null);
  const refreshRef = useRef<() => void>(() => undefined);
  const isOperational = !!user && operationalRoles.includes(user.role);

  useEffect(() => {
    let active = true;
    api<User>("/api/session").then((current) => { if (active) setUser(current); }).catch(() => { if (active) setUser(null); }).finally(() => { if (active) setSessionReady(true); });
    return () => { active = false; };
  }, []);

  const loadData = useCallback(async (quiet = false) => {
    if (!user) return;
    if (!quiet) setLoading(true);
    setError("");
    try {
      const jobs: Promise<unknown>[] = [
        api<Analytics>(`/api/backend/analytics?evaluationSplit=${evaluationSplit}`).then(setAnalytics),
      ];
      if (operationalRoles.includes(user.role)) {
        jobs.push(api<Page<Incident>>("/api/backend/incidents?status=pending_human_review&limit=100").then((result) => { setIncidents(result.items); setPendingTotal(result.total); }));
        jobs.push(api<Page<CameraRecord>>("/api/backend/cameras?limit=100").then((result) => setCameras(result.items)));
        jobs.push(api<Page<Alert>>("/api/backend/alerts?acknowledged=false&limit=30").then((result) => setAlerts(result.items)));
      } else {
        setIncidents([]); setPendingTotal(0); setCameras([]); setAlerts([]);
      }
      const results = await Promise.allSettled(jobs);
      const rejected = results.find((result): result is PromiseRejectedResult => result.status === "rejected");
      if (rejected) throw rejected.reason;
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : "Unable to load SafeVision data.");
    } finally {
      setLoading(false); setRefreshing(false);
    }
  }, [user, evaluationSplit]);
  useEffect(() => { refreshRef.current = () => { void loadData(true); }; }, [loadData]);
  useEffect(() => { if (user) void loadData(); }, [user, loadData]);
  useEffect(() => {
    if (!user || !operationalRoles.includes(user.role)) { setLiveState("offline"); return; }
    let stopped = false;
    let socket: WebSocket | null = null;
    let retryTimer: ReturnType<typeof setTimeout> | undefined;
    let retryCount = 0;
    const connect = async () => {
      if (stopped) return;
      setLiveState(retryCount ? "reconnecting" : "connecting");
      try {
        const session = await api<{ token: string }>("/api/session/token", { headers: { "x-safevision-client": "dashboard" } });
        if (stopped) return;
        const endpoint = process.env.NEXT_PUBLIC_WS_URL || "ws://127.0.0.1:8000/ws/alerts";
        socket = new WebSocket(endpoint);
        socket.onopen = () => {
          const auth: { token: string; afterAlertId?: number } = { token: session.token };
          if (cursor.current !== null) auth.afterAlertId = cursor.current;
          socket?.send(JSON.stringify(auth));
        };
        socket.onmessage = (event) => {
          try {
            const message = JSON.parse(event.data);
            if (message.type === "ready") {
              if (cursor.current === null && Number.isInteger(message.cursor)) cursor.current = message.cursor;
              setLiveState("connected"); retryCount = 0;
            } else if (message.type === "alert") {
              if (Number.isInteger(message.cursor)) cursor.current = message.cursor;
              setNotice(`New ${titleCase(message.alert?.eventType || "camera event")} needs review.`);
              refreshRef.current();
            }
          } catch { /* Ignore malformed notification messages; queue data is fetched over HTTP. */ }
        };
        socket.onclose = () => {
          if (stopped) return;
          setLiveState("reconnecting");
          retryCount += 1;
          retryTimer = setTimeout(connect, Math.min(30_000, 1000 * 2 ** Math.min(retryCount, 5)));
        };
        socket.onerror = () => socket?.close();
      } catch {
        if (stopped) return;
        setLiveState("reconnecting"); retryCount += 1;
        retryTimer = setTimeout(connect, Math.min(30_000, 1000 * 2 ** Math.min(retryCount, 5)));
      }
    };
    void connect();
    const interval = setInterval(() => refreshRef.current(), 30_000);
    return () => { stopped = true; clearInterval(interval); if (retryTimer) clearTimeout(retryTimer); socket?.close(); };
  }, [user]);

  const filteredIncidents = useMemo(() => incidents.filter((incident) => {
    const needle = search.trim().toLowerCase();
    return !needle || [incident.eventType, incident.cameraId, incident.modelVersion, ...incident.reasons].some((item) => item.toLowerCase().includes(needle));
  }), [incidents, search]);
  const onlineCameras = cameras.filter((camera) => camera.status === "online").length;
  const criticalAlerts = alerts.filter((alert) => alert.severity === "priority").length;

  async function signIn(event: FormEvent<HTMLFormElement>) {
    event.preventDefault(); setError(""); setLoading(true);
    const form = new FormData(event.currentTarget);
    try {
      const loggedIn = await api<User>("/api/session", { method: "POST", body: JSON.stringify({ email: form.get("email"), password: form.get("password") }) });
      setUser(loggedIn); setPage("overview");
    } catch (reason) { setError(reason instanceof Error ? reason.message : "Unable to sign in."); }
    finally { setLoading(false); }
  }
  async function signOut() {
    try { await api<void>("/api/session", { method: "DELETE" }); } catch { /* Session cookie is cleared by the BFF even if the API is down. */ }
    setUser(null); setIncidents([]); setCameras([]); setAlerts([]); setAnalytics(null); setSelected(null); setLiveState("offline");
  }
  async function openIncident(id: string) {
    setError("");
    try { setSelected(await api<IncidentDetail>(`/api/backend/incidents/${id}`)); setReviewNotes(""); }
    catch (reason) { setError(reason instanceof Error ? reason.message : "Could not open incident."); }
  }
  async function submitReview(event: FormEvent<HTMLFormElement>) {
    event.preventDefault(); if (!selected) return;
    setSavingReview(true); setError("");
    try {
      await api(`/api/backend/incidents/${selected.id}/reviews`, { method: "POST", body: JSON.stringify({ decision, notes: reviewNotes }) });
      setNotice("Review saved to the audit history."); setSelected(null); await loadData(true);
    } catch (reason) { setError(reason instanceof Error ? reason.message : "Review was not saved."); }
    finally { setSavingReview(false); }
  }
  async function acknowledge(alertId: number) {
    setError("");
    try { await api(`/api/backend/alerts/${alertId}/acknowledge`, { method: "POST" }); setNotice("Alert acknowledged."); await loadData(true); }
    catch (reason) { setError(reason instanceof Error ? reason.message : "Alert was not acknowledged."); }
  }
  async function createCamera(event: FormEvent<HTMLFormElement>) {
    event.preventDefault(); setSavingCamera(true); setError("");
    try {
      await api<CameraRecord>("/api/backend/cameras", { method: "POST", body: JSON.stringify(cameraForm) });
      setCameraForm({ name: "", locationLabel: "", streamUrl: "", isEnabled: true }); setShowCameraForm(false); setNotice("Camera configuration saved. The backend has not tested the stream connection."); await loadData(true);
    } catch (reason) { setError(reason instanceof Error ? reason.message : "Camera was not saved."); }
    finally { setSavingCamera(false); }
  }
  function refresh() { setRefreshing(true); void loadData(true); }
  async function stopCamera(camera: CameraRecord) {
    setStoppingCameraId(camera.id); setError("");
    try {
      await api(`/api/backend/cameras/${camera.id}`, { method: "PATCH", body: JSON.stringify({ isEnabled: false }) });
      setCameras((items) => items.map((item) => item.id === camera.id ? { ...item, isEnabled: false, status: "offline" } : item));
      setNotice("Camera disabled. The worker will release it on its next configuration check.");
      await loadData(true);
    } catch (reason) { setError(reason instanceof Error ? reason.message : "Unable to stop the camera."); }
    finally { setStoppingCameraId(null); }
  }

  if (!sessionReady) return <main className="loading-screen"><div className="loader-mark"><ShieldCheck size={28} /></div><span>Loading SafeVision</span></main>;
  if (!user) return <LoginView onSubmit={signIn} loading={loading} error={error} />;

  const nav: { id: NavPage; label: string; icon: typeof LayoutDashboard }[] = [
    { id: "overview", label: "Overview", icon: LayoutDashboard },
    ...(isOperational ? [{ id: "incidents" as const, label: "Review queue", icon: Eye }, { id: "cameras" as const, label: "Cameras", icon: Video }] : []),
    { id: "analytics", label: "Analytics", icon: Activity },
  ];

  return (
    <main className="app-shell">
      <aside className={`sidebar ${mobileNav ? "sidebar-open" : ""}`}>
        <a className="brand" href="#overview" onClick={(event) => { event.preventDefault(); setPage("overview"); setMobileNav(false); }}><span className="brand-icon"><ShieldCheck size={20} /></span><span>safevision<span className="brand-dot">.</span><small>OPERATIONS</small></span></a>
        <div className="workspace-label">WORKSPACE</div>
        <nav className="side-nav" aria-label="Main navigation">
          {nav.map((item) => <button key={item.id} className={`nav-item ${page === item.id ? "nav-active" : ""}`} onClick={() => { setPage(item.id); setMobileNav(false); }}><item.icon size={18} strokeWidth={1.8} /><span>{item.label}</span>{item.id === "incidents" && incidents.length > 0 && <span className="nav-count">{incidents.length}</span>}</button>)}
        </nav>
        {isOperational && <div className="sidebar-status"><span className={`status-dot ${liveState === "connected" ? "dot-green" : "dot-amber"}`} /><span><strong>Alert connection</strong><small>{liveState === "connected" ? "Live and listening" : liveState === "offline" ? "Not connected" : "Reconnecting"}</small></span><ChevronDown size={14} /></div>}
        <div className="sidebar-footer"><div className="footer-shield"><ShieldCheck size={18} /></div><div><strong>Human-led review</strong><span>Indicators support review.<br />They are not findings.</span></div></div>
      </aside>

      <section className="main-column">
        <header className="topbar">
          <button className="icon-button mobile-menu" aria-label="Open navigation" onClick={() => setMobileNav(!mobileNav)}><Menu size={20} /></button>
          <div className="breadcrumbs"><span>SafeVision</span><span className="breadcrumb-sep">/</span><strong>{nav.find((item) => item.id === page)?.label || "Overview"}</strong></div>
          <div className="topbar-actions">
            {isOperational && <div className={`connection-pill ${liveState === "connected" ? "connection-live" : ""}`}><span className="status-dot" />{liveState === "connected" ? "Live" : liveState === "reconnecting" ? "Reconnecting" : "Connecting"}</div>}
            <button className="icon-button refresh-button" aria-label="Refresh data" onClick={refresh} disabled={refreshing || loading}><RefreshCw className={refreshing ? "spin" : ""} size={17} /></button>
            <div className="user-menu"><span className="avatar">{user.email.slice(0, 1).toUpperCase()}</span><span className="user-copy"><strong>{user.email}</strong><small>{roleNames[user.role]}</small></span><button className="icon-button logout-button" aria-label="Sign out" onClick={signOut}><LogOut size={16} /></button></div>
          </div>
        </header>

        <div className="content">
          <div className="page-heading"><div><div className="eyebrow">{page === "overview" ? "OPERATIONS CENTER" : "SAFEVISION WORKSPACE"}</div><h1>{page === "overview" ? "Good day" : page === "incidents" ? "Review queue" : page === "cameras" ? "Camera status" : "Analytics"}<span className="heading-period">{page === "overview" ? ", team." : ""}</span></h1><p>{page === "overview" ? "A clear view of camera health and items that need human attention." : page === "incidents" ? "Review observable indicators and record a decision." : page === "cameras" ? "Monitor configured streams. Registration does not confirm connectivity." : "Operational measures and controlled evaluation results from the API."}</p></div><div className="heading-meta"><span className="today-chip"><Clock3 size={14} />{page === "analytics" ? "Past 24 hours" : "Current snapshot"}</span></div></div>
          {error && <div className="error-banner" role="alert"><AlertTriangle size={17} /><span>{error}</span><button aria-label="Dismiss error" onClick={() => setError("")}><X size={15} /></button></div>}
          {notice && <div className="notice-banner" role="status"><Check size={16} /><span>{notice}</span><button aria-label="Dismiss notice" onClick={() => setNotice("")}><X size={15} /></button></div>}
          {cameras.some((camera) => camera.id.startsWith("safevision-demo-")) && <div className="notice-banner" role="note"><CircleHelp size={16} /><span>Synthetic demo data is present. Counts include generated examples for practicing the review workflow.</span></div>}

          {page === "overview" && <Overview user={user} isOperational={isOperational} incidents={incidents} pendingTotal={pendingTotal} cameras={cameras} alerts={alerts} analytics={analytics} liveState={liveState} loading={loading} openIncident={openIncident} acknowledge={acknowledge} goTo={setPage} />}
          {page === "incidents" && isOperational && <IncidentQueue incidents={filteredIncidents} total={pendingTotal} search={search} setSearch={setSearch} loading={loading} openIncident={openIncident} />}
          {page === "cameras" && isOperational && <CameraPage cameras={cameras} loading={loading} isAdmin={user.role === "administrator"} onAdd={() => setShowCameraForm(true)} onStop={stopCamera} stoppingCameraId={stoppingCameraId} />}
          {page === "analytics" && <AnalyticsPage analytics={analytics} split={evaluationSplit} setSplit={setEvaluationSplit} loading={loading} />}
          {page === "incidents" && !isOperational && <AccessNotice />}
          {page === "cameras" && !isOperational && <AccessNotice />}
          <footer className="page-footer"><span><ShieldCheck size={14} /> Human review required for every indicator</span><span>SafeVision prototype · Operational data is not an adjudication</span></footer>
        </div>
      </section>

      {selected && <IncidentDrawer incident={selected} decision={decision} setDecision={setDecision} notes={reviewNotes} setNotes={setReviewNotes} saving={savingReview} onClose={() => setSelected(null)} onSubmit={submitReview} />}
      {showCameraForm && <Modal title="Add a camera" onClose={() => setShowCameraForm(false)}><form className="form-stack" onSubmit={createCamera}><label>Camera name<input required maxLength={120} value={cameraForm.name} onChange={(event) => setCameraForm({ ...cameraForm, name: event.target.value })} placeholder="Main entrance" /></label><label>Location label<input required maxLength={120} value={cameraForm.locationLabel} onChange={(event) => setCameraForm({ ...cameraForm, locationLabel: event.target.value })} placeholder="Ground floor" /></label><label>Stream URL<input required maxLength={2048} value={cameraForm.streamUrl} onChange={(event) => setCameraForm({ ...cameraForm, streamUrl: event.target.value })} placeholder="rtsp://… or webcam:0" autoComplete="off" /></label><p className="form-hint">The API encrypts the stream address. It will not appear in the camera list. The worker must be configured separately.</p><div className="modal-actions"><button type="button" className="button button-quiet" onClick={() => setShowCameraForm(false)}>Cancel</button><button className="button button-primary" disabled={savingCamera}>{savingCamera ? "Saving…" : "Save camera"}</button></div></form></Modal>}
    </main>
  );
}

function LoginView({ onSubmit, loading, error }: { onSubmit: (event: FormEvent<HTMLFormElement>) => void; loading: boolean; error: string }) {
  return <main className="login-screen"><div className="login-art"><div className="login-art-grid" /><div className="login-brand"><span className="brand-icon"><ShieldCheck size={21} /></span><span>safevision<span className="brand-dot">.</span></span></div><div className="login-message"><div className="eyebrow eyebrow-light">A HUMAN-CENTERED SAFETY WORKFLOW</div><h1>Clarity for the moments that need a closer look.</h1><p>Observable indicators, thoughtful review, and a clear record of every decision.</p><div className="login-art-caption"><span className="art-line" /><span>MONITOR · REVIEW · RESPOND</span></div></div><div className="login-art-orbit orbit-one" /><div className="login-art-orbit orbit-two" /></div><div className="login-panel"><div className="login-panel-inner"><div className="mobile-brand"><span className="brand-icon"><ShieldCheck size={20} /></span> safevision<span className="brand-dot">.</span></div><div className="eyebrow">WELCOME BACK</div><h2>Sign in to SafeVision</h2><p className="login-subtitle">Use your organization account to continue.</p>{error && <div className="error-banner login-error" role="alert"><AlertTriangle size={16} /><span>{error}</span></div>}<form className="form-stack login-form" onSubmit={onSubmit}><label>Email address<input name="email" type="email" required autoComplete="username" placeholder="you@organization.org" /></label><label>Password<input name="password" type="password" required autoComplete="current-password" /></label><button className="button button-primary login-submit" disabled={loading}>{loading ? "Signing in…" : <>Sign in <ArrowRight size={16} /></>}</button></form><div className="login-note"><ShieldCheck size={16} /><span>Your session is held in a secure, HTTP-only cookie.</span></div><p className="login-help">Accounts are provisioned by your SafeVision administrator.</p></div><div className="login-copyright">SafeVision AI · Internal operations</div></div></main>;
}

function Overview({ user, isOperational, incidents, pendingTotal, cameras, alerts, analytics, liveState, loading, openIncident, acknowledge, goTo }: {
  user: User; isOperational: boolean; incidents: Incident[]; pendingTotal: number; cameras: CameraRecord[]; alerts: Alert[]; analytics: Analytics | null;
  liveState: LiveState; loading: boolean; openIncident: (id: string) => void; acknowledge: (id: number) => void; goTo: (page: NavPage) => void;
}) {
  return <>
    <section className="metric-grid">
      {isOperational ? <>
        <MetricCard icon={<Video size={18} />} label="Cameras online" value={loading && !cameras.length ? "—" : `${cameras.filter((camera) => camera.status === "online").length} / ${cameras.length}`} note="Based on recent processing heartbeats" tone="teal" />
        <MetricCard icon={<Eye size={18} />} label="Awaiting review" value={loading && !incidents.length ? "—" : pendingTotal.toString()} note="Open indicators awaiting a decision" tone="amber" />
        <MetricCard icon={<Bell size={18} />} label="Priority alerts" value={loading && !alerts.length ? "—" : alerts.filter((alert) => alert.severity === "priority").length.toString()} note="Unacknowledged" tone="rose" />
        <MetricCard icon={<Activity size={18} />} label="Observed camera hours" value={number(analytics?.alerts.observedCameraHours, 2)} note="Only windows with processed frames" tone="blue" />
      </> : <>
        <MetricCard icon={<Activity size={18} />} label="Evaluation runs" value={number(analytics?.evaluation.runCount, 0)} note={`Controlled ${analytics?.evaluation.split ?? "test"}-split records`} tone="teal" />
        <MetricCard icon={<Eye size={18} />} label="Precision" value={percent(analytics?.evaluation.precision)} note="Unavailable until annotated evaluations are submitted" tone="blue" />
        <MetricCard icon={<ArrowDownRight size={18} />} label="Miss rate" value={percent(analytics?.evaluation.missRate)} note="Based on explicitly submitted TP/FP/FN" tone="amber" />
        <MetricCard icon={<Clock3 size={18} />} label="Median receipt latency" value={analytics?.latencyMs.median == null ? "—" : `${number(analytics.latencyMs.median)} ms`} note={analytics?.latencyMs.basis || "Backend measurement only"} tone="rose" />
      </>}
    </section>
    <div className="section-title-row"><div><h2>{isOperational ? "Needs your attention" : "Evaluation overview"}</h2><p>{isOperational ? "Recent items from the review workflow." : "Controlled metrics are shown only when the API has labeled evaluation records."}</p></div><div className="live-indicator"><span className={`status-dot ${liveState === "connected" ? "dot-green" : "dot-amber"}`} />{liveState === "connected" ? "Connected" : liveState === "offline" ? "Not connected" : "Connecting"}</div></div>
    {isOperational ? <div className="overview-columns">
      <section className="panel incident-panel"><div className="panel-header"><div><h3>Review queue</h3><p>Human decisions are recorded for audit.</p></div><button className="text-link" onClick={() => goTo("incidents")}>View queue <ArrowRight size={15} /></button></div>{incidents.length ? <div className="compact-list">{incidents.slice(0, 5).map((incident) => <button className="compact-row" key={incident.id} onClick={() => openIncident(incident.id)}><span className={`event-icon ${incident.status === "pending_human_review" ? "event-amber" : "event-gray"}`}><Eye size={16} /></span><span className="row-main"><strong>{titleCase(incident.eventType)}</strong><small>{incident.cameraId.slice(0, 8)} · {dateLabel(incident.detectedAt)}</small></span><span className="tag tag-review">Review</span><ArrowRight className="row-arrow" size={15} /></button>)}</div> : <EmptyState icon={<ShieldCheck size={20} />} title={loading ? "Loading review queue" : "No incidents need review"} text={loading ? "Connecting to the backend…" : "New indicators will appear here when the inference worker submits them."} />}</section>
      <section className="panel alerts-panel"><div className="panel-header"><div><h3>Alert feed</h3><p>{liveState === "connected" ? "Live updates are enabled." : "Showing alerts from the latest refresh."}</p></div><span className="panel-count">{alerts.length}</span></div>{alerts.length ? <div className="alert-list">{alerts.slice(0, 5).map((alert) => <div className="alert-row" key={alert.id}><span className={`severity-mark severity-${alert.severity}`} /><div className="alert-copy"><strong>{titleCase(alert.eventType)}</strong><small>Camera {alert.cameraId.slice(0, 8)} · {dateLabel(alert.createdAt)}</small></div><span className={`tag ${alert.severity === "priority" ? "tag-priority" : alert.severity === "uncertain" ? "tag-muted" : "tag-review"}`}>{titleCase(alert.severity)}</span><button className="ack-button" title="Acknowledge alert" aria-label={`Acknowledge alert ${alert.id}`} onClick={() => acknowledge(alert.id)}><Check size={15} /></button></div>)}</div> : <EmptyState icon={<Bell size={20} />} title="No unacknowledged alerts" text="Alerts will be listed here after an indicator is received." />}</section>
      <section className="panel camera-summary"><div className="panel-header"><div><h3>Camera health</h3><p>Heartbeat-based stream status.</p></div><button className="text-link" onClick={() => goTo("cameras")}>All cameras <ArrowRight size={15} /></button></div>{cameras.length ? <div className="camera-mini-list">{cameras.slice(0, 4).map((camera) => <div className="camera-mini" key={camera.id}><span className={`camera-mini-icon ${camera.status === "online" ? "camera-ok" : ""}`}><Camera size={16} /></span><span className="row-main"><strong>{camera.name}</strong><small>{camera.locationLabel}</small></span><span className={`camera-state ${camera.status === "online" ? "state-online" : "state-offline"}`}><span className="status-dot" />{titleCase(camera.status)}</span></div>)}</div> : <EmptyState icon={<Video size={20} />} title="No cameras registered" text={user.role === "administrator" ? "Add a camera from the Cameras page to begin setup." : "Ask an administrator to register a camera."} />}</section>
      <section className="panel model-note"><div className="note-icon"><CircleHelp size={18} /></div><div><h3>Indicators are not conclusions</h3><p>Motion patterns and quality cues are uncalibrated review signals. They do not establish intent, identity, contact, consent, or harassment. A trained human reviewer makes every case decision.</p><button className="text-link" onClick={() => goTo("analytics")}>Review measurement basis <ArrowRight size={15} /></button></div></section>
    </div> : <div className="overview-columns analytics-overview"><EvaluationSummary analytics={analytics} goTo={() => goTo("analytics")} /><section className="panel model-note"><div className="note-icon"><CircleHelp size={18} /></div><div><h3>Model validation is still in progress</h3><p>These metrics remain blank until controlled, reviewed evaluation counts are registered. MOT17 can assess tracking quality, but it does not label harassment or intent.</p><button className="text-link" onClick={() => goTo("analytics")}>Open analytics <ArrowRight size={15} /></button></div></section></div>}
  </>;
}

function MetricCard({ icon, label, value, note, tone }: { icon: React.ReactNode; label: string; value: string; note: string; tone: string }) {
  return <article className="metric-card"><div className={`metric-icon metric-${tone}`}>{icon}</div><div className="metric-label">{label}</div><div className="metric-value">{value}</div><div className="metric-note">{note}</div></article>;
}
function EmptyState({ icon, title, text }: { icon: React.ReactNode; title: string; text: string }) { return <div className="empty-state"><span className="empty-icon">{icon}</span><strong>{title}</strong><span>{text}</span></div>; }

function IncidentQueue({ incidents, total, search, setSearch, loading, openIncident }: { incidents: Incident[]; total: number; search: string; setSearch: (value: string) => void; loading: boolean; openIncident: (id: string) => void }) {
  return <section className="panel table-panel"><div className="table-toolbar"><div><h2>Pending indicators</h2><p>{total} awaiting human review · no automatic decisions</p></div><label className="search-field"><Search size={16} /><input value={search} onChange={(event) => setSearch(event.target.value)} placeholder="Search event, camera, reason" aria-label="Search incidents" />{search && <button aria-label="Clear search" onClick={() => setSearch("")}><X size={14} /></button>}</label></div>{incidents.length ? <div className="table-scroll"><table><thead><tr><th>Indicator</th><th>Camera</th><th>Detected</th><th>Model</th><th>Score <span className="th-help" title="Uncalibrated review signal, not probability"><CircleHelp size={13} /></span></th><th>Status</th><th /></tr></thead><tbody>{incidents.map((incident) => <tr key={incident.id} onClick={() => openIncident(incident.id)}><td><strong>{titleCase(incident.eventType)}</strong><small>{incident.reasons[0] || "Observable movement indicator"}</small></td><td className="mono-cell">{incident.cameraId.slice(0, 10)}</td><td>{dateLabel(incident.detectedAt)}</td><td>{incident.modelVersion}</td><td><span className="score-cell">{number(incident.riskScore * 100, 0)}<small>/100</small></span></td><td><span className="tag tag-review">Pending review</span></td><td><button className="row-open" aria-label="Open incident"><ArrowRight size={16} /></button></td></tr>)}</tbody></table></div> : <EmptyState icon={<ShieldCheck size={20} />} title={loading ? "Loading incidents" : search ? "No matching indicators" : "Queue is clear"} text={loading ? "Fetching current review items…" : search ? "Try another search term." : "There are no pending indicators in the selected period."} />}</section>;
}

function CameraPage({ cameras, loading, isAdmin, onAdd, onStop, stoppingCameraId }: {
  cameras: CameraRecord[]; loading: boolean; isAdmin: boolean; onAdd: () => void;
  onStop: (camera: CameraRecord) => Promise<void>; stoppingCameraId: string | null;
}) {
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const selected = cameras.find((camera) => camera.id === selectedId)
    ?? cameras.find((camera) => !camera.id.startsWith("safevision-demo-") && camera.isEnabled);
  return <section className="panel table-panel">
    <div className="table-toolbar"><div><h2>Cameras and live detection</h2><p>Select a camera to see processed frames. Online status is based on worker heartbeats.</p></div>{isAdmin && <button className="button button-primary" onClick={onAdd}><Camera size={16} /> Add camera</button>}</div>
    {selected && <LiveCameraPreview camera={selected} />}
    {cameras.length ? <div className="camera-grid">{cameras.map((camera) => <article className="camera-card" key={camera.id}>
      <div className="camera-card-top"><div className={`camera-card-icon ${camera.status === "online" ? "camera-ok" : ""}`}><Video size={18} /></div><span className={`camera-state ${camera.status === "online" ? "state-online" : "state-offline"}`}><span className="status-dot" />{titleCase(camera.status)}</span></div>
      <h3>{camera.name}</h3><p className="camera-location">{camera.locationLabel}</p><div className="camera-card-rule" />
      <div className="camera-detail"><span>Last heartbeat</span><strong>{dateLabel(camera.lastHeartbeatAt)}</strong></div><div className="camera-detail"><span>Configuration</span><strong>{camera.isEnabled ? "Enabled" : "Disabled"}</strong></div><div className="camera-id">ID {camera.id}</div>
      <div className="camera-card-actions">{!camera.id.startsWith("safevision-demo-") && <button className="button button-primary" onClick={() => setSelectedId(camera.id)} disabled={!camera.isEnabled}><Video size={14} />View detection</button>}
        {isAdmin && camera.isEnabled && <button className="button button-quiet" disabled={stoppingCameraId === camera.id} onClick={() => void onStop(camera)}>{stoppingCameraId === camera.id ? "Stopping…" : "Stop camera"}</button>}
      </div>
    </article>)}</div> : <EmptyState icon={<Video size={20} />} title={loading ? "Loading cameras" : "No cameras registered"} text={isAdmin ? "Add a camera to store its encrypted stream configuration." : "Ask an administrator to register a camera."} />}
  </section>;
}

function AnalyticsPage({ analytics, split, setSplit, loading }: { analytics: Analytics | null; split: "test" | "validation"; setSplit: (split: "test" | "validation") => void; loading: boolean }) {
  const evalData = analytics?.evaluation;
  return <div className="analytics-layout"><section className="panel analytics-panel"><div className="table-toolbar"><div><h2>Controlled evaluation</h2><p>Metrics require explicit ground-truth counts. Human-review outcomes are separate.</p></div><label className="select-field">Split<select value={split} onChange={(event) => setSplit(event.target.value as "test" | "validation")}><option value="test">Test</option><option value="validation">Validation</option></select><ChevronDown size={14} /></label></div><div className="evaluation-grid"><EvalMetric label="Precision" value={percent(evalData?.precision)} /><EvalMetric label="Recall" value={percent(evalData?.recall)} /><EvalMetric label="F1 score" value={percent(evalData?.f1)} /><EvalMetric label="Miss rate" value={percent(evalData?.missRate)} /></div><div className="annotation-basis"><div className="basis-icon"><CircleHelp size={17} /></div><div><strong>{evalData?.runCount ? `${evalData.runCount} evaluation records` : loading ? "Loading evaluation records" : "No evaluation records yet"}</strong><p>{evalData?.basis || "Metrics come from explicitly submitted TP, FP, and FN annotations. No values are inferred from incident reviews."}</p>{evalData?.unavailableReason && <small>{evalData.unavailableReason}</small>}</div></div><div className="confusion-row"><div><span>True positives</span><strong>{number(evalData?.truePositives, 0)}</strong></div><div><span>False positives</span><strong>{number(evalData?.falsePositives, 0)}</strong></div><div><span>False negatives</span><strong>{number(evalData?.falseNegatives, 0)}</strong></div></div></section><section className="panel analytics-panel"><div className="panel-header"><div><h2>Operations</h2><p>Past 24 hours · backend-reported</p></div><a className="button button-quiet export-button" href="/api/backend/analytics/export.csv"><Download size={15} /> Export CSV</a></div><div className="operation-list"><OperationMetric label="Camera availability" value={analytics ? `${analytics.cameras.online} / ${analytics.cameras.total}` : "—"} note="Recent worker heartbeat" /><OperationMetric label="Observed camera hours" value={number(analytics?.alerts.observedCameraHours, 2)} note="Frames processed in reported windows" /><OperationMetric label="Reviewed false alerts / camera hour" value={number(analytics?.alerts.falseAlertsPerCameraHour, 3)} note={analytics?.alerts.rateUnavailableReason || analytics?.alerts.rateBasis || "—"} /><OperationMetric label="Review acceptance rate" value={percent(analytics?.review.acceptanceRate)} note={`${number(analytics?.review.decided, 0)} confirmed or rejected decisions`} /><OperationMetric label="Receipt latency · median / p95" value={analytics?.latencyMs.count ? `${number(analytics.latencyMs.median)} / ${number(analytics.latencyMs.p95)} ms` : "—"} note={analytics?.latencyMs.basis || "Backend receipt latency"} /></div></section><div className="measurement-note"><ShieldCheck size={17} /><p>Measures are limited to submitted data and selected time range. MOT17 tracking annotations do not measure harassment detection quality.</p></div></div>;
}
function EvalMetric({ label, value }: { label: string; value: string }) { return <div className="eval-metric"><span>{label}</span><strong>{value}</strong><div className="metric-track"><span style={{ width: value === "—" ? "0%" : value }} /></div></div>; }
function OperationMetric({ label, value, note }: { label: string; value: string; note: string }) { return <div className="operation-metric"><div><span>{label}</span><small>{note}</small></div><strong>{value}</strong></div>; }
function EvaluationSummary({ analytics, goTo }: { analytics: Analytics | null; goTo: () => void }) { return <section className="panel evaluation-summary"><div className="panel-header"><div><h3>Controlled evaluation</h3><p>Only explicitly annotated results are shown.</p></div><span className="summary-icon"><Activity size={18} /></span></div><div className="summary-stats"><div><small>Precision</small><strong>{percent(analytics?.evaluation.precision)}</strong></div><div><small>Recall</small><strong>{percent(analytics?.evaluation.recall)}</strong></div><div><small>F1</small><strong>{percent(analytics?.evaluation.f1)}</strong></div></div><div className="summary-empty">{analytics?.evaluation.runCount ? `${analytics.evaluation.runCount} records in the ${analytics.evaluation.split} split.` : "No evaluation data submitted yet. Metrics remain unavailable until reviewed labels are recorded."}</div><button className="text-link" onClick={goTo}>View evaluation details <ArrowRight size={15} /></button></section>; }

function IncidentDrawer({ incident, decision, setDecision, notes, setNotes, saving, onClose, onSubmit }: { incident: IncidentDetail; decision: string; setDecision: (value: string) => void; notes: string; setNotes: (value: string) => void; saving: boolean; onClose: () => void; onSubmit: (event: FormEvent<HTMLFormElement>) => void }) {
  return <div className="overlay" role="presentation" onMouseDown={(event) => { if (event.target === event.currentTarget) onClose(); }}><aside className="drawer" role="dialog" aria-modal="true" aria-labelledby="incident-title"><div className="drawer-head"><div><div className="eyebrow">INCIDENT DETAIL</div><span className="tag tag-review">{titleCase(incident.status)}</span></div><button className="icon-button" onClick={onClose} aria-label="Close details"><X size={19} /></button></div><h2 id="incident-title">{titleCase(incident.eventType)}</h2><p className="drawer-lede">This is an observable motion indicator for human review, not a conclusion about intent or behavior.</p><div className="detail-grid"><DetailField label="Camera" value={incident.cameraId} /><DetailField label="Detected" value={dateLabel(incident.detectedAt)} /><DetailField label="Model version" value={incident.modelVersion} /><DetailField label="Review signal" value={`${number(incident.riskScore * 100, 0)} / 100`} /><DetailField label="API receipt" value={dateLabel(incident.receivedAt)} /><DetailField label="Receipt latency" value={`${number(incident.latencyMs)} ms`} /></div><section className="reason-box"><h3>Indicator reasons</h3>{incident.reasons.length ? <ul>{incident.reasons.map((reason, index) => <li key={index}>{reason}</li>)}</ul> : <p>No reason detail was provided.</p>}<small>Confidence-like values are uncalibrated heuristics.</small></section><section className="reason-box quality-box"><h3>Frame quality metadata</h3><div className="quality-tags">{Object.entries(incident.quality || {}).map(([key, value]) => <span key={key}><b>{titleCase(key)}:</b> {String(value)}</span>)}</div></section>{incident.reviews.length > 0 && <section className="review-history"><h3>Previous reviews</h3>{incident.reviews.map((review) => <div key={review.id}><span className="tag tag-muted">{titleCase(review.decision)}</span><time>{dateLabel(review.reviewedAt)}</time>{review.notes && <p>{review.notes}</p>}</div>)}</section>}<form className="review-form" onSubmit={onSubmit}><h3>Record a human decision</h3><label>Decision<select value={decision} onChange={(event) => setDecision(event.target.value)}><option value="confirmed">Confirm observable indicator</option><option value="rejected">Reject indicator</option><option value="uncertain">Mark uncertain</option></select></label><label>Review notes<textarea maxLength={2000} rows={3} value={notes} onChange={(event) => setNotes(event.target.value)} placeholder="Describe what was observable. Avoid identity or intent claims." /></label><div className="modal-actions"><button type="button" className="button button-quiet" onClick={onClose}>Cancel</button><button className="button button-primary" disabled={saving}>{saving ? "Saving…" : "Save review"}</button></div></form></aside></div>;
}
function DetailField({ label, value }: { label: string; value: string }) { return <div><span>{label}</span><strong>{value}</strong></div>; }
function Modal({ title, onClose, children }: { title: string; onClose: () => void; children: React.ReactNode }) { return <div className="overlay" onMouseDown={(event) => { if (event.target === event.currentTarget) onClose(); }}><section className="modal" role="dialog" aria-modal="true" aria-labelledby="modal-title"><div className="modal-heading"><h2 id="modal-title">{title}</h2><button className="icon-button" onClick={onClose} aria-label="Close"><X size={18} /></button></div>{children}</section></div>; }
function AccessNotice() { return <section className="panel access-notice"><ShieldCheck size={24} /><h2>Access is role limited</h2><p>Your account can view aggregate analytics. Camera configuration and incident details are available to security officers, supervisors, and administrators.</p></section>; }
