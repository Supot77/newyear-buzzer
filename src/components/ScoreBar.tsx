import { Crown, Trophy } from "lucide-react";
import type { YearGroup } from "@/types/game";

interface ScoreBarProps {
  years: YearGroup[];
  activeYearId: string | null;
  variant?: "compact" | "stage";
  hideScores?: boolean;
  groupLabel?: string;
  showLeader?: boolean;
}

export function ScoreBar({
  years,
  activeYearId,
  variant = "compact",
  hideScores = false,
  groupLabel = "ทีม",
  showLeader = true,
}: ScoreBarProps) {
  const isStage = variant === "stage";
  const maxScore = Math.max(0, ...years.map((y) => y.score));

  return (
    <section
      aria-label={`แถบคะแนนสะสมแยกตาม${groupLabel}`}
      className={
        isStage
          ? "grid grid-cols-2 gap-3 sm:grid-cols-4"
          : "grid grid-cols-2 gap-2 sm:grid-cols-4"
      }
    >
      {years.map((year) => {
        const isActive = activeYearId === year.id;
        const isLeader = !hideScores && showLeader && maxScore > 0 && year.score === maxScore;
        return (
          <div
            key={year.id}
            style={{
              borderColor: isActive
                ? "var(--accent-gold)"
                : isLeader
                  ? "var(--accent-primary)"
                  : isStage
                    ? "var(--border-dark)"
                    : "var(--border-subtle)",
              backgroundColor: isStage ? "var(--bg-stage-surface)" : "var(--bg-surface)",
              color: isStage ? "var(--ink-on-dark)" : "var(--ink-primary)",
            }}
            className={`rounded-xl border-2 ${
              isStage ? "px-4 py-3" : "px-3 py-2"
            } flex items-center justify-between gap-2`}
          >
            <div className="flex min-w-0 items-center gap-2">
              <span
                aria-hidden="true"
                className="h-3 w-3 shrink-0 rounded-sm"
                style={{ backgroundColor: year.colorHex }}
              />
              <span className={`truncate font-bold ${isStage ? "text-lg" : "text-sm"}`}>
                {year.label}
              </span>
              {isActive && <Trophy aria-label="กำลังตอบ" className="h-4 w-4 shrink-0 text-[var(--accent-gold)]" />}
              {!isActive && isLeader && (
                <Crown aria-label="คะแนนนำ" className="h-4 w-4 shrink-0 text-[var(--accent-gold)]" />
              )}
            </div>
            <span className={`tabular-nums font-extrabold ${isStage ? "text-3xl" : "text-lg"}`}>
              {hideScores ? (isStage ? "???" : "?") : year.score}
            </span>
          </div>
        );
      })}
    </section>
  );
}
