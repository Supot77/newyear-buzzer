import { Crown } from "lucide-react";
import { getDisplaySoloEntries } from "@/lib/game-view";
import type { SoloScoreEntry } from "@/types/game";

interface SoloLeaderboardProps {
  entries: SoloScoreEntry[];
  activePlayerTag?: string | null;
  currentPlayerTag?: string | null;
  hideScores?: boolean;
  variant?: "compact" | "stage";
  maxRows?: number;
}

export function SoloLeaderboard({
  entries,
  activePlayerTag = null,
  currentPlayerTag = null,
  hideScores = false,
  variant = "compact",
  maxRows = 5,
}: SoloLeaderboardProps) {
  const isStage = variant === "stage";
  const ordered = getDisplaySoloEntries(entries, hideScores);
  const visible = ordered.slice(0, maxRows);
  const topScore = !hideScores && visible.length > 0 ? visible[0].score : 0;

  if (visible.length === 0) {
    return (
      <section
        aria-label="อันดับคะแนนเดี่ยว"
        className="rounded-xl border px-4 py-3 text-center text-sm font-medium"
        style={{
          backgroundColor: isStage ? "var(--bg-stage-surface)" : "var(--bg-surface)",
          borderColor: isStage ? "var(--border-dark)" : "var(--border-subtle)",
          color: isStage ? "var(--ink-on-dark-muted)" : "var(--ink-secondary)",
        }}
      >
        ยังไม่มีผู้เข้าร่วมในห้อง
      </section>
    );
  }

  return (
    <section
      aria-label="อันดับคะแนนเดี่ยว"
      className={isStage ? "grid grid-cols-1 gap-2.5 sm:grid-cols-5" : "grid grid-cols-1 gap-2 sm:grid-cols-3"}
    >
      {visible.map((entry, idx) => {
        const isActive = activePlayerTag !== null && entry.playerTag === activePlayerTag;
        const isSelf = currentPlayerTag !== null && entry.playerTag === currentPlayerTag;
        const isLeader = !hideScores && topScore > 0 && entry.score === topScore;

        return (
          <div
            key={entry.playerTag}
            className={`flex items-center justify-between gap-2 rounded-xl border-2 ${
              isStage ? "px-3.5 py-2.5" : "px-3 py-2"
            }`}
            style={{
              borderColor: isActive
                ? "var(--accent-gold)"
                : isSelf
                  ? "var(--accent-primary)"
                  : isStage
                    ? "var(--border-dark)"
                    : "var(--border-subtle)",
              backgroundColor: isStage ? "var(--bg-stage-surface)" : "var(--bg-surface)",
              color: isStage ? "var(--ink-on-dark)" : "var(--ink-primary)",
            }}
          >
            <div className="flex min-w-0 items-center gap-2">
              {!hideScores && (
                <span
                  className="tabular-nums shrink-0 text-xs font-extrabold opacity-75"
                  aria-label={`อันดับ ${idx + 1}`}
                >
                  #{idx + 1}
                </span>
              )}
              <span
                aria-hidden="true"
                className="h-2.5 w-2.5 shrink-0 rounded-sm"
                style={{ backgroundColor: entry.yearColorHex }}
              />
              <div className="min-w-0">
                <p className={`truncate font-bold ${isStage ? "text-base" : "text-sm"}`}>
                  {entry.nickname}
                  {isSelf ? " (คุณ)" : ""}
                </p>
                <p
                  className="truncate text-xs"
                  style={{ color: isStage ? "var(--ink-on-dark-muted)" : "var(--ink-secondary)" }}
                >
                  {entry.yearLabel}
                </p>
              </div>
              {isLeader && <Crown aria-label="คะแนนนำ" className="h-4 w-4 shrink-0 text-[var(--accent-gold)]" />}
            </div>

            <span className={`tabular-nums shrink-0 font-extrabold ${isStage ? "text-2xl" : "text-base"}`}>
              {hideScores ? (isStage ? "???" : "?") : entry.score}
            </span>
          </div>
        );
      })}
    </section>
  );
}
