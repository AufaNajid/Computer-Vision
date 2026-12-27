"use client";

import { useEffect, useRef, useState } from "react";
import { label } from "@/lib/display-text";
import { useLanguage } from "@/lib/i18n";

type Preview = { jpeg: string; seconds: number; people: number; trackIds: number[]; method: string };
type ClipAlert = { seconds: number; eventType: string; riskScore?: number; eventKey?: string };
type ClipEvent = (Preview & { type: "frame" }) | (ClipAlert & { type: "alert"; alertId?: number }) |
  { type: "done"; frames: number; peak: number } | { type: "error"; code: string };
type MotionDetector = "rules" | "trajnet";
type ClipRun = { name: string; source: "upload" | "demo"; detector: MotionDetector; alerts: (ClipAlert & { id: string })[] };
export function ClipPreview({ hosted, onSessionExpired, onAlertSaved }: {
  hosted: boolean;
  onSessionExpired: () => void;
  onAlertSaved: () => void;
}) {
  const locale = useLanguage();
  const en = locale === "en";
  const maxMB = hosted ? 4 : 32;
  const maxUploadBytes = maxMB * 1024 * 1024;
  const sizeError = en ? `Choose a file up to ${maxMB} MB.` : `Pilih berkas maksimal ${maxMB} MB.`;
  const demoClips = {
    acoso: { name: "Acoso es Violencia", path: "/demo/acoso-es-violencia.mp4" },
    toronto: { name: "Toronto Crosswalk", path: "/demo/toronto-crosswalk.mp4" },
    twoTurns: {
      name: en ? "Following through two turns" : "Mengikuti dua belokan",
      path: "/demo/simulasi-mengikuti-dua-belokan.mp4",
    },
    behaveFollowing: {
      name: en ? "BEHAVE Following" : "BEHAVE Mengikuti",
      path: "/demo/behave/following-6293-6384.mp4",
    },
    behaveWalkingTogether: {
      name: en ? "BEHAVE Walking together" : "BEHAVE Jalan bersama",
      path: "/demo/behave/walktogether-50359-50643.mp4",
    },
  };
  const [file, setFile] = useState<File | null>(null);
  const [run, setRun] = useState<ClipRun | null>(null);
  const [demo, setDemo] = useState<keyof typeof demoClips>("acoso");
  const [detector, setDetector] = useState<MotionDetector>("rules");
  const [preview, setPreview] = useState<Preview | null>(null);
  const [running, setRunning] = useState(false);
  const [status, setStatus] = useState("");
  const fileInput = useRef<HTMLInputElement>(null);
  const active = useRef<AbortController | null>(null);
  useEffect(() => () => {
    active.current?.abort();
    active.current = null;
  }, []);

  function selectFile(selected: File) {
    setFile(null);
    if (!selected.size || (!/\.(mp4|mov)$/i.test(selected.name) && !["video/mp4", "video/quicktime"].includes(selected.type))) {
      setStatus(en ? "Choose a non-empty MP4 or MOV video." : "Pilih video MP4 atau MOV yang bisa diputar.");
      return;
    }
    if (selected.size > maxUploadBytes) {
      setStatus(sizeError);
      return;
    }
    setFile(selected);
    setStatus("");
  }

  async function track(source: File | "demo") {
    if (active.current) return;
    const controller = new AbortController();
    active.current = controller;
    setPreview(null);
    const clip = demoClips[demo];
    setRun(source === "demo" ? { name: clip.name, source: "demo", detector, alerts: [] } :
      { name: source.name, source: "upload", detector, alerts: [] });
    setRunning(true);
    setStatus(en ? "Loading the tracker…" : "Memuat model pelacakan…");
    try {
      let video: Blob;
      if (source === "demo") {
        const response = await fetch(clip.path, { signal: controller.signal });
        if (!response.ok) throw new Error(en ? "The demo clip is unavailable." : "Klip demo belum tersedia.");
        video = await response.blob();
      } else {
        video = source;
      }
      const contentType = source !== "demo" && (/\.mov$/i.test(source.name) || source.type === "video/quicktime")
        ? "video/quicktime" : "video/mp4";
      const result = await fetch("/api/clip-preview", { method: "POST", body: video,
        headers: { "Content-Type": contentType, "x-safevision-client": "dashboard",
          "x-safevision-motion-detector": detector }, signal: controller.signal });
      if (result.status === 401) { onSessionExpired(); return; }
      if (!result.ok || !result.body) {
        const errors: Record<number, string> = {
          403: en ? "Use a staff account to track a video." : "Gunakan akun petugas untuk melacak video.",
          409: en ? "Another video is being processed. Try again shortly." : "Video lain sedang diproses. Coba lagi sebentar.",
          413: sizeError,
          415: en ? "Choose an MP4 or MOV file." : "Pilih video berformat MP4 atau MOV.",
        };
        throw new Error(errors[result.status] ?? (en ? "Video tracking is temporarily unavailable." : "Pelacakan video sedang tidak tersedia."));
      }
      const reader = result.body.pipeThrough(new TextDecoderStream()).getReader();
      let buffer = "";
      let finished = false;
      while (true) {
        const part = await reader.read();
        if (part.done || controller.signal.aborted) break;
        buffer += part.value;
        const lines = buffer.split("\n");
        buffer = lines.pop() ?? "";
        for (const line of lines) {
          if (!line.trim()) continue;
          const event: ClipEvent = JSON.parse(line);
          if (event.type === "frame") {
            setPreview(event);
            setStatus(en ? "Tracking people…" : "Melacak orang…");
          } else if (event.type === "alert") {
            const alert = { ...event, id: event.eventKey ?? `${event.eventType}:${event.seconds}` };
            setRun(previous => {
              if (!previous) return previous;
              const existing = previous.alerts.find(item => item.id === alert.id);
              if (existing && (existing.riskScore ?? 0) >= (alert.riskScore ?? 0)) return previous;
              return { ...previous, alerts: [alert, ...previous.alerts.filter(item => item.id !== alert.id)].slice(0, 6) };
            });
            if (event.alertId !== undefined) onAlertSaved();
          } else if (event.type === "done") {
            finished = true;
            setStatus(en ? `Finished · ${event.frames} frames · up to ${event.peak} people at once` :
              `Selesai · ${event.frames} gambar diproses · paling banyak ${event.peak} orang dalam satu gambar`);
          } else if (event.type === "error") {
            if (event.code === "motion_model") {
              throw new Error(en ? "The local TrajNet++ model could not be loaded." : "Model TrajNet++ lokal belum bisa dimuat.");
            }
            if (event.code === "delivery") {
              throw new Error(en ? "Could not save the video alert. Try again later." :
                "Peringatan video belum bisa disimpan. Coba lagi nanti.");
            }
            if (event.code === "timeout") {
              throw new Error(en ? "Processing took too long. Try a shorter clip." : "Pemrosesan terlalu lama. Coba klip yang lebih pendek.");
            }
            throw new Error(event.code === "format"
              ? (en ? "Choose a readable MP4 or MOV up to 60 seconds and 4K." : "Pilih MP4 atau MOV yang bisa diputar, maksimal 60 detik dan resolusi 4K.")
              : (en ? "The tracker could not process this video." : "Model gagal memproses video ini."));
          }
        }
      }
      if (!finished) throw new Error(en ? "The tracker stopped before the video finished." : "Pelacakan berhenti sebelum video selesai.");
    } catch (error) {
      if (!controller.signal.aborted) setStatus(error instanceof Error ? error.message : (en ? "Tracking failed." : "Pelacakan gagal."));
    } finally {
      controller.abort();
      if (active.current === controller) {
        active.current = null;
        setRunning(false);
      }
    }
  }

  return <section className="panel clip-tracker">
    <h2>{en ? "Upload and track a video" : "Unggah dan lacak video"}</h2>
    <p>{en ? `Choose an MP4 or MOV up to ${maxMB} MB and 60 seconds. Alerts also appear in Overview while the video is processed.` :
      `Pilih MP4 atau MOV maksimal ${maxMB} MB dan 60 detik. Peringatan juga muncul di Ringkasan saat video diproses.`}</p>
    <form className="clip-demo-controls" onSubmit={event => { event.preventDefault(); if (file) void track(file); }}>
      {!hosted && <label>
        {en ? "Following detector" : "Detektor pola mengikuti"}{" "}
        <select value={detector} disabled={running}
          onChange={event => setDetector(event.currentTarget.value as MotionDetector)}>
          <option value="rules">{en ? "Movement rules" : "Aturan gerak"}</option>
          <option value="trajnet">{en ? "TrajNet++ model (experimental)" : "Model TrajNet++ (uji coba)"}</option>
        </select>
      </label>}
      <input ref={fileInput} type="file" accept=".mp4,.mov,video/mp4,video/quicktime" hidden disabled={running}
        onChange={event => {
          const selected = event.currentTarget.files?.[0];
          event.currentTarget.value = "";
          if (selected) selectFile(selected);
        }} />
      <button type="button" className="button button-quiet" disabled={running} onClick={() => fileInput.current?.click()}>
        {en ? "Choose video" : "Pilih video"}</button>
      <button type="submit" className="button button-primary" disabled={!file || running}>
        {en ? "Upload and track" : "Unggah dan lacak"}</button>
      {running && <button type="button" className="button button-quiet" onClick={() => {
        active.current?.abort(); setStatus(en ? "Stopped." : "Dihentikan.");
      }}>{en ? "Stop" : "Hentikan"}</button>}
    </form>
    {file && <p className="clip-file-name" role="status">{file.name}</p>}
    {!hosted && <details className="clip-samples">
      <summary>{en ? "Try a demo clip" : "Coba klip demo"}</summary>
      <div className="clip-demo-controls">
        <select aria-label={en ? "Demo clip" : "Klip demo"} value={demo} disabled={running}
          onChange={event => setDemo(event.target.value as keyof typeof demoClips)}>
          <optgroup label={en ? "Public clips" : "Klip publik"}>
            <option value="acoso">{demoClips.acoso.name}</option>
            <option value="toronto">{demoClips.toronto.name}</option>
          </optgroup>
          <optgroup label={en ? "SafeVision simulation" : "Simulasi SafeVision"}>
            <option value="twoTurns">{demoClips.twoTurns.name}</option>
          </optgroup>
          <optgroup label="BEHAVE Interactions">
            <option value="behaveFollowing">{demoClips.behaveFollowing.name}</option>
            <option value="behaveWalkingTogether">{demoClips.behaveWalkingTogether.name}</option>
          </optgroup>
        </select>
        <button type="button" className="button button-quiet" disabled={running} onClick={() => void track("demo")}>
          {en ? "Play demo clip" : "Putar klip demo"}</button>
      </div>
      {demo === "acoso" && <p><small>
        <a href="https://commons.wikimedia.org/wiki/File:Acoso_es_Violencia_-_Street_Harassment_is_violence.webm" target="_blank" rel="noreferrer">OCAC Chile / tazatriste</a>
        {en ? " · Converted to MP4 · " : " · Dikonversi ke MP4 · "}<a href="https://creativecommons.org/licenses/by-sa/3.0/" target="_blank" rel="noreferrer">CC BY-SA 3.0</a>
      </small></p>}
      {demo === "toronto" && <p><small>
        <a href="https://commons.wikimedia.org/wiki/File:DiagonalCrosswalkYongeDundas.webm" target="_blank" rel="noreferrer">Raysonho, Wikimedia Commons</a> (CC0)
      </small></p>}
      {(demo === "behaveFollowing" || demo === "behaveWalkingTogether") && <p><small>
        {en ? "Use Movement rules to compare these clips. " : "Gunakan Aturan gerak untuk membandingkan kedua klip. "}
        <a href="https://groups.inf.ed.ac.uk/vision/DATASETS/BEHAVEDATA/INTERACTIONS/index.html" target="_blank" rel="noreferrer">
          BEHAVE Interactions · Blunsden &amp; Fisher (2010)
        </a>
      </small></p>}
    </details>}
    {status && <p role="status">{status}</p>}
    {run && <div className={`clip-output${preview ? " clip-output-with-preview" : ""}`}>
      {preview && <figure>
        <img width="640" src={"data:image/jpeg;base64," + preview.jpeg} alt={en ? "People tracked in the clip" : "Pelacakan orang dalam video"} />
        <figcaption>{preview.seconds.toFixed(1)} s · {preview.people} {en ? "people" : "orang"} · {preview.method}</figcaption>
        <div aria-label={en ? "Visible temporary track IDs" : "Nomor lintasan sementara"} className="clip-track-ids">
          {preview.trackIds.length ? preview.trackIds.map(id => <span key={id} className="tag tag-review">#{id}</span>) :
            <span className="tag tag-muted">{en ? "No person in this frame" : "Tidak ada orang di gambar ini"}</span>}
        </div>
      </figure>}
      <ClipAlertFeed run={run} running={running} />
    </div>}
  </section>;
}

function ClipAlertFeed({ run, running }: { run: ClipRun; running: boolean }) {
  const locale = useLanguage();
  const en = locale === "en";
  const title = run.source === "demo" ? (en ? "Demo alerts" : "Peringatan demo") :
    (en ? "Test video alerts" : "Peringatan video uji");
  return <section className="camera-feed" aria-label={title}>
      <h3>{title}</h3>
      <p className="clip-source">{run.name} · {run.detector === "trajnet" ? "TrajNet++" :
        (en ? "Movement rules" : "Aturan gerak")}</p>
      <small>{en ? "Review the movement in context. Ordinary activity can trigger these alerts." :
        "Periksa konteks gerakannya. Aktivitas biasa juga bisa memicu peringatan ini."}</small>
      <ul className="clip-alert-list" aria-live="polite" aria-relevant="additions text">
        {run.alerts.map(alert => <li key={alert.id}>
          <time dateTime={`PT${alert.seconds.toFixed(2)}S`}>{alert.seconds.toFixed(2)} s</time>
          <strong>{alert.eventType === "uncertain" ? (en ? "Poor image visibility" : "Gambar kurang jelas") : label(alert.eventType, locale)}</strong>
          {alert.riskScore !== undefined && <span>{Math.round(alert.riskScore * 100)}/100</span>}
        </li>)}
      </ul>
      {!run.alerts.length && <p>{running ? (en ? "Waiting for a review signal…" : "Menunggu pola yang perlu diperiksa…") :
        (en ? "No review alerts to show." : "Belum ada peringatan yang ditampilkan.")}</p>}
  </section>;
}
