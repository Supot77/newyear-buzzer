import { describe, expect, it, vi } from "vitest";
import { handleAdminRoundAction } from "@/app/api/admin/round/handler";

describe("handleAdminRoundAction", () => {
  it("dispatches reset_counter, lock, undo, select_queue, wrong, and multi-award correct", async () => {
    const rpc = vi.fn().mockResolvedValue({ data: { ok: true }, error: null });
    const broadcast = vi.fn().mockResolvedValue({ roundId: 1, attemptNo: 1, status: "LOCKED" });

    await handleAdminRoundAction({ action: "reset_counter" }, { rpc, broadcast });
    expect(rpc).toHaveBeenLastCalledWith("admin_reset_round_counter", undefined);

    await handleAdminRoundAction({ action: "lock" }, { rpc, broadcast });
    expect(rpc).toHaveBeenLastCalledWith("admin_lock_round", undefined);

    await handleAdminRoundAction({ action: "undo" }, { rpc, broadcast });
    expect(rpc).toHaveBeenLastCalledWith("admin_undo_last", undefined);

    await handleAdminRoundAction({ action: "select_queue", queueId: 42 }, { rpc, broadcast });
    expect(rpc).toHaveBeenLastCalledWith("admin_select_queue_entry", { p_queue_id: 42 });

    await handleAdminRoundAction({ action: "wrong", penalty: 2 }, { rpc, broadcast });
    expect(rpc).toHaveBeenLastCalledWith("admin_mark_wrong", { p_penalty: 2 });

    await handleAdminRoundAction(
      { action: "correct", queueId: 9, closeRound: false },
      { rpc, broadcast }
    );
    expect(rpc).toHaveBeenLastCalledWith("admin_mark_correct", {
      p_points: null,
      p_queue_id: 9,
      p_close_round: false,
    });
  });

  it("rejects select_queue without valid queueId and unknown actions with 400", async () => {
    const badSelect = await handleAdminRoundAction(
      { action: "select_queue" },
      { rpc: vi.fn(), broadcast: vi.fn() }
    );
    expect(badSelect.status).toBe(400);

    const res = await handleAdminRoundAction(
      { action: "unknown_action" },
      { rpc: vi.fn(), broadcast: vi.fn() }
    );
    expect(res.status).toBe(400);
  });
});
