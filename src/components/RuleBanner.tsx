import { Sparkles } from "lucide-react";
import { formatRuleSummary } from "@/lib/presets";
import type { GameConfig } from "@/types/game";

interface RuleBannerProps {
  config: GameConfig;
  variant?: "player" | "stage";
}

export function RuleBanner({ config, variant = "player" }: RuleBannerProps) {
  const isStage = variant === "stage";
  const summary = formatRuleSummary(config);

  return (
    <div
      className={`flex flex-wrap items-center justify-center gap-2 rounded-xl border ${
        isStage ? "px-4 py-2 text-base" : "px-3 py-1.5 text-xs sm:text-sm"
      } font-semibold`}
      style={{
        backgroundColor: isStage ? "var(--bg-stage-surface)" : "var(--bg-surface)",
        borderColor: config.bonusMultiplier === 2 ? "var(--accent-gold)" : isStage ? "var(--border-dark)" : "var(--border-subtle)",
        color: isStage ? "var(--ink-on-dark)" : "var(--ink-primary)",
      }}
    >
      <span>{summary}</span>
      {config.bonusMultiplier === 2 && (
        <span
          className="inline-flex items-center gap-1 rounded-lg px-2 py-0.5 text-xs font-extrabold whitespace-nowrap"
          style={{ backgroundColor: "var(--accent-gold)", color: "var(--accent-gold-ink)" }}
        >
          <Sparkles className="h-3.5 w-3.5" aria-hidden="true" />
          โบนัส x2
        </span>
      )}
    </div>
  );
}
