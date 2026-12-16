import { DEFAULT_GAME_CONFIG, type PublicGameState, type QueueEntry } from "@/types/game";

export function normalizePublicGameState(raw: unknown): PublicGameState {
  const obj = (raw && typeof raw === "object" ? raw : {}) as Partial<PublicGameState>;
  const rawQueue = Array.isArray(obj.queue) ? obj.queue : [];

  const queue: QueueEntry[] = rawQueue.map((item, idx) => {
    const q = (item && typeof item === "object" ? item : {}) as Partial<QueueEntry>;
    return {
      id: typeof q.id === "number" ? q.id : idx + 1,
      rank: typeof q.rank === "number" ? q.rank : idx + 1,
      yearId: typeof q.yearId === "string" ? q.yearId : "",
      yearLabel: typeof q.yearLabel === "string" ? q.yearLabel : "",
      yearColorHex: typeof q.yearColorHex === "string" ? q.yearColorHex : "#2563eb",
      playerTag: typeof q.playerTag === "string" ? q.playerTag : "",
      nickname: typeof q.nickname === "string" ? q.nickname : "",
      pressedAt: typeof q.pressedAt === "string" ? q.pressedAt : "",
      deltaMs: typeof q.deltaMs === "number" ? q.deltaMs : 0,
      consumed: Boolean(q.consumed),
      awarded: Boolean(q.awarded),
    };
  });

  return {
    stateVersion: typeof obj.stateVersion === "number" ? obj.stateVersion : 0,
    roundId: typeof obj.roundId === "number" ? obj.roundId : 1,
    attemptNo: typeof obj.attemptNo === "number" ? obj.attemptNo : 1,
    status: obj.status === "OPEN" || obj.status === "LOCKED_WINNER" ? obj.status : "LOCKED",
    queueVisible: Boolean(obj.queueVisible),
    queueTotalCount: typeof obj.queueTotalCount === "number" ? obj.queueTotalCount : queue.length,
    canUndo: Boolean(obj.canUndo),
    activeYearId: typeof obj.activeYearId === "string" ? obj.activeYearId : null,
    activeYearLabel: typeof obj.activeYearLabel === "string" ? obj.activeYearLabel : null,
    activePlayerTag: typeof obj.activePlayerTag === "string" ? obj.activePlayerTag : null,
    activePlayerName: typeof obj.activePlayerName === "string" ? obj.activePlayerName : null,
    eliminatedYearIds: Array.isArray(obj.eliminatedYearIds) ? obj.eliminatedYearIds : [],
    eliminatedPlayerTags: Array.isArray(obj.eliminatedPlayerTags) ? obj.eliminatedPlayerTags : [],
    config: {
      ...DEFAULT_GAME_CONFIG,
      ...(obj.config && typeof obj.config === "object" ? obj.config : {}),
    },
    years: Array.isArray(obj.years) ? obj.years : [],
    queue,
    soloLeaderboard: Array.isArray(obj.soloLeaderboard) ? obj.soloLeaderboard : [],
    soloActiveScores:
      obj.soloActiveScores && typeof obj.soloActiveScores === "object" ? obj.soloActiveScores : {},
    updatedAt: typeof obj.updatedAt === "string" ? obj.updatedAt : new Date(0).toISOString(),
  };
}

export function isNewerOrEqualState(prev: PublicGameState | null, next: PublicGameState): boolean {
  if (!prev) return true;

  if (
    typeof prev.stateVersion === "number" &&
    typeof next.stateVersion === "number" &&
    prev.stateVersion !== next.stateVersion
  ) {
    return next.stateVersion > prev.stateVersion;
  }

  if (next.roundId !== prev.roundId) return next.roundId > prev.roundId;
  if (next.attemptNo !== prev.attemptNo) return next.attemptNo > prev.attemptNo;

  const prevMs = Date.parse(prev.updatedAt);
  const nextMs = Date.parse(next.updatedAt);
  if (!Number.isNaN(prevMs) && !Number.isNaN(nextMs) && nextMs !== prevMs) {
    return nextMs > prevMs;
  }

  return next.queue.length >= prev.queue.length;
}
