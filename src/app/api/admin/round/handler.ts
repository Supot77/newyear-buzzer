import { NextResponse } from "next/server";
import type { PublicGameState } from "@/types/game";

export type RoundAction =
  | "open"
  | "reopen_remaining"
  | "lock"
  | "select_queue"
  | "correct"
  | "wrong"
  | "next_year"
  | "reset"
  | "reset_counter"
  | "undo";

export interface RoundDeps {
  rpc: (
    fn: string,
    args?: Record<string, unknown>
  ) => PromiseLike<{
    data: { ok?: boolean; code?: string; hasNext?: boolean; awardedPoints?: number; undoneAction?: string } | null;
    error: { message: string } | null;
  }>;
  broadcast: () => Promise<PublicGameState>;
}

export async function handleAdminRoundAction(
  body: {
    action?: unknown;
    points?: unknown;
    penalty?: unknown;
    queueId?: unknown;
    closeRound?: unknown;
  },
  deps: RoundDeps
): Promise<NextResponse> {
  const points =
    typeof body.points === "number" && Number.isInteger(body.points) && body.points >= 0
      ? body.points
      : null;
  const penalty =
    typeof body.penalty === "number" && Number.isInteger(body.penalty) && body.penalty >= 0
      ? body.penalty
      : null;
  const queueId =
    typeof body.queueId === "number" && Number.isInteger(body.queueId) && body.queueId > 0
      ? body.queueId
      : null;
  const closeRound = typeof body.closeRound === "boolean" ? body.closeRound : true;

  let rpcResult: {
    data: { ok?: boolean; code?: string; hasNext?: boolean; awardedPoints?: number; undoneAction?: string } | null;
    error: { message: string } | null;
  };

  switch (body.action) {
    case "open":
      rpcResult = await deps.rpc("admin_open_round", { p_keep_eliminated: false });
      break;
    case "reopen_remaining":
      rpcResult = await deps.rpc("admin_open_round", { p_keep_eliminated: true });
      break;
    case "lock":
      rpcResult = await deps.rpc("admin_lock_round", undefined);
      break;
    case "select_queue":
      if (queueId === null) {
        return NextResponse.json({ ok: false, code: "MISSING_QUEUE_ID" }, { status: 400 });
      }
      rpcResult = await deps.rpc("admin_select_queue_entry", { p_queue_id: queueId });
      break;
    case "correct":
      rpcResult = await deps.rpc("admin_mark_correct", {
        p_points: points,
        p_queue_id: queueId,
        p_close_round: closeRound,
      });
      break;
    case "wrong":
    case "next_year":
      rpcResult = await deps.rpc("admin_mark_wrong", { p_penalty: penalty });
      break;
    case "reset":
      rpcResult = await deps.rpc("admin_reset_round", undefined);
      break;
    case "reset_counter":
      rpcResult = await deps.rpc("admin_reset_round_counter", undefined);
      break;
    case "undo":
      rpcResult = await deps.rpc("admin_undo_last", undefined);
      break;
    default:
      return NextResponse.json({ ok: false, code: "INVALID_ACTION" }, { status: 400 });
  }

  if (rpcResult.error) {
    return NextResponse.json({ ok: false, error: rpcResult.error.message }, { status: 500 });
  }

  if (rpcResult.data && rpcResult.data.ok === false) {
    return NextResponse.json({ ok: false, code: rpcResult.data.code || "ACTION_REJECTED" }, { status: 400 });
  }

  const state = await deps.broadcast();
  return NextResponse.json({ ok: true, result: rpcResult.data, state });
}
