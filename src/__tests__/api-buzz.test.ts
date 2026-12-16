import { describe, expect, it, vi } from "vitest";
import { handleBuzzRequest } from "@/app/api/buzz/handler";
import { createPlayerToken } from "@/lib/admin-auth";

describe("handleBuzzRequest", () => {
  const secret = "test-secret-key-32-chars-minimum";
  const playerId = "11111111-1111-4111-8111-111111111111";
  const playerToken = createPlayerToken(playerId, secret);

  it("rejects missing or invalid fields with 400", async () => {
    const res = await handleBuzzRequest(
      { playerId: "not-a-uuid", roundId: 1, attemptNo: 1, playerToken },
      { rpc: vi.fn(), broadcast: vi.fn(), fetchState: vi.fn(), verifyToken: () => true }
    );
    expect(res.status).toBe(400);
  });

  it("rejects invalid playerToken with 401", async () => {
    const res = await handleBuzzRequest(
      { playerId, roundId: 1, attemptNo: 1, playerToken: "forged" },
      { rpc: vi.fn(), broadcast: vi.fn(), fetchState: vi.fn(), verifyToken: () => false }
    );
    expect(res.status).toBe(401);
  });

  it("broadcasts updated state when shouldBroadcast is true", async () => {
    const rpc = vi.fn().mockResolvedValue({
      data: { ok: true, isWinner: true, queued: true, rank: 1, deltaMs: 0, shouldBroadcast: true },
      error: null,
    });
    const broadcast = vi.fn().mockResolvedValue({ roundId: 1, status: "LOCKED_WINNER" });

    const res = await handleBuzzRequest(
      { playerId, roundId: 1, attemptNo: 1, playerToken },
      { rpc, broadcast, fetchState: vi.fn(), verifyToken: () => true }
    );
    expect(res.status).toBe(200);
    expect(broadcast).toHaveBeenCalledTimes(1);
  });

  it("skips Realtime broadcast when rank > 15 (shouldBroadcast is false) while returning personal rank", async () => {
    const rpc = vi.fn().mockResolvedValue({
      data: { ok: true, isWinner: false, queued: true, rank: 22, deltaMs: 640, shouldBroadcast: false },
      error: null,
    });
    const broadcast = vi.fn();
    const fetchState = vi.fn().mockResolvedValue({ roundId: 1, status: "OPEN" });

    const res = await handleBuzzRequest(
      { playerId, roundId: 1, attemptNo: 1, playerToken },
      { rpc, broadcast, fetchState, verifyToken: () => true }
    );
    const json = await res.json();
    expect(res.status).toBe(200);
    expect(broadcast).not.toHaveBeenCalled();
    expect(fetchState).toHaveBeenCalledTimes(1);
    expect(json.rank).toBe(22);
    expect(json.deltaMs).toBe(640);
  });

  it("returns fresh state without broadcasting when buzz was rejected as SPAM_COOLDOWN", async () => {
    const rpc = vi.fn().mockResolvedValue({
      data: { ok: false, code: "SPAM_COOLDOWN", cooldownMs: 3000 },
      error: null,
    });
    const broadcast = vi.fn();
    const fetchState = vi.fn().mockResolvedValue({ roundId: 1, status: "LOCKED" });

    const res = await handleBuzzRequest(
      { playerId, roundId: 1, attemptNo: 1, playerToken },
      { rpc, broadcast, fetchState, verifyToken: () => true }
    );
    const json = await res.json();
    expect(res.status).toBe(200);
    expect(broadcast).not.toHaveBeenCalled();
    expect(json.code).toBe("SPAM_COOLDOWN");
    expect(json.cooldownMs).toBe(3000);
  });
});
