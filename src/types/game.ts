export type GameStatus = "LOCKED" | "OPEN" | "LOCKED_WINNER";
export type PlayMode = "TEAM" | "SOLO";
export type BuzzMode = "CLASSIC_LOCK" | "SPEED_QUEUE";
export type WrongAction = "ELIMINATE_GROUP" | "ELIMINATE_PLAYER" | "NONE";

export interface GameConfig {
  playMode: PlayMode;
  buzzMode: BuzzMode;
  wrongAction: WrongAction;
  roundPoints: number;
  bonusMultiplier: 1 | 2;
  wrongPenalty: number;
  soloCreditTeam: boolean;
  eventTitle: string;
  segmentTitle: string;
  groupLabel: string;
  hideScores: boolean;
  joinLocked: boolean;
  antiSpamEnabled: boolean;
}

export const DEFAULT_GAME_CONFIG: GameConfig = {
  playMode: "TEAM",
  buzzMode: "CLASSIC_LOCK",
  wrongAction: "ELIMINATE_GROUP",
  roundPoints: 1,
  bonusMultiplier: 1,
  wrongPenalty: 0,
  soloCreditTeam: false,
  eventTitle: "Game Show Buzzer",
  segmentTitle: "",
  groupLabel: "ทีม",
  hideScores: false,
  joinLocked: false,
  antiSpamEnabled: true,
};

export interface YearGroup {
  id: string;
  label: string;
  colorHex: string;
  sortOrder: number;
  score: number;
  maxPlayers: number | null;
  playerCount: number;
}

export interface PlayerSession {
  id: string;
  nickname: string;
  yearId: string;
  playerTag: string;
  playerToken: string;
}

export interface QueueEntry {
  id: number;
  rank: number;
  yearId: string;
  yearLabel: string;
  yearColorHex: string;
  playerTag: string;
  nickname: string;
  pressedAt: string;
  deltaMs: number;
  consumed: boolean;
  awarded: boolean;
}

export interface SoloScoreEntry {
  playerTag: string;
  nickname: string;
  yearId: string;
  yearLabel: string;
  yearColorHex: string;
  score: number;
}

export interface PublicGameState {
  stateVersion: number;
  roundId: number;
  attemptNo: number;
  status: GameStatus;
  queueVisible: boolean;
  queueTotalCount: number;
  canUndo: boolean;
  activeYearId: string | null;
  activeYearLabel: string | null;
  activePlayerTag: string | null;
  activePlayerName: string | null;
  eliminatedYearIds: string[];
  eliminatedPlayerTags: string[];
  config: GameConfig;
  years: YearGroup[];
  queue: QueueEntry[];
  soloLeaderboard: SoloScoreEntry[];
  soloActiveScores: Record<string, number>;
  updatedAt: string;
}

export interface BuzzReceipt {
  roundKey: string;
  rank: number | null;
  deltaMs: number;
  isWinner: boolean;
}

export type PlayerViewMode =
  | "JOIN"
  | "LOCKED"
  | "SPAM_COOLDOWN"
  | "OPEN"
  | "PRESSED_WAITING"
  | "SPEED_RANKED"
  | "ACTIVE_SELF"
  | "ACTIVE_TEAMMATE"
  | "ELIMINATED_YEAR"
  | "ELIMINATED_PLAYER"
  | "LOCKED_OTHER";
