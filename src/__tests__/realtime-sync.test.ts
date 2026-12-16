import { describe, expect, it } from "vitest";
import { isNewerOrEqualState, normalizePublicGameState } from "@/lib/realtime-order";
import { DEFAULT_GAME_CONFIG, type PublicGameState } from "@/types/game";

const mkState = (overrides: Partial<PublicGameState>): PublicGameState => ({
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
  updatedAt: "2026-12-08T15:00:00.000Z",
  ...overrides,
});

describe("isNewerOrEqualState", () => {
  it("accepts any state when prev is null", () => {
    expect(isNewerOrEqualState(null, mkState({}))).toBe(true);
  });

  it("uses stateVersion as primary monotonic order including after reset_counter", () => {
    const round5 = mkState({ stateVersion: 10, roundId: 5, attemptNo: 2 });
    const resetTo1 = mkState({ stateVersion: 11, roundId: 1, attemptNo: 1 });
    const staleVersion = mkState({ stateVersion: 9, roundId: 6, attemptNo: 1 });

    expect(isNewerOrEqualState(round5, resetTo1)).toBe(true);
    expect(isNewerOrEqualState(round5, staleVersion)).toBe(false);
  });

  it("falls back to round/attempt/timestamp when stateVersion matches", () => {
    const current = mkState({ stateVersion: 5, roundId: 2, attemptNo: 1, updatedAt: "2026-12-08T15:00:05.000Z" });
    const olderRound = mkState({ stateVersion: 5, roundId: 1, attemptNo: 3, updatedAt: "2026-12-08T15:00:10.000Z" });
    const olderTs = mkState({ stateVersion: 5, roundId: 2, attemptNo: 1, updatedAt: "2026-12-08T15:00:01.000Z" });
    const newerTs = mkState({ stateVersion: 5, roundId: 2, attemptNo: 1, updatedAt: "2026-12-08T15:00:06.000Z" });

    expect(isNewerOrEqualState(current, olderRound)).toBe(false);
    expect(isNewerOrEqualState(current, olderTs)).toBe(false);
    expect(isNewerOrEqualState(current, newerTs)).toBe(true);
  });
});

describe("normalizePublicGameState", () => {
  it("hydrates safe defaults for legacy pre-004 payloads lacking config and solo fields", () => {
    const legacyPayload = {
      roundId: 2,
      attemptNo: 1,
      status: "LOCKED",
      activeYearId: null,
      activeYearLabel: null,
      activePlayerTag: null,
      activePlayerName: null,
      eliminatedYearIds: [],
      years: [],
      queue: [
        { id: 7, yearId: "y1", yearLabel: "ปี 1", nickname: "เอ", pressedAt: "2026-12-08T15:00:00Z" },
      ],
      updatedAt: "2026-12-08T15:00:00Z",
    };

    const normalized = normalizePublicGameState(legacyPayload);
    expect(normalized.stateVersion).toBe(0);
    expect(normalized.config).toEqual(DEFAULT_GAME_CONFIG);
    expect(normalized.soloLeaderboard).toEqual([]);
    expect(normalized.soloActiveScores).toEqual({});
    expect(normalized.eliminatedPlayerTags).toEqual([]);
    expect(normalized.queue[0].rank).toBe(1);
    expect(normalized.queue[0].deltaMs).toBe(0);
  });
});
