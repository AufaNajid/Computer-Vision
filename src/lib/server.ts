import "server-only";
import { cookies } from "next/headers";
import { NextRequest, NextResponse } from "next/server";
import { mutationOriginAllowed } from "./proxy-policy.mjs";

export const SESSION_COOKIE = "safevision_session";
export function backendUrl(path: string) {
  const base = process.env.BACKEND_URL || "http://127.0.0.1:8000";
  const url = new URL(base);
  if (!["http:", "https:"].includes(url.protocol) || url.username || url.password) throw new Error("Invalid backend configuration");
  return `${base.replace(/\/$/, "")}${path}`;
}
export const noStore = { "Cache-Control": "no-store, private" };
export function errorResponse(detail: string, status: number) {
  return NextResponse.json({ detail }, { status, headers: noStore });
}
export function mutationAllowed(request: NextRequest) {
  const host = request.headers.get("host");
  const hostOrigin = host ? `${request.nextUrl.protocol}//${host}` : request.nextUrl.origin;
  return mutationOriginAllowed(
    request.headers.get("origin"), hostOrigin, process.env.APP_ORIGIN, process.env.NODE_ENV === "development",
  );
}
export async function sessionToken() { return (await cookies()).get(SESSION_COOKIE)?.value; }
export async function backendFetch(path: string, init: RequestInit = {}, token?: string) {
  return fetch(backendUrl(path), {
    ...init, cache: "no-store", redirect: "error", signal: AbortSignal.timeout(12000),
    headers: { ...(token ? { Authorization: `Bearer ${token}` } : {}), ...init.headers },
  });
}
export async function setSession(token: string, expiresIn: number) {
  (await cookies()).set(SESSION_COOKIE, token, {
    httpOnly: true, sameSite: "strict", secure: process.env.SESSION_COOKIE_SECURE === "true",
    path: "/", maxAge: Math.min(expiresIn, 14400),
  });
}
export async function clearSession() { (await cookies()).delete(SESSION_COOKIE); }
