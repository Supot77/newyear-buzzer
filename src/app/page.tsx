"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import {
  AlertTriangle,
  Award,
  CheckCircle2,
  Eye,
  Hand,
  Lock,
  LogOut,
  Users,
  Wifi,
  WifiOff,
} from "lucide-react";
import { RuleBanner } from "@/components/RuleBanner";
import { ScoreBar } from "@/components/ScoreBar";
import { SoloLeaderboard } from "@/components/SoloLeaderboard";
import { useGameRealtime } from "@/hooks/useGameRealtime";
import { useWakeLock } from "@/hooks/useWakeLock";
import { getRemainingCooldownMs, recordLockedTap } from "@/lib/anti-spam";
import { derivePlayerViewMode } from "@/lib/game-view";
import { isSessionInvalidResponse } from "@/lib/player-session";
import { formatDeltaSeconds } from "@/lib/presets";
import type { BuzzReceipt, PlayerSession } from "@/types/game";

const STORAGE_KEY = "ny_buzzer_player_v1";
const SPAM_STORAGE_KEY = "ny_buzzer_spam_until_v1";

export default function PlayerPage() {
  const { state, isConnected, error: syncError, refresh, applyState } = useGameRealtime();
  const [player, setPlayer] = useState<PlayerSession | null>(null);
  const [editingProfile, setEditingProfile] = useState(false);
  const [spectating, setSpectating] = useState(false);
  const [hydrated, setHydrated] = useState(false);

  const [nickname, setNickname] = useState("");
  const [selectedYearId, setSelectedYearId] = useState<string>("");
  const [formError, setFormError] = useState<string | null>(null);
  const [isSubmitting, setIsSubmitting] = useState(false);

  const [pressedKey, setPressedKey] = useState<string | null>(null);
  const [lastReceipt, setLastReceipt] = useState<BuzzReceipt | null>(null);
  const [buzzError, setBuzzError] = useState<string | null>(null);
  const [isBuzzing, setIsBuzzing] = useState(false);

  const tapWindowRef = useRef<number[]>([]);
  const [tapHint, setTapHint] = useState<string | null>(null);
  const [spamCooldownUntil, setSpamCooldownUntil] = useState<number | null>(null);
  const [nowMs, setNowMs] = useState<number>(() => Date.now());

  const prevModeKeyRef = useRef<string | null>(null);
  const [modeNotice, setModeNotice] = useState<string | null>(null);

  useEffect(() => {
    try {
      const raw = localStorage.getItem(STORAGE_KEY);
      if (raw) {
        const parsed = JSON.parse(raw) as PlayerSession;
        if (parsed.id && parsed.yearId && parsed.playerToken) {
          setPlayer(parsed);
          setNickname(parsed.nickname);
          setSelectedYearId(parsed.yearId);
        }
      }
      const rawSpam = sessionStorage.getItem(SPAM_STORAGE_KEY);
      if (rawSpam) {
        const until = Number(rawSpam);
        if (Number.isFinite(until) && until > Date.now()) {
          setSpamCooldownUntil(until);
          setNowMs(Date.now());
        } else {
          sessionStorage.removeItem(SPAM_STORAGE_KEY);
        }
      }
    } catch {
      // ignore invalid storage
    } finally {
      setHydrated(true);
    }
  }, []);

  useEffect(() => {
    if (!spamCooldownUntil) return;
    const id = setInterval(() => {
      const current = Date.now();
      setNowMs(current);
      if (current >= spamCooldownUntil) {
        setSpamCooldownUntil(null);
        setTapHint(null);
        try {
          sessionStorage.removeItem(SPAM_STORAGE_KEY);
        } catch {
          // ignore
        }
      }
    }, 100);
    return () => clearInterval(id);
  }, [spamCooldownUntil]);

  useEffect(() => {
    if (!state || !player || editingProfile) return;
    const modeKey = `${state.config.playMode}:${state.config.buzzMode}`;
    if (prevModeKeyRef.current === null) {
      prevModeKeyRef.current = modeKey;
      return;
    }
    if (prevModeKeyRef.current !== modeKey) {
      prevModeKeyRef.current = modeKey;
      if (state.config.buzzMode === "SPEED_QUEUE") {
        setModeNotice("เปลี่ยนเป็นโหมดแข่งความเร็ว — กดเรียงอันดับได้เลย!");
      } else if (state.config.playMode === "SOLO") {
        setModeNotice("เปลี่ยนเป็นโหมดเดี่ยวแล้ว — ทุกคนแย่งกดกันเอง!");
      } else {
        setModeNotice(`เปลี่ยนเป็นโหมด${state.config.groupLabel}แล้ว`);
      }
    }
  }, [
    state?.config?.playMode,
    state?.config?.buzzMode,
    state?.config?.groupLabel,
    player,
    editingProfile,
  ]);

  useEffect(() => {
    if (!modeNotice) return;
    const timer = setTimeout(() => setModeNotice(null), 4000);
    return () => clearTimeout(timer);
  }, [modeNotice]);

  const remainingCooldownMs =
    state?.config?.antiSpamEnabled && spamCooldownUntil
      ? getRemainingCooldownMs(spamCooldownUntil, nowMs)
      : 0;
  const isSpamLocked = remainingCooldownMs > 0;

  const myQueueEntry = useMemo(() => {
    if (!state || !player) return null;
    return state.queue.find((q) => q.playerTag === player.playerTag) ?? null;
  }, [state, player]);

  const currentRoundKey = state ? `${state.roundId}:${state.attemptNo}` : null;
  const hasPressedThisAttempt = Boolean((currentRoundKey && pressedKey === currentRoundKey) || myQueueEntry);

  const viewMode = useMemo(() => {
    if (!state) return "LOCKED";
    if (editingProfile) return "JOIN";
    return derivePlayerViewMode(state, player, hasPressedThisAttempt, { isSpamLocked });
  }, [state, player, editingProfile, hasPressedThisAttempt, isSpamLocked]);

  useWakeLock(hydrated && (viewMode !== "JOIN" || spectating));

  const playerYearLabel = useMemo(() => {
    if (!state || !player) return "";
    return state.years.find((y) => y.id === player.yearId)?.label ?? "";
  }, [state, player]);

  const myReceipt = useMemo(() => {
    if (!currentRoundKey || !lastReceipt || lastReceipt.roundKey !== currentRoundKey) return null;
    return lastReceipt;
  }, [currentRoundKey, lastReceipt]);

  const mySoloScore = useMemo(() => {
    if (!state || !player) return 0;
    return state.soloActiveScores[player.playerTag] ?? 0;
  }, [state, player]);

  function activateSpamLock(durationMs: number) {
    const now = Date.now();
    const until = now + durationMs;
    setSpamCooldownUntil(until);
    setNowMs(now);
    setTapHint(null);
    try {
      sessionStorage.setItem(SPAM_STORAGE_KEY, String(until));
    } catch {
      // ignore
    }
    if (typeof navigator !== "undefined" && "vibrate" in navigator) {
      navigator.vibrate([50, 40, 50]);
    }
  }

  function handleLockedTap() {
    if (!state?.config?.antiSpamEnabled) return;
    const now = Date.now();
    const { nextTimestamps, triggeredCooldownUntil } = recordLockedTap(tapWindowRef.current, now);
    tapWindowRef.current = nextTimestamps;

    if (triggeredCooldownUntil) {
      activateSpamLock(triggeredCooldownUntil - now);
    } else if (nextTimestamps.length === 2) {
      setTapHint("รอสักครู่ อย่ากดรัว (กดรัวเกินไปจะถูกล็อก 3 วิ)");
    } else {
      setTapHint(null);
    }
  }

  async function handleJoin(e: React.FormEvent) {
    e.preventDefault();
    const clean = nickname.trim();
    const groupLabel = state?.config?.groupLabel ?? "ทีม";
    if (!clean) {
      setFormError("กรุณากรอกชื่อเล่นก่อนเข้าเล่น");
      return;
    }
    if (clean.length > 24) {
      setFormError("ชื่อเล่นต้องไม่เกิน 24 ตัวอักษร");
      return;
    }
    if (!selectedYearId) {
      setFormError(`กรุณาเลือก${groupLabel}ของคุณ`);
      return;
    }

    setFormError(null);
    setIsSubmitting(true);
    try {
      const res = await fetch("/api/join", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          nickname: clean,
          yearId: selectedYearId,
          existingPlayerId: player?.id ?? null,
          existingPlayerToken: player?.playerToken ?? null,
        }),
      });
      const json = await res.json().catch(() => ({}));
      if (isSessionInvalidResponse(res.status, json.code)) {
        localStorage.removeItem(STORAGE_KEY);
        setPlayer(null);
        setEditingProfile(false);
        setPressedKey(null);
        setFormError("เซสชันผู้เล่นหมดอายุ กรุณากดเข้าห้องใหม่อีกครั้ง");
        return;
      }
      if (!res.ok || !json.ok) {
        if (json.code === "JOIN_LOCKED") {
          setFormError("ขณะนี้ปิดรับผู้เล่นใหม่ชั่วคราว");
        } else if (json.code === "YEAR_FULL") {
          setFormError(`${groupLabel}นี้เต็มโควตาแล้ว (${json.currentCount}/${json.maxPlayers} คน)`);
        } else {
          setFormError("ไม่สามารถเข้าห้องได้ กรุณาลองใหม่อีกครั้ง");
        }
        return;
      }

      const nextPlayer = json.player as PlayerSession;
      localStorage.setItem(STORAGE_KEY, JSON.stringify(nextPlayer));
      setPlayer(nextPlayer);
      setEditingProfile(false);
      setSpectating(false);
      if (json.state) applyState(json.state);
    } catch {
      setFormError("เครือข่ายมีปัญหา กรุณาลองใหม่");
    } finally {
      setIsSubmitting(false);
    }
  }

  async function handleBuzz() {
    if (!state || !player || isBuzzing || hasPressedThisAttempt || isSpamLocked) return;
    const roundKey = `${state.roundId}:${state.attemptNo}`;
    setIsBuzzing(true);
    setBuzzError(null);
    setPressedKey(roundKey);
    tapWindowRef.current = [];
    setTapHint(null);

    if (typeof navigator !== "undefined" && "vibrate" in navigator) {
      navigator.vibrate(40);
    }

    try {
      const res = await fetch("/api/buzz", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          playerId: player.id,
          playerToken: player.playerToken,
          roundId: state.roundId,
          attemptNo: state.attemptNo,
        }),
      });
      const json = await res.json().catch(() => ({}));
      if (isSessionInvalidResponse(res.status, json.code)) {
        localStorage.removeItem(STORAGE_KEY);
        setPlayer(null);
        setEditingProfile(false);
        setPressedKey(null);
        setFormError("เซสชันหมดอายุหรือผู้ดูแลล้างรายชื่อแล้ว กรุณาลงชื่อเข้าห้องใหม่");
        return;
      }
      if (!res.ok) {
        setPressedKey(null);
        setBuzzError("ส่งสัญญาณไม่สำเร็จ ลองกดอีกครั้ง");
        void refresh();
        return;
      }
      if (json.code === "SPAM_COOLDOWN") {
        setPressedKey(null);
        activateSpamLock(typeof json.cooldownMs === "number" ? json.cooldownMs : 3000);
        if (json.state) applyState(json.state);
        return;
      }
      if (json.ok) {
        setLastReceipt({
          roundKey,
          rank: typeof json.rank === "number" ? json.rank : null,
          deltaMs: typeof json.deltaMs === "number" ? json.deltaMs : 0,
          isWinner: Boolean(json.isWinner),
        });
      }
      if (json.state) applyState(json.state);
      if (!json.ok && json.code !== "ALREADY_PRESSED") {
        setPressedKey(null);
        void refresh();
      }
    } catch {
      setPressedKey(null);
      setBuzzError("เครือข่ายมีปัญหา กดปุ่มใหม่อีกครั้งได้เลย");
      void refresh();
    } finally {
      setIsBuzzing(false);
    }
  }

  function handleSwitchProfile() {
    setEditingProfile(true);
    setFormError(null);
  }

  if (!hydrated || !state) {
    return (
      <main className="mx-auto flex min-h-[100dvh] max-w-lg flex-col items-center justify-center p-6 text-center">
        <p className="text-lg font-semibold">กำลังเชื่อมต่อเข้าห้องเกม…</p>
        {syncError && <p className="mt-2 text-sm text-[var(--state-buzzer)]">{syncError}</p>}
      </main>
    );
  }

  const { config } = state;

  if (viewMode === "JOIN") {
    if (config.joinLocked && !player && spectating) {
      return (
        <main className="mx-auto flex min-h-[100dvh] w-full max-w-xl flex-col gap-4 p-4 sm:p-6">
          <header className="flex flex-wrap items-center justify-between gap-2">
            <div style={{ minWidth: 0 }}>
              <h1 className="text-xl font-extrabold" style={{ overflowWrap: "break-word", minWidth: 0 }}>
                {config.eventTitle}
              </h1>
              {config.segmentTitle && (
                <p className="text-sm font-semibold text-[var(--ink-secondary)]">{config.segmentTitle}</p>
              )}
            </div>
            <button
              type="button"
              onClick={() => setSpectating(false)}
              className="cursor-pointer whitespace-nowrap rounded-xl border px-3 py-2 text-sm font-semibold"
              style={{ backgroundColor: "var(--bg-surface)", borderColor: "var(--border-subtle)" }}
            >
              กลับหน้าเข้าห้อง
            </button>
          </header>

          <RuleBanner config={config} variant="player" />

          {config.playMode === "TEAM" || config.soloCreditTeam ? (
            <ScoreBar
              years={state.years}
              activeYearId={state.activeYearId}
              variant="compact"
              hideScores={config.hideScores}
              groupLabel={config.groupLabel}
            />
          ) : (
            <SoloLeaderboard
              entries={state.soloLeaderboard}
              activePlayerTag={state.activePlayerTag}
              hideScores={config.hideScores}
              variant="compact"
              maxRows={5}
            />
          )}

          <section
            className="flex flex-1 flex-col items-center justify-center gap-3 rounded-2xl border p-6 text-center"
            style={{ backgroundColor: "var(--bg-surface)", borderColor: "var(--border-subtle)" }}
          >
            <Eye className="h-10 w-10 text-[var(--accent-primary)]" aria-hidden="true" />
            <h2 className="text-xl font-extrabold">โหมดดูคะแนนสด</h2>
            <p className="text-sm font-semibold text-[var(--ink-secondary)]">
              {state.status === "OPEN"
                ? "กำลังเปิดให้ผู้เล่นกดตอบ"
                : state.status === "LOCKED_WINNER"
                  ? `กำลังตอบ: ${state.activePlayerName} (${state.activeYearLabel})`
                  : "รอคำถามข้อถัดไปจากพิธีกร"}
            </p>
          </section>
        </main>
      );
    }

    return (
      <main className="mx-auto flex min-h-[100dvh] max-w-lg flex-col justify-center gap-4 p-4 sm:p-6">
        <header className="space-y-2 text-center">
          <h1
            className="text-2xl font-extrabold leading-tight sm:text-3xl"
            style={{ overflowWrap: "break-word", minWidth: 0 }}
          >
            {config.eventTitle}
          </h1>
          {config.segmentTitle && (
            <p className="text-base font-bold text-[var(--accent-primary)]">{config.segmentTitle}</p>
          )}
          <RuleBanner config={config} variant="player" />
        </header>

        {config.joinLocked && !player ? (
          <section
            className="space-y-4 rounded-2xl border p-6 text-center"
            style={{ backgroundColor: "var(--bg-surface)", borderColor: "var(--border-subtle)" }}
          >
            <Lock className="mx-auto h-12 w-12 text-[var(--ink-secondary)]" aria-hidden="true" />
            <h2 className="text-xl font-extrabold">ขณะนี้ปิดรับผู้เล่นใหม่ชั่วคราว</h2>
            <p className="text-sm text-[var(--ink-secondary)]">
              ผู้ดูแลระบบปิดการลงชื่อเพิ่มสำหรับรอบนี้แล้ว แต่คุณยังติดตามคะแนนสดได้
            </p>
            <button
              type="button"
              onClick={() => setSpectating(true)}
              className="inline-flex h-12 w-full cursor-pointer items-center justify-center gap-2 rounded-xl font-bold text-[var(--ink-on-accent)]"
              style={{ backgroundColor: "var(--accent-primary)" }}
            >
              <Eye className="h-4 w-4" aria-hidden="true" />
              ดูคะแนนสด
            </button>
          </section>
        ) : (
          <form
            onSubmit={handleJoin}
            noValidate
            className="space-y-5 rounded-2xl border p-5"
            style={{ backgroundColor: "var(--bg-surface)", borderColor: "var(--border-subtle)" }}
          >
            <div className="space-y-2">
              <label htmlFor="nickname" className="block text-sm font-bold">
                ชื่อเล่นของคุณ
              </label>
              <input
                id="nickname"
                type="text"
                value={nickname}
                onChange={(e) => setNickname(e.target.value)}
                placeholder="เช่น น้องฟ้า"
                maxLength={24}
                className="h-12 w-full rounded-xl border px-4 text-base"
                style={{
                  borderColor: "var(--border-subtle)",
                  backgroundColor: "var(--bg-canvas)",
                  color: "var(--ink-primary)",
                }}
              />
            </div>

            <fieldset className="space-y-2">
              <legend className="text-sm font-bold">เลือก{config.groupLabel}ของคุณ</legend>
              <div className="grid grid-cols-2 gap-2.5">
                {state.years.map((y) => {
                  const isOwnCurrentYear = player?.yearId === y.id;
                  const isFull = !isOwnCurrentYear && y.maxPlayers !== null && y.playerCount >= y.maxPlayers;
                  const selected = selectedYearId === y.id;
                  return (
                    <button
                      key={y.id}
                      type="button"
                      disabled={isFull}
                      onClick={() => setSelectedYearId(y.id)}
                      aria-pressed={selected}
                      className={`buzzer-transition flex min-h-[56px] cursor-pointer flex-col items-start justify-center rounded-xl border-2 px-3.5 py-2 text-left ${
                        isFull ? "opacity-50" : ""
                      }`}
                      style={{
                        borderColor: selected ? y.colorHex : "var(--border-subtle)",
                        backgroundColor: selected ? "var(--bg-muted)" : "var(--bg-surface)",
                      }}
                    >
                      <span className="flex items-center gap-2 font-bold">
                        <span
                          aria-hidden="true"
                          className="h-3 w-3 rounded-sm"
                          style={{ backgroundColor: y.colorHex }}
                        />
                        {y.label}
                      </span>
                      <span className="tabular-nums text-xs text-[var(--ink-secondary)]">
                        {y.maxPlayers !== null ? `${y.playerCount}/${y.maxPlayers} คน` : `${y.playerCount} คน`}
                        {isFull ? " (เต็ม)" : ""}
                      </span>
                    </button>
                  );
                })}
              </div>
            </fieldset>

            {formError && (
              <p
                role="alert"
                className="rounded-lg px-3 py-2 text-sm font-semibold text-[var(--state-buzzer)]"
                style={{ backgroundColor: "var(--bg-error-soft)" }}
              >
                {formError}
              </p>
            )}

            <div className="flex gap-2">
              {player && (
                <button
                  type="button"
                  onClick={() => setEditingProfile(false)}
                  className="h-12 cursor-pointer rounded-xl border px-4 font-semibold"
                  style={{ borderColor: "var(--border-subtle)", backgroundColor: "var(--bg-muted)" }}
                >
                  ยกเลิก
                </button>
              )}
              <button
                type="submit"
                disabled={isSubmitting}
                className="buzzer-transition h-12 flex-1 cursor-pointer rounded-xl font-bold text-[var(--ink-on-accent)] disabled:opacity-60"
                style={{ backgroundColor: "var(--accent-primary)" }}
              >
                {isSubmitting ? "กำลังเข้าห้อง…" : player ? "บันทึกข้อมูล" : "เข้าห้องเกม"}
              </button>
            </div>
          </form>
        )}

        <nav aria-label="ทางเข้าสำหรับทีมงาน" className="flex items-center justify-center gap-3 pt-2 text-xs">
          <a href="/display" className="text-[var(--ink-secondary)] hover:underline">
            หน้าจอกลางทีมงาน
          </a>
          <span aria-hidden="true" className="text-[var(--ink-secondary)]">
            |
          </span>
          <a href="/admin" className="text-[var(--ink-secondary)] hover:underline">
            สำหรับผู้ดูแลระบบ
          </a>
        </nav>
      </main>
    );
  }

  const isGreenWinner = viewMode === "ACTIVE_SELF";
  const isBlueTeammate = viewMode === "ACTIVE_TEAMMATE";
  const onAccentSurface = isGreenWinner || isBlueTeammate;

  const surfaceStyles = isGreenWinner
    ? { backgroundColor: "var(--state-winner)", color: "var(--ink-on-accent)" }
    : isBlueTeammate
      ? { backgroundColor: "var(--state-teammate)", color: "var(--ink-on-accent)" }
      : { backgroundColor: "var(--bg-canvas)", color: "var(--ink-primary)" };

  const effectiveRank = myQueueEntry?.rank ?? myReceipt?.rank ?? null;
  const effectiveDeltaMs = myQueueEntry?.deltaMs ?? myReceipt?.deltaMs ?? null;

  return (
    <main
      className="buzzer-transition mx-auto flex min-h-[100dvh] w-full max-w-xl flex-col gap-3 p-4"
      style={surfaceStyles}
    >
      {config.playMode === "TEAM" ? (
        <ScoreBar
          years={state.years}
          activeYearId={state.activeYearId}
          variant="compact"
          hideScores={config.hideScores}
          groupLabel={config.groupLabel}
        />
      ) : (
        <div className="space-y-2">
          <div
            className="flex items-center justify-between rounded-xl border px-3.5 py-2"
            style={{
              backgroundColor: onAccentSurface ? "var(--overlay-on-accent)" : "var(--bg-surface)",
              borderColor: onAccentSurface ? "var(--border-on-accent)" : "var(--border-subtle)",
            }}
          >
            <span className="text-sm font-bold">คะแนนของคุณ (โหมดเดี่ยว)</span>
            <span className="tabular-nums text-xl font-extrabold">
              {config.hideScores ? "?" : mySoloScore}
            </span>
          </div>
          {config.soloCreditTeam ? (
            <ScoreBar
              years={state.years}
              activeYearId={state.activeYearId}
              variant="compact"
              hideScores={config.hideScores}
              groupLabel={config.groupLabel}
            />
          ) : (
            <SoloLeaderboard
              entries={state.soloLeaderboard}
              activePlayerTag={state.activePlayerTag}
              currentPlayerTag={player?.playerTag ?? null}
              hideScores={config.hideScores}
              variant="compact"
              maxRows={3}
            />
          )}
        </div>
      )}

      <div
        className="flex flex-wrap items-center justify-between gap-2 rounded-xl border px-3.5 py-2"
        style={{
          backgroundColor: onAccentSurface ? "var(--overlay-on-accent)" : "var(--bg-surface)",
          borderColor: onAccentSurface ? "var(--border-on-accent)" : "var(--border-subtle)",
        }}
      >
        <div className="flex min-w-0 items-center gap-2">
          <Users className="h-4 w-4 shrink-0" aria-hidden="true" />
          <span className="truncate font-bold">{player?.nickname}</span>
          <span
            className="shrink-0 rounded-md px-2 py-0.5 text-xs font-semibold"
            style={{ backgroundColor: "var(--overlay-chip)" }}
          >
            {playerYearLabel}
          </span>
        </div>

        <div className="flex items-center gap-2">
          <span
            role="status"
            aria-label={isConnected ? "เชื่อมต่อเรียลไทม์แล้ว" : "กำลังเชื่อมต่อใหม่"}
            className="flex items-center gap-1 text-xs"
          >
            {isConnected ? (
              <Wifi className="h-4 w-4" aria-hidden="true" />
            ) : (
              <WifiOff className="h-4 w-4" aria-hidden="true" />
            )}
          </span>
          <button
            type="button"
            onClick={handleSwitchProfile}
            className="inline-flex cursor-pointer items-center gap-1 whitespace-nowrap rounded-lg px-2 py-1 text-xs font-semibold hover:opacity-80"
            style={{ backgroundColor: "var(--overlay-chip)" }}
          >
            <LogOut className="h-3.5 w-3.5" aria-hidden="true" />
            เปลี่ยนชื่อ/{config.groupLabel}
          </button>
        </div>
      </div>

      {!onAccentSurface && <RuleBanner config={config} variant="player" />}

      {modeNotice && (
        <div
          role="status"
          className="rounded-xl px-3.5 py-2 text-center text-sm font-bold"
          style={{ backgroundColor: "var(--bg-warn-soft)", color: "var(--ink-warn)" }}
        >
          {modeNotice}
        </div>
      )}

      <section
        className="flex flex-1 flex-col items-center justify-center rounded-2xl p-5 text-center"
        style={
          onAccentSurface
            ? undefined
            : { backgroundColor: "var(--bg-surface)", border: "1px solid var(--border-subtle)" }
        }
      >
        {viewMode === "OPEN" ? (
          <div className="flex w-full flex-col items-center gap-3">
            <button
              type="button"
              onClick={handleBuzz}
              disabled={isBuzzing}
              className="buzzer-transition flex min-h-[240px] w-full max-w-sm cursor-pointer flex-col items-center justify-center gap-3 rounded-3xl px-6 py-8 font-extrabold text-[var(--ink-on-accent)]"
              style={{
                backgroundColor: "var(--state-buzzer)",
                boxShadow: "0 10px 0 var(--state-buzzer-deep)",
                touchAction: "manipulation",
              }}
            >
              <Hand className="h-14 w-14" aria-hidden="true" />
              <span className="text-3xl sm:text-4xl">กดแย่งตอบ!</span>
            </button>
            {buzzError && (
              <p role="alert" className="text-sm font-semibold text-[var(--state-buzzer)]">
                {buzzError}
              </p>
            )}
          </div>
        ) : viewMode === "LOCKED" ? (
          <div className="flex w-full flex-col items-center gap-3">
            <button
              type="button"
              onClick={handleLockedTap}
              className="buzzer-transition flex min-h-[240px] w-full max-w-sm cursor-pointer flex-col items-center justify-center gap-2.5 rounded-3xl border-2 px-6 py-8"
              style={{
                backgroundColor: "var(--bg-muted)",
                borderColor: "var(--border-subtle)",
                color: "var(--ink-secondary)",
                touchAction: "manipulation",
              }}
            >
              <Lock className="h-12 w-12" aria-hidden="true" />
              <span className="text-2xl font-extrabold text-[var(--ink-primary)]">รอพิธีกรเปิดรอบ</span>
              <span className="text-sm font-medium">วางนิ้วรอตรงนี้ได้เลย พอเปิดรอบปุ่มจะเปลี่ยนเป็นสีแดงทันที</span>
            </button>
            {tapHint && (
              <p
                role="status"
                className="rounded-lg px-3 py-1.5 text-xs font-bold"
                style={{ backgroundColor: "var(--bg-warn-soft)", color: "var(--ink-warn)" }}
              >
                {tapHint}
              </p>
            )}
          </div>
        ) : viewMode === "SPAM_COOLDOWN" ? (
          <div className="flex w-full flex-col items-center gap-3">
            <div
              role="alert"
              className="flex min-h-[240px] w-full max-w-sm flex-col items-center justify-center gap-2.5 rounded-3xl border-2 px-6 py-8"
              style={{
                backgroundColor: "var(--bg-warn-soft)",
                borderColor: "var(--state-buzzer)",
                color: "var(--ink-warn)",
              }}
            >
              <AlertTriangle className="h-14 w-14 text-[var(--state-buzzer)]" aria-hidden="true" />
              <span className="text-2xl font-extrabold text-[var(--state-buzzer)]">กดรัวเกินไป!</span>
              <span className="tabular-nums text-lg font-bold">
                ล็อกปุ่มชั่วคราว {(remainingCooldownMs / 1000).toFixed(1)} วิ
              </span>
              <span className="text-xs font-medium">รอให้ครบเวลาแล้วค่อยกดใหม่นะ</span>
            </div>
          </div>
        ) : (
          <div aria-live="polite" className="w-full">
            {viewMode === "ACTIVE_SELF" && (
              <div className="space-y-3">
                <CheckCircle2 className="mx-auto h-20 w-20" aria-hidden="true" />
                <h1
                  className="text-4xl font-extrabold sm:text-5xl"
                  style={{ overflowWrap: "break-word", minWidth: 0 }}
                >
                  คุณกดได้!
                </h1>
                <p className="text-lg font-medium opacity-95">
                  เตรียมตอบคำถามเลย ({playerYearLabel})
                </p>
              </div>
            )}

            {viewMode === "ACTIVE_TEAMMATE" && (
              <div className="space-y-3">
                <Users className="mx-auto h-16 w-16" aria-hidden="true" />
                <h1
                  className="text-3xl font-extrabold sm:text-4xl"
                  style={{ overflowWrap: "break-word", minWidth: 0 }}
                >
                  {playerYearLabel} ได้สิทธิ์ตอบ!
                </h1>
                <p className="text-lg font-semibold">คนกดได้: {state.activePlayerName}</p>
                <p className="text-sm opacity-90">ช่วยเพื่อนคิดคำตอบได้เลย</p>
              </div>
            )}

            {viewMode === "PRESSED_WAITING" && (
              <div className="space-y-2">
                <Hand className="mx-auto h-12 w-12 text-[var(--accent-primary)]" aria-hidden="true" />
                <h1 className="text-2xl font-bold">ส่งสัญญาณกดแล้ว</h1>
                <p className="text-[var(--ink-secondary)]">กำลังตรวจสอบลำดับเวลาจากเซิร์ฟเวอร์…</p>
              </div>
            )}

            {viewMode === "SPEED_RANKED" && (
              <div className="space-y-3">
                <Award
                  className="mx-auto h-16 w-16"
                  style={{ color: effectiveRank === 1 ? "var(--accent-gold)" : "var(--accent-primary)" }}
                  aria-hidden="true"
                />
                <h1 className="tabular-nums text-4xl font-extrabold sm:text-5xl">
                  {effectiveRank !== null ? `กดติดอันดับ #${effectiveRank}` : "กดติดแล้ว!"}
                </h1>
                {effectiveDeltaMs !== null && (
                  <p className="tabular-nums text-lg font-semibold text-[var(--ink-secondary)]">
                    {effectiveRank === 1
                      ? "เร็วที่สุดในรอบนี้!"
                      : `ช้ากว่าอันดับ 1 อยู่ ${formatDeltaSeconds(effectiveDeltaMs)}`}
                  </p>
                )}
                {myQueueEntry?.awarded && (
                  <p
                    className="inline-block rounded-xl px-4 py-1.5 text-base font-extrabold"
                    style={{ backgroundColor: "var(--bg-success-soft)", color: "var(--state-winner-deep)" }}
                  >
                    ได้รับคะแนนแล้ว!
                  </p>
                )}
                {!myQueueEntry?.awarded && (
                  <p className="text-sm text-[var(--ink-secondary)]">
                    {state.status === "OPEN" ? "กำลังรอผู้เล่นคนอื่นกด…" : "ปิดรับกดแล้ว รอพิธีกรให้คะแนน"}
                  </p>
                )}
              </div>
            )}

            {viewMode === "ELIMINATED_PLAYER" && (
              <div className="space-y-2 text-[var(--ink-secondary)]">
                <Lock className="mx-auto h-12 w-12" aria-hidden="true" />
                <h1 className="text-2xl font-bold text-[var(--ink-primary)]">คุณตอบผิดในข้อนี้แล้ว</h1>
                {state.activePlayerName ? (
                  <p>
                    กำลังตอบอยู่:{" "}
                    <strong className="text-[var(--ink-primary)]">
                      {state.activePlayerName} ({state.activeYearLabel})
                    </strong>
                  </p>
                ) : (
                  <p>รอข้อถัดไปนะครับ</p>
                )}
              </div>
            )}

            {viewMode === "ELIMINATED_YEAR" && (
              <div className="space-y-2 text-[var(--ink-secondary)]">
                <Lock className="mx-auto h-12 w-12" aria-hidden="true" />
                <h1 className="text-2xl font-bold text-[var(--ink-primary)]">
                  {config.groupLabel}ของคุณตอบผิดในข้อนี้แล้ว
                </h1>
                {state.activeYearLabel ? (
                  <p>
                    กำลังตอบอยู่:{" "}
                    <strong className="text-[var(--ink-primary)]">
                      {state.activeYearLabel} ({state.activePlayerName})
                    </strong>
                  </p>
                ) : (
                  <p>รอข้อถัดไปนะครับ</p>
                )}
              </div>
            )}

            {viewMode === "LOCKED_OTHER" && (
              <div className="space-y-2 text-[var(--ink-secondary)]">
                <Lock className="mx-auto h-12 w-12" aria-hidden="true" />
                <h1 className="text-2xl font-bold text-[var(--ink-primary)]">ไม่ทันรอบนี้</h1>
                {effectiveRank !== null && effectiveDeltaMs !== null && (
                  <p className="tabular-nums text-sm font-semibold text-[var(--accent-primary)]">
                    คุณกดได้อันดับ #{effectiveRank} ({formatDeltaSeconds(effectiveDeltaMs)})
                  </p>
                )}
                {effectiveRank === null && effectiveDeltaMs !== null && hasPressedThisAttempt && (
                  <p className="tabular-nums text-sm font-semibold text-[var(--accent-primary)]">
                    เพื่อนร่วม{config.groupLabel}กดเข้าคิวก่อนแล้ว (คุณกดตามหลัง {formatDeltaSeconds(effectiveDeltaMs)})
                  </p>
                )}
                <p className="text-base">
                  ฝ่ายที่ได้ตอบ:{" "}
                  <strong className="text-[var(--ink-primary)]">
                    {config.playMode === "TEAM"
                      ? `${state.activeYearLabel} (${state.activePlayerName})`
                      : `${state.activePlayerName} (${state.activeYearLabel})`}
                  </strong>
                </p>
              </div>
            )}
          </div>
        )}
      </section>
    </main>
  );
}
