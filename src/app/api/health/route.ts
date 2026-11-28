import { NextResponse } from "next/server";

export const dynamic = "force-dynamic";

/** Lightweight connectivity probe used by the offline indicator. */
export function GET() {
  return NextResponse.json({ ok: true, time: new Date().toISOString() }, { headers: { "Cache-Control": "no-store" } });
}
export function HEAD() {
  return new NextResponse(null, { status: 204, headers: { "Cache-Control": "no-store" } });
}
