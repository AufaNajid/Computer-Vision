import { NextRequest, NextResponse } from "next/server";
import { backendFetch, clearSession, errorResponse, noStore, sessionToken } from "@/lib/server";

export async function GET(request: NextRequest) {
  if (request.headers.get("x-safevision-client") !== "dashboard") return errorResponse("Dashboard request required", 403);
  const token = await sessionToken();
  if (!token) return errorResponse("Session expired", 401);
  try {
    const response = await backendFetch("/api/auth/me", {}, token);
    if (response.status === 401) await clearSession();
    if (!response.ok) return errorResponse("Session expired", response.status);
    const user = await response.json();
    if (!["security_officer", "supervisor", "administrator"].includes(user.role)) return errorResponse("Live alerts are unavailable for this role", 403);
    return NextResponse.json({ token }, { headers: noStore });
  } catch { return errorResponse("Live alert authentication unavailable", 503); }
}
