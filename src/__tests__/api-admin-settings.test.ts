import { describe, expect, it, vi } from "vitest";
import { handleAdminSettingsPatch } from "@/app/api/admin/settings/handler";

describe("handleAdminSettingsPatch", () => {
  it("merges preset patch with explicit overrides and calls admin_update_settings", async () => {
    const rpc = vi.fn().mockResolvedValue({ data: { ok: true, roundReset: false }, error: null });
    const broadcast = vi.fn().mockResolvedValue({ stateVersion: 2 });

    const res = await handleAdminSettingsPatch(
      { presetId: "steal_penalty", roundPoints: 3 },
      { rpc, broadcast }
    );
    expect(res.status).toBe(200);
    expect(rpc).toHaveBeenCalledWith("admin_update_settings", {
      p_patch: {
        playMode: "TEAM",
        buzzMode: "CLASSIC_LOCK",
        wrongAction: "ELIMINATE_PLAYER",
        roundPoints: 3,
        bonusMultiplier: 1,
        wrongPenalty: 1,
      },
    });
    expect(broadcast).toHaveBeenCalledTimes(1);
  });

  it("rejects unknown presetId or empty patch with 400", async () => {
    const badPreset = await handleAdminSettingsPatch(
      { presetId: "nonexistent" },
      { rpc: vi.fn(), broadcast: vi.fn() }
    );
    expect(badPreset.status).toBe(400);

    const empty = await handleAdminSettingsPatch({}, { rpc: vi.fn(), broadcast: vi.fn() });
    expect(empty.status).toBe(400);
  });

  it("rejects malformed primitive types before calling Postgres RPC", async () => {
    const rpc = vi.fn();
    const badPoints = await handleAdminSettingsPatch({ roundPoints: "abc" }, { rpc, broadcast: vi.fn() });
    expect(badPoints.status).toBe(400);

    const badBonus = await handleAdminSettingsPatch({ bonusMultiplier: 3 }, { rpc, broadcast: vi.fn() });
    expect(badBonus.status).toBe(400);

    const badBool = await handleAdminSettingsPatch({ hideScores: "yes" }, { rpc, broadcast: vi.fn() });
    expect(badBool.status).toBe(400);

    expect(rpc).not.toHaveBeenCalled();
  });
});
