"use client";

import { Download, Share2, Video, Square } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { useLanguage } from "@/lib/i18n";

type RecordingMode = "tab" | "preview";
type RecordingFile = { url: string; value: File; mode: RecordingMode };

export function DemoRecorder({ cameraPage, preview }: { cameraPage: boolean; preview: HTMLCanvasElement | null }) {
  const en = useLanguage() === "en";
  const [phase, setPhase] = useState<"idle" | "choosing" | "starting" | "recording" | "saving">("idle");
  const [file, setFile] = useState<RecordingFile | null>(null);
  const [elapsed, setElapsed] = useState(0);
  const [error, setError] = useState("");
  const [canRecordTab, setCanRecordTab] = useState(false);
  const recorder = useRef<MediaRecorder | null>(null);
  const mode = useRef<RecordingMode>("tab");
  const stream = useRef<MediaStream | null>(null);
  const alive = useRef(false);
  const discard = useRef(false);
  const capturing = phase === "starting" || phase === "recording";

  useEffect(() => {
    alive.current = true;
    setCanRecordTab(typeof MediaRecorder !== "undefined" && typeof navigator.mediaDevices?.getDisplayMedia === "function");
    return () => {
      alive.current = false;
      if (recorder.current?.state === "recording") recorder.current.stop();
      stream.current?.getTracks().forEach(track => track.stop());
    };
  }, []);
  useEffect(() => {
    if (!preview && mode.current === "preview" && recorder.current?.state === "recording") {
      setPhase("saving");
      recorder.current.stop();
    }
  }, [preview]);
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
    discard.current = phase === "starting" && mode.current === "tab";
    setPhase("saving");
    recorder.current.stop();
  }

  async function start(source: RecordingMode) {
    if (phase !== "idle") return;
    setError("");
    mode.current = source;
    setPhase("choosing");
    try {
      const options = { video: { displaySurface: "browser" }, audio: false, preferCurrentTab: true, selfBrowserSurface: "include", surfaceSwitching: "exclude" };
      const media = source === "preview" ? preview?.captureStream(12) : await navigator.mediaDevices.getDisplayMedia(options);
      if (!media) throw new Error("preview");
      if (!alive.current) { media.getTracks().forEach(track => track.stop()); return; }
      stream.current = media;
      const track = media.getVideoTracks()[0];
      if (!track || (source === "tab" && track.getSettings().displaySurface && track.getSettings().displaySurface !== "browser")) {
        throw new Error("tab");
      }
      const formats = source === "preview" ? ["video/mp4", "video/webm;codecs=vp8", "video/webm"] :
        ["video/webm;codecs=vp9", "video/webm;codecs=vp8", "video/mp4", "video/webm"];
      const type = formats.find(t => MediaRecorder.isTypeSupported(t));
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
        const mime = (chunks[0]?.type || session.mimeType || "video/webm").split(";")[0];
        if (hasVideo && !discard.current) {
          const name = `${source === "preview" ? "SafeVision-kamera" : "SafeVision"}-${date}${mime.includes("mp4") ? ".mp4" : ".webm"}`;
          const value = new File(chunks, name, { type: mime });
          setFile({ url: URL.createObjectURL(value), value, mode: source });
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
      setPhase(source === "preview" ? "recording" : "starting");
    } catch (e) {
      stream.current?.getTracks().forEach(track => track.stop());
      stream.current = null;
      recorder.current = null;
      if (!alive.current) return;
      setPhase("idle");
      const cancelled = e instanceof DOMException && e.name === "NotAllowedError";
      setError(source === "preview" ? (en ? "Could not record the preview on this device." : "Pratinjau belum bisa direkam di perangkat ini.") :
        cancelled ? (en ? "Recording cancelled or permission denied." : "Rekaman dibatalkan atau izin ditolak.") :
          (en ? "Select the SafeVision browser tab to record." : "Pilih tab browser SafeVision untuk merekam."));
    }
  }

  async function share() {
    if (!file) return;
    try { await navigator.share({ files: [file.value] }); }
    catch (reason) {
      if (!(reason instanceof DOMException && reason.name === "AbortError")) {
        setError(en ? "Choose Download video to save the recording." : "Pilih Unduh video untuk menyimpan rekaman.");
      }
    }
  }

  const timing = Math.floor(elapsed / 60) + ":" + String(elapsed % 60).padStart(2, "0");
  const canRecordPreview = typeof MediaRecorder !== "undefined" && typeof preview?.captureStream === "function";
  const canShare = file && typeof navigator !== "undefined" && typeof navigator.share === "function" &&
    navigator.canShare?.({ files: [file.value] });
  if (phase === "idle" && !file && !error && (!cameraPage || (!canRecordTab && !canRecordPreview))) return null;
  return <div className="demo-recorder">
    {phase === "starting" && <span role="status">{en ? "Preparing video…" : "Menyiapkan video…"} {timing}</span>}
    {capturing && <button className="button button-quiet recording-on" onClick={stop}><Square size={13}/>
      {phase === "starting" ? (en ? "Cancel" : "Batalkan") : (en ? "Stop recording" : "Akhiri rekaman") + " · " + timing}</button>}
    {phase === "choosing" && <span role="status">{en ? "Preparing recording…" : "Menyiapkan rekaman…"}</span>}
    {phase === "saving" && <span role="status">{en ? "Preparing download…" : "Menyiapkan unduhan…"}</span>}
    {phase === "idle" && <>
      {cameraPage && canRecordPreview && <button className="button button-quiet" onClick={() => void start("preview")}>
        <Video size={15}/>{en ? "Record preview" : "Rekam pratinjau"}</button>}
      {cameraPage && canRecordTab && <button className="button button-quiet" onClick={() => void start("tab")} title={en ? "Choose the SafeVision tab. Video only." : "Pilih tab SafeVision. Rekaman tanpa suara."}>
        <Video size={15}/>{en ? "Record tab" : "Rekam tab"}</button>}
      {file && <a className="button button-primary" download={file.value.name} href={file.url}><Download size={14}/>{en ? "Download video" : "Unduh video"}</a>}
      {canShare && <button className="button button-quiet" onClick={() => void share()}><Share2 size={14}/>{en ? "Share video" : "Bagikan video"}</button>}
      {file?.mode === "preview" && <video className="recorded-preview" src={file.url} preload="metadata" controls playsInline
        aria-label={en ? "Recorded tracking preview" : "Rekaman pratinjau pelacakan"} />}
    </>}
    {error && <span role="status">{error}</span>}
  </div>;
}
