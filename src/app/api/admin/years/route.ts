import { NextResponse } from "next/server";
import { requireAdmin } from "@/lib/route-auth";
import { getSupabaseAdmin } from "@/lib/supabase-server";
import { fetchAndBroadcastState } from "@/lib/state-snapshot";

const HEX_COLOR_RE = /^#[0-9a-fA-F]{6}$/;

export async function POST(req: Request) {
  const denied = await requireAdmin();
  if (denied) return denied;

  try {
    const body = (await req.json()) as { label?: string; colorHex?: string; maxPlayers?: number | null };
    if (!body.label?.trim()) {
      return NextResponse.json({ ok: false, code: "INVALID_LABEL" }, { status: 400 });
    }
    const maxPlayers =
      body.maxPlayers === null
        ? null
        : typeof body.maxPlayers === "number" && Number.isInteger(body.maxPlayers) && body.maxPlayers > 0
          ? body.maxPlayers
          : 30;
    const colorHex = typeof body.colorHex === "string" && HEX_COLOR_RE.test(body.colorHex) ? body.colorHex : "#2563eb";

    const supabase = getSupabaseAdmin();
    const id = `y_${Date.now().toString(36)}`;
    const { error } = await supabase.from("years").insert({
      id,
      label: body.label.trim(),
      color_hex: colorHex,
      sort_order: 99,
      max_players: maxPlayers,
    });

    if (error) return NextResponse.json({ ok: false, error: error.message }, { status: 500 });
    await supabase.rpc("bump_game_state_version");
    const state = await fetchAndBroadcastState();
    return NextResponse.json({ ok: true, state });
  } catch {
    return NextResponse.json({ ok: false, code: "BAD_JSON" }, { status: 400 });
  }
}

export async function PATCH(req: Request) {
  const denied = await requireAdmin();
  if (denied) return denied;

  try {
    const body = (await req.json()) as {
      yearId?: string;
      label?: string;
      colorHex?: unknown;
      scoreDelta?: unknown;
      score?: unknown;
      maxPlayers?: unknown;
    };

    if (!body.yearId) {
      return NextResponse.json({ ok: false, code: "MISSING_YEAR_ID" }, { status: 400 });
    }

    const updateMax = body.maxPlayers !== undefined;
    let maxPlayers: number | null = null;
    if (updateMax && body.maxPlayers !== null) {
      if (typeof body.maxPlayers !== "number" || !Number.isInteger(body.maxPlayers) || body.maxPlayers <= 0) {
        return NextResponse.json({ ok: false, code: "INVALID_MAX_PLAYERS" }, { status: 400 });
      }
      maxPlayers = body.maxPlayers;
    }

    const scoreDelta =
      typeof body.scoreDelta === "number" && Number.isInteger(body.scoreDelta) ? body.scoreDelta : null;
    const score = typeof body.score === "number" && Number.isInteger(body.score) ? body.score : null;
    const colorHex =
      typeof body.colorHex === "string" && HEX_COLOR_RE.test(body.colorHex) ? body.colorHex : null;

    const supabase = getSupabaseAdmin();
    const { data, error } = await supabase.rpc("admin_update_year", {
      p_year_id: body.yearId,
      p_label: typeof body.label === "string" ? body.label : null,
      p_score_delta: scoreDelta,
      p_score: score,
      p_update_max_players: updateMax,
      p_max_players: maxPlayers,
      p_color_hex: colorHex,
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
  const yearId = searchParams.get("yearId");
  if (!yearId) return NextResponse.json({ ok: false, code: "MISSING_YEAR_ID" }, { status: 400 });

  const supabase = getSupabaseAdmin();
  const { error } = await supabase.from("years").delete().eq("id", yearId);
  if (error) return NextResponse.json({ ok: false, error: error.message }, { status: 500 });

  await supabase.rpc("bump_game_state_version");
  const state = await fetchAndBroadcastState();
  return NextResponse.json({ ok: true, state });
}
