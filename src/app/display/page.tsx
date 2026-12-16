"use client";

import { useEffect, useState } from "react";
import QRCode from "qrcode";
import { Award, CheckCircle2, Hand, Lock, Maximize2, QrCode, Zap } from "lucide-react";
import { QrCodeModal } from "@/components/QrCodeModal";
import { RuleBanner } from "@/components/RuleBanner";
import { ScoreBar } from "@/components/ScoreBar";
import { SoloLeaderboard } from "@/components/SoloLeaderboard";
import { useGameRealtime } from "@/hooks/useGameRealtime";
import { formatDeltaSeconds } from "@/lib/presets";

export default function DisplayPage() {
  const { state } = useGameRealtime();
  const [showQr, setShowQr] = useState(true);
  const [qrExpanded, setQrExpanded] = useState(false);
  const [joinUrl, setJoinUrl] = useState("");
  const [qrDataUrl, setQrDataUrl] = useState("");

  useEffect(() => {
    const url = window.location.origin;
    setJoinUrl(url);
    void QRCode.toDataURL(url, { width: 220, margin: 1 })
      .then(setQrDataUrl)
      .catch(() => setQrDataUrl(""));
  }, []);

  if (!state) {
    return (
      <main
        className="flex min-h-[100dvh] items-center justify-center p-8"
        style={{ backgroundColor: "var(--bg-stage)", color: "var(--ink-on-dark)" }}
      >
        <p className="text-2xl font-bold">กำลังเชื่อมต่อจอกลาง…</p>
      </main>
    );
  }

  const { config } = state;
  const isSpeedStage =
    config.buzzMode === "SPEED_QUEUE" &&
    (state.status === "OPEN" || (state.queueVisible && state.status !== "LOCKED_WINNER"));

  const backupQueue = state.queue.filter(
    (q) =>
      q.playerTag !== state.activePlayerTag &&
      !state.eliminatedPlayerTags.includes(q.playerTag) &&
      !(
        config.playMode === "TEAM" &&
        config.wrongAction === "ELIMINATE_GROUP" &&
        (q.yearId === state.activeYearId || state.eliminatedYearIds.includes(q.yearId))
      )
  );

  return (
    <main
      className="flex min-h-[100dvh] flex-col justify-between gap-5 p-6 sm:p-10"
      style={{ backgroundColor: "var(--bg-stage)", color: "var(--ink-on-dark)" }}
    >
      <div className="space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div className="flex flex-wrap items-center gap-3" style={{ minWidth: 0 }}>
            <h1
              className="text-2xl font-extrabold sm:text-3xl"
              style={{ overflowWrap: "break-word", minWidth: 0 }}
            >
              {config.eventTitle} (รอบที่ {state.roundId})
            </h1>
            {config.segmentTitle && (
              <span
                className="rounded-xl px-3.5 py-1 text-base font-extrabold"
                style={{ backgroundColor: "var(--accent-primary)", color: "var(--ink-on-accent)" }}
              >
                {config.segmentTitle}
              </span>
            )}
          </div>
          {!config.joinLocked && (
            <button
              type="button"
              onClick={() => setShowQr((v) => !v)}
              className="flex cursor-pointer items-center gap-2 rounded-xl border px-3.5 py-2 text-sm font-semibold"
              style={{ borderColor: "var(--border-dark)", backgroundColor: "var(--bg-stage-surface)" }}
            >
              <QrCode className="h-4 w-4" aria-hidden="true" />
              {showQr ? "ซ่อน QR" : "แสดง QR"}
            </button>
          )}
        </div>

        <RuleBanner config={config} variant="stage" />

        {config.playMode === "TEAM" ? (
          <ScoreBar
            years={state.years}
            activeYearId={state.activeYearId}
            variant="stage"
            hideScores={config.hideScores}
            groupLabel={config.groupLabel}
            showLeader
          />
        ) : (
          <div className="space-y-3">
            <SoloLeaderboard
              entries={state.soloLeaderboard}
              activePlayerTag={state.activePlayerTag}
              hideScores={config.hideScores}
              variant="stage"
              maxRows={5}
            />
            {config.soloCreditTeam && (
              <ScoreBar
                years={state.years}
                activeYearId={state.activeYearId}
                variant="stage"
                hideScores={config.hideScores}
                groupLabel={config.groupLabel}
                showLeader
              />
            )}
          </div>
        )}
      </div>

      <section
        aria-live="polite"
        className="buzzer-transition flex flex-1 flex-col items-center justify-center rounded-3xl border p-6 sm:p-8 text-center"
        style={{
          borderColor: state.status === "LOCKED_WINNER" ? "var(--state-winner)" : "var(--border-dark)",
          backgroundColor:
            state.status === "LOCKED_WINNER"
              ? "var(--state-winner-deep)"
              : state.status === "OPEN"
                ? "var(--state-teammate-deep)"
                : "var(--bg-stage-surface)",
        }}
      >
        {isSpeedStage ? (
          <div className="w-full max-w-3xl space-y-5">
            <div className="flex items-center justify-center gap-3">
              {state.status === "OPEN" ? (
                <Zap className="h-12 w-12 text-[var(--accent-gold)]" aria-hidden="true" />
              ) : (
                <Award className="h-12 w-12 text-[var(--accent-gold)]" aria-hidden="true" />
              )}
              <h2 className="text-3xl font-extrabold sm:text-5xl">
                {state.status === "OPEN" ? "แข่งความเร็ว — กดเลย!" : "สรุปลำดับความเร็ว"}
              </h2>
            </div>

            {state.queue.length === 0 ? (
              <p className="text-xl" style={{ color: "var(--ink-on-dark-muted)" }}>
                เปิดให้กดแล้ว! รีบกดบนมือถือเพื่อทำอันดับ
              </p>
            ) : (
              <ol className="grid grid-cols-1 gap-2.5 text-left sm:grid-cols-2">
                {state.queue.slice(0, 10).map((entry) => (
                  <li
                    key={entry.id}
                    className="flex items-center justify-between gap-3 rounded-2xl border px-4 py-3"
                    style={{
                      borderColor: entry.awarded
                        ? "var(--state-winner)"
                        : entry.rank === 1
                          ? "var(--accent-gold)"
                          : "var(--border-dark)",
                      backgroundColor: entry.awarded ? "var(--state-winner-deep)" : "var(--bg-stage)",
                    }}
                  >
                    <div className="flex min-w-0 items-center gap-2.5">
                      <span
                        className="tabular-nums text-xl font-extrabold"
                        style={{ color: entry.rank === 1 ? "var(--accent-gold)" : "var(--ink-on-dark)" }}
                      >
                        #{entry.rank}
                      </span>
                      <span
                        aria-hidden="true"
                        className="h-3.5 w-3.5 shrink-0 rounded-sm"
                        style={{ backgroundColor: entry.yearColorHex }}
                      />
                      <span className="truncate text-lg font-bold">
                        {entry.nickname}{" "}
                        <span className="text-sm font-semibold" style={{ color: "var(--ink-on-dark-muted)" }}>
                          ({entry.yearLabel})
                        </span>
                      </span>
                    </div>
                    <div className="flex shrink-0 items-center gap-2">
                      <span className="tabular-nums text-sm font-bold" style={{ color: "var(--ink-on-dark-muted)" }}>
                        {formatDeltaSeconds(entry.deltaMs)}
                      </span>
                      {entry.awarded && (
                        <span
                          className="rounded-lg px-2 py-0.5 text-xs font-extrabold"
                          style={{ backgroundColor: "var(--bg-success-soft)", color: "var(--state-winner-deep)" }}
                        >
                          ได้แต้มแล้ว
                        </span>
                      )}
                    </div>
                  </li>
                ))}
              </ol>
            )}

            {state.queueTotalCount > 10 && (
              <p className="text-base font-semibold" style={{ color: "var(--ink-on-dark-muted)" }}>
                มีผู้กดทั้งหมด {state.queueTotalCount} คน
              </p>
            )}
          </div>
        ) : state.status === "LOCKED_WINNER" ? (
          <div className="w-full space-y-4">
            <CheckCircle2
              className="mx-auto h-20 w-20"
              style={{ color: "var(--bg-success-soft)" }}
              aria-hidden="true"
            />
            <p className="text-xl font-semibold" style={{ color: "var(--bg-success-soft)" }}>
              ฝ่ายที่ได้สิทธิ์ตอบ
            </p>
            <h2
              className="text-5xl font-extrabold sm:text-7xl"
              style={{ overflowWrap: "break-word", minWidth: 0 }}
            >
              {config.playMode === "TEAM"
                ? `${state.activeYearLabel}: ${state.activePlayerName}`
                : `${state.activePlayerName} (${state.activeYearLabel})`}
            </h2>
            {config.buzzMode === "CLASSIC_LOCK" && backupQueue.length > 0 && (
              <p className="pt-2 text-lg" style={{ color: "var(--ink-on-dark-muted)" }}>
                คิวสำรอง: {backupQueue.slice(0, 5).map((b) => `${b.nickname} (${b.yearLabel})`).join(" / ")}
              </p>
            )}
          </div>
        ) : state.status === "OPEN" ? (
          <div className="space-y-4">
            <Hand className="mx-auto h-20 w-20 text-[var(--accent-gold)]" aria-hidden="true" />
            <h2
              className="text-5xl font-extrabold sm:text-6xl"
              style={{ overflowWrap: "break-word", minWidth: 0 }}
            >
              เปิดให้กดแล้ว!
            </h2>
            <p className="text-xl" style={{ color: "var(--ink-on-dark-muted)" }}>
              รีบกดแย่งสิทธิ์ตอบคำถามได้เลย
            </p>
          </div>
        ) : (
          <div className="space-y-4">
            <Lock className="mx-auto h-16 w-16 opacity-80" aria-hidden="true" />
            <h2
              className="text-4xl font-extrabold sm:text-5xl"
              style={{ overflowWrap: "break-word", minWidth: 0 }}
            >
              รอคำถามจากพิธีกร
            </h2>
            <p className="text-xl" style={{ color: "var(--ink-on-dark-muted)" }}>
              เตรียมนิ้ววางรอที่ปุ่มบนหน้าจอมือถือ
            </p>
          </div>
        )}
      </section>

      {config.joinLocked ? (
        <aside className="fixed right-5 bottom-5 z-30">
          <span
            className="inline-flex items-center gap-2 rounded-xl border px-3.5 py-2 text-sm font-semibold shadow-lg"
            style={{ borderColor: "var(--border-dark)", backgroundColor: "var(--bg-stage-surface)", color: "var(--ink-on-dark-muted)" }}
          >
            <Lock className="h-4 w-4" aria-hidden="true" />
            ปิดรับผู้เล่นใหม่ชั่วคราว
          </span>
        </aside>
      ) : (
        showQr &&
        qrDataUrl && (
          <aside className="fixed right-5 bottom-5 z-30">
            <button
              type="button"
              onClick={() => setQrExpanded(true)}
              aria-label="คลิกเพื่อขยาย QR Code เต็มจอ"
              className="buzzer-transition flex cursor-pointer items-center gap-3 rounded-2xl border p-2.5 text-left shadow-2xl hover:scale-[1.02]"
              style={{
                borderColor: "var(--border-dark)",
                backgroundColor: "var(--bg-stage-surface)",
                color: "var(--ink-on-dark)",
              }}
            >
              <div className="hidden pl-1 text-right sm:block">
                <p className="text-sm font-bold">สแกนเพื่อเข้าร่วมเกม</p>
                <p className="inline-flex items-center gap-1 text-xs" style={{ color: "var(--ink-on-dark-muted)" }}>
                  <Maximize2 className="h-3 w-3" aria-hidden="true" />
                  คลิกเพื่อขยายเต็มจอ
                </p>
              </div>
              <img
                src={qrDataUrl}
                alt="QR Code เข้าห้องเกม"
                className="h-20 w-20 rounded-xl p-1 sm:h-24 sm:w-24"
                style={{ backgroundColor: "var(--bg-surface)" }}
              />
            </button>
          </aside>
        )
      )}

      <QrCodeModal
        open={qrExpanded && !config.joinLocked}
        onClose={() => setQrExpanded(false)}
        joinUrl={joinUrl}
        subtitle={`กรอกชื่อเล่นแล้วเลือก${config.groupLabel}ได้เลย`}
        initialFullscreen
      />
    </main>
  );
}
