"use client";

import type { Detection, FaceDetector, ObjectDetector } from "@mediapipe/tasks-vision";
import { useCallback, useEffect, useRef, useState } from "react";
import { useLanguage } from "@/lib/i18n";
import { MobileTracking, type Box, type TrackedPerson } from "@/lib/mobile-tracking";

type CameraSession = {
  stream?: MediaStream;
  people?: ObjectDetector;
  faces?: FaceDetector;
  frame: number;
  requests: AbortController;
};
type Status = "idle" | "permission" | "loading" | "live" | "steady" | "stopped" |
  "denied" | "missing" | "busy" | "unsupported" | "failed";

const messages: Record<Status, [string, string]> = {
  idle: ["", ""],
  permission: ["Izinkan akses kamera saat diminta.", "Allow camera access when prompted."],
  loading: ["Memuat model pelacakan di HP…", "Loading the tracking model on this device…"],
  live: ["Kamera aktif · pelacakan berjalan", "Camera active · tracking people"],
  steady: ["Tahan HP tetap stabil untuk membaca pola gerakan.", "Hold the phone still to check movement."],
  stopped: ["Kamera dihentikan.", "Camera stopped."],
  denied: ["Akses kamera ditolak. Izinkan kamera di pengaturan situs, lalu coba lagi.", "Camera access was denied. Allow it in site settings and try again."],
  missing: ["Browser tidak menemukan kamera.", "The browser could not find a camera."],
  busy: ["Kamera sedang dipakai. Tutup aplikasi kamera lain, lalu coba lagi.", "The camera is busy. Close other camera apps and try again."],
  unsupported: ["Buka tautan HTTPS SafeVision di Chrome atau Safari untuk mengakses kamera.", "Open the HTTPS SafeVision link in Chrome or Safari to access the camera."],
  failed: ["Pelacakan tidak bisa dimulai. Coba muat ulang halaman di Chrome atau Safari.", "Tracking could not run. Reload the page in Chrome or Safari and try again."],
};

function boxes(detections: Detection[], width: number, height: number): Box[] {
  return detections.flatMap(({ boundingBox }) => {
    if (!boundingBox) return [];
    const x = Math.max(0, boundingBox.originX);
    const y = Math.max(0, boundingBox.originY);
    const right = Math.min(width, boundingBox.originX + boundingBox.width);
    const bottom = Math.min(height, boundingBox.originY + boundingBox.height);
    return right > x && bottom > y ? [{ x: x / width, y: y / height,
      width: (right - x) / width, height: (bottom - y) / height }] : [];
  });
}

function cameraShift(previous: Uint8ClampedArray | null, current: Uint8ClampedArray, people: Box[]) {
  if (!previous) return false;
  let background = 0;
  let changed = 0;
  for (let index = 0; index < 24 * 18; index++) {
    const x = (index % 24 + 0.5) / 24;
    const y = (Math.floor(index / 24) + 0.5) / 18;
    if (people.some(box => x >= box.x && x <= box.x + box.width && y >= box.y && y <= box.y + box.height)) continue;
    background += 1;
    const delta = Math.abs(previous[index * 4] - current[index * 4]) +
      Math.abs(previous[index * 4 + 1] - current[index * 4 + 1]) +
      Math.abs(previous[index * 4 + 2] - current[index * 4 + 2]);
    if (delta > 90) changed += 1;
  }
  return background >= 90 && changed / background > 0.35;
}

function previewFrame(target: HTMLCanvasElement, source: HTMLCanvasElement, pixel: HTMLCanvasElement,
                      people: TrackedPerson[], faces: Box[]) {
  const { width, height } = source;
  if (target.width !== width || target.height !== height) {
    target.width = width;
    target.height = height;
  }
  const context = target.getContext("2d");
  const mask = pixel.getContext("2d");
  if (!context || !mask) throw new Error("canvas");
  context.drawImage(source, 0, 0);

  // Person boxes cover distant heads that the short-range face model can miss.
  const regions: Box[] = people.map(box => ({ ...box, height: box.height * 0.30 }));
  for (const face of faces) {
    regions.push({ x: face.x - face.width * 0.22, y: face.y - face.height * 0.20,
      width: face.width * 1.44, height: face.height * 1.40 });
  }
  for (const region of regions) {
    const x = Math.max(0, region.x * width);
    const y = Math.max(0, region.y * height);
    const w = Math.min(width, (region.x + region.width) * width) - x;
    const h = Math.min(height, (region.y + region.height) * height) - y;
    if (w < 1 || h < 1) continue;
    const sampleWidth = Math.min(5, Math.max(1, Math.floor(w / 12)));
    const sampleHeight = Math.min(5, Math.max(1, Math.floor(h / 12)));
    mask.drawImage(source, x, y, w, h, 0, 0, sampleWidth, sampleHeight);
    context.drawImage(pixel, 0, 0, sampleWidth, sampleHeight, x, y, w, h);
  }
  context.strokeStyle = "#57e3bc";
  context.lineWidth = 2;
  context.font = "bold 15px system-ui, sans-serif";
  for (const person of people) {
    const x = person.x * width;
    const y = person.y * height;
    const text = `#${person.id}`;
    context.strokeRect(x, y, person.width * width, person.height * height);
    context.fillStyle = "#0b4039";
    context.fillRect(x, Math.max(0, y - 20), context.measureText(text).width + 10, 20);
    context.fillStyle = "#fff";
    context.fillText(text, x + 5, Math.max(15, y - 5));
  }
}

export function MobileCamera({ onSessionExpired, onAlertSaved, onPreviewChange }: {
  onSessionExpired: () => void;
  onAlertSaved: () => void;
  onPreviewChange: (canvas: HTMLCanvasElement | null) => void;
}) {
  const language = useLanguage() === "en" ? 1 : 0;
  const [status, setStatus] = useState<Status>("idle");
  const [facing, setFacing] = useState("environment");
  const [count, setCount] = useState(0);
  const [delivery, setDelivery] = useState<"sent" | "failed" | null>(null);
  const video = useRef<HTMLVideoElement>(null);
  const canvas = useRef<HTMLCanvasElement>(null);
  const active = useRef<CameraSession | null>(null);
  const showing = status === "live" || status === "steady";
  const stopping = useCallback(() => {
    const session = active.current;
    if (!session) return false;
    active.current = null;
    cancelAnimationFrame(session.frame);
    session.requests.abort();
    session.stream?.getTracks().forEach(track => track.stop());
    session.people?.close();
    session.faces?.close();
    if (video.current) video.current.srcObject = null;
    return true;
  }, []);

  useEffect(() => {
    const stopForPage = () => { if (stopping()) setStatus("stopped"); };
    const stopWhenHidden = () => { if (document.hidden) stopForPage(); };
    document.addEventListener("visibilitychange", stopWhenHidden);
    window.addEventListener("pagehide", stopForPage);
    return () => {
      document.removeEventListener("visibilitychange", stopWhenHidden);
      window.removeEventListener("pagehide", stopForPage);
      stopping();
    };
  }, [stopping]);

  useEffect(() => {
    onPreviewChange(showing ? canvas.current : null);
    return () => onPreviewChange(null);
  }, [showing, onPreviewChange]);

  async function saveSignal(session: CameraSession) {
    const body = JSON.stringify({ eventId: crypto.randomUUID() });
    const send = () => fetch("/api/backend/mobile-camera-events", {
      method: "POST", body, headers: { "Content-Type": "application/json" },
      credentials: "same-origin", signal: session.requests.signal,
    }).catch(() => undefined);
    let response = await send();
    if ((!response || response.status >= 500) && active.current === session) response = await send();
    if (active.current !== session) return;
    if (response?.status === 401) {
      onSessionExpired();
    } else if (response?.ok) {
      const result: { alertId?: number | null } = await response.json().catch(() => ({}));
      if (active.current === session && result.alertId != null) {
        setDelivery("sent");
        onAlertSaved();
      }
    } else if (response?.status !== 429) {
      setDelivery("failed");
    }
  }

  async function start() {
    if (active.current) return;
    if (!navigator.mediaDevices?.getUserMedia) { setStatus("unsupported"); return; }
    const session: CameraSession = { frame: 0, requests: new AbortController() };
    active.current = session;
    setStatus("permission");
    setCount(0);
    setDelivery(null);
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: false, video: {
        facingMode: { ideal: facing }, width: { ideal: 640 }, height: { ideal: 480 },
      } });
      if (active.current !== session) { stream.getTracks().forEach(track => track.stop()); return; }
      session.stream = stream;
      for (const track of stream.getVideoTracks()) track.addEventListener("ended", () => {
        if (active.current === session && stopping()) setStatus("stopped");
      }, { once: true });
      const feed = video.current!;
      const output = canvas.current!;
      feed.srcObject = stream;
      await feed.play();
      if (active.current !== session) return;
      setStatus("loading");
      const { FilesetResolver, ObjectDetector, FaceDetector } = await import("@mediapipe/tasks-vision");
      const wasm = await FilesetResolver.forVisionTasks("/camera-model/wasm");
      if (active.current !== session) return;
      const personDetector = await ObjectDetector.createFromOptions(wasm, {
        baseOptions: { modelAssetPath: "/camera-model/efficientdet-lite0.tflite", delegate: "CPU" },
        runningMode: "VIDEO", categoryAllowlist: ["person"], scoreThreshold: 0.4, maxResults: 10,
      });
      if (active.current !== session) { personDetector.close(); return; }
      session.people = personDetector;
      const faceDetector = await FaceDetector.createFromOptions(wasm, {
        baseOptions: { modelAssetPath: "/camera-model/blazeface-short.tflite", delegate: "CPU" },
        runningMode: "VIDEO", minDetectionConfidence: 0.45,
      });
      if (active.current !== session) { faceDetector.close(); return; }
      session.faces = faceDetector;

      const frame = document.createElement("canvas");
      const pixels = document.createElement("canvas");
      pixels.width = pixels.height = 5;
      const background = document.createElement("canvas");
      background.width = 24;
      background.height = 18;
      const capture = frame.getContext("2d");
      const tiny = background.getContext("2d", { willReadFrequently: true });
      if (!capture || !tiny) throw new Error("canvas");
      const tracking = new MobileTracking();
      let lastFrame = -Infinity;
      let lastVideoTime = -1;
      let steadyAfter = 0;
      let previous: Uint8ClampedArray | null = null;

      function tick(time: number) {
        if (active.current !== session) return;
        try {
          if (feed.readyState >= 2 && time - lastFrame >= 180 && feed.currentTime !== lastVideoTime) {
            lastFrame = time;
            lastVideoTime = feed.currentTime;
            const scale = Math.min(1, 640 / Math.max(feed.videoWidth, feed.videoHeight));
            const width = Math.round(feed.videoWidth * scale);
            const height = Math.round(feed.videoHeight * scale);
            if (width && height) {
              if (frame.width !== width || frame.height !== height) {
                frame.width = width;
                frame.height = height;
                previous = null;
                steadyAfter = time + 1_000;
              }
              capture!.drawImage(feed, 0, 0, width, height);
              const people = boxes(personDetector.detectForVideo(frame, time).detections, width, height);
              const faces = boxes(faceDetector.detectForVideo(frame, time).detections, width, height);
              tiny!.drawImage(frame, 0, 0, 24, 18);
              const scene = tiny!.getImageData(0, 0, 24, 18).data;
              if (cameraShift(previous, scene, people)) steadyAfter = time + 1_000;
              previous = scene;
              const stable = time >= steadyAfter;
              const result = tracking.update(people, time, stable);
              previewFrame(output, frame, pixels, result.people, faces);
              setCount(result.people.length);
              setStatus(stable ? "live" : "steady");
              if (result.alert) void saveSignal(session);
            }
          }
          session.frame = requestAnimationFrame(tick);
        } catch {
          stopping();
          setStatus("failed");
        }
      }
      session.frame = requestAnimationFrame(tick);
    } catch (error) {
      if (active.current !== session) return;
      stopping();
      setStatus(error instanceof DOMException ? ({ NotAllowedError: "denied", NotFoundError: "missing",
        NotReadableError: "busy", SecurityError: "denied" } as Record<string, Status>)[error.name] ?? "failed" : "failed");
    }
  }

  const enabled = status === "permission" || status === "loading" || status === "live" || status === "steady";
  return <section className="panel mobile-camera">
    <h2>{language ? "Live phone camera" : "Kamera live HP"}</h2>
    <p>{language ? "The camera image stays on your device. Alerts appear in Overview." :
      "Gambar kamera tetap di perangkat ini. Peringatan muncul di Ringkasan."}</p>
    <div className="clip-demo-controls">
      <select aria-label={language ? "Camera direction" : "Pilihan kamera HP"} value={facing} disabled={enabled}
        onChange={event => setFacing(event.currentTarget.value)}>
        <option value="environment">{language ? "Rear camera" : "Kamera belakang"}</option>
        <option value="user">{language ? "Front camera" : "Kamera depan"}</option>
      </select>
      {enabled ? <button className="button button-quiet" type="button" onClick={() => {
        stopping(); setStatus("stopped");
      }}>{language ? "Stop camera" : "Hentikan kamera"}</button> :
        <button className="button button-primary" type="button" onClick={() => void start()}>
          {language ? "Start camera" : "Mulai kamera"}</button>}
    </div>
    <video className="mobile-camera-input" ref={video} playsInline muted aria-hidden="true" />
    <canvas className="mobile-camera-overlay" ref={canvas} hidden={!showing} role="img"
      aria-label={language ? "Live tracking preview with blurred faces" : "Pratinjau pelacakan dengan wajah diburamkan"} />
    {status !== "idle" && <p role="status">{messages[status][language]}</p>}
    {showing && <p>{count} {language ? "people tracked" : "orang terdeteksi"}</p>}
    {delivery && <p role="status">{delivery === "sent" ?
      (language ? "Following pattern sent to Overview." : "Pola berjalan mengikuti dikirim ke Ringkasan.") :
      (language ? "Alert could not be sent. Check your connection." : "Peringatan gagal terkirim. Periksa koneksi.")}</p>}
  </section>;
}
