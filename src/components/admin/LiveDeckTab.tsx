"use client";

import {
  ArrowRight,
  Check,
  EyeOff,
  Lock,
  Play,
  RotateCcw,
  Sparkles,
  Undo2,
  Unlock,
  X,
} from "lucide-react";
import { formatDeltaSeconds, getEffectiveRoundPoints } from "@/lib/presets";
import type { GameConfig, PublicGameState } from "@/types/game";

export interface RoundActionOptions {
  points?: number;
  penalty?: number;
  queueId?: number;
  closeRound?: boolean;
}

interface LiveDeckTabProps {
  state: PublicGameState;
  busyAction: string | null;
  feedback: string | null;
  onRoundAction: (
    action: "open" | "reopen_remaining" | "lock" | "select_queue" | "correct" | "wrong" | "reset" | "undo",
    opts?: RoundActionOptions
  ) => void;
  onUpdateSettings: (patch: Partial<GameConfig>) => void;
}

const QUICK_POINTS = [1, 2, 3, 5];

export function LiveDeckTab({
  state,
  busyAction,
  feedback,
  onRoundAction,
  onUpdateSettings,
}: LiveDeckTabProps) {
  const { config } = state;
  const effectivePoints = getEffectiveRoundPoints(config);
  const isBusy = busyAction !== null;
  const isSpeedMode = config.buzzMode === "SPEED_QUEUE";

  const hasEliminations = state.eliminatedYearIds.length > 0 || state.eliminatedPlayerTags.length > 0;
  const hasRemainingGroups =
    config.playMode === "SOLO" ||
    state.years.some((y) => !state.eliminatedYearIds.includes(y.id));

  const nextActionHint =
    state.status === "LOCKED_WINNER"
      ? "judge"
      : isSpeedMode && state.status === "OPEN"
        ? "lock"
        : isSpeedMode && state.queueVisible
          ? "reset"
          : "open";

  return (
    <div className="space-y-5">
      <section
        className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border px-4 py-3"
        style={{ backgroundColor: "var(--bg-surface)", borderColor: "var(--border-subtle)" }}
      >
        <div className="flex flex-wrap items-center gap-2">
          <span className="text-sm font-bold text-[var(--ink-secondary)]">แต้มข้อนี้:</span>
          {QUICK_POINTS.map((pts) => {
            const active = config.roundPoints === pts;
            return (
              <button
                key={pts}
                type="button"
                onClick={() => onUpdateSettings({ roundPoints: pts })}
                aria-pressed={active}
                className="h-9 min-w-[44px] cursor-pointer whitespace-nowrap rounded-lg border px-2.5 text-sm font-bold"
                style={{
                  backgroundColor: active ? "var(--accent-primary)" : "var(--bg-canvas)",
                  borderColor: active ? "var(--accent-primary)" : "var(--border-subtle)",
                  color: active ? "var(--ink-on-accent)" : "var(--ink-primary)",
                }}
              >
                +{pts}
              </button>
            );
          })}
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => onUpdateSettings({ bonusMultiplier: config.bonusMultiplier === 2 ? 1 : 2 })}
            aria-pressed={config.bonusMultiplier === 2}
            className="inline-flex h-9 cursor-pointer items-center gap-1.5 whitespace-nowrap rounded-lg border px-3 text-sm font-extrabold"
            style={{
              backgroundColor: config.bonusMultiplier === 2 ? "var(--accent-gold)" : "var(--bg-canvas)",
              borderColor: config.bonusMultiplier === 2 ? "var(--accent-gold)" : "var(--border-subtle)",
              color: config.bonusMultiplier === 2 ? "var(--accent-gold-ink)" : "var(--ink-primary)",
            }}
          >
            <Sparkles className="h-4 w-4" aria-hidden="true" />
            โบนัส x2
          </button>

          <button
            type="button"
            onClick={() => onUpdateSettings({ hideScores: !config.hideScores })}
            aria-pressed={config.hideScores}
            className="inline-flex h-9 cursor-pointer items-center gap-1.5 whitespace-nowrap rounded-lg border px-3 text-sm font-bold"
            style={{
              backgroundColor: config.hideScores ? "var(--bg-warn-soft)" : "var(--bg-canvas)",
              borderColor: config.hideScores ? "var(--ink-warn)" : "var(--border-subtle)",
              color: config.hideScores ? "var(--ink-warn)" : "var(--ink-primary)",
            }}
          >
            <EyeOff className="h-4 w-4" aria-hidden="true" />
            {config.hideScores ? "กำลังซ่อนคะแนนบนจอกลาง" : "ซ่อนคะแนนบนจอกลาง"}
          </button>
        </div>
      </section>

      <section
        className="space-y-4 rounded-2xl border p-5"
        style={{ backgroundColor: "var(--bg-surface)", borderColor: "var(--border-subtle)" }}
      >
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="text-sm font-bold text-[var(--ink-secondary)]">
            {state.status === "OPEN" && !isSpeedMode && "กำลังเปิดให้กด — รอผู้เล่นกดคนแรก"}
            {state.status === "OPEN" && isSpeedMode && "กำลังเปิดรับกดความเร็ว — กด 'ปิดรับกด' เมื่อหมดเวลา"}
            {state.status === "LOCKED_WINNER" &&
              `กำลังตอบ: ${state.activePlayerName} (${state.activeYearLabel})`}
            {state.status === "LOCKED" &&
              state.queueVisible &&
              "ปิดรับกดแล้ว — จิ้มให้คะแนนจากอันดับด้านล่าง แล้วกด 'จบข้อ / ล้างจอ'"}
            {state.status === "LOCKED" && !state.queueVisible && "พร้อมเปิดรอบใหม่"}
          </div>

          {state.canUndo && (
            <button
              type="button"
              disabled={isBusy}
              onClick={() => onRoundAction("undo")}
              className="inline-flex h-9 cursor-pointer items-center gap-1.5 whitespace-nowrap rounded-lg border px-3 text-xs font-bold disabled:opacity-50"
              style={{ backgroundColor: "var(--bg-warn-soft)", borderColor: "var(--ink-warn)", color: "var(--ink-warn)" }}
            >
              <Undo2 className="h-3.5 w-3.5" aria-hidden="true" />
              ย้อนกลับ 1 ขั้น [Z]
            </button>
          )}
        </div>

        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
          {isSpeedMode && state.status === "OPEN" ? (
            <button
              type="button"
              disabled={isBusy}
              onClick={() => onRoundAction("lock")}
              className={`flex h-12 cursor-pointer items-center justify-center gap-2 whitespace-nowrap rounded-xl px-3 font-bold text-[var(--ink-on-accent)] disabled:opacity-50 ${
                nextActionHint === "lock" ? "ring-2 ring-[var(--accent-gold)] ring-offset-2" : ""
              }`}
              style={{ backgroundColor: "var(--accent-primary)" }}
            >
              <Lock className="h-4 w-4 shrink-0" aria-hidden="true" />
              ปิดรับกด (คงอันดับ) [Esc]
            </button>
          ) : (
            <button
              type="button"
              disabled={isBusy || state.status !== "LOCKED"}
              onClick={() => onRoundAction("open")}
              className={`flex h-12 cursor-pointer items-center justify-center gap-2 whitespace-nowrap rounded-xl px-3 font-bold text-[var(--ink-on-accent)] disabled:opacity-40 ${
                nextActionHint === "open" ? "ring-2 ring-[var(--accent-primary)] ring-offset-2" : ""
              }`}
              style={{ backgroundColor: "var(--accent-primary)" }}
            >
              <Play className="h-4 w-4 shrink-0" aria-hidden="true" />
              เปิดรอบใหม่ [Space]
            </button>
          )}

          <button
            type="button"
            disabled={isBusy || state.status !== "LOCKED_WINNER"}
            onClick={() => onRoundAction("correct")}
            className={`flex h-12 cursor-pointer items-center justify-center gap-2 whitespace-nowrap rounded-xl px-3 font-bold text-[var(--ink-on-accent)] disabled:opacity-40 ${
              nextActionHint === "judge" ? "ring-2 ring-[var(--state-winner)] ring-offset-2" : ""
            }`}
            style={{ backgroundColor: "var(--state-winner)" }}
          >
            <Check className="h-4 w-4 shrink-0" aria-hidden="true" />
            ตอบถูก (+{effectivePoints}) [C]
          </button>

          <button
            type="button"
            disabled={isBusy || state.status !== "LOCKED_WINNER"}
            onClick={() => onRoundAction("wrong")}
            className="flex h-12 cursor-pointer items-center justify-center gap-2 whitespace-nowrap rounded-xl px-3 font-bold text-[var(--accent-gold-ink)] disabled:opacity-40"
            style={{ backgroundColor: "var(--accent-gold)" }}
          >
            <X className="h-4 w-4 shrink-0" aria-hidden="true" />
            {config.wrongPenalty > 0 ? `ตอบผิด (-${config.wrongPenalty})` : "ตอบผิด"}
            {!isSpeedMode && " / คิวถัดไป"} [X]
            {!isSpeedMode && <ArrowRight className="h-4 w-4 shrink-0" aria-hidden="true" />}
          </button>

          <button
            type="button"
            disabled={isBusy}
            onClick={() => onRoundAction("reset")}
            className={`flex h-12 cursor-pointer items-center justify-center gap-2 whitespace-nowrap rounded-xl border px-3 font-semibold ${
              nextActionHint === "reset" ? "ring-2 ring-[var(--accent-primary)] ring-offset-2" : ""
            }`}
            style={{ borderColor: "var(--border-subtle)", backgroundColor: "var(--bg-muted)" }}
          >
            <RotateCcw className="h-4 w-4 shrink-0" aria-hidden="true" />
            {state.queueVisible ? "จบข้อ / ล้างจอ [Esc]" : "ล็อก / ข้ามข้อ [Esc]"}
          </button>
        </div>

        {hasEliminations && state.status === "LOCKED" && hasRemainingGroups && (
          <button
            type="button"
            disabled={isBusy}
            onClick={() => onRoundAction("reopen_remaining")}
            className="flex h-11 w-full cursor-pointer items-center justify-center gap-2 whitespace-nowrap rounded-xl font-bold text-[var(--ink-on-accent)] disabled:opacity-50"
            style={{ backgroundColor: "var(--state-teammate)" }}
          >
            <Unlock className="h-4 w-4 shrink-0" aria-hidden="true" />
            เปิดให้ฝ่ายที่เหลือแย่งกดใหม่ [R]
          </button>
        )}

        {feedback && (
          <p
            role="status"
            className="rounded-xl px-3.5 py-2 text-sm font-semibold"
            style={{ backgroundColor: "var(--bg-warn-soft)", color: "var(--ink-warn)" }}
          >
            {feedback}
          </p>
        )}

        <div className="space-y-2">
          <div className="flex items-center justify-between gap-2">
            <h2 className="text-base font-bold">
              คิวที่กดติดในรอบนี้
              {state.queueTotalCount > 0 && (
                <span className="ml-2 text-sm font-semibold text-[var(--ink-secondary)]">
                  (แสดง {state.queue.length} จาก {state.queueTotalCount} คน)
                </span>
              )}
            </h2>
          </div>

          {state.queue.length === 0 ? (
            <p className="text-sm text-[var(--ink-secondary)]">ยังไม่มีผู้กดในรอบนี้</p>
          ) : (
            <ol className="space-y-2">
              {state.queue.map((entry) => {
                const isCurrent = state.activePlayerTag === entry.playerTag && state.status === "LOCKED_WINNER";
                const isEliminated =
                  state.eliminatedPlayerTags.includes(entry.playerTag) ||
                  (config.playMode === "TEAM" &&
                    config.wrongAction === "ELIMINATE_GROUP" &&
                    state.eliminatedYearIds.includes(entry.yearId));

                return (
                  <li
                    key={entry.id}
                    className="flex flex-wrap items-center justify-between gap-2 rounded-xl border px-3.5 py-2.5"
                    style={{
                      borderColor: isCurrent
                        ? "var(--state-winner)"
                        : entry.awarded
                          ? "var(--state-winner)"
                          : "var(--border-subtle)",
                      backgroundColor: isCurrent || entry.awarded ? "var(--bg-success-soft)" : "var(--bg-canvas)",
                      opacity: isEliminated && !isCurrent && !entry.awarded ? 0.55 : 1,
                    }}
                  >
                    <div className="flex min-w-0 items-center gap-2.5">
                      <span className="tabular-nums text-sm font-extrabold">#{entry.rank}</span>
                      <span
                        aria-hidden="true"
                        className="h-3 w-3 shrink-0 rounded-sm"
                        style={{ backgroundColor: entry.yearColorHex }}
                      />
                      <span className="truncate font-bold">
                        {entry.nickname} ({entry.yearLabel})
                      </span>
                      <span className="tabular-nums text-xs font-semibold text-[var(--ink-secondary)]">
                        {formatDeltaSeconds(entry.deltaMs)}
                      </span>
                    </div>

                    <div className="flex items-center gap-2">
                      {isSpeedMode ? (
                        entry.awarded ? (
                          <span className="rounded-lg px-2.5 py-1 text-xs font-extrabold text-[var(--state-winner-deep)]">
                            ได้แต้มแล้ว
                          </span>
                        ) : (
                          <>
                            <button
                              type="button"
                              disabled={isBusy}
                              onClick={() =>
                                onRoundAction("correct", { queueId: entry.id, closeRound: false })
                              }
                              className="h-8 cursor-pointer whitespace-nowrap rounded-lg px-2.5 text-xs font-bold text-[var(--ink-on-accent)] disabled:opacity-40"
                              style={{ backgroundColor: "var(--state-winner)" }}
                            >
                              ให้ +{effectivePoints} แต้ม
                            </button>
                            <button
                              type="button"
                              disabled={isBusy}
                              onClick={() => onRoundAction("select_queue", { queueId: entry.id })}
                              className="h-8 cursor-pointer whitespace-nowrap rounded-lg border px-2.5 text-xs font-semibold disabled:opacity-40"
                              style={{ backgroundColor: "var(--bg-surface)", borderColor: "var(--border-subtle)" }}
                            >
                              เลือกขึ้นจอ
                            </button>
                          </>
                        )
                      ) : (
                        <span className="text-xs font-semibold">
                          {isCurrent
                            ? "กำลังตอบ"
                            : entry.awarded
                              ? "ได้แต้มแล้ว"
                              : isEliminated || entry.consumed
                                ? "ตอบผิดแล้ว"
                                : "รอคิว"}
                        </span>
                      )}
                    </div>
                  </li>
                );
              })}
            </ol>
          )}
        </div>
      </section>
    </div>
  );
}
