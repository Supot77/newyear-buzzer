import { NextResponse } from "next/server";
import { fetchPublicState } from "@/lib/state-snapshot";

export const dynamic = "force-dynamic";

export async function GET() {
  try {
    const state = await fetchPublicState();
    return NextResponse.json({ ok: true, state }, { headers: { "Cache-Control": "no-store" } });
  } catch (err) {
    return NextResponse.json(
      { ok: false, error: err instanceof Error ? err.message : "UNKNOWN_ERROR" },
      { status: 500 }
    );
  }
}
