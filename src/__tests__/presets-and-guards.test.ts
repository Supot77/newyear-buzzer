import { describe, expect, it } from "vitest";
import {
  GAME_PRESETS,
  formatDeltaSeconds,
  formatRuleSummary,
  getEffectiveRoundPoints,
  getPresetById,
  isStructuralSettingChange,
} from "@/lib/presets";
import { SPAM_COOLDOWN_MS, getRemainingCooldownMs, recordLockedTap } from "@/lib/anti-spam";
import { resolveAdminHotkeyAction } from "@/lib/admin-hotkeys";
import { isSessionInvalidResponse } from "@/lib/player-session";
import { DEFAULT_GAME_CONFIG, type PublicGameState } from "@/types/game";

const baseState: PublicGameState = {
  stateVersion: 1,
  roundId: 1,
  attemptNo: 1,
  status: "LOCKED",
  queueVisible: false,
  queueTotalCount: 0,
  canUndo: false,
  activeYearId: null,
  activeYearLabel: null,
  activePlayerTag: null,
  activePlayerName: null,
  eliminatedYearIds: [],
  eliminatedPlayerTags: [],
  config: DEFAULT_GAME_CONFIG,
  years: [],
  queue: [],
  soloLeaderboard: [],
  soloActiveScores: {},
  updatedAt: "2026-12-13T10:00:00Z",
};

describe("presets helpers", () => {
  it("exposes 4 built-in presets and computes effective round points with bonus x2", () => {
    expect(GAME_PRESETS).toHaveLength(4);
    expect(getPresetById("solo_clash")?.patch.playMode).toBe("SOLO");
    expect(getEffectiveRoundPoints({ ...DEFAULT_GAME_CONFIG, roundPoints: 2, bonusMultiplier: 2 })).toBe(4);
    expect(formatDeltaSeconds(285)).toBe("+0.29 วิ");
    expect(formatRuleSummary({ ...DEFAULT_GAME_CONFIG, roundPoints: 2, bonusMultiplier: 2, wrongPenalty: 1 })).toContain(
      "โบนัส x2"
    );
  });

  it("identifies structural vs live-safe setting changes", () => {
    expect(isStructuralSettingChange(DEFAULT_GAME_CONFIG, { roundPoints: 3, hideScores: true })).toBe(false);
    expect(isStructuralSettingChange(DEFAULT_GAME_CONFIG, { playMode: "SOLO" })).toBe(true);
    expect(isStructuralSettingChange(DEFAULT_GAME_CONFIG, { buzzMode: "SPEED_QUEUE" })).toBe(true);
  });
});

describe("anti-spam 3-second tap guard", () => {
  it("ignores 1-2 taps and triggers 3-second cooldown on 3rd tap within 1.5s", () => {
    const t1 = recordLockedTap([], 1000);
    expect(t1.triggeredCooldownUntil).toBeNull();
    const t2 = recordLockedTap(t1.nextTimestamps, 1400);
    expect(t2.triggeredCooldownUntil).toBeNull();
    const t3 = recordLockedTap(t2.nextTimestamps, 2200);
    expect(t3.triggeredCooldownUntil).toBe(2200 + SPAM_COOLDOWN_MS);
    expect(t3.nextTimestamps).toEqual([]);
  });

  it("drops stale taps older than 1.5s before counting", () => {
    const t1 = recordLockedTap([], 1000);
    const t2 = recordLockedTap(t1.nextTimestamps, 2600);
    const t3 = recordLockedTap(t2.nextTimestamps, 3000);
    expect(t3.triggeredCooldownUntil).toBeNull();
    expect(getRemainingCooldownMs(6000, 4500)).toBe(1500);
    expect(getRemainingCooldownMs(4000, 4500)).toBe(0);
  });
});

describe("admin hotkeys guard", () => {
  it("blocks hotkeys on setup tab or inside typing targets", () => {
    expect(
      resolveAdminHotkeyAction({
        key: " ",
        activeTab: "setup",
        isTypingTarget: false,
        hasModifier: false,
        busy: false,
        state: baseState,
        nowMs: 5000,
        lastOpenAtMs: 0,
      })
    ).toBeNull();

    expect(
      resolveAdminHotkeyAction({
        key: "c",
        activeTab: "live",
        isTypingTarget: true,
        hasModifier: false,
        busy: false,
        state: { ...baseState, status: "LOCKED_WINNER" },
        nowMs: 5000,
        lastOpenAtMs: 0,
      })
    ).toBeNull();
  });

  it("guards Space against double-tap within 1.5s and active non-LOCKED rounds", () => {
    expect(
      resolveAdminHotkeyAction({
        key: " ",
        activeTab: "live",
        isTypingTarget: false,
        hasModifier: false,
        busy: false,
        state: baseState,
        nowMs: 5000,
        lastOpenAtMs: 4000,
      })
    ).toBeNull();

    expect(
      resolveAdminHotkeyAction({
        key: " ",
        activeTab: "live",
        isTypingTarget: false,
        hasModifier: false,
        busy: false,
        state: { ...baseState, status: "OPEN" },
        nowMs: 5000,
        lastOpenAtMs: 0,
      })
    ).toBeNull();

    expect(
      resolveAdminHotkeyAction({
        key: " ",
        activeTab: "live",
        isTypingTarget: false,
        hasModifier: false,
        busy: false,
        state: baseState,
        nowMs: 5000,
        lastOpenAtMs: 3000,
      })
    ).toBe("open");
  });

  it("maps C, X, Z, Esc appropriately by game state", () => {
    expect(
      resolveAdminHotkeyAction({
        key: "c",
        activeTab: "live",
        isTypingTarget: false,
        hasModifier: false,
        busy: false,
        state: { ...baseState, status: "LOCKED_WINNER" },
        nowMs: 5000,
        lastOpenAtMs: 0,
      })
    ).toBe("correct");

    expect(
      resolveAdminHotkeyAction({
        key: "z",
        activeTab: "live",
        isTypingTarget: false,
        hasModifier: false,
        busy: false,
        state: { ...baseState, canUndo: true },
        nowMs: 5000,
        lastOpenAtMs: 0,
      })
    ).toBe("undo");

    expect(
      resolveAdminHotkeyAction({
        key: "Escape",
        activeTab: "live",
        isTypingTarget: false,
        hasModifier: false,
        busy: false,
        state: { ...baseState, status: "OPEN", config: { ...DEFAULT_GAME_CONFIG, buzzMode: "SPEED_QUEUE" } },
        nowMs: 5000,
        lastOpenAtMs: 0,
      })
    ).toBe("lock");
  });

  it("blocks hotkeys on key repeat or when QR modal is open", () => {
    expect(
      resolveAdminHotkeyAction({
        key: "x",
        activeTab: "live",
        isTypingTarget: false,
        hasModifier: false,
        isRepeat: true,
        modalOpen: false,
        busy: false,
        state: { ...baseState, status: "LOCKED_WINNER" },
        nowMs: 5000,
        lastOpenAtMs: 0,
      })
    ).toBeNull();

    expect(
      resolveAdminHotkeyAction({
        key: "Escape",
        activeTab: "live",
        isTypingTarget: false,
        hasModifier: false,
        isRepeat: false,
        modalOpen: true,
        busy: false,
        state: { ...baseState, status: "OPEN" },
        nowMs: 5000,
        lastOpenAtMs: 0,
      })
    ).toBeNull();
  });
});

describe("player session invalidation detection", () => {
  it("treats HTTP 401 or UNAUTHORIZED_PLAYER / PLAYER_NOT_FOUND as invalid session", () => {
    expect(isSessionInvalidResponse(401, "UNAUTHORIZED_PLAYER")).toBe(true);
    expect(isSessionInvalidResponse(401, undefined)).toBe(true);
    expect(isSessionInvalidResponse(200, "PLAYER_NOT_FOUND")).toBe(true);
    expect(isSessionInvalidResponse(409, "YEAR_FULL")).toBe(false);
  });
});
