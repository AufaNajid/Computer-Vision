"use client";

import { useEffect, useState } from "react";
import { ShieldCheck } from "lucide-react";
import { label } from "@/lib/display-text";

const categories = ["need_assistance", "unsafe_area", "request_patrol"];

function send(code: string, category?: string) {
  return fetch("/api/report", {
    method: "POST", credentials: "omit", cache: "no-store",
    headers: { "Content-Type": "application/json" }, body: JSON.stringify({ code, category }),
  });
}

export default function Report() {
  const [en, setEn] = useState(false);
  const [place, setPlace] = useState("");
  const [code, setCode] = useState("");
  const [category, setCategory] = useState("");
  const [state, setState] = useState("loading");
  const t = (id: string, english: string) => en ? english : id;
  useEffect(() => {
    let current = true;
    function load() {
      const token = window.location.hash.slice(1);
      setCode(token);
      send(token).then(async res => {
        if (!res.ok) throw new Error();
        const data = await res.json();
        if (current) { setPlace(data.location); setState("ready"); }
      }).catch(() => { if (current) setState("unavailable"); });
    }
    load();
    const refresh = () => window.location.reload();
    window.addEventListener("hashchange", refresh);
    return () => { current = false; window.removeEventListener("hashchange", refresh); };
  }, []);

  async function submit() {
    setState("sending");
    try {
      const res = await send(code, category);
      setState(res.ok ? "sent" : res.status === 429 ? "busy" : res.status === 404 ? "unavailable" : "error");
    } catch { setState("error"); }
  }

  return <main className="report-shell" lang={en ? "en" : "id"}>
    <section className="panel campus-block">
      <div className="campus-row"><strong><ShieldCheck size={20}/> SafeVision</strong>
        <button className="button button-quiet" onClick={() => setEn(!en)}>{en ? "Bahasa Indonesia" : "English"}</button>
      </div>
      <h1>{t("Lapor tanpa nama", "Anonymous report")}</h1>
      <p>{t("Untuk demo kampus. Jika ada bahaya langsung, hubungi petugas keamanan kampus atau layanan darurat setempat.", "Campus demo. For immediate danger, contact campus security or local emergency services.")}</p>
      <div role="status">
        {state === "loading" && t("Memeriksa lokasi…", "Checking location…")}
        {state === "unavailable" && t("Lokasi tidak tersedia. Periksa koneksi atau pindai ulang QR di lokasi.", "Location unavailable. Check your connection or rescan the QR code on site.")}
        {state === "sent" && t("Laporan masuk ke antrean petugas. Kedatangan petugas belum dikonfirmasi.", "Your report is in the staff queue. Officer arrival has not been confirmed.")}
        {state === "busy" && t("Banyak laporan masuk. Coba lagi dalam satu menit.", "Too many reports. Try again in one minute.")}
        {state === "error" && t("Pengiriman belum terkonfirmasi. Periksa koneksi.", "Delivery unconfirmed. Check your connection.")}
      </div>
      {place && <strong className="report-location">{place}</strong>}
      {place && !["sent","unavailable"].includes(state) && <form onSubmit={e => { e.preventDefault(); void submit(); }}>
        <fieldset disabled={state === "sending"}><legend>{t("Pastikan lokasi benar, lalu pilih kebutuhan Anda.", "Check the location and select what you need.")}</legend>
          {categories.map(value => <label key={value}><input type="radio" name="category" required value={value} checked={category === value} onChange={() => setCategory(value)}/>{label(value, en ? "en" : "id")}</label>)}
          <p>{t("Petugas menerima lokasi, kategori, dan waktu. Formulir tidak meminta nama, foto, atau GPS.", "Staff receive the location, category and time. No name, photo or GPS is requested.")}</p>
          <button className="button button-primary" disabled={!category}>{state === "sending" ? t("Mengirim…", "Sending…") : t("Kirim laporan", "Send report")}</button>
        </fieldset>
      </form>}
    </section>
  </main>;
}
