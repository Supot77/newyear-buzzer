import { NextResponse } from "next/server";
import { requireAdmin } from "@/lib/route-auth";
import { getSupabaseAdmin } from "@/lib/supabase-server";
import { fetchAndBroadcastState } from "@/lib/state-snapshot";

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export async function GET() {
  const denied = await requireAdmin();
  if (denied) return denied;

  const supabase = getSupabaseAdmin();
  const { data, error } = await supabase
    .from("players")
    .select("id, nickname, year_id, score, created_at")
    .order("score", { ascending: false })
    .order("created_at", { ascending: true });

  if (error) return NextResponse.json({ ok: false, error: error.message }, { status: 500 });
  return NextResponse.json({ ok: true, players: data });
}

export async function PATCH(req: Request) {
  const denied = await requireAdmin();
  if (denied) return denied;

  try {
    const body = (await req.json()) as {
      playerId?: unknown;
      scoreDelta?: unknown;
      score?: unknown;
    };

    if (typeof body.playerId !== "string" || !UUID_RE.test(body.playerId)) {
      return NextResponse.json({ ok: false, code: "INVALID_PLAYER_ID" }, { status: 400 });
    }

    const scoreDelta =
      typeof body.scoreDelta === "number" && Number.isInteger(body.scoreDelta) ? body.scoreDelta : null;
    const score = typeof body.score === "number" && Number.isInteger(body.score) ? body.score : null;

    if (scoreDelta === null && score === null) {
      return NextResponse.json({ ok: false, code: "MISSING_SCORE_CHANGE" }, { status: 400 });
    }

    const supabase = getSupabaseAdmin();
    const { data, error } = await supabase.rpc("admin_update_player_score", {
      p_player_id: body.playerId,
      p_score_delta: scoreDelta,
      p_score: score,
    });

    if (error) return NextResponse.json({ ok: false, error: error.message }, { status: 500 });
    const resObj = data as { ok?: boolean; code?: string } | null;
    if (resObj && resObj.ok === false) {
      return NextResponse.json(resObj, { status: 404 });
    }

    const state = await fetchAndBroadcastState();
    return NextResponse.json({ ok: true, state });
  } catch {
    return NextResponse.json({ ok: false, code: "BAD_JSON" }, { status: 400 });
  }
}

export async function DELETE(req: Request) {
  const denied = await requireAdmin();
  if (denied) return denied;

  const { searchParams } = new URL(req.url);
  const playerId = searchParams.get("playerId");
  const scope = searchParams.get("scope");
  const supabase = getSupabaseAdmin();

  if (playerId) {
    const { error } = await supabase.from("players").delete().eq("id", playerId);
    if (error) return NextResponse.json({ ok: false, error: error.message }, { status: 500 });
    await supabase.rpc("bump_game_state_version", { p_clear_undo: true });
  } else if (scope === "players") {
    const { error } = await supabase.from("players").delete().not("id", "is", null);
    if (error) return NextResponse.json({ ok: false, error: error.message }, { status: 500 });
    await supabase.rpc("admin_reset_round", { p_record_undo: false });
  } else if (scope === "scores" || scope === "team_scores" || scope === "solo_scores") {
    if (scope === "scores" || scope === "team_scores") {
      const { error } = await supabase
        .from("years")
        .update({ score: 0, updated_at: new Date().toISOString() })
        .not("id", "is", null);
      if (error) return NextResponse.json({ ok: false, error: error.message }, { status: 500 });
    }
    if (scope === "scores" || scope === "solo_scores") {
      const { error } = await supabase
        .from("players")
        .update({ score: 0 })
        .not("id", "is", null);
      if (error) return NextResponse.json({ ok: false, error: error.message }, { status: 500 });
    }
    await supabase.rpc("bump_game_state_version", { p_clear_undo: true });
  } else {
    return NextResponse.json({ ok: false, code: "INVALID_PARAMS" }, { status: 400 });
  }

  const state = await fetchAndBroadcastState();
  return NextResponse.json({ ok: true, state });
}
