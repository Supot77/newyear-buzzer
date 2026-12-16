import { NextResponse } from "next/server";
import { getPresetById } from "@/lib/presets";
import type { GameConfig, PublicGameState } from "@/types/game";

const ALLOWED_KEYS: Array<keyof GameConfig> = [
  "playMode",
  "buzzMode",
  "wrongAction",
  "roundPoints",
  "bonusMultiplier",
  "wrongPenalty",
  "soloCreditTeam",
  "eventTitle",
  "segmentTitle",
  "groupLabel",
  "hideScores",
  "joinLocked",
  "antiSpamEnabled",
];

function isValidSettingsPatch(patch: Record<string, unknown>): boolean {
  if (patch.playMode !== undefined && patch.playMode !== "TEAM" && patch.playMode !== "SOLO") {
    return false;
  }
  if (patch.buzzMode !== undefined && patch.buzzMode !== "CLASSIC_LOCK" && patch.buzzMode !== "SPEED_QUEUE") {
    return false;
  }
  if (
    patch.wrongAction !== undefined &&
    patch.wrongAction !== "ELIMINATE_GROUP" &&
    patch.wrongAction !== "ELIMINATE_PLAYER" &&
    patch.wrongAction !== "NONE"
  ) {
    return false;
  }
  if (
    patch.roundPoints !== undefined &&
    (typeof patch.roundPoints !== "number" ||
      !Number.isInteger(patch.roundPoints) ||
      patch.roundPoints < 0 ||
      patch.roundPoints > 100)
  ) {
    return false;
  }
  if (patch.bonusMultiplier !== undefined && patch.bonusMultiplier !== 1 && patch.bonusMultiplier !== 2) {
    return false;
  }
  if (
    patch.wrongPenalty !== undefined &&
    (typeof patch.wrongPenalty !== "number" ||
      !Number.isInteger(patch.wrongPenalty) ||
      patch.wrongPenalty < 0 ||
      patch.wrongPenalty > 100)
  ) {
    return false;
  }
  for (const boolKey of ["soloCreditTeam", "hideScores", "joinLocked", "antiSpamEnabled"] as const) {
    if (patch[boolKey] !== undefined && typeof patch[boolKey] !== "boolean") {
      return false;
    }
  }
  for (const strKey of ["eventTitle", "segmentTitle", "groupLabel"] as const) {
    if (patch[strKey] !== undefined && typeof patch[strKey] !== "string") {
      return false;
    }
  }
  return true;
}

export interface SettingsDeps {
  rpc: (
    fn: string,
    args: { p_patch: Record<string, unknown> }
  ) => PromiseLike<{
    data: { ok?: boolean; code?: string; roundReset?: boolean } | null;
    error: { message: string } | null;
  }>;
  broadcast: () => Promise<PublicGameState>;
}

export async function handleAdminSettingsPatch(
  body: Record<string, unknown>,
  deps: SettingsDeps
): Promise<NextResponse> {
  const merged: Record<string, unknown> = {};

  if (body.presetId !== undefined) {
    if (typeof body.presetId !== "string") {
      return NextResponse.json({ ok: false, code: "INVALID_PRESET" }, { status: 400 });
    }
    const preset = getPresetById(body.presetId);
    if (!preset) {
      return NextResponse.json({ ok: false, code: "UNKNOWN_PRESET" }, { status: 400 });
    }
    Object.assign(merged, preset.patch);
  }

  for (const key of ALLOWED_KEYS) {
    if (body[key] !== undefined) {
      merged[key] = body[key];
    }
  }

  if (Object.keys(merged).length === 0) {
    return NextResponse.json({ ok: false, code: "EMPTY_PATCH" }, { status: 400 });
  }

  if (!isValidSettingsPatch(merged)) {
    return NextResponse.json({ ok: false, code: "INVALID_SETTINGS" }, { status: 400 });
  }

  const { data, error } = await deps.rpc("admin_update_settings", { p_patch: merged });
  if (error) {
    return NextResponse.json({ ok: false, error: error.message }, { status: 500 });
  }
  if (data && data.ok === false) {
    return NextResponse.json({ ok: false, code: data.code || "INVALID_SETTINGS" }, { status: 400 });
  }

  const state = await deps.broadcast();
  return NextResponse.json({ ok: true, result: data, state });
}
