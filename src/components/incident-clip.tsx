"use client";

import { useEffect, useState } from "react";
import { useLanguage } from "@/lib/i18n";

type ClipState = { status: "loading" | "missing" | "error" } | { status: "ready"; url: string };

export function IncidentClip({ incidentId, detectedAt }: { incidentId: string; detectedAt: string }) {
  const en = useLanguage() === "en";
  const [clip, setClip] = useState<ClipState>({ status: "loading" });
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    const controller = new AbortController();
    const signal = controller.signal;
    const mayBePreparing = Date.now() - Date.parse(detectedAt) < 120_000;
    const deadline = Date.now() + (mayBePreparing ? 15_000 : 0);
    let timer: ReturnType<typeof setTimeout> | undefined;
    let objectUrl: string | undefined;

    async function load() {
      try {
        const response = await fetch(`/api/backend/incidents/${encodeURIComponent(incidentId)}/clip`, {
          cache: "no-store", signal,
        });
        if (signal.aborted) return;
        if (response.status === 204) {
          if (Date.now() < deadline) timer = setTimeout(load, 1000);
          else setClip({ status: "missing" });
          return;
        }
        if (!response.ok || !response.headers.get("content-type")?.startsWith("video/webm")) {
          setClip({ status: "error" });
          return;
        }
        const video = await response.blob();
        if (signal.aborted) return;
        objectUrl = URL.createObjectURL(video);
        setClip({ status: "ready", url: objectUrl });
      } catch {
        if (!signal.aborted) setClip({ status: "error" });
      }
    }

    void load();
    return () => {
      controller.abort();
      clearTimeout(timer);
      if (objectUrl) URL.revokeObjectURL(objectUrl);
    };
  }, [incidentId, detectedAt, attempt]);

  const title = en ? "Alert clip" : "Klip peringatan";
  return <section className="reason-box incident-clip" aria-label={title}>
    <h3>{title}</h3>
    {clip.status === "ready" ? <>
      <video src={clip.url} controls muted playsInline preload="metadata" aria-label={title}
        onError={() => setClip({ status: "error" })} />
      <small>{en ? "Blurred excerpt around the detection." : "Cuplikan yang diburamkan di sekitar waktu deteksi."}</small>
    </> : <>
      <p role="status">{clip.status === "loading"
        ? (en ? "Preparing the alert clip…" : "Menyiapkan klip peringatan…")
        : clip.status === "missing"
          ? (en ? "No clip is available for this alert. Play the source video again to create a fresh clip." : "Klip untuk peringatan ini sudah tidak tersedia atau belum dibuat. Putar ulang video untuk membuat klip baru.")
          : (en ? "The clip could not be loaded or played." : "Klip belum bisa dimuat atau diputar.")}</p>
      {clip.status !== "loading" && <button type="button" className="text-link" onClick={() => {
        setClip({ status: "loading" });
        setAttempt(value => value + 1);
      }}>{en ? "Check again" : "Cek ulang"}</button>}
    </>}
  </section>;
}
