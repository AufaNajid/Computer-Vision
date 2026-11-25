"use client";

import { Download, Video, Square } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { useLanguage } from "@/lib/i18n";

type RecordingFile = { url: string; name: string };

export function DemoRecorder({ cameraPage }: { cameraPage: boolean }) {
  const en = useLanguage() === "en";
  const [phase, setPhase] = useState<"idle" | "choosing" | "starting" | "recording" | "saving">("idle");
  const [file, setFile] = useState<RecordingFile | null>(null);
  const [elapsed, setElapsed] = useState(0);
  const [error, setError] = useState("");
  const recorder = useRef<MediaRecorder | null>(null);
  const stream = useRef<MediaStream | null>(null);
  const alive = useRef(false);
  const discard = useRef(false);
  const capturing = phase === "starting" || phase === "recording";

  useEffect(() => {
    alive.current = true;
    return () => {
      alive.current = false;
      if (recorder.current?.state === "recording") recorder.current.stop();
      stream.current?.getTracks().forEach(track => track.stop());
    };
  }, []);
  useEffect(() => () => { if (file) URL.revokeObjectURL(file.url); }, [file]);
  useEffect(() => {
    if (!capturing) return;
    const start = Date.now();
    const timer = setInterval(() => setElapsed(Math.floor((Date.now() - start) / 1000)), 500);
    const warn = (event: BeforeUnloadEvent) => event.preventDefault();
    window.addEventListener("beforeunload", warn);
    return () => { clearInterval(timer); window.removeEventListener("beforeunload", warn); };
  }, [capturing]);

  function stop() {
    if (recorder.current?.state !== "recording") return;
    discard.current = phase === "starting";
    setPhase("saving");
    recorder.current.stop();
  }

  async function start() {
    setError("");
    if (!navigator.mediaDevices?.getDisplayMedia || typeof MediaRecorder === "undefined") {
      setError(en ? "Open the dashboard in Edge or Chrome on localhost or HTTPS to record." : "Buka dashboard di Edge atau Chrome melalui localhost atau HTTPS untuk merekam.");
      return;
    }
    setPhase("choosing");
    try {
      const options = { video: { displaySurface: "browser" }, audio: false, preferCurrentTab: true, selfBrowserSurface: "include", surfaceSwitching: "exclude" };
      const media = await navigator.mediaDevices.getDisplayMedia(options);
      if (!alive.current) { media.getTracks().forEach(track => track.stop()); return; }
      stream.current = media;
      const track = media.getVideoTracks()[0];
      if (!track || (track.getSettings().displaySurface && track.getSettings().displaySurface !== "browser")) {
        throw new Error("tab");
      }
      const type = ["video/webm;codecs=vp9", "video/webm;codecs=vp8", "video/mp4", "video/webm"].find(t => MediaRecorder.isTypeSupported(t));
      const session = new MediaRecorder(media, type ? { mimeType: type } : undefined);
      const chunks: Blob[] = [];
      let failed = false;
      const date = new Date().toISOString().replace(/[:.]/g, "-");
      let hasVideo = false;
      session.ondataavailable = e => {
        if (!e.data.size) return;
        chunks.push(e.data);
        // Chromium can emit a single header byte before it encodes the tab.
        if (!hasVideo && e.data.size > 1) {
          hasVideo = true;
          if (alive.current) setPhase(current => current === "starting" ? "recording" : current);
        }
      };
      session.onerror = () => {
        failed = true;
        if (alive.current) setError(en ? "Recording interrupted. Check the file before presenting." : "Rekaman terputus. Periksa video sebelum presentasi.");
      };
      session.onstop = () => {
        media.getTracks().forEach(t => t.stop());
        recorder.current = null;
        stream.current = null;
        if (!alive.current) return;
        const mime = session.mimeType || chunks[0]?.type || "video/webm";
        if (hasVideo && !discard.current) {
          const video = new Blob(chunks, { type: mime });
          setFile({ url: URL.createObjectURL(video), name: "SafeVision-" + date + (mime.includes("mp4") ? ".mp4" : ".webm") });
        } else if (!failed && !discard.current) {
          setError(en ? "The browser returned an empty recording. Please try again." : "Browser menghasilkan rekaman kosong. Silakan coba lagi.");
        }
        setPhase("idle");
      };
      track.addEventListener("ended", () => { if (session.state === "recording") session.stop(); }, { once: true });
      recorder.current = session;
      discard.current = false;
      session.start(500);
      setElapsed(0);
      setPhase("starting");
    } catch (e) {
      stream.current?.getTracks().forEach(track => track.stop());
      stream.current = null;
      recorder.current = null;
      if (!alive.current) return;
      setPhase("idle");
      const cancelled = e instanceof DOMException && e.name === "NotAllowedError";
      setError(cancelled ? (en ? "Recording cancelled or permission denied." : "Rekaman dibatalkan atau izin ditolak.") :
        (en ? "Select the SafeVision browser tab to record." : "Pilih tab browser SafeVision untuk merekam."));
    }
  }

  const timing = Math.floor(elapsed / 60) + ":" + String(elapsed % 60).padStart(2, "0");
  if (!cameraPage && phase === "idle" && !file && !error) return null;
  return <div className="demo-recorder">
    {phase === "starting" && <span role="status">{en ? "Preparing video…" : "Menyiapkan video…"} {timing}</span>}
    {capturing ? <button className="button button-quiet recording-on" onClick={stop}><Square size={13}/>
      {phase === "starting" ? (en ? "Cancel" : "Batalkan") : (en ? "Stop recording" : "Akhiri rekaman") + " · " + timing}</button> :
      <button className="button button-quiet" onClick={start} disabled={phase !== "idle"} title={en ? "Choose the SafeVision tab. Video only." : "Pilih tab SafeVision. Rekaman tanpa suara."}><Video size={15}/>{phase === "idle" ? (en ? "Record tab" : "Rekam tab") : phase === "saving" ? (en ? "Preparing download…" : "Menyiapkan unduhan…") : "…"}</button>}
    {file && phase === "idle" && <a className="button button-primary" download={file.name} href={file.url}><Download size={14}/>{en ? "Download video" : "Unduh video"}</a>}
    {error && <span role="status">{error}</span>}
  </div>;
}
