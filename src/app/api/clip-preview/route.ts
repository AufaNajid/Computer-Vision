import { spawn } from "node:child_process";
import { mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { Readable } from "node:stream";
import { parseEnv } from "node:util";
import { NextRequest, NextResponse } from "next/server";
import { backendFetch, backendUrl, clearSession, errorResponse, mutationAllowed, noStore, sessionToken } from "@/lib/server";

export const runtime = "nodejs";
export const maxDuration = 300;
const maxBytes = 32 * 1024 * 1024;
const loopbackHosts = ["localhost", "127.0.0.1", "[::1]"];
let busy = false;

export async function POST(request: NextRequest) {
  const hosted = process.env.NODE_ENV === "production" && process.env.NEXT_PUBLIC_HOSTED_VIDEO_TRACKING === "true";
  if (!hosted && (process.env.NODE_ENV !== "development" || !loopbackHosts.includes(request.nextUrl.hostname))) {
    return errorResponse("Local development only", 403);
  }
  if (!mutationAllowed(request) || request.headers.get("x-safevision-client") !== "dashboard") {
    return errorResponse("Dashboard origin required", 403);
  }
  const token = await sessionToken();
  if (!token) return errorResponse("Sign in required", 401);
  const contentType = request.headers.get("content-type");
  if (!request.body || (contentType !== "video/mp4" && contentType !== "video/quicktime")) {
    return errorResponse("MP4 or MOV required", 415);
  }
  if (hosted) {
    const limit = 4 * 1024 * 1024;
    if (Number(request.headers.get("content-length")) > limit) return errorResponse("File too large", 413);
    try {
      const body = await request.arrayBuffer();
      if (body.byteLength > limit) return errorResponse("File too large", 413);
      const response = await fetch(backendUrl("/api/video-tracking"), {
        method: "POST", body, signal: request.signal, redirect: "error", cache: "no-store",
        headers: { "Content-Type": contentType, Authorization: `Bearer ${token}` },
      });
      if (response.status === 401) await clearSession();
      return new NextResponse(response.body, { status: response.status, headers: {
        ...noStore, "Content-Type": response.headers.get("content-type") || "application/json",
        "X-Accel-Buffering": "no",
      } });
    } catch { return errorResponse("Hosted video tracker unavailable", 503); }
  }
  try {
    const me = await backendFetch("/api/auth/me", {}, token);
    if (me.status === 401) await clearSession();
    if (!me.ok) return errorResponse("Session unavailable", me.status);
    if (!["security_officer", "supervisor", "administrator"].includes((await me.json()).role)) {
      return errorResponse("Camera access required", 403);
    }
  } catch { return errorResponse("Backend unavailable", 503); }
  const detector = request.headers.get("x-safevision-motion-detector") ?? "rules";
  if (detector !== "rules" && detector !== "trajnet") return errorResponse("Unknown motion detector", 400);
  if (busy) return errorResponse("A video is being tracked", 409);
  if (Number(request.headers.get("content-length")) > maxBytes) return errorResponse("File too large", 413);

  busy = true;
  let dir: string | undefined;
  let handedOff = false;
  const cleanup = async () => {
    try { if (dir) await rm(dir, { recursive: true, force: true, maxRetries: 3 }); }
    finally { busy = false; }
  };
  try {
    const reader = request.body.getReader();
    const chunks: Uint8Array[] = [];
    let length = 0;
    while (true) {
      const chunk = await reader.read();
      if (chunk.done) break;
      length += chunk.value.byteLength;
      if (length > maxBytes) {
        await reader.cancel();
        return errorResponse("File too large", 413);
      }
      chunks.push(chunk.value);
    }
    const body = Buffer.concat(chunks, length);
    const signature = body.toString("ascii", 4, 8);
    if (signature !== "ftyp" && !(contentType === "video/quicktime" && ["moov", "mdat", "wide"].includes(signature))) {
      return errorResponse("MP4 or MOV required", 415);
    }
    const root = path.resolve(process.cwd(), "..");
    const backend = new URL(backendUrl("/"));
    if (!loopbackHosts.includes(backend.hostname) || backend.pathname !== "/" || backend.search || backend.hash) {
      return errorResponse("Video alerts require a local backend", 503);
    }
    const serviceKey = process.env.INFERENCE_API_KEY ||
      parseEnv(await readFile(path.join(root, "backend", ".env"), "utf8")).INFERENCE_API_KEY;
    if (!serviceKey || serviceKey.length < 32) return errorResponse("Video alert delivery is not configured", 503);

    dir = await mkdtemp(path.join(tmpdir(), "safevision-clip-"));
    const input = path.join(dir, contentType === "video/quicktime" ? "input.mov" : "input.mp4");
    await writeFile(input, body, { mode: 0o600 });
    const python = path.join(root, ".venv-inference", process.platform === "win32" ? "Scripts/python.exe" : "bin/python");
    const proc = spawn(python, ["-u", "-m", "safevision_inference.clip_preview", input, detector], {
      cwd: path.join(root, "inference"), windowsHide: true, stdio: ["ignore", "pipe", "inherit"],
      env: {
        ...process.env,
        OPENCV_FFMPEG_CAPTURE_OPTIONS: "format_whitelist;mov|protocol_whitelist;file",
        SAFEVISION_VIDEO_BACKEND_URL: backend.origin,
        SAFEVISION_VIDEO_SERVICE_KEY: serviceKey,
      },
    });
    const stop = () => { if (proc.exitCode === null && !proc.killed) proc.kill(); };
    const timer = setTimeout(stop, 5 * 60_000);
    proc.once("error", () => { proc.stdout.destroy(); });
    proc.once("close", () => {
      clearTimeout(timer);
      request.signal.removeEventListener("abort", stop);
      void cleanup().catch(() => console.error("Temporary clip cleanup failed"));
    });
    proc.stdout.on("close", () => { if (proc.stdout.readableAborted) stop(); });
    request.signal.addEventListener("abort", stop, { once: true });
    if (request.signal.aborted) stop();
    handedOff = true;
    return new Response(Readable.toWeb(proc.stdout) as ReadableStream, {
      headers: { ...noStore, "Content-Type": "application/x-ndjson", "X-Accel-Buffering": "no" },
    });
  } catch {
    return errorResponse("Could not start video tracking", 503);
  } finally {
    if (!handedOff) await cleanup();
  }
}
