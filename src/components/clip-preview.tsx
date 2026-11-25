"use client";

import { useEffect, useRef, useState } from "react";
import { label } from "@/lib/display-text";
import { useLanguage } from "@/lib/i18n";

type Preview = { jpeg: string; seconds: number; people: number; trackIds: number[]; method: string };
type ClipAlert = { seconds: number; eventType: string };
type ClipEvent = (Preview & { type: "frame" }) | (ClipAlert & { type: "alert"; alertId?: number }) |
  { type: "done"; frames: number; peak: number } | { type: "error"; code: string };
type ClipRun = { name: string; source: "upload" | "demo"; alerts: (ClipAlert & { id: number })[] };
const demoClips = {
  acoso: { name: "Acoso es Violencia", path: "/demo/acoso-es-violencia.mp4" },
  toronto: { name: "Toronto Crosswalk", path: "/demo/toronto-crosswalk.mp4" },
};

export function ClipPreview({ onSessionExpired, onAlertSaved }: {
  onSessionExpired: () => void;
  onAlertSaved: () => void;
}) {
  const locale = useLanguage();
  const en = locale === "en";
  const [file, setFile] = useState<File | null>(null);
  const [run, setRun] = useState<ClipRun | null>(null);
  const [demo, setDemo] = useState<keyof typeof demoClips>("acoso");
  const [preview, setPreview] = useState<Preview | null>(null);
  const [running, setRunning] = useState(false);
  const [status, setStatus] = useState("");
  const active = useRef<AbortController | null>(null);
  useEffect(() => () => {
    active.current?.abort();
    active.current = null;
  }, []);

  async function track(source: File | "demo") {
    if (active.current) return;
    const controller = new AbortController();
    active.current = controller;
    setPreview(null);
    const clip = demoClips[demo];
    setRun(source === "demo" ? { name: clip.name, source: "demo", alerts: [] } :
      { name: source.name, source: "upload", alerts: [] });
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
      const result = await fetch("/api/clip-preview", { method: "POST", body: video,
        headers: { "Content-Type": "video/mp4", "x-safevision-client": "dashboard" }, signal: controller.signal });
      if (result.status === 401) { onSessionExpired(); return; }
      if (!result.ok || !result.body) {
        const errors: Record<number, string> = {
          403: en ? "Open SafeVision on localhost with a staff account." : "Buka SafeVision di localhost dengan akun petugas.",
          409: en ? "Another video is being processed. Try again shortly." : "Video lain sedang diproses. Coba lagi sebentar.",
          413: en ? "Choose a file up to 32 MB." : "Pilih berkas maksimal 32 MB.",
          415: en ? "Choose an MP4 file." : "Pilih video berformat MP4.",
        };
        throw new Error(errors[result.status] ?? (en ? "Local server unavailable." : "Server lokal belum tersedia."));
      }
      const reader = result.body.pipeThrough(new TextDecoderStream()).getReader();
      let buffer = "";
      let finished = false;
      let nextAlertId = 0;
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
            const alert = { ...event, id: nextAlertId++ };
            setRun(previous => {
              if (!previous || previous.alerts.some(item => item.seconds === alert.seconds && item.eventType === alert.eventType)) return previous;
              return { ...previous, alerts: [alert, ...previous.alerts].slice(0, 6) };
            });
            if (event.alertId !== undefined) onAlertSaved();
          } else if (event.type === "done") {
            finished = true;
            setStatus(en ? `Finished · ${event.frames} frames · up to ${event.peak} people at once` :
              `Selesai · ${event.frames} gambar diproses · paling banyak ${event.peak} orang dalam satu gambar`);
          } else if (event.type === "error") {
            if (event.code === "delivery") {
              throw new Error(en ? "Could not save the video alert. Check the local backend and try again." :
                "Peringatan video belum bisa disimpan. Periksa backend lokal dan coba lagi.");
            }
            throw new Error(event.code === "format"
              ? (en ? "Choose a readable MP4 up to 60 seconds and 4K." : "Pilih MP4 yang bisa diputar, maksimal 60 detik dan resolusi 4K.")
              : (en ? "The tracker failed. Check the local inference installation." : "Model gagal memproses video. Periksa instalasi inference lokal."));
          }
        }
      }
      if (!finished) throw new Error(en ? "The local tracker stopped early." : "Pemroses lokal berhenti sebelum video selesai.");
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
    <p>{en ? "Choose an MP4 up to 32 MB and 60 seconds. Alerts from this run also appear in Overview while the video plays." :
      "Pilih MP4 maksimal 32 MB dan 60 detik. Peringatan video juga muncul di Ringkasan saat video diproses."}</p>
    <form className="clip-demo-controls" onSubmit={event => { event.preventDefault(); if (file) void track(file); }}>
      <label className="clip-file-label">{en ? "Choose MP4" : "Pilih MP4"}
        <input type="file" accept=".mp4,video/mp4" disabled={running}
          onChange={e => setFile(e.target.files?.[0] ?? null)} />
      </label>
      <button type="submit" className="button button-primary" disabled={!file || running}>
        {en ? "Start tracking" : "Mulai pelacakan"}</button>
      {running && <button type="button" className="button button-quiet" onClick={() => {
        active.current?.abort(); setStatus(en ? "Stopped." : "Dihentikan.");
      }}>{en ? "Stop" : "Hentikan"}</button>}
    </form>
    <details className="clip-samples">
      <summary>{en ? "Try a demo clip" : "Coba klip demo"}</summary>
      <div className="clip-demo-controls">
        <select aria-label={en ? "Demo clip" : "Klip demo"} value={demo} disabled={running}
          onChange={event => setDemo(event.target.value as keyof typeof demoClips)}>
          <option value="acoso">Acoso es Violencia</option>
          <option value="toronto">Toronto Crosswalk</option>
        </select>
        <button type="button" className="button button-quiet" disabled={running} onClick={() => void track("demo")}>
          {en ? "Play demo clip" : "Putar klip demo"}</button>
      </div>
      <p><small>{demo === "acoso" ? <>
        <a href="https://commons.wikimedia.org/wiki/File:Acoso_es_Violencia_-_Street_Harassment_is_violence.webm" target="_blank" rel="noreferrer">OCAC Chile / tazatriste</a>
        {en ? " · Converted to MP4 · " : " · Dikonversi ke MP4 · "}<a href="https://creativecommons.org/licenses/by-sa/3.0/" target="_blank" rel="noreferrer">CC BY-SA 3.0</a>
      </> : <><a href="https://commons.wikimedia.org/wiki/File:DiagonalCrosswalkYongeDundas.webm" target="_blank" rel="noreferrer">Raysonho, Wikimedia Commons</a> (CC0)</>}</small></p>
    </details>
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
      <p className="clip-source">{run.name}</p>
      <small>{en ? "Review the movement in context. Ordinary activity can trigger these alerts." :
        "Periksa konteks gerakannya. Aktivitas biasa juga bisa memicu peringatan ini."}</small>
      <ul className="clip-alert-list" aria-live="polite" aria-relevant="additions">
        {run.alerts.map(alert => <li key={alert.id}>
          <time dateTime={`PT${alert.seconds.toFixed(2)}S`}>{alert.seconds.toFixed(2)} s</time>
          <strong>{alert.eventType === "uncertain" ? (en ? "Poor image visibility" : "Gambar kurang jelas") : label(alert.eventType, locale)}</strong>
        </li>)}
      </ul>
      {!run.alerts.length && <p>{running ? (en ? "Waiting for a review signal…" : "Menunggu pola yang perlu diperiksa…") :
        (en ? "No review alerts to show." : "Belum ada peringatan yang ditampilkan.")}</p>}
  </section>;
}
