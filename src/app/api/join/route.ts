import { NextResponse } from "next/server";
import { createPlayerToken, getAdminSecret, verifyPlayerToken } from "@/lib/admin-auth";
import { getSupabaseAdmin } from "@/lib/supabase-server";
import { fetchPublicState } from "@/lib/state-snapshot";

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export async function POST(req: Request) {
  try {
    const body = (await req.json()) as {
      nickname?: string;
      yearId?: string;
      existingPlayerId?: string | null;
      existingPlayerToken?: string | null;
    };

    if (!body.nickname || !body.yearId) {
      return NextResponse.json({ ok: false, code: "MISSING_FIELDS" }, { status: 400 });
    }

    const secret = getAdminSecret();
    let verifiedExistingId: string | null = null;
    if (body.existingPlayerId) {
      if (!UUID_RE.test(body.existingPlayerId)) {
        return NextResponse.json({ ok: false, code: "INVALID_PLAYER_ID" }, { status: 400 });
      }
      if (!verifyPlayerToken(body.existingPlayerId, body.existingPlayerToken, secret)) {
        return NextResponse.json({ ok: false, code: "UNAUTHORIZED_PLAYER" }, { status: 401 });
      }
      verifiedExistingId = body.existingPlayerId;
    }

    const supabase = getSupabaseAdmin();
    const { data, error } = await supabase.rpc("join_player", {
      p_nickname: body.nickname,
      p_year_id: body.yearId,
      p_existing_player_id: verifiedExistingId,
    });

    if (error || !data) {
      return NextResponse.json({ ok: false, error: error?.message || "JOIN_FAILED" }, { status: 500 });
    }

    const result = data as {
      ok: boolean;
      code?: string;
      player?: { id: string; nickname: string; yearId: string; playerTag: string };
      currentCount?: number;
      maxPlayers?: number;
    };
    if (!result.ok || !result.player) {
      const status =
        result.code === "JOIN_LOCKED" ? 403 : result.code === "YEAR_FULL" ? 409 : 400;
      return NextResponse.json(result, { status });
    }

    const playerToken = createPlayerToken(result.player.id, secret);
    const state = await fetchPublicState();
    return NextResponse.json({
      ok: true,
      player: { ...result.player, playerToken },
      state,
    });
  } catch {
    return NextResponse.json({ ok: false, code: "BAD_JSON" }, { status: 400 });
  }
}
