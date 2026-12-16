import { describe, expect, it } from "vitest";
import { derivePlayerViewMode, getDisplaySoloEntries } from "@/lib/game-view";
import { DEFAULT_GAME_CONFIG, type PlayerSession, type PublicGameState, type SoloScoreEntry } from "@/types/game";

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
  years: [
    { id: "y1", label: "ปี 1", colorHex: "#dc2626", sortOrder: 1, score: 0, maxPlayers: 30, playerCount: 5 },
    { id: "y2", label: "ปี 2", colorHex: "#16a34a", sortOrder: 2, score: 1, maxPlayers: 30, playerCount: 5 },
  ],
  queue: [],
  soloLeaderboard: [],
  soloActiveScores: {},
  updatedAt: "2026-12-08T15:00:00Z",
};

const playerFah: PlayerSession = { id: "p-fah", nickname: "น้องฟ้า", yearId: "y2", playerTag: "tag-fah", playerToken: "tok-fah" };
const playerMin: PlayerSession = { id: "p-min", nickname: "น้องมิน", yearId: "y2", playerTag: "tag-min", playerToken: "tok-min" };
const playerTon: PlayerSession = { id: "p-ton", nickname: "น้องต้น", yearId: "y1", playerTag: "tag-ton", playerToken: "tok-ton" };

describe("derivePlayerViewMode", () => {
  it("returns JOIN when player session is null", () => {
    expect(derivePlayerViewMode(baseState, null, false)).toBe("JOIN");
  });

  it("returns ACTIVE_SELF / ACTIVE_TEAMMATE / LOCKED_OTHER in TEAM mode", () => {
    const wonState: PublicGameState = {
      ...baseState,
      status: "LOCKED_WINNER",
      activeYearId: "y2",
      activeYearLabel: "ปี 2",
      activePlayerTag: "tag-fah",
      activePlayerName: "น้องฟ้า",
    };
    expect(derivePlayerViewMode(wonState, playerFah, true)).toBe("ACTIVE_SELF");
    expect(derivePlayerViewMode(wonState, playerMin, false)).toBe("ACTIVE_TEAMMATE");
    expect(derivePlayerViewMode(wonState, playerTon, false)).toBe("LOCKED_OTHER");
  });

  it("returns LOCKED_OTHER (not ACTIVE_TEAMMATE) for same-group player in SOLO mode", () => {
    const soloWon: PublicGameState = {
      ...baseState,
      config: { ...DEFAULT_GAME_CONFIG, playMode: "SOLO" },
      status: "LOCKED_WINNER",
      activeYearId: "y2",
      activeYearLabel: "ปี 2",
      activePlayerTag: "tag-fah",
      activePlayerName: "น้องฟ้า",
    };
    expect(derivePlayerViewMode(soloWon, playerFah, true)).toBe("ACTIVE_SELF");
    expect(derivePlayerViewMode(soloWon, playerMin, false)).toBe("LOCKED_OTHER");
  });

  it("distinguishes ELIMINATED_PLAYER vs ELIMINATED_YEAR", () => {
    const elimPlayerState: PublicGameState = {
      ...baseState,
      status: "OPEN",
      eliminatedPlayerTags: ["tag-fah"],
    };
    expect(derivePlayerViewMode(elimPlayerState, playerFah, false)).toBe("ELIMINATED_PLAYER");
    expect(derivePlayerViewMode(elimPlayerState, playerMin, false)).toBe("OPEN");

    const elimYearState: PublicGameState = {
      ...baseState,
      status: "OPEN",
      eliminatedYearIds: ["y2"],
    };
    expect(derivePlayerViewMode(elimYearState, playerFah, false)).toBe("ELIMINATED_YEAR");
    expect(derivePlayerViewMode(elimYearState, playerTon, false)).toBe("OPEN");
  });

  it("returns SPAM_COOLDOWN when locked by anti-spam even if round opens", () => {
    const openState: PublicGameState = { ...baseState, status: "OPEN" };
    expect(derivePlayerViewMode(openState, playerTon, false, { isSpamLocked: true })).toBe("SPAM_COOLDOWN");
  });

  it("returns SPEED_RANKED in SPEED_QUEUE after pressing and keeps showing rank when locked for grading", () => {
    const speedOpen: PublicGameState = {
      ...baseState,
      config: { ...DEFAULT_GAME_CONFIG, buzzMode: "SPEED_QUEUE" },
      status: "OPEN",
      queueVisible: true,
    };
    expect(derivePlayerViewMode(speedOpen, playerTon, true)).toBe("SPEED_RANKED");
    expect(derivePlayerViewMode(speedOpen, playerFah, false)).toBe("OPEN");

    const speedLockedGrading: PublicGameState = { ...speedOpen, status: "LOCKED", queueVisible: true };
    expect(derivePlayerViewMode(speedLockedGrading, playerTon, true)).toBe("SPEED_RANKED");
    expect(derivePlayerViewMode(speedLockedGrading, playerFah, false)).toBe("LOCKED");
  });
});

describe("getDisplaySoloEntries", () => {
  const entries: SoloScoreEntry[] = [
    { playerTag: "t1", nickname: "ข้าวฟ่าง", yearId: "y1", yearLabel: "ทีม 1", yearColorHex: "#dc2626", score: 10 },
    { playerTag: "t2", nickname: "ก้อง", yearId: "y2", yearLabel: "ทีม 2", yearColorHex: "#16a34a", score: 5 },
    { playerTag: "t3", nickname: "จูน", yearId: "y1", yearLabel: "ทีม 1", yearColorHex: "#dc2626", score: 2 },
  ];

  it("preserves score order when hideScores is false and neutralizes rank order when true", () => {
    expect(getDisplaySoloEntries(entries, false).map((e) => e.playerTag)).toEqual(["t1", "t2", "t3"]);
    expect(getDisplaySoloEntries(entries, true).map((e) => e.nickname)).toEqual(["ก้อง", "ข้าวฟ่าง", "จูน"]);
  });
});
