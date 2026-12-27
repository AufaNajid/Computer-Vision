// Translate presentation text only. API identifiers and saved evidence remain unchanged.
import type { Language } from "@/lib/i18n";

export const VIDEO_UPLOAD_CAMERA_ID = "safevision-video-upload";
export const MOBILE_CAMERA_ID = "safevision-mobile-camera";

const labels: Record<string, string> = {
  anonymous_report: "Laporan anonim", need_assistance: "Saya perlu bantuan", unsafe_area: "Area terasa tidak aman", request_patrol: "Mohon patroli di lokasi",
  repeated_following: "Pola berjalan mengikuti",
  path_obstruction: "Mendekat lalu menjauh",
  abrupt_avoidance: "Perubahan arah mendadak",
  possible_unwanted_contact: "Dugaan kontak yang perlu diperiksa",
  uncertain: "Belum dapat dipastikan",
  pending_human_review: "Menunggu pemeriksaan",
  confirmed: "Dikonfirmasi petugas",
  rejected: "Peringatan ditolak",
  review: "Perlu diperiksa",
  priority: "Prioritas",
  online: "Aktif",
  offline: "Tidak aktif",
  unknown: "Belum diketahui",
  test: "pengujian",
  validation: "validasi",
  visibility: "Kejelasan gambar",
  clear: "Jelas",
  poor: "Kurang jelas",
  occlusion: "Bagian yang tertutup",
  crowded: "Ramai",
  crowding: "Kepadatan orang",
  frame_quality: "Kualitas gambar",
  occlusionRatio: "Bagian yang tertutup",
  detectionConfidence: "Keyakinan deteksi orang",
  crowdCount: "Jumlah orang",
  lighting: "Pencahayaan",
  sourceFps: "Kecepatan video (gambar/detik)",
  normal: "Normal",
  low: "Rendah",
  dim: "Redup",
  bright: "Terang",
  dark: "Gelap",
  synthetic: "Data simulasi",
  true: "Ya",
  false: "Tidak",
};

const englishLabels: Record<string, string> = {
  anonymous_report: "Anonymous report", need_assistance: "I need assistance", unsafe_area: "This area feels unsafe", request_patrol: "Please patrol this area",
  repeated_following: "Following movement pattern", path_obstruction: "Approach then separate",
  abrupt_avoidance: "Sudden change of direction", possible_unwanted_contact: "Possible contact requiring review",
  uncertain: "Uncertain", pending_human_review: "Awaiting review", confirmed: "Confirmed by staff",
  rejected: "Alert rejected", review: "Review needed", priority: "Priority", online: "Online", offline: "Offline",
  unknown: "Unknown", test: "test", validation: "validation", visibility: "Image clarity", clear: "Clear",
  poor: "Poor", occlusion: "Occlusion", crowded: "Crowded", crowding: "Crowd density", frame_quality: "Image quality",
  occlusionRatio: "Occlusion", detectionConfidence: "Person detection confidence", crowdCount: "People count",
  lighting: "Lighting", sourceFps: "Video rate (frames/second)", normal: "Normal", low: "Low", dim: "Dim",
  bright: "Bright", dark: "Dark", synthetic: "Synthetic data", true: "Yes", false: "No",
};

const text: Record<string, string> = {
  "Two people moved in line in the same direction for several seconds.": "Dua orang bergerak berurutan dan searah selama beberapa detik.",
  "This computer": "Komputer ini",
  "[DEMO] Synthetic lobby": "[DEMO] Lobi simulasi",
  "Synthetic demo area": "Area simulasi",
  "Demo only - generated trajectories": "Khusus latihan · gerakan buatan",
  "SYNTHETIC DEMO: Generated trajectories; no real incident or video.": "SIMULASI: Gerakan dibuat untuk latihan. Bukan kejadian atau video nyata.",
  "Image quality is too low for a reliable motion review.": "Gambar terlalu gelap atau kurang jelas untuk memeriksa gerakan dengan baik.",
  "Two temporary tracks moved in similar directions over time; ordinary shared routes can look similar.": "Dua orang bergerak searah selama beberapa waktu. Orang yang berjalan bersama juga dapat menghasilkan pola ini.",
  "45 points: two tracks showed a following pattern.": "45 poin untuk pola berjalan mengikuti.",
  "10 points: the following pattern continued for at least four seconds.": "+10 poin karena pola mengikuti berlanjut setidaknya empat detik.",
  "15 points: the second track followed two turns by the first track.": "+15 poin karena orang di belakang mengikuti dua belokan orang di depan.",
  "The experimental TrajNet++ model detected a following pattern in the video tracks.": "Model uji coba TrajNet++ menandai pola mengikuti dari lintasan orang di video.",
  "One temporary trajectory repeatedly crossed another visible path; crowd flow can cause this pattern.": "Sistem menandai pola pergerakan dua orang yang perlu diperiksa. Gerakan orang di tempat ramai juga dapat memicu pola ini.",
  "One person slowed as another crossed their path ahead.": "Satu orang melambat saat orang lain melintas di depannya.",
  "A temporary track changed direction sharply; this can have many ordinary causes.": "Salah satu orang berubah arah secara mendadak. Hal ini juga bisa terjadi karena kegiatan biasa.",
  "Generated path crossing, supplied for practicing incident review.": "Contoh jalur yang berpotongan untuk latihan memeriksa peringatan.",
  "Generated similar-direction paths, supplied for practicing priority acknowledgement.": "Contoh gerakan searah untuk latihan menandai peringatan prioritas sebagai sudah dilihat.",
  "Simulated poor visibility, supplied for practicing an uncertain decision.": "Contoh gambar kurang jelas untuk latihan memilih keputusan belum dapat dipastikan.",
  "Backend receipt minus detection timestamp; not end-to-end dashboard delivery latency.": "Waktu dari deteksi sampai data diterima server. Waktu hingga tampil di layar belum dihitung.",
  "Explicit aggregate annotations, not review acceptance or legal conclusions.": "Hasil dihitung dari data uji yang diberi label benar atau salah. Keputusan petugas pada peringatan dihitung terpisah.",
  "Latest human rejection decisions / observed camera-hours in the detection time range; unreviewed alerts are excluded from the numerator.": "Jumlah peringatan yang ditolak petugas dibagi jam pemrosesan kamera. Peringatan yang belum diperiksa tidak dihitung sebagai salah.",
  "No processing observations in the selected interval": "Belum ada laporan pemrosesan kamera pada rentang waktu ini.",
  "Processing observations are not attributed to model versions": "Waktu pemrosesan kamera belum dipisahkan menurut versi AI.",
  "Evaluation runs are not attributed to individual cameras": "Hasil pengujian belum dipisahkan untuk setiap kamera.",
  "No matching controlled evaluation runs": "Belum ada hasil pengujian yang sesuai dengan pilihan ini.",
};

export function label(value: string, language: Language = "id"): string {
  if (language === "en") return englishLabels[value] ?? value.replaceAll("_", " ");
  return labels[value] ?? value.replaceAll("_", " ");
}

const englishText: Record<string, string> = {
  "Komputer ini": "This computer", "[DEMO] Lobi simulasi": "[DEMO] Synthetic lobby", "Area simulasi": "Synthetic demo area",
  "Khusus latihan · gerakan buatan": "Practice only · generated movement",
  "Gambar terlalu gelap atau kurang jelas untuk memeriksa gerakan dengan baik.": "Image quality is too low for a reliable motion review.",
  "Dua orang bergerak searah selama beberapa waktu. Orang yang berjalan bersama juga dapat menghasilkan pola ini.": "Two temporary tracks moved in similar directions over time; ordinary shared routes can look similar.",
  "Sistem menandai pola pergerakan dua orang yang perlu diperiksa. Gerakan orang di tempat ramai juga dapat memicu pola ini.": "One temporary trajectory repeatedly crossed another visible path; crowd flow can cause this pattern.",
  "Satu orang melambat saat orang lain melintas di depannya.": "One person slowed as another crossed their path ahead.",
  "Salah satu orang berubah arah secara mendadak. Hal ini juga bisa terjadi karena kegiatan biasa.": "A temporary track changed direction sharply; this can have many ordinary causes.",
  "Contoh jalur yang berpotongan untuk latihan memeriksa peringatan.": "Generated path crossing, supplied for practicing incident review.",
  "Contoh gerakan searah untuk latihan menandai peringatan prioritas sebagai sudah dilihat.": "Generated similar-direction paths, supplied for practicing priority acknowledgement.",
  "Contoh gambar kurang jelas untuk latihan memilih keputusan belum dapat dipastikan.": "Simulated poor visibility, supplied for practicing an uncertain decision.",
  "Waktu dari deteksi sampai data diterima server. Waktu hingga tampil di layar belum dihitung.": "Backend receipt minus detection timestamp; not end-to-end dashboard delivery latency.",
  "Hasil dihitung dari data uji yang diberi label benar atau salah. Keputusan petugas pada peringatan dihitung terpisah.": "Explicit aggregate annotations, not review acceptance or legal conclusions.",
  "Jumlah peringatan yang ditolak petugas dibagi jam pemrosesan kamera. Peringatan yang belum diperiksa tidak dihitung sebagai salah.": "Latest human rejection decisions / observed camera-hours in the detection time range; unreviewed alerts are excluded from the numerator.",
  "Belum ada laporan pemrosesan kamera pada rentang waktu ini.": "No processing observations in the selected interval",
  "Waktu pemrosesan kamera belum dipisahkan menurut versi AI.": "Processing observations are not attributed to model versions",
  "Hasil pengujian belum dipisahkan untuk setiap kamera.": "Evaluation runs are not attributed to individual cameras",
  "Belum ada hasil pengujian yang sesuai dengan pilihan ini.": "No matching controlled evaluation runs",
};

export function displayText(value: string, language: Language = "id"): string {
  if (value === VIDEO_UPLOAD_CAMERA_ID || value === "Uploaded test video") {
    return language === "en" ? "Test video" : "Video uji";
  }
  if (value === MOBILE_CAMERA_ID || value === "Mobile camera") {
    return language === "en" ? "Mobile camera" : "Kamera HP";
  }
  const clipTime = /^Uploaded test video at (\d+\.\d{2}) s\.$/.exec(value);
  if (language === "id" && clipTime) return `Video uji pada detik ${clipTime[1].replace(".", ",")}.`;
  if (["need_assistance","unsafe_area","request_patrol"].includes(value)) return label(value, language);
  if (language === "en") {
    if (englishText[value]) return englishText[value];
    if (text[value]) return value;
    if (value === "safevision-demo-camera-v1") return "[DEMO] Synthetic lobby";
    const idCam = /^safevision-webcam-(\d+)$/.exec(value);
    if (idCam) return `Computer camera ${idCam[1]}`;
    const webcamEn = /^Local webcam (\d+)$/.exec(value);
    if (webcamEn) return `Computer camera ${webcamEn[1]}`;
    if (value.startsWith("SYNTHETIC DEMO: ")) return value;
    return value;
  }
  if (text[value]) return text[value];
  if (value === "safevision-demo-camera-v1") return "[DEMO] Lobi simulasi";
  const webcamId = /^safevision-webcam-(\d+)$/.exec(value);
  if (webcamId) return `Kamera komputer ${webcamId[1]}`;
  const webcam = /^Local webcam (\d+)$/.exec(value);
  if (webcam) return `Kamera komputer ${webcam[1]}`;
  if (value.startsWith("SYNTHETIC DEMO: ")) {
    const reason = value.slice("SYNTHETIC DEMO: ".length).replace(/ No real incident or video\.$/, "");
    return `SIMULASI: ${displayText(reason)} Bukan kejadian atau video nyata.`;
  }
  return text[value] ?? value;
}

export function qualityValue(key: string, value: unknown, language: Language = "id"): string {
  if (value == null) return language === "en" ? "Not reported" : "Belum dilaporkan";
  if (typeof value === "number") {
    const ratio = key === "occlusionRatio" || key === "detectionConfidence";
    return (ratio ? value * 100 : value).toLocaleString(language === "en" ? "en-US" : "id-ID", { maximumFractionDigits: 1 }) + (ratio ? "%" : "");
  }
  return label(String(value), language);
}

const errors: Record<string, string> = {
  "Invalid email or password": "Email atau kata sandi salah. Periksa kembali lalu coba masuk.",
  "Too many login attempts": "Terlalu banyak percobaan masuk. Tunggu satu menit lalu coba lagi.",
  "Database temporarily unavailable": "Data sementara tidak dapat diakses. Coba lagi beberapa saat.",
  "Camera not found": "Kamera tidak ditemukan. Muat ulang daftar kamera.",
  "Incident not found": "Data peringatan tidak ditemukan. Muat ulang daftar pemeriksaan.",
  "Camera is disabled": "Kamera dihentikan. Jalankan kembali kamera untuk melihat gambar.",
  "Live preview is disabled by the administrator": "Tampilan kamera dinonaktifkan oleh pengelola. Hubungi pengelola untuk mengaktifkannya.",
  "No fresh preview is available": "Belum ada gambar terbaru. Pastikan program kamera sedang berjalan.",
  "Request origin denied": "Alamat halaman tidak diizinkan. Buka kembali alamat SafeVision yang diberikan pengelola.",
};

const englishErrors: Record<string, string> = {
  "Invalid email or password": "The email or password is incorrect. Check your details and try again.",
  "Too many login attempts": "Too many sign-in attempts. Wait a minute and try again.",
  "Database temporarily unavailable": "Data is temporarily unavailable. Please try again shortly.",
  "Camera not found": "Camera not found. Refresh the camera list.", "Incident not found": "Alert not found. Refresh the review list.",
  "Camera is disabled": "The camera is stopped. Start it again to view the image.",
  "Live preview is disabled by the administrator": "Camera preview is disabled by the administrator. Contact your administrator to enable it.",
  "No fresh preview is available": "No recent image is available. Make sure the camera program is running.",
  "Request origin denied": "This page address is not allowed. Reopen the SafeVision address provided by your administrator.",
};

export function errorMessage(detail: unknown, status: number, language: Language = "id"): string {
  if (language === "en") {
    if (typeof detail === "string" && englishErrors[detail]) return englishErrors[detail];
    if (status === 401) return "Your session has expired or you are not signed in. Please sign in again.";
    if (status === 403) return "Your account does not have permission to do this.";
    if (status === 404) return "The requested data was not found. Try refreshing the page.";
    if (status === 409) return "The data has changed. Refresh the page and try again.";
    if (status === 413) return "The data is too large. Reduce its size and try again.";
    if (status === 400 || status === 422) return "Check the form and make sure all required information is valid.";
    if (status === 429) return "Too many requests. Wait a moment and try again.";
    if (status >= 500) return "The server cannot be reached. Make sure SafeVision is running. The save status is unknown.";
    return `Request failed (code ${status}). Please try again.`;
  }
  if (typeof detail === "string" && errors[detail]) return errors[detail];
  if (status === 401) return "Sesi berakhir atau belum masuk. Silakan masuk kembali.";
  if (status === 403) return "Akun ini tidak memiliki izin untuk tindakan tersebut.";
  if (status === 404) return "Data yang diminta tidak ditemukan. Coba muat ulang halaman.";
  if (status === 409) return "Data telah berubah. Muat ulang halaman lalu coba lagi.";
  if (status === 413) return "Data terlalu besar. Kurangi ukuran data lalu coba lagi.";
  if (status === 400 || status === 422) return "Periksa isian formulir. Pastikan semua data wajib diisi dengan benar.";
  if (status === 429) return "Terlalu banyak permintaan. Tunggu sebentar lalu coba lagi.";
  if (status >= 500) return "Server tidak dapat dihubungi. Pastikan layanan SafeVision berjalan. Perubahan belum dapat dipastikan tersimpan.";
  return `Permintaan belum berhasil (kode ${status}). Silakan coba lagi.`;
}
