import { NextResponse } from "next/server";
import { requireAdmin } from "@/lib/route-auth";
import { getSupabaseAdmin } from "@/lib/supabase-server";
import { fetchAndBroadcastState } from "@/lib/state-snapshot";
import { handleAdminSettingsPatch } from "./handler";

export async function PATCH(req: Request) {
  const denied = await requireAdmin();
  if (denied) return denied;

  try {
    const body = (await req.json()) as Record<string, unknown>;
    const supabase = getSupabaseAdmin();
    return handleAdminSettingsPatch(body, {
      rpc: (fn, args) => supabase.rpc(fn, args),
      broadcast: fetchAndBroadcastState,
    });
  } catch {
    return NextResponse.json({ ok: false, code: "BAD_JSON" }, { status: 400 });
  }
}
