import { NextRequest, NextResponse } from "next/server";
import { backendFetch, clearSession, errorResponse, mutationAllowed, noStore, sessionToken, setSession } from "@/lib/server";

export async function GET() {
  const token = await sessionToken();
  if (!token) return errorResponse("Sign in to continue", 401);
  try {
    const response = await backendFetch("/api/auth/me", {}, token);
    if (response.status === 401) await clearSession();
    return new NextResponse(await response.text(), { status: response.status, headers: { ...noStore, "Content-Type": "application/json" } });
  } catch { return errorResponse("The backend is unavailable. Check the API service and try again.", 503); }
}
export async function POST(request: NextRequest) {
  if (!mutationAllowed(request)) return errorResponse("Request origin denied", 403);
  try {
    const raw = await request.text();
    if (raw.length > 4096) return errorResponse("Request is too large", 413);
    const input = JSON.parse(raw);
    if (typeof input.email !== "string" || typeof input.password !== "string") return errorResponse("Email and password are required", 422);
    const response = await backendFetch("/api/auth/login", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ email: input.email, password: input.password }) });
    const data = await response.json();
    if (!response.ok) return NextResponse.json(data, { status: response.status, headers: noStore });
    await setSession(data.accessToken, data.expiresIn);
    return NextResponse.json(data.user, { headers: noStore });
  } catch { return errorResponse("Unable to sign in. Check the API connection and try again.", 503); }
}
export async function DELETE(request: NextRequest) {
  if (!mutationAllowed(request)) return errorResponse("Request origin denied", 403);
  const token = await sessionToken();
  try { if (token) await backendFetch("/api/auth/logout", { method: "POST" }, token); }
  catch { /* Clear the local session even when the API is temporarily unavailable. */ }
  await clearSession();
  return new NextResponse(null, { status: 204, headers: noStore });
}
