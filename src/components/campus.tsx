"use client";

import { QRCodeSVG } from "qrcode.react";
import { useEffect, useState } from "react";
import { QrCode, MapPin, Timer } from "lucide-react";
import { useLanguage } from "@/lib/i18n";
import { label, MOBILE_CAMERA_ID, VIDEO_UPLOAD_CAMERA_ID } from "@/lib/display-text";

export type ResponseData = {
  id: string; receivedAt: string; dispatchedAt: string | null;
  arrivedAt: string | null; resolvedAt: string | null; location: string | null;
  cameraId?: string;
};

export type Operations = {
  locations: { location: string; camera: number[]; reports: number[] }[];
  dispatchCount: number; arrivalCount: number; resolvedCount: number;
  dispatchSeconds: number | null; arrivalSeconds: number | null; resolvedSeconds: number | null;
};

function useText() {
  const locale = useLanguage();
  return (id: string, en: string) => locale === "en" ? en : id;
}

function elapsed(seconds: number) {
  const total = Math.max(0, Math.floor(seconds));
  return [Math.floor(total / 3600), Math.floor(total / 60) % 60, total % 60]
    .map(value => String(value).padStart(2, "0")).join(":");
}

export function FieldResponse({ initial, refresh }: {initial: ResponseData; refresh: () => void}) {
  const t = useText();
  const [data, setData] = useState(initial);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [now, setNow] = useState(Date.now);
  useEffect(() => {
    if (data.resolvedAt || data.cameraId === VIDEO_UPLOAD_CAMERA_ID || data.cameraId === MOBILE_CAMERA_ID) return;
    const timer = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(timer);
  }, [data.cameraId, data.resolvedAt]);
  const steps = [
    {key:"dispatch", text:t("Berangkat","Dispatch"), time:data.dispatchedAt},
    {key:"arrived", text:t("Tiba","Arrived"), time:data.arrivedAt},
    {key:"resolved", text:t("Selesai","Resolved"), time:data.resolvedAt},
  ];
  const next = steps.find(s => !s.time);
  const start = Date.parse(data.receivedAt);
  async function advance() {
    if (!next || busy) return;
    setBusy(true); setError("");
    try {
      const path = "/api/backend/incidents/" + data.id;
      let res = await fetch(path + "/response", {method:"POST", headers:{"Content-Type":"application/json"}, body:JSON.stringify({step:next.key})});
      if (res.status === 409) {
        res = await fetch(path, {cache:"no-store"});
        setError(t("Status berubah. Periksa waktu terbaru.", "Status changed. Check the latest times."));
      }
      if (!res.ok) throw new Error();
      setData(await res.json()); refresh();
    } catch { setError(t("Status belum terkonfirmasi. Buka kembali rincian.", "Change unconfirmed. Reopen the details.")); }
    finally { setBusy(false); }
  }
  if (data.cameraId === VIDEO_UPLOAD_CAMERA_ID || data.cameraId === MOBILE_CAMERA_ID) return null;
  return <section className="campus-block field-response">
    <div className="campus-row"><strong><MapPin size={16}/>{data.location || "—"}</strong>
      <strong><Timer size={16}/>{elapsed(((data.resolvedAt ? Date.parse(data.resolvedAt) : now) - start)/1000)}</strong></div>
    <p>{t("Waktu sejak laporan diterima server", "Time since server receipt")}</p>
    <div className="response-times">{steps.map(step => <div key={step.key}>{step.text}
      <strong>{step.time ? elapsed((Date.parse(step.time)-start)/1000) : "—"}</strong></div>)}</div>
    <p>{t("Sapa dengan sopan dan jaga jarak. Tanyakan apakah mereka baik-baik saja. Tawarkan pendampingan tanpa menuduh atau memaksa.", "Greet politely and keep some distance. Ask if everyone is okay. Offer assistance without blame or pressure.")}</p>
    {next && <button type="button" disabled={busy} className="button button-primary" onClick={advance}>{busy ? "…" : t("Catat · ", "Record · ") + next.text}</button>}
    {error && <p role="alert">{error}</p>}
  </section>;
}

export function ActiveResponses({items, open}: {items:(ResponseData & {eventType:string})[]; open:(id:string)=>void}) {
  const t = useText();
  const locale = useLanguage();
  if (!items.length) return null;
  return <section className="panel campus-block active-responses"><h2>{t("Petugas sedang merespons", "Field response in progress")}</h2>
    {items.map(item => <button key={item.id} className="campus-row" onClick={()=>open(item.id)}>
      <strong>{item.location} · {label(item.eventType,locale)}</strong>
      <span className="tag tag-review">{item.arrivedAt ? t("Sudah tiba","On site") : t("Dalam perjalanan","En route")}</span>
    </button>)}</section>;
}

export function ReportQR({cameraId}: {cameraId:string}) {
  const t = useText();
  const [url, setUrl] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState(false);
  async function toggle() {
    if (url) { setUrl(""); return; }
    setError(false); setBusy(true);
    try {
      const res = await fetch("/api/backend/cameras/" + cameraId + "/report-code", {cache:"no-store"});
      if (!res.ok) throw new Error();
      const {code} = await res.json();
      const origin = process.env.NEXT_PUBLIC_REPORT_ORIGIN || window.location.origin;
      const target = new URL("/lapor", origin);
      if (!["https:", "http:"].includes(target.protocol)) throw new Error();
      target.hash = code;
      setUrl(target.href);
    } catch {setError(true);} finally {setBusy(false);}
  }
  return <div className="report-qr">
    <button className="button button-quiet" aria-expanded={!!url} disabled={busy} onClick={toggle}><QrCode size={16}/>{url ? t("Tutup QR","Close QR") : t("QR laporan anonim","Anonymous report QR")}</button>
    {url && <div><QRCodeSVG value={url} size={184} marginSize={4} title={t("Lapor di lokasi ini","Report at this location")}/>
      <a className="text-link" href={url} target="_blank" rel="noreferrer">{t("Buka formulir", "Open form")} ↗</a>
      {["localhost","127.0.0.1","[::1]"].includes(new URL(url).hostname) && <p>{t("Demo di komputer ini. Untuk pemindaian dari HP, gunakan alamat web kampus yang bisa diakses HP.", "Demo on this computer. Phones need a reachable campus web address.")}</p>}
    </div>}
    {error && <p role="alert">{t("QR belum tersedia. Coba lagi.", "QR unavailable. Try again.")}</p>}
  </div>;
}

export function CampusStats({ops, total, pending}:{ops:Operations;total:number;pending:number}) {
  const t = useText();
  const [source,setSource] = useState<"camera"|"reports">("camera");
  const rows = ops.locations.filter(row=>row[source].some(Boolean));
  const peak = Math.max(1,...rows.flatMap(row=>row[source]));
  const stages = [
    [t("Berangkat","Dispatch"),ops.dispatchSeconds,ops.dispatchCount],
    [t("Tiba","Arrival"),ops.arrivalSeconds,ops.arrivalCount],
    [t("Selesai","Resolution"),ops.resolvedSeconds,ops.resolvedCount],
  ] as const;
  return <section className="panel campus-block stats-campus">
    <div className="campus-row"><h2>{t("Respons petugas · 24 jam","Staff response · 24 hours")}</h2>
      <strong>{t("Diperiksa","Reviewed")} {total ? Math.round(100*(total-pending)/total)+"%" : "—"} ({total-pending}/{total})</strong></div>
    <p>{t("Median waktu sejak server menerima peringatan. Setiap tahap hanya menghitung waktu yang sudah dicatat.", "Median time from server receipt. Each stage includes only recorded times.")}</p>
    <div className="response-times">{stages.map(([name,value,n])=><div key={name}>{name} · {n}<strong>{value===null?"—":elapsed(value)}</strong></div>)}</div>
    <div className="campus-row"><h2>{t("Sebaran per lokasi dan jam","Activity by location and hour")}</h2>
      <select aria-label={t("Sumber data","Data source")} value={source} onChange={e=>setSource(e.target.value as typeof source)}>
        <option value="camera">{t("Pola gerakan","Movement indicators")}</option><option value="reports">{t("Laporan QR","QR reports")}</option>
      </select></div>
    <p>{t("Jam WIB. Warna lebih pekat berarti jumlah lebih banyak. Angka ini belum menunjukkan tingkat bahaya.", "WIB (UTC+7). Darker cells mean higher counts. Counts do not establish danger.")}</p>
    {!rows.length ? <p>{t("Belum ada data untuk sumber ini dalam 24 jam terakhir.","No data for this source in the last 24 hours.")}</p> :
      <div className="table-scroll"><table className="campus-map"><thead><tr><th>{t("Lokasi","Location")}</th>{Array.from({length:24},(_,h)=><th key={h}>{String(h).padStart(2,"0")}</th>)}</tr></thead>
        <tbody>{rows.map(row=><tr key={row.location}><th scope="row">{row.location}</th>{row[source].map((count,h)=><td key={h} title={row.location+" · "+h+":00 WIB · "+count} style={{background:count?"rgba(13,117,109,"+(.16+.84*count/peak)+")":"#f3f6f6", color:count/peak>.55?"white":"#173b4c"}}>{count||"·"}</td>)}</tr>)}</tbody>
      </table></div>}
  </section>;
}


export function ReviewHistory({open,updated}:{open:(id:string)=>void;updated?:string}) {
  const t = useText();
  const locale = useLanguage();
  const [expanded,setExpanded] = useState(false);
  const [status,setStatus] = useState("confirmed");
  const [offset,setOffset] = useState(0);
  const [result,setResult] = useState<{items:(ResponseData & {eventType:string})[];total:number}|null>(null);
  const [failed,setFailed] = useState(false);
  useEffect(() => {
    if (!expanded) return;
    const ctrl = new AbortController();
    setFailed(false);
    fetch("/api/backend/incidents?status="+status+"&limit=10&offset="+offset,{cache:"no-store",signal:ctrl.signal})
      .then(res => { if (!res.ok) throw new Error(); return res.json(); })
      .then(data=>{if(!ctrl.signal.aborted)setResult(data);})
      .catch(()=>{if(!ctrl.signal.aborted)setFailed(true);});
    return () => ctrl.abort();
  },[expanded,status,offset,updated]);
  return <details className="panel campus-block active-responses" style={{marginTop:16}} onToggle={e=>setExpanded(e.currentTarget.open)}>
    <summary style={{cursor:"pointer",fontWeight:600}}>{t("Riwayat pemeriksaan","Review history")}</summary>
    <div className="campus-row" style={{marginTop:14}}>
      <select aria-label={t("Keputusan","Decision")} value={status} onChange={e=>{setResult(null);setStatus(e.target.value);setOffset(0);}}>
        {["confirmed","rejected","uncertain"].map(key=><option key={key} value={key}>{label(key,locale)}</option>)}
      </select>
      {result && <span>{result.total} {t("hasil","results")}</span>}
    </div>
    {failed ? <p role="alert">{t("Riwayat belum tersedia.","History unavailable.")}</p> : !result ? <p>…</p> : result.items.map(item=>
      <button key={item.id} className="campus-row" onClick={()=>open(item.id)}>
        <strong>{item.location} · {label(item.eventType,locale)}</strong>
        <span>{new Date(item.receivedAt).toLocaleString(locale === "en" ? "en-GB" : "id-ID")}</span>
      </button>)}
    <div className="campus-row">
      {offset>0 && <button className="text-link" onClick={()=>{setResult(null);setOffset(offset-10);}}>{t("Sebelumnya","Previous")}</button>}
      {result && offset+10<result.total && <button className="text-link" onClick={()=>{setResult(null);setOffset(offset+10);}}>{t("Berikutnya","Next")}</button>}
    </div>
  </details>;
}

// Fixed evidence from evaluation/results/mot17-baseline-2026-10-27/summary.json, heldout partition.
export function TrackingBaseline() {
  const t = useText();
  return <section className="panel campus-block">
    <h2>{t("Pelacakan orang · MOT17","Person tracking · MOT17")}</h2>
    <p>{t("Hasil tetap dari 4 rekaman uji, 27 Oktober 2026. Angka ini mengukur pelacakan orang. Ketepatan peringatan di kampus masih perlu diuji dengan klip berlabel.", "Fixed results from 4 held-out recordings, 27 October 2026. These figures measure person tracking. Campus alerts still require evaluation on labelled clips.")}</p>
    <div className="response-times" style={{marginBottom:0}}>
      {[[t("Presisi","Precision"),"92.22"],[t("Cakupan","Recall"),"24.54"],["F1","38.76"]].map(([name,value])=>
        <div key={name}>{name}<strong>{t(value.replace(".",","),value)}%</strong></div>)}
    </div>
  </section>;
}
