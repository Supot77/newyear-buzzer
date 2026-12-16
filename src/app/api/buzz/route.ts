import { NextResponse } from "next/server";
import { getAdminSecret, verifyPlayerToken } from "@/lib/admin-auth";
import { getSupabaseAdmin } from "@/lib/supabase-server";
import { fetchAndBroadcastState, fetchPublicState } from "@/lib/state-snapshot";
import { handleBuzzRequest } from "./handler";

export async function POST(req: Request) {
  try {
    const body = await req.json();
    const supabase = getSupabaseAdmin();
    const secret = getAdminSecret();
    return handleBuzzRequest(body, {
      rpc: (fn, args) => supabase.rpc(fn, args),
      broadcast: fetchAndBroadcastState,
      fetchState: fetchPublicState,
      verifyToken: (playerId, token) => verifyPlayerToken(playerId, token, secret),
    });
  } catch {
    return NextResponse.json({ ok: false, code: "BAD_JSON" }, { status: 400 });
  }
}
