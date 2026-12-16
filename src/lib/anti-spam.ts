export const SPAM_TAP_THRESHOLD = 3;
export const SPAM_WINDOW_MS = 1500;
export const SPAM_COOLDOWN_MS = 3000;

export function recordLockedTap(
  timestamps: number[],
  nowMs: number
): { nextTimestamps: number[]; triggeredCooldownUntil: number | null } {
  const recent = timestamps.filter((t) => nowMs - t <= SPAM_WINDOW_MS);
  recent.push(nowMs);

  if (recent.length >= SPAM_TAP_THRESHOLD) {
    return {
      nextTimestamps: [],
      triggeredCooldownUntil: nowMs + SPAM_COOLDOWN_MS,
    };
  }

  return {
    nextTimestamps: recent,
    triggeredCooldownUntil: null,
  };
}

export function getRemainingCooldownMs(cooldownUntilMs: number | null, nowMs: number): number {
  if (!cooldownUntilMs) return 0;
  return Math.max(0, cooldownUntilMs - nowMs);
}
