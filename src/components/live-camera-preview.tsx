"use client";

import { useEffect, useRef, useState } from "react";
import { Camera, Pause, Play, Video } from "lucide-react";
import { displayText, errorMessage } from "@/lib/display-text";
import { tx, useLanguage } from "@/lib/i18n";

export function LiveCameraPreview({ camera }: {
  camera: { id: string; name: string; isEnabled: boolean };
}) {
  const locale = useLanguage();
  const [paused, setPaused] = useState(false);
  const [imageUrl, setImageUrl] = useState<string | null>(null);
  const [message, setMessage] = useState(tx("Menunggu gambar dari kamera…", locale));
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
      setMessage(tx(camera.isEnabled ? "Tampilan dijeda. Kamera tetap memproses gambar." : "Kamera dihentikan.", locale));
      return;
    }
    setMessage(tx("Menunggu gambar dari kamera…", locale));
    async function poll() {
      if (cancelled) return;
      let delay = 250;
      if (document.hidden) {
        clearImage();
        setMessage(tx("Tampilan dijeda saat halaman ini tidak terlihat.", locale));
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
        if (response.status === 204) {
          clearImage();
          delay = 2000;
          setMessage(tx("Menunggu gambar terbaru. Pastikan program kamera sudah dijalankan.", locale));
          return;
        }
        if (!response.ok) {
          clearImage();
          delay = 2000;
          if (response.status === 401) {
            setMessage(tx("Sesi berakhir. Masuk kembali untuk melihat kamera.", locale));
            cancelled = true;
          } else if (response.status === 404) {
            setMessage(locale === "en" ? "Camera not found. Refresh the camera list." : "Kamera tidak ditemukan. Muat ulang daftar kamera.");
            cancelled = true;
          } else {
            let detail = errorMessage(undefined, response.status, locale);
            try { const data = await response.json(); detail = errorMessage(data.detail, response.status, locale); } catch { /* Use the localized status message. */ }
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
        const seconds = (ageMs / 1000).toLocaleString(locale === "en" ? "en-US" : "id-ID", { maximumFractionDigits: 1 });
        setMessage(ageMs < 2000 ? tx("Deteksi berjalan · hingga 4 gambar per detik", locale) : locale === "en" ? `Last image received ${seconds} seconds ago` : `Gambar terakhir diterima ${seconds} detik lalu`);
      } catch {
        if (!cancelled) {
          clearImage();
          setMessage(tx("Koneksi gambar terputus. Mencoba kembali…", locale));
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
  }, [camera.id, camera.isEnabled, paused, locale]);

  return <section className="live-preview-panel" aria-label={`${tx("Deteksi dari", locale)} ${displayText(camera.name, locale)}`}>
    <div className="live-preview-heading"><div><h3><Video size={17} /> {displayText(camera.name, locale)}</h3><p>{tx("Kotak menandai orang yang terdeteksi. Garis menunjukkan perkiraan posisi tubuh. Angka pada kotak menunjukkan keyakinan AI bahwa objek tersebut adalah orang.", locale)}</p></div>
      <button className="button button-quiet" disabled={!camera.isEnabled} onClick={() => setPaused(!paused)}>{paused ? <Play size={14} /> : <Pause size={14} />}{tx(paused ? "Lanjutkan tampilan" : "Jeda tampilan", locale)}</button>
    </div>
    <div className="live-preview-image">
      {imageUrl ? <img src={imageUrl} alt={`${locale === "en" ? "Detected people and body positions from" : "Orang dan posisi tubuh yang terdeteksi dari"} ${displayText(camera.name, locale)}`} /> : <div className="live-preview-empty"><Camera size={34} /><span>{message}</span></div>}
    </div>
    <div className="live-preview-caption"><span><span className={`status-dot ${fresh ? "dot-green" : "dot-amber"}`} />{message}</span><span>{locale === "en" ? "Blurred camera preview" : "Pratinjau kamera diburamkan"}</span></div>
    <p className="live-preview-help">{tx("Orang yang terdeteksi belum tentu memicu peringatan. Buka Periksa peringatan jika sistem menemukan pola gerakan. Jeda tampilan hanya menjeda layar; Hentikan kamera menghentikan pemrosesan.", locale)}</p>
  </section>;
}
