import { NextRequest, NextResponse } from "next/server";
import { backendFetch, errorResponse, mutationAllowed, noStore } from "@/lib/server";

// Only forward the location capability and a fixed category. Never forward cookies or IPs.
export async function POST(request: NextRequest) {
  if (!mutationAllowed(request)) return errorResponse("Origin denied", 403);
  if (!request.headers.get("content-type")?.startsWith("application/json")) return errorResponse("JSON required", 415);
  const body = await request.text();
  if (body.length > 256) return errorResponse("Request too large", 413);
  let data;
  try { data = JSON.parse(body); } catch { return errorResponse("Invalid request", 400); }
  if (!data || typeof data.code !== "string" || !/^[a-f0-9]{64}$/.test(data.code)) return errorResponse("Invalid code", 400);
  const lookup = data.category === undefined;
  try {
    const response = await backendFetch(lookup ? "/api/public/location" : "/api/public/reports", {
      method: "POST", headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ code: data.code, category: data.category }),
    });
    return new NextResponse(response.body, { status: response.status, headers: { ...noStore, "Content-Type": "application/json" } });
  } catch { return errorResponse("Unavailable", 503); }
}
