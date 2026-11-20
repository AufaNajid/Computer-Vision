"use client";

import { useEffect, useRef, useState } from "react";
import { Camera, Pause, Play, Video } from "lucide-react";

export function LiveCameraPreview({ camera }: {
  camera: { id: string; name: string; isEnabled: boolean };
}) {
  const [paused, setPaused] = useState(false);
  const [imageUrl, setImageUrl] = useState<string | null>(null);
  const [message, setMessage] = useState("Waiting for a processed frame…");
  const [fresh, setFresh] = useState(false);
  const imageRef = useRef<string | null>(null);

  useEffect(() => { setPaused(false); }, [camera.id]);
  useEffect(() => {
    let cancelled = false;
    let timer: ReturnType<typeof setTimeout> | undefined;
    let controller: AbortController | undefined;
    function clearImage() {
      if (imageRef.current) URL.revokeObjectURL(imageRef.current);
      imageRef.current = null;
      setImageUrl(null);
      setFresh(false);
    }
    clearImage();
    if (!camera.isEnabled || paused) {
      setMessage(camera.isEnabled ? "Preview paused. Camera processing continues." : "Camera stopped.");
      return;
    }
    setMessage("Waiting for a processed frame…");
    async function poll() {
      if (cancelled) return;
      let delay = 250;
      if (document.hidden) {
        clearImage();
        setMessage("Preview paused while this tab is hidden.");
        timer = setTimeout(poll, 1000);
        return;
      }
      controller = new AbortController();
      const timeout = setTimeout(() => controller?.abort(), 6000);
      try {
        const response = await fetch(`/api/backend/cameras/${encodeURIComponent(camera.id)}/preview`, {
          credentials: "same-origin", cache: "no-store", signal: controller.signal,
        });
        if (cancelled) return;
        if (!response.ok) {
          clearImage();
          delay = 2000;
          if (response.status === 401) {
            setMessage("Session expired. Sign in again to view the camera.");
            cancelled = true;
          } else if (response.status === 404) {
            setMessage("Waiting for the camera worker to send a fresh frame…");
          } else {
            let detail = "Preview unavailable. Check the camera worker and API.";
            try { const data = await response.json(); if (typeof data.detail === "string") detail = data.detail; } catch { /* Use the connection message. */ }
            if (!cancelled) setMessage(detail);
          }
          return;
        }
        if (!response.headers.get("content-type")?.startsWith("image/jpeg")) throw new Error("Unexpected preview format");
        const blob = await response.blob();
        if (cancelled) return;
        const nextUrl = URL.createObjectURL(blob);
        const previousUrl = imageRef.current;
        imageRef.current = nextUrl;
        setImageUrl(nextUrl);
        if (previousUrl) URL.revokeObjectURL(previousUrl);
        const ageMs = Number(response.headers.get("x-preview-age-ms") ?? 0);
        setFresh(ageMs < 2000);
        setMessage(ageMs < 2000 ? "Live detection · preview up to 4 fps" : `Last frame received ${(ageMs / 1000).toFixed(1)}s ago`);
      } catch {
        if (!cancelled) {
          clearImage();
          setMessage("Preview connection interrupted. Retrying…");
          delay = 2000;
        }
      } finally {
        clearTimeout(timeout);
        if (!cancelled) timer = setTimeout(poll, delay);
      }
    }
    void poll();
    return () => {
      cancelled = true;
      clearTimeout(timer);
      controller?.abort();
      if (imageRef.current) URL.revokeObjectURL(imageRef.current);
      imageRef.current = null;
    };
  }, [camera.id, camera.isEnabled, paused]);

  return <section className="live-preview-panel" aria-label={`Live detection from ${camera.name}`}>
    <div className="live-preview-heading"><div><h3><Video size={17} /> {camera.name}</h3><p>Person boxes and pose lines from the local inference worker.</p></div>
      <button className="button button-quiet" disabled={!camera.isEnabled} onClick={() => setPaused(!paused)}>{paused ? <Play size={14} /> : <Pause size={14} />}{paused ? "Resume preview" : "Pause preview"}</button>
    </div>
    <div className="live-preview-image">
      {imageUrl ? <img src={imageUrl} alt={`Person detections and pose overlay from ${camera.name}`} /> : <div className="live-preview-empty"><Camera size={34} /><span>{message}</span></div>}
    </div>
    <div className="live-preview-caption"><span><span className={`status-dot ${fresh ? "dot-green" : "dot-amber"}`} />{message}</span><span>Frames stay in memory · no recording</span></div>
    <p className="live-preview-help">Boxes show detected people. Motion indicators appear in the review queue when their rules trigger; a person box alone does not create an alert.</p>
  </section>;
}
