import type { PublicGameState } from "@/types/game";

export type AdminHotkeyAction =
  | "open"
  | "correct"
  | "wrong"
  | "reopen_remaining"
  | "lock"
  | "reset"
  | "undo";

export const SPACE_OPEN_COOLDOWN_MS = 1500;

export interface HotkeyInput {
  key: string;
  activeTab: "live" | "setup";
  isTypingTarget: boolean;
  hasModifier: boolean;
  isRepeat?: boolean;
  modalOpen?: boolean;
  busy: boolean;
  state: PublicGameState;
  nowMs: number;
  lastOpenAtMs: number;
}

export function resolveAdminHotkeyAction(input: HotkeyInput): AdminHotkeyAction | null {
  if (
    input.activeTab !== "live" ||
    input.isTypingTarget ||
    input.hasModifier ||
    input.isRepeat ||
    input.modalOpen ||
    input.busy
  ) {
    return null;
  }

  const lower = input.key.toLowerCase();

  if (input.key === " ") {
    if (input.state.status !== "LOCKED") return null;
    if (input.nowMs - input.lastOpenAtMs < SPACE_OPEN_COOLDOWN_MS) return null;
    return "open";
  }

  if (lower === "c") {
    return input.state.status === "LOCKED_WINNER" ? "correct" : null;
  }

  if (lower === "x") {
    return input.state.status === "LOCKED_WINNER" ? "wrong" : null;
  }

  if (lower === "r") {
    const hasElim =
      input.state.eliminatedYearIds.length > 0 || input.state.eliminatedPlayerTags.length > 0;
    return input.state.status === "LOCKED" && hasElim ? "reopen_remaining" : null;
  }

  if (lower === "z") {
    return input.state.canUndo ? "undo" : null;
  }

  if (input.key === "Escape") {
    if (input.state.config.buzzMode === "SPEED_QUEUE" && input.state.status === "OPEN") {
      return "lock";
    }
    return "reset";
  }

  return null;
}
