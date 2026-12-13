"use client";

import { useEffect, useState } from "react";
import { Clock3, ArrowRight } from "lucide-react";
import { useLanguage } from "@/lib/i18n";
import { label } from "@/lib/display-text";

type EventRow = { id: string; eventType: string; detectedAt: string; receivedAt: string; status: string; riskScore: number | null };

export function LiveEvents({ cameraId, update, open }: { cameraId: string; update: number; open: (id: string) => void }) {
  const lang = useLanguage();
  const en = lang === "en";
  const [started] = useState(() => new Date().toISOString());
  const [events, setEvents] = useState<EventRow[]>([]);
  const [health, setHealth] = useState<"loading"|"ok"|"error">("loading");

  // A WebSocket notification triggers a read immediately. Polling also recovers missed deliveries.
  useEffect(() => {
    const abort = new AbortController();
    let timer: ReturnType<typeof setTimeout>;
    async function read() {
      const params = new URLSearchParams({cameraId, detectedFrom: started, limit: "5"});
      try {
        const response = await fetch("/api/backend/incidents?" + params, {signal: abort.signal, cache: "no-store"});
        if (!response.ok) throw new Error();
        const data: {items: EventRow[]} = await response.json();
        if (!abort.signal.aborted) { setEvents(data.items); setHealth("ok"); }
      } catch {
        if (!abort.signal.aborted) setHealth("error");
      } finally {
        if (!abort.signal.aborted) timer = setTimeout(read, 5000);
      }
    }
    void read();
    return () => { abort.abort(); clearTimeout(timer); };
  }, [cameraId, started, update]);

  function time(value: string) {
    return new Date(value).toLocaleTimeString(en ? "en-GB" : "id-ID", {hour:"2-digit",minute:"2-digit",second:"2-digit"});
  }
  return <section className="camera-feed" aria-live="polite">
    <h3><Clock3 size={16}/>{en ? "Live alerts" : "Peringatan langsung"}</h3>
    <small>{en ? "Watching since " : "Dipantau sejak "}{time(started)}</small>
    {health === "error" && <p role="status">{en ? "Update interrupted. Reconnecting…" : "Pembaruan terputus. Menyambungkan kembali…"}</p>}
    {health !== "error" && !events.length && <p>{health === "loading" ? (en ? "Connecting…" : "Menghubungkan…") : (en ? "Waiting for the first alert from this location." : "Menunggu peringatan pertama dari lokasi ini.")}</p>}
    {events.map(item => <button key={item.id} onClick={() => open(item.id)}>
      <span><strong>{label(item.eventType, lang)}</strong>
        <small>{item.eventType === "anonymous_report" ? "QR" : "AI"} · {time(item.detectedAt)} · {label(item.status, lang)}
          {typeof item.riskScore === "number" && <> · {Math.round(item.riskScore * 100)}/100</>}</small></span>
      <ArrowRight size={16} aria-hidden="true"/>
    </button>)}
  </section>;
}
