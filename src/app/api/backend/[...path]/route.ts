import { NextRequest, NextResponse } from "next/server";
import { allowedProxyRoute } from "@/lib/proxy-policy.mjs";
import { backendFetch, clearSession, errorResponse, mutationAllowed, noStore, sessionToken } from "@/lib/server";

async function proxy(request: NextRequest, context: { params: Promise<{ path: string[] }> }) {
  const path = (await context.params).path.join("/");
  if (!allowedProxyRoute(request.method, path)) return errorResponse("Route unavailable", 404);
  if (request.method !== "GET" && !mutationAllowed(request)) return errorResponse("Request origin denied", 403);
  const token = await sessionToken();
  if (!token) return errorResponse("Session expired. Please sign in again.", 401);
  try {
    const body = request.method === "GET" ? undefined : await request.text();
    if (body && body.length > 65536) return errorResponse("Request is too large", 413);
    const response = await backendFetch(`/api/${path}${request.nextUrl.search}`, {
      method: request.method, body, headers: body ? { "Content-Type": "application/json" } : {},
    }, token);
    if (response.status === 401) await clearSession();
    // An enabled camera can be waiting for its first (or next fresh) image.
    if (path.endsWith("/preview") && response.status === 404) {
      const detail = await response.clone().json().catch(() => null);
      if (detail?.detail === "No fresh preview is available") {
        return new NextResponse(null, { status: 204, headers: noStore });
      }
    }
    const headers: Record<string, string> = { ...noStore, "Content-Type": response.headers.get("content-type") || "application/json" };
    const previewAge = response.headers.get("x-preview-age-ms");
    if (path.endsWith("/preview") && previewAge !== null) headers["X-Preview-Age-Ms"] = previewAge;
    if (path === "analytics/export.csv" && response.ok) headers["Content-Disposition"] = 'attachment; filename="safevision-analytics.csv"';
    return new NextResponse(response.body, { status: response.status, headers });
  } catch { return errorResponse("The backend is unavailable. Your changes have not been confirmed.", 503); }
}
export const GET = proxy;
export const POST = proxy;
export const PATCH = proxy;
