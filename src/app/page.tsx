"use client";

import {
  Activity, AlertTriangle, ArrowDownRight, ArrowRight, Bell, Camera, Check,
  ChevronDown, CircleHelp, Clock3, Download, Eye, LayoutDashboard, LogOut,
  RefreshCw, Search, ShieldCheck, Video, Wifi, WifiOff, X,
} from "lucide-react";
import { FormEvent, useCallback, useEffect, useMemo, useRef, useState } from "react";
import { ActiveResponses, FieldResponse, CampusStats, ReportQR, ReviewHistory, TrackingBaseline, type Operations, type ResponseData } from "@/components/campus";
import { LiveCameraPreview } from "@/components/live-camera-preview";
import { MobileCamera } from "@/components/mobile-camera";
import { DemoRecorder } from "@/components/demo-recorder";
import { ClipPreview } from "@/components/clip-preview";
import { IncidentClip } from "@/components/incident-clip";
import { LiveEvents } from "@/components/live-events";
import { displayText, errorMessage, label, qualityValue, VIDEO_UPLOAD_CAMERA_ID } from "@/lib/display-text";
import { LanguageContext, tx, useLanguage, type Language } from "@/lib/i18n";

type Role = "administrator" | "security_officer" | "supervisor" | "ai_engineer" | "facility_manager";
type User = { id: string; email: string; role: Role; isActive: boolean };
type Page<T> = { items: T[]; total: number; limit: number; offset: number };
type Incident = ResponseData & {
  id: string; cameraId: string; eventType: string; riskScore: number | null; modelVersionId: string | null;
  modelVersion: string | null; status: string; detectedAt: string; receivedAt: string; reasons: string[];
  quality: Record<string, unknown>; latencyMs: number | null; humanReviewRequired: boolean;
};
type Review = { id: string; incidentId: string; reviewerId: string; decision: string; reviewedAt: string; notes: string };
type IncidentDetail = Incident & { reviews: Review[] };
type CameraRecord = {
  id: string; name: string; locationLabel: string; status: string; isEnabled: boolean;
  lastHeartbeatAt: string | null; createdAt: string; updatedAt: string;
};
type Alert = {
  id: number; incidentId: string; cameraId: string; eventType: string; riskScore: number | null;
  incidentStatus: string; severity: string; createdAt: string; deliveredAt: string | null;
  acknowledgedAt: string | null; acknowledgedBy: string | null;
};
type Analytics = {
  operations: Operations;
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
  administrator: "Pengelola sistem", security_officer: "Petugas keamanan", supervisor: "Pengawas",
  ai_engineer: "Pengembang AI", facility_manager: "Pengelola fasilitas",
};

class ApiError extends Error {
  constructor(message: string, readonly status: number) { super(message); }
}

async function api<T>(path: string, init?: RequestInit, language: Language = "id"): Promise<T> {
  let response: Response;
  try {
    response = await fetch(path, { ...init, cache: "no-store", credentials: "same-origin", headers: { "Content-Type": "application/json", ...init?.headers } });
  } catch {
    throw new Error(language === "en" ? "Connection lost. Check your network and make sure SafeVision is running." : "Koneksi terputus. Periksa jaringan dan pastikan layanan SafeVision berjalan.");
  }
  if (!response.ok) {
    let message = errorMessage(undefined, response.status, language);
    try { const body = await response.json(); message = errorMessage(body.detail, response.status, language); } catch { /* Keep the localized status message. */ }
    throw new ApiError(message, response.status);
  }
  if (response.status === 204) return undefined as T;
  return response.json() as Promise<T>;
}

function dateLabel(value: string | null | undefined, language: Language = "id") {
  if (!value) return language === "en" ? "No report yet" : "Belum ada laporan";
  const date = new Date(value);
  return Number.isNaN(date.valueOf()) ? (language === "en" ? "Unknown time" : "Waktu tidak diketahui") : new Intl.DateTimeFormat(language === "en" ? "en-US" : "id-ID", { dateStyle: "medium", timeStyle: "short" }).format(date);
}
function percent(value: number | null | undefined, language: Language = "id") { return value == null ? "—" : `${number(value * 100, 1, language)}%`; }
function number(value: number | null | undefined, digits = 1, language: Language = "id") { return value == null ? "—" : value.toLocaleString(language === "en" ? "en-US" : "id-ID", { maximumFractionDigits: digits }); }

export default function Home() {
  const [locale, setLocale] = useState<Language>("id");
  const [localeReady, setLocaleReady] = useState(false);
  const [user, setUser] = useState<User | null>(null);
  const [sessionReady, setSessionReady] = useState(false);
  const [page, setPage] = useState<NavPage>("overview");
  const [incidents, setIncidents] = useState<Incident[]>([]);
  const [active, setActive] = useState<Incident[]>([]);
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
  const [feedUpdate, setFeedUpdate] = useState(0);
  const [showCameraForm, setShowCameraForm] = useState(false);
  const [savingCamera, setSavingCamera] = useState(false);
  const [stoppingCameraId, setStoppingCameraId] = useState<string | null>(null);
  const [cameraPreview, setCameraPreview] = useState<HTMLCanvasElement | null>(null);
  const [evaluationSplit, setEvaluationSplit] = useState<"test" | "validation">("test");
  const [cameraForm, setCameraForm] = useState({ name: "", locationLabel: "", streamUrl: "", isEnabled: true });
  const cursor = useRef<number | null>(null);
  const sessionVersion = useRef(0);
  const refreshRef = useRef<() => void>(() => undefined);
  const isOperational = !!user && operationalRoles.includes(user.role);
  const hostedVideoTracking = process.env.NODE_ENV === "production" && process.env.NEXT_PUBLIC_HOSTED_VIDEO_TRACKING === "true";
  const videoTrackingAvailable = isOperational && (process.env.NODE_ENV === "development" || hostedVideoTracking);

  const endSession = useCallback((message = "") => {
    sessionVersion.current += 1;
    cursor.current = null;
    setUser(null); setPage("overview"); setError(message); setNotice("");
    setLoading(false); setRefreshing(false); setCameraPreview(null);
    setActive([]); setIncidents([]); setPendingTotal(0); setCameras([]); setAlerts([]);
    setAnalytics(null); setSelected(null); setLiveState("offline");
  }, []);

  const sessionExpired = useCallback(() => endSession(errorMessage(undefined, 401, locale)), [endSession, locale]);

  const requestError = useCallback((reason: unknown, fallback: string) => {
    if (reason instanceof ApiError && reason.status === 401) sessionExpired();
    else setError(reason instanceof Error ? reason.message : fallback);
  }, [sessionExpired]);

  useEffect(() => {
    const saved = window.localStorage.getItem("safevision-language");
    if (saved === "id" || saved === "en") setLocale(saved);
    setLocaleReady(true);
  }, []);
  useEffect(() => {
    if (!localeReady) return;
    window.localStorage.setItem("safevision-language", locale);
    document.documentElement.lang = locale;
  }, [locale, localeReady]);

  useEffect(() => { window.scrollTo(0, 0); }, [page]);

  useEffect(() => {
    let active = true;
    api<User>("/api/session").then((current) => { if (active) setUser(current); }).catch(() => { if (active) setUser(null); }).finally(() => { if (active) setSessionReady(true); });
    return () => { active = false; };
  }, []);

  const loadData = useCallback(async (quiet = false) => {
    if (!user) return;
    const version = sessionVersion.current;
    function whileSignedIn<T>(update: (value: T) => void) {
      return (value: T) => { if (sessionVersion.current === version) update(value); };
    }
    if (!quiet) setLoading(true);
    setError("");
    try {
      const jobs: Promise<unknown>[] = [
        api<Analytics>(`/api/backend/analytics?evaluationSplit=${evaluationSplit}`, undefined, locale).then(whileSignedIn(setAnalytics)),
      ];
      if (operationalRoles.includes(user.role)) {
        jobs.push(api<Page<Incident>>("/api/backend/incidents?activeResponse=true&limit=100", undefined, locale).then(whileSignedIn((result: Page<Incident>) => setActive(result.items))));
        jobs.push(api<Page<Incident>>("/api/backend/incidents?status=pending_human_review&limit=100", undefined, locale).then(whileSignedIn((result: Page<Incident>) => { setIncidents(result.items); setPendingTotal(result.total); })));
        jobs.push(api<Page<CameraRecord>>("/api/backend/cameras?limit=100", undefined, locale).then(whileSignedIn((result: Page<CameraRecord>) => setCameras(result.items))));
        jobs.push(api<Page<Alert>>("/api/backend/alerts?acknowledged=false&limit=30", undefined, locale).then(whileSignedIn((result: Page<Alert>) => setAlerts(result.items))));
      } else {
        setActive([]); setIncidents([]); setPendingTotal(0); setCameras([]); setAlerts([]);
      }
      const results = await Promise.allSettled(jobs);
      if (sessionVersion.current !== version) return;
      if (results.some(result => result.status === "rejected" && result.reason instanceof ApiError && result.reason.status === 401)) {
        sessionExpired();
        return;
      }
      const rejected = results.find((result): result is PromiseRejectedResult => result.status === "rejected");
      if (rejected) throw rejected.reason;
    } catch (reason) {
      if (sessionVersion.current === version) requestError(reason, tx("Data SafeVision belum dapat dimuat.", locale));
    } finally {
      if (sessionVersion.current === version) { setLoading(false); setRefreshing(false); }
    }
  }, [user, evaluationSplit, locale, sessionExpired, requestError]);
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
          if (stopped) return;
          try {
            const message = JSON.parse(event.data);
            if (message.type === "ready") {
              if (cursor.current === null && Number.isInteger(message.cursor)) cursor.current = message.cursor;
              setLiveState("connected"); retryCount = 0;
            } else if (message.type === "alert" && typeof message.alert?.eventType === "string") {
              if (Number.isInteger(message.cursor)) cursor.current = message.cursor;
              setFeedUpdate(value => value + 1);
              const kind = label(message.alert.eventType, locale);
              setNotice(locale === "en" ? `New alert · ${kind}` : `Peringatan baru · ${kind}`);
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
      } catch (reason) {
        if (stopped) return;
        if (reason instanceof ApiError && reason.status === 401) { sessionExpired(); return; }
        setLiveState("reconnecting"); retryCount += 1;
        retryTimer = setTimeout(connect, Math.min(30_000, 1000 * 2 ** Math.min(retryCount, 5)));
      }
    };
    void connect();
    const interval = setInterval(() => refreshRef.current(), 30_000);
    return () => { stopped = true; clearInterval(interval); if (retryTimer) clearTimeout(retryTimer); socket?.close(); };
  }, [user, locale, sessionExpired]);

  const followingIncidentId = selected?.eventType === "repeated_following"
    && selected.status === "pending_human_review" ? selected.id : null;
  useEffect(() => {
    if (!followingIncidentId) return;
    let active = true;
    async function checkScore() {
      try {
        const updated = await api<IncidentDetail>(`/api/backend/incidents/${followingIncidentId}`, undefined, locale);
        if (active) setSelected(current => current?.id === updated.id &&
          (updated.riskScore ?? 0) > (current.riskScore ?? 0) ? updated : current);
      } catch { /* Continue displaying the last saved score. */ }
    }
    const timer = setInterval(() => void checkScore(), 3000);
    return () => { active = false; clearInterval(timer); };
  }, [followingIncidentId, locale]);

  const filteredIncidents = useMemo(() => incidents.filter((incident) => {
    const needle = search.trim().toLowerCase();
    return !needle || [incident.eventType, label(incident.eventType, locale), incident.cameraId, displayText(incident.location || incident.cameraId, locale), incident.location || "", incident.modelVersion || "", ...incident.reasons, ...incident.reasons.map((reason) => displayText(reason, locale))].some((item) => item.toLowerCase().includes(needle));
  }), [incidents, search, locale]);
  const onlineCameras = cameras.filter((camera) => camera.status === "online").length;
  const criticalAlerts = alerts.filter((alert) => alert.severity === "priority").length;

  async function signIn(event: FormEvent<HTMLFormElement>) {
    event.preventDefault(); setError(""); setLoading(true);
    const form = new FormData(event.currentTarget);
    try {
      const loggedIn = await api<User>("/api/session", { method: "POST", body: JSON.stringify({ email: form.get("email"), password: form.get("password") }) }, locale);
      setUser(loggedIn); setPage("overview");
    } catch (reason) { setError(reason instanceof Error ? reason.message : tx("Belum berhasil masuk. Silakan coba lagi.", locale)); }
    finally { setLoading(false); }
  }
  async function signOut() {
    try { await api<void>("/api/session", { method: "DELETE" }); } catch { /* Session cookie is cleared by the BFF even if the API is down. */ }
    endSession();
  }
  async function openIncident(id: string) {
    setError("");
    try { setDecision("uncertain"); setSelected(await api<IncidentDetail>(`/api/backend/incidents/${id}`, undefined, locale)); setReviewNotes(""); }
    catch (reason) { requestError(reason, tx("Rincian peringatan belum dapat dibuka.", locale)); }
  }
  async function submitReview(event: FormEvent<HTMLFormElement>) {
    event.preventDefault(); if (!selected) return;
    setSavingReview(true); setError("");
    try {
      await api(`/api/backend/incidents/${selected.id}/reviews`, { method: "POST", body: JSON.stringify({ decision, notes: reviewNotes }) }, locale);
      setFeedUpdate(value => value + 1);
      setNotice(tx("Hasil pemeriksaan tersimpan dalam riwayat.", locale)); setSelected(null); await loadData(true);
    } catch (reason) { requestError(reason, tx("Hasil pemeriksaan belum tersimpan. Coba lagi.", locale)); }
    finally { setSavingReview(false); }
  }
  async function acknowledge(alertId: number) {
    setError("");
    try { await api(`/api/backend/alerts/${alertId}/acknowledge`, { method: "POST" }, locale); setNotice(tx("Peringatan ditandai sudah dilihat. Pemeriksaan tetap perlu dilakukan.", locale)); await loadData(true); }
    catch (reason) { requestError(reason, tx("Peringatan belum berhasil ditandai sudah dilihat.", locale)); }
  }
  async function createCamera(event: FormEvent<HTMLFormElement>) {
    event.preventDefault(); setSavingCamera(true); setError("");
    try {
      await api<CameraRecord>("/api/backend/cameras", { method: "POST", body: JSON.stringify(cameraForm) }, locale);
      setCameraForm({ name: "", locationLabel: "", streamUrl: "", isEnabled: true }); setShowCameraForm(false); setNotice(tx("Pengaturan kamera tersimpan. Kamera baru aktif setelah program pemroses mengirim data.", locale)); await loadData(true);
    } catch (reason) { requestError(reason, tx("Pengaturan kamera belum tersimpan.", locale)); }
    finally { setSavingCamera(false); }
  }
  function refresh() { setRefreshing(true); void loadData(true); }
  async function stopCamera(camera: CameraRecord) {
    setStoppingCameraId(camera.id); setError("");
    try {
      await api(`/api/backend/cameras/${camera.id}`, { method: "PATCH", body: JSON.stringify({ isEnabled: false }) }, locale);
      setCameras((items) => items.map((item) => item.id === camera.id ? { ...item, isEnabled: false, status: "offline" } : item));
      setNotice(tx("Kamera dinonaktifkan. Program pemroses akan berhenti setelah menerima pengaturan ini.", locale));
      await loadData(true);
    } catch (reason) { requestError(reason, tx("Kamera belum berhasil dihentikan.", locale)); }
    finally { setStoppingCameraId(null); }
  }

  if (!sessionReady || !localeReady) return <main className="loading-screen"><div className="loader-mark"><ShieldCheck size={28} /></div><span>{tx("Memuat SafeVision…", locale)}</span></main>;
  if (!user) return <LanguageContext.Provider value={locale}><LoginView onSubmit={signIn} loading={loading} error={error} locale={locale} onLanguageChange={setLocale} /></LanguageContext.Provider>;

  const nav: { id: NavPage; label: string; icon: typeof LayoutDashboard }[] = [
    { id: "overview", label: tx("Ringkasan", locale), icon: LayoutDashboard },
    ...(isOperational ? [{ id: "incidents" as const, label: tx("Periksa peringatan", locale), icon: Eye }, { id: "cameras" as const, label: locale === "en" ? "Cameras" : "Kamera", icon: Video }] : []),
    { id: "analytics", label: tx("Statistik", locale), icon: Activity },
  ];

  return (
    <LanguageContext.Provider value={locale}><main className="app-shell">
      <aside className="sidebar">
        <a className="brand" href="#overview" onClick={(event) => { event.preventDefault(); setPage("overview"); }}><span className="brand-icon"><ShieldCheck size={20} /></span><span>{tx("safevision", locale)}<span className="brand-dot">{tx(".", locale)}</span><small>{tx("PEMANTAUAN", locale)}</small></span></a>
        <div className="workspace-label">{tx("MENU UTAMA", locale)}</div>
        <nav className="side-nav" aria-label={tx("Menu utama", locale)}>
          {nav.map((item) => <button key={item.id} aria-label={item.label} aria-current={page === item.id ? "page" : undefined}
            className={`nav-item ${page === item.id ? "nav-active" : ""}`} onClick={() => setPage(item.id)}>
            <item.icon size={18} strokeWidth={1.8} /><span className="nav-copy">
              <span className={item.id === "incidents" ? "nav-label-wide" : undefined}>{item.label}</span>
              {item.id === "incidents" && <span className="nav-label-compact">{locale === "en" ? "Alerts" : "Peringatan"}</span>}
              {item.id === "analytics" && <small>{tx("Hasil uji AI dan aktivitas kamera", locale)}</small>}
            </span>{item.id === "incidents" && pendingTotal > 0 && <span className="nav-count">{pendingTotal}</span>}
          </button>)}
        </nav>
        {isOperational && <div className="sidebar-status"><span className={`status-dot ${liveState === "connected" ? "dot-green" : "dot-amber"}`} /><span><strong>{tx("Koneksi peringatan", locale)}</strong><small>{liveState === "connected" ? tx("Terhubung, siap menerima", locale) : liveState === "offline" ? tx("Belum terhubung", locale) : tx("Menghubungkan ulang", locale)}</small></span><ChevronDown size={14} /></div>}
        <div className="sidebar-footer"><div className="footer-shield"><ShieldCheck size={18} /></div><div><strong>{tx("Keputusan oleh petugas", locale)}</strong><span>{tx("AI memberi peringatan.", locale)}<br />{tx("Petugas memeriksa situasi.", locale)}</span></div></div>
      </aside>

      <section className="main-column">
        <header className="topbar">
          <div className="breadcrumbs"><span>{tx("SafeVision", locale)}</span><span className="breadcrumb-sep">{tx("/", locale)}</span><strong>{nav.find((item) => item.id === page)?.label || tx("Ringkasan", locale)}</strong></div>
          <div className="topbar-actions">
            <LanguageToggle locale={locale} onChange={setLocale} />
            <button className="icon-button refresh-button" aria-label={tx("Muat ulang data", locale)} onClick={refresh} disabled={refreshing || loading}><RefreshCw className={refreshing ? "spin" : ""} size={17} /></button>
            <div className="user-menu"><span className="avatar">{user.email.slice(0, 1).toUpperCase()}</span><span className="user-copy"><strong>{user.email}</strong><small>{tx(roleNames[user.role], locale)}</small></span><button className="icon-button logout-button" aria-label={tx("Keluar", locale)} onClick={signOut}><LogOut size={16} /></button></div>
          </div>
        </header>

        <div className="content">
          <div className="page-heading"><div><div className="eyebrow">{page === "overview" ? tx("PUSAT PEMANTAUAN", locale) : tx("PEMANTAUAN SAFEVISION", locale)}</div><h1>{page === "overview" ? tx("Selamat datang", locale) : page === "incidents" ? tx("Periksa peringatan", locale) : page === "cameras" ? tx("Status kamera", locale) : tx("Statistik", locale)}<span className="heading-period">{page === "overview" ? "." : ""}</span></h1><p>{page === "overview" ? tx("Lihat kamera yang aktif dan peringatan yang perlu diperiksa petugas.", locale) : page === "incidents" ? tx("Baca alasan peringatan, periksa situasinya, lalu simpan keputusan Anda.", locale) : page === "cameras" ? tx("Lihat gambar dari kamera. Kamera yang terdaftar belum tentu sedang mengirim gambar.", locale) : tx("Lihat aktivitas kamera dan hasil pengujian AI beserta penjelasannya.", locale)}</p></div>{page === "analytics" && <div className="heading-meta"><span className="today-chip"><Clock3 size={14} />{tx("24 jam terakhir", locale)}</span></div>}</div>
          {error && <div className="error-banner" role="alert"><AlertTriangle size={17} /><span>{error}</span><button aria-label={tx("Tutup pesan kesalahan", locale)} onClick={() => setError("")}><X size={15} /></button></div>}
          {notice && <div className="notice-banner" role="status"><Check size={16} /><span>{notice}</span><button aria-label={tx("Tutup pemberitahuan", locale)} onClick={() => setNotice("")}><X size={15} /></button></div>}
          {cameras.some((camera) => camera.id.startsWith("safevision-demo-")) && <div className="notice-banner" role="note"><CircleHelp size={16} /><span>{tx("Ada data simulasi untuk latihan. Angka di halaman ini juga mencakup contoh buatan tersebut.", locale)}</span></div>}

          {page === "cameras" && isOperational && <MobileCamera onSessionExpired={sessionExpired}
            onAlertSaved={() => refreshRef.current()} onPreviewChange={setCameraPreview} />}
          {isOperational && <DemoRecorder cameraPage={page === "cameras"} preview={cameraPreview} />}
          {videoTrackingAvailable && <div hidden={page !== "cameras"}>
            <ClipPreview hosted={hostedVideoTracking} onSessionExpired={sessionExpired} onAlertSaved={() => {
              refreshRef.current();
            }} />
          </div>}
          {page === "overview" && <Overview user={user} isOperational={isOperational} incidents={incidents} pendingTotal={pendingTotal} cameras={cameras} alerts={alerts} analytics={analytics} liveState={liveState} loading={loading} openIncident={openIncident} acknowledge={acknowledge} goTo={setPage} />}
          {isOperational && (page === "incidents" || page === "overview") && <ActiveResponses items={active} open={openIncident} />}
          {page === "incidents" && isOperational && <IncidentQueue incidents={filteredIncidents} total={pendingTotal} search={search} setSearch={setSearch} loading={loading} openIncident={openIncident} />}
          {page === "incidents" && isOperational && <ReviewHistory open={openIncident} updated={analytics?.end} />}
          {page === "cameras" && isOperational && <CameraPage cameras={cameras} loading={loading} isAdmin={user.role === "administrator"} onAdd={() => setShowCameraForm(true)} onStop={stopCamera} stoppingCameraId={stoppingCameraId} feedUpdate={feedUpdate} openIncident={openIncident} />}
          {page === "analytics" && analytics?.operations && <CampusStats ops={analytics.operations} total={analytics.incidents.total} pending={analytics.incidents.pending} />}
          {page === "analytics" && <TrackingBaseline />}
          {page === "analytics" && <AnalyticsPage analytics={analytics} split={evaluationSplit} setSplit={setEvaluationSplit} loading={loading} />}
          {page === "incidents" && !isOperational && <AccessNotice />}
          {page === "cameras" && !isOperational && <AccessNotice />}
          <footer className="page-footer"><span><ShieldCheck size={14} /> {tx("Setiap peringatan perlu diperiksa petugas", locale)}</span><span>{tx("SafeVision versi uji coba · Peringatan belum membuktikan pelecehan", locale)}</span></footer>
        </div>
      </section>

      {selected && <IncidentDrawer key={selected.id} refresh={() => void loadData(true)} incident={selected} decision={decision} setDecision={setDecision} notes={reviewNotes} setNotes={setReviewNotes} saving={savingReview} onClose={() => setSelected(null)} onSubmit={submitReview} />}
      {showCameraForm && <Modal title={tx("Tambah kamera", locale)} onClose={() => setShowCameraForm(false)}><form className="form-stack" onSubmit={createCamera}><label>{tx("Nama kamera", locale)}<input required maxLength={120} value={cameraForm.name} onChange={(event) => setCameraForm({ ...cameraForm, name: event.target.value })} placeholder={tx("Pintu masuk utama", locale)} /></label><label>{tx("Lokasi", locale)}<input required maxLength={120} value={cameraForm.locationLabel} onChange={(event) => setCameraForm({ ...cameraForm, locationLabel: event.target.value })} placeholder={tx("Lantai dasar", locale)} /></label><label>{tx("Alamat video kamera", locale)}<input required maxLength={2048} value={cameraForm.streamUrl} onChange={(event) => setCameraForm({ ...cameraForm, streamUrl: event.target.value })} placeholder={locale === "en" ? "rtsp://… or webcam:0" : "rtsp://… atau webcam:0"} autoComplete="off" /></label><p className="form-hint">{tx("Alamat kamera disimpan secara terlindungi. Setelah menyimpan, pengelola perlu menjalankan program pemroses kamera.", locale)}</p><div className="modal-actions"><button type="button" className="button button-quiet" onClick={() => setShowCameraForm(false)}>{tx("Batal", locale)}</button><button className="button button-primary" disabled={savingCamera}>{savingCamera ? tx("Menyimpan…", locale) : tx("Simpan kamera", locale)}</button></div></form></Modal>}
    </main></LanguageContext.Provider>
  );
}

function LanguageToggle({ locale, onChange }: { locale: Language; onChange: (language: Language) => void }) {
  return <div className="language-toggle" role="group" aria-label="Language / Bahasa">
    <button type="button" aria-pressed={locale === "id"} onClick={() => onChange("id")}>{tx("ID", locale)}</button>
    <button type="button" aria-pressed={locale === "en"} onClick={() => onChange("en")}>{tx("EN", locale)}</button>
  </div>;
}

function LoginView({ onSubmit, loading, error, locale, onLanguageChange }: { onSubmit: (event: FormEvent<HTMLFormElement>) => void; loading: boolean; error: string; locale: Language; onLanguageChange: (language: Language) => void }) {
  return <main className="login-screen"><div className="login-art"><div className="login-art-grid" /><div className="login-brand"><span className="brand-icon"><ShieldCheck size={21} /></span><span>{tx("safevision", locale)}<span className="brand-dot">{tx(".", locale)}</span></span></div><div className="login-message"><div className="eyebrow eyebrow-light">{tx("PEMANTAUAN DENGAN BANTUAN AI", locale)}</div><h1>{tx("Bantu petugas mengenali situasi yang perlu diperiksa.", locale)}</h1><p>{tx("SafeVision dirancang untuk membantu memantau kemungkinan pelecehan di ruang publik. AI menandai pola gerakan, lalu petugas memeriksa situasinya.", locale)}</p><div className="login-art-caption"><span className="art-line" /><span>{tx("PANTAU · PERIKSA · TINDAK LANJUTI", locale)}</span></div></div><div className="login-art-orbit orbit-one" /><div className="login-art-orbit orbit-two" /></div><div className="login-panel"><div className="login-panel-inner"><div className="login-toolbar"><div className="mobile-brand"><span className="brand-icon"><ShieldCheck size={20} /></span> {tx("safevision", locale)}<span className="brand-dot">{tx(".", locale)}</span></div><LanguageToggle locale={locale} onChange={onLanguageChange} /></div><div className="eyebrow">{tx("SELAMAT DATANG", locale)}</div><h2>{tx("Masuk ke SafeVision", locale)}</h2><p className="login-subtitle">{tx("Gunakan akun yang diberikan pengelola untuk masuk.", locale)}</p>{error && <div className="error-banner login-error" role="alert"><AlertTriangle size={16} /><span>{error}</span></div>}<form className="form-stack login-form" onSubmit={onSubmit}><label>{tx("Alamat email", locale)}<input name="email" type="email" required autoComplete="username" placeholder="nama@kampus.ac.id" /></label><label>{tx("Kata sandi", locale)}<input name="password" type="password" required autoComplete="current-password" /></label><button className="button button-primary login-submit" disabled={loading}>{loading ? tx("Sedang masuk…", locale) : <>{tx("Masuk", locale)} <ArrowRight size={16} /></>}</button></form><div className="login-note"><ShieldCheck size={16} /><span>{tx("Keluar dari akun setelah selesai, terutama di komputer bersama.", locale)}</span></div><p className="login-help">{tx("Belum punya akun atau lupa kata sandi? Hubungi pengelola SafeVision.", locale)}</p></div><div className="login-copyright">{tx("SafeVision AI · Halaman petugas", locale)}</div></div></main>;
}

function Overview({ user, isOperational, incidents, pendingTotal, cameras, alerts, analytics, liveState, loading, openIncident, acknowledge, goTo }: {
  user: User; isOperational: boolean; incidents: Incident[]; pendingTotal: number; cameras: CameraRecord[]; alerts: Alert[]; analytics: Analytics | null;
  liveState: LiveState; loading: boolean; openIncident: (id: string) => void; acknowledge: (id: number) => void; goTo: (page: NavPage) => void;
}) {
  const locale = useLanguage();
  return <>
    <section className="metric-grid">
      {isOperational ? <>
        <MetricCard icon={<Video size={18} />} label={tx("Kamera aktif", locale)} value={loading && !cameras.length ? tx("—", locale) : `${cameras.filter((camera) => camera.status === "online").length} / ${cameras.length}`} note={tx("Kamera yang baru mengirim laporan pemrosesan", locale)} tone="teal" />
        <MetricCard icon={<Eye size={18} />} label={tx("Menunggu pemeriksaan", locale)} value={loading && !incidents.length ? tx("—", locale) : pendingTotal.toString()} note={tx("Peringatan yang belum mendapat keputusan petugas", locale)} tone="amber" />
        <MetricCard icon={<Bell size={18} />} label={tx("Peringatan prioritas", locale)} value={loading && !alerts.length ? tx("—", locale) : alerts.filter((alert) => alert.severity === "priority").length.toString()} note={tx("Belum ditandai sudah dilihat", locale)} tone="rose" />
        <MetricCard icon={<Activity size={18} />} label={tx("Jam pemrosesan kamera", locale)} value={number(analytics?.alerts.observedCameraHours, 2, locale)} note={tx("Jumlah jam dari laporan gambar yang diproses", locale)} tone="blue" />
      </> : <>
        <MetricCard icon={<Activity size={18} />} label={tx("Jumlah pengujian", locale)} value={number(analytics?.evaluation.runCount, 0, locale)} note={locale === "en" ? `${label(analytics?.evaluation.split ?? "test", locale)} data with labels` : `Data ${label(analytics?.evaluation.split ?? "test", locale)} yang sudah diberi label`} tone="teal" />
        <MetricCard icon={<Eye size={18} />} label={tx("Ketepatan deteksi", locale)} value={percent(analytics?.evaluation.precision, locale)} note={tx("Memerlukan data uji yang sudah diberi label", locale)} tone="blue" />
        <MetricCard icon={<ArrowDownRight size={18} />} label={tx("Tingkat terlewat", locale)} value={percent(analytics?.evaluation.missRate, locale)} note={tx("Kejadian pada data uji yang tidak ditemukan AI", locale)} tone="amber" />
        <MetricCard icon={<Clock3 size={18} />} label={tx("Waktu pengiriman data", locale)} value={analytics?.latencyMs.median == null ? tx("—", locale) : `${number(analytics.latencyMs.median, undefined, locale)} ms`} note={displayText(analytics?.latencyMs.basis || tx("Dari waktu deteksi sampai diterima server", locale), locale)} tone="rose" />
      </>}
    </section>
    <div className="section-title-row"><div><h2>{isOperational ? tx("Perlu perhatian Anda", locale) : tx("Ringkasan pengujian", locale)}</h2><p>{isOperational ? tx("Peringatan terbaru yang menunggu pemeriksaan.", locale) : tx("Hasil muncul setelah data uji yang sudah diberi label dimasukkan.", locale)}</p></div><div className="live-indicator"><span className={`status-dot ${liveState === "connected" ? "dot-green" : "dot-amber"}`} />{liveState === "connected" ? tx("Terhubung", locale) : liveState === "offline" ? tx("Belum terhubung", locale) : tx("Menghubungkan", locale)}</div></div>
    {isOperational ? <div className="overview-columns">
      <section className="panel incident-panel"><div className="panel-header"><div><h3>{tx("Periksa peringatan", locale)}</h3><p>{tx("Keputusan petugas disimpan dalam riwayat pemeriksaan.", locale)}</p></div><button className="text-link" onClick={() => goTo("incidents")}>{tx("Lihat daftar", locale)} <ArrowRight size={15} /></button></div>{incidents.length ? <div className="compact-list">{incidents.slice(0, 5).map((incident) => <button className="compact-row" key={incident.id} onClick={() => openIncident(incident.id)}><span className={`event-icon ${incident.status === "pending_human_review" ? "event-amber" : "event-gray"}`}><Eye size={16} /></span><span className="row-main"><strong>{label(incident.eventType, locale)}</strong><small>{displayText(incident.location || incident.cameraId, locale)} {tx("·", locale)} {dateLabel(incident.detectedAt, locale)}</small></span><span className="tag tag-review">{tx("Periksa", locale)}</span><ArrowRight className="row-arrow" size={15} /></button>)}</div> : <EmptyState icon={<ShieldCheck size={20} />} title={loading ? tx("Memuat daftar pemeriksaan", locale) : tx("Belum ada peringatan untuk diperiksa", locale)} text={loading ? tx("Menghubungkan ke server…", locale) : tx("Peringatan muncul di sini saat program kamera menemukan pola yang perlu diperiksa.", locale)} />}</section>
      <section className="panel alerts-panel">
        <div className="panel-header">
          <div><h3>{tx("Peringatan terbaru", locale)}</h3><p>{liveState === "connected" ? tx("Peringatan baru akan muncul otomatis.", locale) : tx("Menampilkan peringatan dari pembaruan terakhir.", locale)}</p></div>
          <span className="panel-count">{alerts.length}</span>
        </div>
        {alerts.length ? <div className="alert-list">{alerts.slice(0, 5).map(alert => {
          const event = label(alert.eventType, locale);
          const pending = alert.incidentStatus === "pending_human_review";
          const action = pending ? tx("Periksa", locale) : tx("Lihat hasil pemeriksaan", locale);
          const tone = !pending || alert.severity === "uncertain" ? "tag-muted" : alert.severity === "priority" ? "tag-priority" : "tag-review";
          return <div className="alert-row" key={alert.id}>
            <span className={`severity-mark severity-${alert.severity}`} />
            <div className="alert-copy">
              <strong>{event}</strong>
              <small>{displayText(cameras.find(cam => cam.id === alert.cameraId)?.locationLabel || alert.cameraId, locale)} · {dateLabel(alert.createdAt, locale)}</small>
            </div>
            <span className={`tag ${tone}`}>{label(pending ? alert.severity : alert.incidentStatus, locale)}</span>
            <div className="latest-alert-actions">
              <button type="button" className="text-link" aria-label={`${action} · ${event} #${alert.id}`} onClick={() => openIncident(alert.incidentId)}>{action}</button>
              <button type="button" className="ack-button" title={tx("Tandai sudah dilihat", locale)} aria-label={locale === "en" ? `Mark alert ${alert.id} as seen` : `Tandai peringatan ${alert.id} sudah dilihat`} onClick={() => acknowledge(alert.id)}><Check size={15} /></button>
            </div>
          </div>;
        })}</div> : <EmptyState icon={<Bell size={20} />} title={tx("Tidak ada peringatan yang belum dilihat", locale)} text={tx("Peringatan tampil di sini setelah hasil deteksi diterima.", locale)} />}
      </section>
      <section className="panel camera-summary"><div className="panel-header"><div><h3>{tx("Kondisi kamera", locale)}</h3><p>{tx("Status berdasarkan laporan pemrosesan terbaru.", locale)}</p></div><button className="text-link" onClick={() => goTo("cameras")}>{tx("Lihat kamera", locale)} <ArrowRight size={15} /></button></div>{cameras.length ? <div className="camera-mini-list">{cameras.slice(0, 4).map((camera) => <div className="camera-mini" key={camera.id}><span className={`camera-mini-icon ${camera.status === "online" ? "camera-ok" : ""}`}><Camera size={16} /></span><span className="row-main"><strong>{displayText(camera.name, locale)}</strong><small>{displayText(camera.locationLabel, locale)}</small></span><span className={`camera-state ${camera.status === "online" ? "state-online" : "state-offline"}`}><span className="status-dot" />{label(camera.status, locale)}</span></div>)}</div> : <EmptyState icon={<Video size={20} />} title={tx("Belum ada kamera terdaftar", locale)} text={user.role === "administrator" ? tx("Buka menu Kamera untuk menambahkan kamera.", locale) : tx("Minta pengelola menambahkan kamera.", locale)} />}</section>
      <section className="panel model-note"><div className="note-icon"><CircleHelp size={18} /></div><div><h3>{tx("Apa arti peringatan AI?", locale)}</h3><p>{tx("SafeVision mencari pola gerakan yang perlu diperhatikan. Gerakan biasa juga bisa memicu peringatan. Petugas perlu melihat situasi dan konteksnya sebelum mengambil keputusan. Skor AI bukan persentase kemungkinan pelecehan.", locale)}</p><button className="text-link" onClick={() => goTo("analytics")}>{tx("Lihat penjelasan hasil", locale)} <ArrowRight size={15} /></button></div></section>
    </div> : <div className="overview-columns analytics-overview"><EvaluationSummary analytics={analytics} goTo={() => goTo("analytics")} /><section className="panel model-note"><div className="note-icon"><CircleHelp size={18} /></div><div><h3>{tx("Kemampuan AI masih diuji", locale)}</h3><p>{tx("Hasil akan terisi setelah data pengujian dimasukkan. Dataset MOT17 menguji pelacakan orang; hasilnya belum mengukur kemampuan mendeteksi pelecehan.", locale)}</p><button className="text-link" onClick={() => goTo("analytics")}>{tx("Buka statistik", locale)} <ArrowRight size={15} /></button></div></section></div>}
  </>;
}

function MetricCard({ icon, label, value, note, tone }: { icon: React.ReactNode; label: string; value: string; note: string; tone: string }) {
  const locale = useLanguage();
  return <article className="metric-card"><div className={`metric-icon metric-${tone}`}>{icon}</div><div className="metric-label">{tx(label, locale)}</div><div className="metric-value">{value}</div><div className="metric-note">{tx(note, locale)}</div></article>;
}
function EmptyState({ icon, title, text }: { icon: React.ReactNode; title: string; text: string }) {
  const locale = useLanguage(); return <div className="empty-state"><span className="empty-icon">{icon}</span><strong>{tx(title, locale)}</strong><span>{tx(text, locale)}</span></div>; }

function IncidentQueue({ incidents, total, search, setSearch, loading, openIncident }: { incidents: Incident[]; total: number; search: string; setSearch: (value: string) => void; loading: boolean; openIncident: (id: string) => void }) {
  const locale = useLanguage();
  const columns = [locale === "en" ? "Location" : "Lokasi", tx("Waktu terdeteksi", locale),
    tx("Versi AI", locale), tx("Skor", locale), tx("Status", locale)];
  return <section className="panel table-panel">
    <div className="table-toolbar">
      <div><h2>{tx("Peringatan yang perlu diperiksa", locale)}</h2><p>{number(total, 0, locale)} {tx("menunggu pemeriksaan petugas · keputusan oleh manusia", locale)}</p></div>
      <label className="search-field"><Search size={16} /><input value={search} onChange={(event) => setSearch(event.target.value)} placeholder={tx("Cari jenis, kamera, atau alasan", locale)} aria-label={tx("Cari peringatan", locale)} />{search && <button aria-label={tx("Hapus pencarian", locale)} onClick={() => setSearch("")}><X size={14} /></button>}</label>
    </div>
    {incidents.length ? <div className="table-scroll incident-table"><table role="table">
      <thead role="rowgroup"><tr role="row"><th scope="col">{tx("Jenis peringatan", locale)}</th>
        {columns.map((column, index) => <th key={column} scope="col">{column}{index === 3 && <span className="th-help" title={tx("Nilai dari aturan AI untuk mengarahkan pemeriksaan. Bukan persentase kemungkinan pelecehan.", locale)}><CircleHelp size={13} /></span>}</th>)}<th scope="col" />
      </tr></thead>
      <tbody role="rowgroup">{incidents.map((incident) => <tr role="row" key={incident.id} onClick={() => openIncident(incident.id)}>
        <td role="cell" className="incident-title-cell"><strong>{label(incident.eventType, locale)}</strong><small>{displayText(incident.reasons[0] || tx("Pola gerakan yang perlu diperiksa", locale), locale)}</small></td>
        <td role="cell" data-label={columns[0]} className="mono-cell">{displayText(incident.location || incident.cameraId, locale)}</td>
        <td role="cell" data-label={columns[1]}>{dateLabel(incident.detectedAt, locale)}</td>
        <td role="cell" data-label={columns[2]}>{incident.modelVersion ?? "—"}</td>
        <td role="cell" data-label={columns[3]}>{incident.riskScore === null ? "—" : <span className="score-cell">{number(incident.riskScore * 100, 0, locale)}<small>{tx("/100", locale)}</small></span>}</td>
        <td role="cell" data-label={columns[4]}><span className="tag tag-review">{tx("Menunggu pemeriksaan", locale)}</span></td>
        <td role="cell" className="incident-open-cell"><button className="row-open" aria-label={tx("Buka rincian peringatan", locale)}><span>{locale === "en" ? "Details" : "Rincian"}</span><ArrowRight size={16} /></button></td>
      </tr>)}</tbody>
    </table></div> : <EmptyState icon={<ShieldCheck size={20} />} title={loading ? tx("Memuat peringatan", locale) : search ? tx("Peringatan tidak ditemukan", locale) : tx("Daftar pemeriksaan kosong", locale)} text={loading ? tx("Mengambil daftar pemeriksaan terbaru…", locale) : search ? tx("Coba kata pencarian lain.", locale) : tx("Belum ada peringatan yang menunggu pemeriksaan.", locale)} />}
  </section>;
}

function CameraPage({ cameras, loading, isAdmin, onAdd, onStop, stoppingCameraId, feedUpdate, openIncident }: {
  cameras: CameraRecord[]; loading: boolean; isAdmin: boolean; onAdd: () => void;
  onStop: (camera: CameraRecord) => Promise<void>; stoppingCameraId: string | null;
  feedUpdate: number; openIncident: (id: string) => void;
}) {
  const locale = useLanguage();
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const selected = cameras.find((camera) => camera.id === selectedId)
    ?? cameras.find((camera) => !camera.id.startsWith("safevision-demo-") && camera.isEnabled);
  return <section className="panel table-panel">
    <div className="table-toolbar"><div><h2>{tx("Kamera dan hasil deteksi", locale)}</h2><p>{tx("Pilih kamera untuk melihat gambar. Status aktif berarti program kamera baru mengirim laporan pemrosesan.", locale)}</p></div>{isAdmin && <button className="button button-primary" onClick={onAdd}><Camera size={16} /> {tx("Tambah kamera", locale)}</button>}</div>
    {selected && <div className="camera-monitor">
      <LiveCameraPreview camera={selected} />
      <LiveEvents key={selected.id} cameraId={selected.id} update={feedUpdate} open={openIncident} />
    </div>}
    {cameras.length ? <div className="camera-grid">{cameras.map((camera) => <article className="camera-card" key={camera.id}>
      <div className="camera-card-top"><div className={`camera-card-icon ${camera.status === "online" ? "camera-ok" : ""}`}><Video size={18} /></div><span className={`camera-state ${camera.status === "online" ? "state-online" : "state-offline"}`}><span className="status-dot" />{label(camera.status, locale)}</span></div>
      <h3>{displayText(camera.name, locale)}</h3><p className="camera-location">{displayText(camera.locationLabel, locale)}</p><div className="camera-card-rule" />
      <div className="camera-detail"><span>{tx("Laporan terakhir", locale)}</span><strong>{dateLabel(camera.lastHeartbeatAt, locale)}</strong></div><div className="camera-detail"><span>{tx("Pengaturan", locale)}</span><strong>{camera.isEnabled ? tx("Diaktifkan", locale) : tx("Dinonaktifkan", locale)}</strong></div><div className="camera-id">{tx("ID", locale)} {camera.id}</div>
      <div className="camera-card-actions">{!camera.id.startsWith("safevision-demo-") && <button className="button button-primary" onClick={() => setSelectedId(camera.id)} disabled={!camera.isEnabled}><Video size={14} />{tx("Lihat deteksi", locale)}</button>}
        {isAdmin && camera.isEnabled && <button className="button button-quiet" disabled={stoppingCameraId === camera.id} onClick={() => void onStop(camera)}>{stoppingCameraId === camera.id ? tx("Menghentikan…", locale) : tx("Hentikan kamera", locale)}</button>}
      </div>
      {camera.isEnabled && !camera.id.startsWith("safevision-demo-") && <ReportQR key={camera.locationLabel} cameraId={camera.id} />}
    </article>)}</div> : <EmptyState icon={<Video size={20} />} title={loading ? tx("Memuat kamera", locale) : tx("Belum ada kamera terdaftar", locale)} text={isAdmin ? tx("Tambahkan kamera untuk menyimpan pengaturan koneksinya.", locale) : tx("Minta pengelola menambahkan kamera.", locale)} />}
  </section>;
}

function AnalyticsPage({ analytics, split, setSplit, loading }: { analytics: Analytics | null; split: "test" | "validation"; setSplit: (split: "test" | "validation") => void; loading: boolean }) {
  const locale = useLanguage();
  const evalData = analytics?.evaluation;
  return <div className="analytics-layout"><section className="panel analytics-panel"><div className="table-toolbar"><div><h2>{(locale === "en" ? "Alert evaluation" : "Pengujian peringatan")}</h2><p>{tx("AI dibandingkan dengan data uji yang sudah diberi label. Hasil pemeriksaan petugas dihitung terpisah.", locale)}</p></div><label className="select-field">{tx("Kelompok data", locale)}<select value={split} onChange={(event) => setSplit(event.target.value as "test" | "validation")}><option value="test">{tx("Pengujian", locale)}</option><option value="validation">{tx("Validasi", locale)}</option></select><ChevronDown size={14} /></label></div><div className="evaluation-grid"><EvalMetric label={tx("Ketepatan deteksi", locale)} value={percent(evalData?.precision, locale)} /><EvalMetric label={tx("Cakupan deteksi", locale)} value={percent(evalData?.recall, locale)} /><EvalMetric label={tx("Nilai gabungan (F1)", locale)} value={percent(evalData?.f1, locale)} /><EvalMetric label={tx("Tingkat terlewat", locale)} value={percent(evalData?.missRate, locale)} /></div><div className="annotation-basis"><div className="basis-icon"><CircleHelp size={17} /></div><div><strong>{evalData?.runCount ? `${number(evalData.runCount, 0, locale)} ${locale === "en" ? "evaluation runs" : "hasil pengujian"}` : loading ? tx("Memuat hasil pengujian", locale) : tx("Belum ada hasil pengujian", locale)}</strong><p>{displayText(evalData?.basis || tx("Nilai dihitung dari deteksi benar, deteksi salah, dan kejadian yang terlewat pada data uji.", locale), locale)}</p>{evalData?.unavailableReason && <small>{displayText(evalData.unavailableReason, locale)}</small>}</div></div><div className="confusion-row"><div><span>{tx("Deteksi benar", locale)}</span><strong>{number(evalData?.truePositives, 0, locale)}</strong></div><div><span>{tx("Deteksi salah", locale)}</span><strong>{number(evalData?.falsePositives, 0, locale)}</strong></div><div><span>{tx("Kejadian terlewat", locale)}</span><strong>{number(evalData?.falseNegatives, 0, locale)}</strong></div></div></section><section className="panel analytics-panel"><div className="panel-header"><div><h2>{tx("Aktivitas kamera", locale)}</h2><p>{tx("24 jam terakhir · berdasarkan laporan server", locale)}</p></div><a className="button button-quiet export-button" href="/api/backend/analytics/export.csv"><Download size={15} /> {tx("Unduh data CSV", locale)}</a></div><div className="operation-list"><OperationMetric label={tx("Kamera aktif / terdaftar", locale)} value={analytics ? `${analytics.cameras.online} / ${analytics.cameras.total}` : tx("—", locale)} note={tx("Berdasarkan laporan pemrosesan terbaru", locale)} /><OperationMetric label={tx("Jam pemrosesan kamera", locale)} value={number(analytics?.alerts.observedCameraHours, 2, locale)} note={tx("Jumlah waktu pemrosesan yang dilaporkan kamera", locale)} /><OperationMetric label={tx("Peringatan ditolak per jam kamera", locale)} value={number(analytics?.alerts.falseAlertsPerCameraHour, 3, locale)} note={displayText(analytics?.alerts.rateUnavailableReason || analytics?.alerts.rateBasis || tx("—", locale), locale)} /><OperationMetric label={(locale === "en" ? "Confirmed by staff" : "Dikonfirmasi petugas")} value={percent(analytics?.review.acceptanceRate, locale)} note={`${number(analytics?.review.decided, 0, locale)} keputusan menerima atau menolak pola gerakan. Bukan ukuran akurasi AI.`} /><OperationMetric label={tx("Waktu pengiriman · median / p95", locale)} value={analytics?.latencyMs.count ? `${number(analytics.latencyMs.median, undefined, locale)} / ${number(analytics.latencyMs.p95, undefined, locale)} ms` : tx("—", locale)} note={displayText(analytics?.latencyMs.basis || tx("Waktu dari deteksi sampai diterima server", locale), locale) + " Median adalah nilai tengah; p95 berarti 95% data diterima dalam waktu tersebut atau lebih cepat."} /></div></section><div className="measurement-note"><ShieldCheck size={17} /><p>{tx("Hasil hanya berlaku untuk data dan rentang waktu yang dipilih. Pengujian pelacakan orang dengan MOT17 belum mengukur ketepatan deteksi pelecehan.", locale)}</p></div></div>;
}
function EvalMetric({ label, value }: { label: string; value: string }) {
  const locale = useLanguage();
  const explanations: Record<string, string> = {
    "Ketepatan deteksi": "Dari semua hasil deteksi AI, berapa yang benar menurut data uji.",
    "Cakupan deteksi": "Dari semua kejadian pada data uji, berapa yang berhasil ditemukan AI.",
    "Nilai gabungan (F1)": "Nilai yang menggabungkan ketepatan dan cakupan deteksi.",
    "Tingkat terlewat": "Bagian kejadian pada data uji yang tidak berhasil ditemukan AI.",
  };
  const explanationsEn: Record<string, string> = { Precision: "Of all AI detections, how many were correct according to the evaluation data.", Recall: "Of all events in the evaluation data, how many the AI found.", "Combined score (F1)": "A combined measure of precision and recall.", "Miss rate": "The share of events in the evaluation data that the AI did not find." };
  return <div className="eval-metric"><span>{tx(label, locale)}</span><strong>{value}</strong><div className="metric-track"><span style={{ width: value === "—" ? "0%" : value.replace(",", ".") }} /></div><small>{locale === "en" ? explanationsEn[label] : explanations[label]}</small></div>;
}
function OperationMetric({ label, value, note }: { label: string; value: string; note: string }) {
  const locale = useLanguage(); return <div className="operation-metric"><div><span>{tx(label, locale)}</span><small>{tx(note, locale)}</small></div><strong>{value}</strong></div>; }
function EvaluationSummary({ analytics, goTo }: { analytics: Analytics | null; goTo: () => void }) {
  const locale = useLanguage(); return <section className="panel evaluation-summary"><div className="panel-header"><div><h3>{tx("Hasil pengujian AI", locale)}</h3><p>{tx("Hanya hasil dari data uji yang sudah diberi label.", locale)}</p></div><span className="summary-icon"><Activity size={18} /></span></div><div className="summary-stats"><div><small>{tx("Ketepatan deteksi", locale)}</small><strong>{percent(analytics?.evaluation.precision, locale)}</strong></div><div><small>{tx("Cakupan deteksi", locale)}</small><strong>{percent(analytics?.evaluation.recall, locale)}</strong></div><div><small>{tx("F1", locale)}</small><strong>{percent(analytics?.evaluation.f1, locale)}</strong></div></div><div className="summary-empty">{analytics?.evaluation.runCount ? (locale === "en" ? `${number(analytics.evaluation.runCount, 0, locale)} results in the ${label(analytics.evaluation.split, locale)} split.` : `${number(analytics.evaluation.runCount, 0, locale)} hasil dari kelompok ${label(analytics.evaluation.split, locale)}.`) : tx("Belum ada data pengujian yang dimasukkan. Nilai belum dapat dihitung.", locale)}</div><button className="text-link" onClick={goTo}>{tx("Lihat rincian pengujian", locale)} <ArrowRight size={15} /></button></section>; }

function IncidentDrawer({ refresh, incident, decision, setDecision, notes, setNotes, saving, onClose, onSubmit }: { refresh: () => void; incident: IncidentDetail; decision: string; setDecision: (value: string) => void; notes: string; setNotes: (value: string) => void; saving: boolean; onClose: () => void; onSubmit: (event: FormEvent<HTMLFormElement>) => void }) {
  const locale = useLanguage();
  return <div className="overlay" role="presentation" onMouseDown={(event) => { if (event.target === event.currentTarget) onClose(); }}><aside className="drawer" role="dialog" aria-modal="true" aria-labelledby="incident-title"><div className="drawer-head"><div><div className="eyebrow">{tx("RINCIAN PERINGATAN", locale)}</div><span className="tag tag-review">{label(incident.status, locale)}</span></div><button className="icon-button" onClick={onClose} aria-label={tx("Tutup rincian", locale)}><X size={19} /></button></div><h2 id="incident-title">{label(incident.eventType, locale)}</h2>{incident.cameraId === VIDEO_UPLOAD_CAMERA_ID && <IncidentClip incidentId={incident.id} detectedAt={incident.detectedAt} />}<FieldResponse initial={incident} refresh={refresh}/>{incident.eventType === "anonymous_report" ? <section className="reason-box"><h3>{label(incident.reasons[0], locale)}</h3><p>{locale === "en" ? "Submitted via QR. Check the situation in person." : "Dikirim lewat QR. Periksa situasi di lokasi."}</p><small>{dateLabel(incident.receivedAt, locale)}</small></section> : <><p className="drawer-lede">{tx("Sistem menandai pola gerakan untuk diperiksa. Peringatan ini belum membuktikan bahwa pelecehan terjadi.", locale)}</p><div className="detail-grid"><DetailField label={tx("Kamera", locale)} value={displayText(incident.cameraId, locale)} /><DetailField label={tx("Waktu terdeteksi", locale)} value={dateLabel(incident.detectedAt, locale)} /><DetailField label={tx("Versi AI", locale)} value={incident.modelVersion ?? "—"} /><DetailField label={tx("Skor pemeriksaan", locale)} value={`${number((incident.riskScore ?? 0) * 100, 0, locale)} / 100`} /><DetailField label={tx("Diterima server", locale)} value={dateLabel(incident.receivedAt, locale)} /><DetailField label={tx("Waktu pengiriman", locale)} value={`${number(incident.latencyMs, undefined, locale)} ms`} /></div><section className="reason-box"><h3>{tx("Mengapa peringatan muncul?", locale)}</h3>{incident.reasons.length ? <ul>{incident.reasons.map((reason, index) => <li key={index}>{displayText(reason, locale)}</li>)}</ul> : <p>{tx("Belum ada penjelasan alasan dari sistem.", locale)}</p>}<small>{tx("Skor membantu menentukan prioritas pemeriksaan.", locale)}</small></section><section className="reason-box quality-box"><h3>{tx("Kondisi gambar", locale)}</h3><div className="quality-tags">{Object.entries(incident.quality || {}).map(([key, value]) => <span key={key}><b>{label(key, locale)}{tx(":", locale)}</b> {qualityValue(key, value, locale)}</span>)}</div></section></>}{incident.reviews.length > 0 && <section className="review-history"><h3>{tx("Riwayat pemeriksaan", locale)}</h3>{incident.reviews.map((review) => <div key={review.id}><span className="tag tag-muted">{label(review.decision, locale)}</span><time>{dateLabel(review.reviewedAt, locale)}</time>{review.notes && <p>{review.notes}</p>}</div>)}</section>}<form className="review-form" onSubmit={onSubmit}><h3>{tx("Simpan hasil pemeriksaan", locale)}</h3><label>{tx("Keputusan", locale)}<select value={decision} onChange={(event) => setDecision(event.target.value)}><option value="confirmed">{incident.eventType === "anonymous_report" ? (locale === "en" ? "Report verified" : "Laporan terverifikasi") : tx("Pola gerakan terlihat", locale)}</option><option value="rejected">{tx("Peringatan tidak sesuai", locale)}</option><option value="uncertain">{tx("Belum dapat dipastikan", locale)}</option></select></label><label>{tx("Catatan pemeriksaan", locale)}<textarea maxLength={2000} rows={3} value={notes} onChange={(event) => setNotes(event.target.value)} placeholder={incident.eventType === "anonymous_report" ? (locale === "en" ? "Record observations without personal details." : "Catat situasi tanpa data pribadi.") : tx("Jelaskan gerakan yang terlihat dan alasan keputusan Anda. Jangan menebak niat seseorang.", locale)} /></label><div className="modal-actions"><button type="button" className="button button-quiet" onClick={onClose}>{tx("Batal", locale)}</button><button className="button button-primary" disabled={saving}>{saving ? tx("Menyimpan…", locale) : tx("Simpan pemeriksaan", locale)}</button></div></form></aside></div>;
}
function DetailField({ label, value }: { label: string; value: string }) {
  const locale = useLanguage(); return <div><span>{tx(label, locale)}</span><strong>{value}</strong></div>; }
function Modal({ title, onClose, children }: { title: string; onClose: () => void; children: React.ReactNode }) {
  const locale = useLanguage(); return <div className="overlay" onMouseDown={(event) => { if (event.target === event.currentTarget) onClose(); }}><section className="modal" role="dialog" aria-modal="true" aria-labelledby="modal-title"><div className="modal-heading"><h2 id="modal-title">{tx(title, locale)}</h2><button className="icon-button" onClick={onClose} aria-label={tx("Tutup", locale)}><X size={18} /></button></div>{children}</section></div>; }
function AccessNotice() {
  const locale = useLanguage(); return <section className="panel access-notice"><ShieldCheck size={24} /><h2>{tx("Akses sesuai peran akun", locale)}</h2><p>{tx("Akun Anda dapat melihat ringkasan statistik. Pengaturan kamera dan rincian peringatan tersedia untuk petugas keamanan, pengawas, dan pengelola sistem.", locale)}</p></section>; }
