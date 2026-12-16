import { NextResponse } from "next/server";
import type { PublicGameState } from "@/types/game";

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export interface BuzzRpcData {
  ok: boolean;
  isWinner?: boolean;
  queued?: boolean;
  rank?: number | null;
  deltaMs?: number;
  shouldBroadcast?: boolean;
  cooldownMs?: number;
  code?: string;
}

export interface BuzzDeps {
  rpc: (
    fn: string,
    args: { p_player_id: string; p_round_id: number; p_attempt_no: number }
  ) => PromiseLike<{
    data: BuzzRpcData | null;
    error: { message: string } | null;
  }>;
  broadcast: () => Promise<PublicGameState>;
  fetchState: () => Promise<PublicGameState>;
  verifyToken: (playerId: string, token: string | undefined) => boolean;
}

export async function handleBuzzRequest(
  body: { playerId?: unknown; roundId?: unknown; attemptNo?: unknown; playerToken?: unknown },
  deps: BuzzDeps
): Promise<NextResponse> {
  if (
    typeof body.playerId !== "string" ||
    !UUID_RE.test(body.playerId) ||
    typeof body.roundId !== "number" ||
    !Number.isInteger(body.roundId) ||
    typeof body.attemptNo !== "number" ||
    !Number.isInteger(body.attemptNo)
  ) {
    return NextResponse.json({ ok: false, code: "INVALID_BODY" }, { status: 400 });
  }

  const token = typeof body.playerToken === "string" ? body.playerToken : undefined;
  if (!deps.verifyToken(body.playerId, token)) {
    return NextResponse.json({ ok: false, code: "UNAUTHORIZED_PLAYER" }, { status: 401 });
  }

  const { data, error } = await deps.rpc("submit_buzz", {
    p_player_id: body.playerId,
    p_round_id: body.roundId,
    p_attempt_no: body.attemptNo,
  });

  if (error || !data) {
    return NextResponse.json({ ok: false, error: error?.message || "RPC_ERROR" }, { status: 500 });
  }

  const shouldBroadcast =
    data.ok &&
    (typeof data.shouldBroadcast === "boolean" ? data.shouldBroadcast : Boolean(data.isWinner || data.queued));

  const state = shouldBroadcast ? await deps.broadcast() : await deps.fetchState();

  return NextResponse.json({ ...data, state });
}
