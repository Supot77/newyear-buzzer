import type { PlayerSession, PlayerViewMode, PublicGameState, SoloScoreEntry } from "@/types/game";

export function getDisplaySoloEntries(entries: SoloScoreEntry[], hideScores: boolean): SoloScoreEntry[] {
  if (!hideScores) return entries;
  return [...entries].sort((a, b) => {
    const byName = a.nickname.localeCompare(b.nickname, "th");
    return byName !== 0 ? byName : a.playerTag.localeCompare(b.playerTag);
  });
}

export interface DeriveViewOptions {
  isSpamLocked?: boolean;
}

export function derivePlayerViewMode(
  state: PublicGameState,
  player: PlayerSession | null,
  hasPressedThisAttempt: boolean,
  options: DeriveViewOptions = {}
): PlayerViewMode {
  if (!player) {
    return "JOIN";
  }

  const playMode = state.config?.playMode ?? "TEAM";
  const buzzMode = state.config?.buzzMode ?? "CLASSIC_LOCK";
  const eliminatedPlayers = state.eliminatedPlayerTags ?? [];

  if (state.status === "LOCKED_WINNER") {
    if (state.activePlayerTag && state.activePlayerTag === player.playerTag) {
      return "ACTIVE_SELF";
    }
    if (playMode === "TEAM" && state.activeYearId === player.yearId) {
      return "ACTIVE_TEAMMATE";
    }
    if (eliminatedPlayers.includes(player.playerTag)) {
      return "ELIMINATED_PLAYER";
    }
    if (playMode === "TEAM" && state.eliminatedYearIds.includes(player.yearId)) {
      return "ELIMINATED_YEAR";
    }
    return "LOCKED_OTHER";
  }

  if (eliminatedPlayers.includes(player.playerTag)) {
    return "ELIMINATED_PLAYER";
  }
  if (playMode === "TEAM" && state.eliminatedYearIds.includes(player.yearId)) {
    return "ELIMINATED_YEAR";
  }

  if (buzzMode === "SPEED_QUEUE") {
    if (hasPressedThisAttempt && (state.status === "OPEN" || state.queueVisible)) {
      return "SPEED_RANKED";
    }
    if (options.isSpamLocked) {
      return "SPAM_COOLDOWN";
    }
    return state.status === "OPEN" ? "OPEN" : "LOCKED";
  }

  if (options.isSpamLocked) {
    return "SPAM_COOLDOWN";
  }

  if (state.status === "OPEN") {
    return hasPressedThisAttempt ? "PRESSED_WAITING" : "OPEN";
  }

  return "LOCKED";
}
