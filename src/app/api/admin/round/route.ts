import { NextResponse } from "next/server";
import { requireAdmin } from "@/lib/route-auth";
import { getSupabaseAdmin } from "@/lib/supabase-server";
import { fetchAndBroadcastState } from "@/lib/state-snapshot";
import { handleAdminRoundAction } from "./handler";

export async function POST(req: Request) {
  const denied = await requireAdmin();
  if (denied) return denied;

  try {
    const body = (await req.json()) as {
      action?: unknown;
      points?: unknown;
      penalty?: unknown;
      queueId?: unknown;
      closeRound?: unknown;
    };
    const supabase = getSupabaseAdmin();
    return handleAdminRoundAction(body, {
      rpc: (fn, args) => (args ? supabase.rpc(fn, args) : supabase.rpc(fn)),
      broadcast: fetchAndBroadcastState,
    });
  } catch {
    return NextResponse.json({ ok: false, code: "BAD_JSON" }, { status: 400 });
  }
}
