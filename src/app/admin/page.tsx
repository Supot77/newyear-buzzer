"use client";

import { useCallback, useEffect, useState } from "react";
import { ArrowLeft, LogOut, QrCode, ShieldCheck, Sliders, Tv } from "lucide-react";
import { QrCodeModal } from "@/components/QrCodeModal";
import { RuleBanner } from "@/components/RuleBanner";
import { ScoreBar } from "@/components/ScoreBar";
import { SoloLeaderboard } from "@/components/SoloLeaderboard";
import { LiveDeckTab, type RoundActionOptions } from "@/components/admin/LiveDeckTab";
import { SetupTab, type AdminAccountRow, type AdminPlayerRow } from "@/components/admin/SetupTab";
import { useAdminHotkeys } from "@/hooks/useAdminHotkeys";
import { useGameRealtime } from "@/hooks/useGameRealtime";
import type { GameConfig } from "@/types/game";

interface CurrentAdmin {
  id: string;
  username: string;
  displayName: string;
}

export default function AdminPage() {
  const { state, applyState } = useGameRealtime();
  const [currentAdmin, setCurrentAdmin] = useState<CurrentAdmin | null>(null);
  const [needsSetup, setNeedsSetup] = useState(false);
  const [checkingAuth, setCheckingAuth] = useState(true);

  const [username, setUsername] = useState("");
  const [displayName, setDisplayName] = useState("");
  const [password, setPassword] = useState("");
  const [setupPin, setSetupPin] = useState("");
  const [authError, setAuthError] = useState<string | null>(null);
  const [authBusy, setAuthBusy] = useState(false);

  const [activeTab, setActiveTab] = useState<"live" | "setup">("live");
  const [busyAction, setBusyAction] = useState<string | null>(null);
  const [feedback, setFeedback] = useState<string | null>(null);
  const [qrOpen, setQrOpen] = useState(false);
  const [joinUrl, setJoinUrl] = useState("");
  const [players, setPlayers] = useState<AdminPlayerRow[]>([]);
  const [admins, setAdmins] = useState<AdminAccountRow[]>([]);

  const checkAuth = useCallback(async () => {
    try {
      const r = await fetch("/api/admin/login");
      const json = await r.json();
      setNeedsSetup(Boolean(json.needsSetup));
      if (r.ok && json.ok && json.admin) {
        setCurrentAdmin(json.admin as CurrentAdmin);
      } else {
        setCurrentAdmin(null);
      }
    } catch {
      setCurrentAdmin(null);
    } finally {
      setCheckingAuth(false);
    }
  }, []);

  useEffect(() => {
    setJoinUrl(window.location.origin);
    void checkAuth();
  }, [checkAuth]);

  const loadPlayers = useCallback(async () => {
    try {
      const res = await fetch("/api/admin/players");
      if (res.status === 401) {
        setCurrentAdmin(null);
        return;
      }
      if (res.ok) {
        const json = await res.json();
        setPlayers(json.players || []);
      }
    } catch {
      // ignore transient roster error
    }
  }, []);

  const loadAdmins = useCallback(async () => {
    try {
      const res = await fetch("/api/admin/users");
      if (res.ok) {
        const json = await res.json();
        setAdmins(json.admins || []);
      }
    } catch {
      // ignore transient error
    }
  }, []);

  useEffect(() => {
    if (!currentAdmin) return;
    void loadPlayers();
    void loadAdmins();
    const id = setInterval(() => void loadPlayers(), 10_000);
    return () => clearInterval(id);
  }, [currentAdmin, loadPlayers, loadAdmins]);

  async function handleAuthSubmit(e: React.FormEvent) {
    e.preventDefault();
    setAuthError(null);
    setAuthBusy(true);
    try {
      const payload = needsSetup
        ? { mode: "setup", username, displayName, password, setupPin }
        : { mode: "login", username, password };

      const res = await fetch("/api/admin/login", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });
      const json = await res.json();
      if (res.ok && json.ok) {
        setCurrentAdmin(json.admin as CurrentAdmin);
        setNeedsSetup(false);
        setPassword("");
        setSetupPin("");
      } else if (json.code === "INVALID_USERNAME") {
        setAuthError("ชื่อผู้ใช้ต้องเป็นภาษาอังกฤษหรือตัวเลข 3-32 ตัวอักษร");
      } else if (json.code === "WEAK_PASSWORD") {
        setAuthError("รหัสผ่านต้องยาวอย่างน้อย 6 ตัวอักษร");
      } else if (json.code === "INVALID_PIN") {
        setAuthError("รหัสยืนยันตั้งค่า (ADMIN_PIN) ไม่ถูกต้อง");
      } else if (json.code === "ADMIN_PIN_NOT_CONFIGURED") {
        setAuthError("ยังไม่ได้ตั้งค่า ADMIN_PIN ใน .env.local");
      } else {
        setAuthError("ชื่อผู้ใช้หรือรหัสผ่านไม่ถูกต้อง");
      }
    } catch {
      setAuthError("เชื่อมต่อเซิร์ฟเวอร์ไม่ได้");
    } finally {
      setAuthBusy(false);
    }
  }

  async function handleLogout() {
    await fetch("/api/admin/login", { method: "DELETE" });
    setCurrentAdmin(null);
    setPassword("");
  }

  const runRoundAction = useCallback(
    async (
      action:
        | "open"
        | "reopen_remaining"
        | "lock"
        | "select_queue"
        | "correct"
        | "wrong"
        | "next_year"
        | "reset"
        | "reset_counter"
        | "undo",
      opts?: RoundActionOptions
    ) => {
      if (
        action === "reset_counter" &&
        !window.confirm("ยืนยันรีเซ็ตเลขรอบกลับเป็นรอบที่ 1 และล้างคิวของรอบปัจจุบัน?")
      ) {
        return;
      }
      setBusyAction(action);
      setFeedback(null);
      try {
        const res = await fetch("/api/admin/round", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ action, ...opts }),
        });
        if (res.status === 401) {
          setCurrentAdmin(null);
          return;
        }
        const json = await res.json();
        if (!res.ok) {
          if (json.code === "ALREADY_AWARDED") {
            setFeedback("รายการนี้ได้รับคะแนนในรอบนี้ไปแล้ว");
          } else if (json.code === "NOTHING_TO_UNDO") {
            setFeedback("ไม่มีคำสั่งล่าสุดให้ย้อนกลับ");
          } else {
            setFeedback("ไม่สามารถดำเนินการได้ กรุณาลองใหม่");
          }
          return;
        }
        if (json.state) applyState(json.state);
        if (
          (action === "wrong" || action === "next_year") &&
          json.result &&
          json.result.hasNext === false &&
          json.state?.config?.buzzMode !== "SPEED_QUEUE"
        ) {
          setFeedback("ไม่มีฝ่ายอื่นกดค้างไว้ในคิว กดเปิดให้ฝ่ายที่เหลือแย่งกดใหม่ได้เลย");
        }
        if (action === "undo" && json.result?.undoneAction) {
          setFeedback("ย้อนกลับคำสั่งล่าสุดเรียบร้อยแล้ว");
        }
        if (action === "correct" || action === "wrong" || action === "undo") {
          void loadPlayers();
        }
      } catch {
        setFeedback("เครือข่ายมีปัญหา กรุณาลองใหม่");
      } finally {
        setBusyAction(null);
      }
    },
    [applyState, loadPlayers]
  );

  useAdminHotkeys({
    activeTab: currentAdmin ? activeTab : "setup",
    modalOpen: qrOpen,
    busy: busyAction !== null,
    state,
    onAction: (action) => void runRoundAction(action),
  });

  async function updateSettings(patch: Partial<GameConfig>) {
    setFeedback(null);
    try {
      const res = await fetch("/api/admin/settings", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(patch),
      });
      if (res.status === 401) {
        setCurrentAdmin(null);
        return;
      }
      const json = await res.json().catch(() => ({}));
      if (!res.ok || json.ok === false) {
        setFeedback("ไม่สามารถบันทึกการตั้งค่าได้ กรุณาตรวจสอบข้อมูลอีกครั้ง");
        return;
      }
      if (json.state) applyState(json.state);
      if (json.result?.roundReset) {
        setFeedback("เปลี่ยนกติกาหลักและรีเซ็ตรอบปัจจุบันเรียบร้อยแล้ว");
      }
    } catch {
      setFeedback("บันทึกการตั้งค่าไม่สำเร็จ");
    }
  }

  async function applyPreset(presetId: string) {
    setFeedback(null);
    try {
      const res = await fetch("/api/admin/settings", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ presetId }),
      });
      if (res.status === 401) {
        setCurrentAdmin(null);
        return;
      }
      const json = await res.json().catch(() => ({}));
      if (!res.ok || json.ok === false) {
        setFeedback("ไม่สามารถสลับชุดกติกาได้ กรุณาลองใหม่");
        return;
      }
      if (json.state) applyState(json.state);
      if (json.result?.roundReset) {
        setFeedback("สลับชุดกติกาและรีเซ็ตรอบปัจจุบันเรียบร้อยแล้ว");
      }
    } catch {
      setFeedback("สลับชุดกติกาไม่สำเร็จ");
    }
  }

  async function updateYear(yearId: string, payload: Record<string, unknown>) {
    setFeedback(null);
    try {
      const res = await fetch("/api/admin/years", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ yearId, ...payload }),
      });
      if (res.status === 401) {
        setCurrentAdmin(null);
        return;
      }
      const json = await res.json().catch(() => ({}));
      if (!res.ok || json.ok === false) {
        setFeedback("อัปเดตข้อมูลกลุ่มไม่สำเร็จ");
        return;
      }
      if (json.state) applyState(json.state);
    } catch {
      setFeedback("อัปเดตข้อมูลกลุ่มไม่สำเร็จ");
    }
  }

  async function addYear(label: string): Promise<boolean> {
    setFeedback(null);
    try {
      const res = await fetch("/api/admin/years", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ label, colorHex: "#0f766e", maxPlayers: 30 }),
      });
      if (res.status === 401) {
        setCurrentAdmin(null);
        return false;
      }
      const json = await res.json().catch(() => ({}));
      if (!res.ok || json.ok === false) {
        setFeedback("เพิ่มกลุ่มไม่สำเร็จ");
        return false;
      }
      if (json.state) applyState(json.state);
      return true;
    } catch {
      setFeedback("เพิ่มกลุ่มไม่สำเร็จ");
      return false;
    }
  }

  async function deleteYear(yearId: string) {
    const target = state?.years.find((y) => y.id === yearId);
    if (
      !window.confirm(
        `ยืนยันลบ "${target?.label ?? yearId}"? ผู้เล่นทั้งหมดในกลุ่มนี้จะถูกลบออกจากห้อง`
      )
    ) {
      return;
    }
    setFeedback(null);
    try {
      const res = await fetch(`/api/admin/years?yearId=${encodeURIComponent(yearId)}`, {
        method: "DELETE",
      });
      if (res.status === 401) {
        setCurrentAdmin(null);
        return;
      }
      const json = await res.json().catch(() => ({}));
      if (!res.ok || json.ok === false) {
        setFeedback("ลบกลุ่มไม่สำเร็จ");
        return;
      }
      if (json.state) applyState(json.state);
      await loadPlayers();
    } catch {
      setFeedback("ลบกลุ่มไม่สำเร็จ");
    }
  }

  async function updatePlayerScore(playerId: string, scoreDelta: number) {
    setFeedback(null);
    try {
      const res = await fetch("/api/admin/players", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ playerId, scoreDelta }),
      });
      if (res.status === 401) {
        setCurrentAdmin(null);
        return;
      }
      const json = await res.json().catch(() => ({}));
      if (!res.ok || json.ok === false) {
        setFeedback("ปรับคะแนนผู้เล่นไม่สำเร็จ");
        return;
      }
      if (json.state) applyState(json.state);
      await loadPlayers();
    } catch {
      setFeedback("ปรับคะแนนผู้เล่นไม่สำเร็จ");
    }
  }

  async function removePlayer(playerId: string) {
    setFeedback(null);
    try {
      const res = await fetch(`/api/admin/players?playerId=${encodeURIComponent(playerId)}`, {
        method: "DELETE",
      });
      if (res.status === 401) {
        setCurrentAdmin(null);
        return;
      }
      const json = await res.json().catch(() => ({}));
      if (!res.ok || json.ok === false) {
        setFeedback("ลบผู้เล่นไม่สำเร็จ");
        return;
      }
      if (json.state) applyState(json.state);
      await loadPlayers();
    } catch {
      setFeedback("ลบผู้เล่นไม่สำเร็จ");
    }
  }

  async function clearScope(scope: "players" | "scores" | "team_scores" | "solo_scores") {
    const promptMsg =
      scope === "players"
        ? "ยืนยันล้างรายชื่อผู้เล่นทั้งหมดออกจากห้อง?"
        : scope === "team_scores"
          ? "ยืนยันรีเซ็ตคะแนนกลุ่มทั้งหมดเป็น 0?"
          : scope === "solo_scores"
            ? "ยืนยันรีเซ็ตคะแนนเดี่ยวทั้งหมดเป็น 0?"
            : "ยืนยันรีเซ็ตคะแนนกลุ่มและคะแนนเดี่ยวทั้งหมดเป็น 0?";
    if (!window.confirm(promptMsg)) return;

    setFeedback(null);
    try {
      const res = await fetch(`/api/admin/players?scope=${scope}`, { method: "DELETE" });
      if (res.status === 401) {
        setCurrentAdmin(null);
        return;
      }
      const json = await res.json().catch(() => ({}));
      if (!res.ok || json.ok === false) {
        setFeedback("รีเซ็ตข้อมูลไม่สำเร็จ");
        return;
      }
      if (json.state) applyState(json.state);
      await loadPlayers();
    } catch {
      setFeedback("รีเซ็ตข้อมูลไม่สำเร็จ");
    }
  }

  async function handleAddAdmin(payload: {
    username: string;
    displayName: string;
    password: string;
  }): Promise<string | null> {
    try {
      const res = await fetch("/api/admin/users", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });
      const json = await res.json();
      if (!res.ok) {
        if (json.code === "USERNAME_TAKEN") return "ชื่อผู้ใช้นี้มีอยู่แล้ว";
        if (json.code === "INVALID_USERNAME") return "ชื่อผู้ใช้ต้องเป็น a-z, 0-9, _ ความยาว 3-32 ตัว";
        if (json.code === "WEAK_PASSWORD") return "รหัสผ่านต้องยาวอย่างน้อย 6 ตัวอักษร";
        return "เพิ่มบัญชีผู้ดูแลไม่สำเร็จ";
      }
      await loadAdmins();
      return null;
    } catch {
      return "เชื่อมต่อไม่สำเร็จ";
    }
  }

  async function handleDeleteAdmin(adminId: string) {
    const res = await fetch(`/api/admin/users?adminId=${encodeURIComponent(adminId)}`, {
      method: "DELETE",
    });
    if (res.ok) {
      await loadAdmins();
    } else {
      setFeedback("ลบบัญชีไม่สำเร็จ");
    }
  }

  if (checkingAuth || !state) {
    return (
      <main className="mx-auto flex min-h-[100dvh] max-w-4xl items-center justify-center p-6">
        <p className="font-semibold">กำลังโหลดหน้าควบคุมผู้ดูแลระบบ…</p>
      </main>
    );
  }

  if (!currentAdmin) {
    return (
      <main className="mx-auto flex min-h-[100dvh] max-w-sm flex-col justify-center gap-4 p-6">
        <form
          onSubmit={handleAuthSubmit}
          className="space-y-4 rounded-2xl border p-6"
          style={{ backgroundColor: "var(--bg-surface)", borderColor: "var(--border-subtle)" }}
        >
          <div className="flex items-center gap-2">
            <ShieldCheck className="h-6 w-6 text-[var(--accent-primary)]" aria-hidden="true" />
            <h1 className="text-xl font-extrabold" style={{ overflowWrap: "break-word", minWidth: 0 }}>
              {needsSetup ? "ตั้งค่าบัญชีผู้ดูแลคนแรก" : "เข้าสู่ระบบผู้ดูแลเกม"}
            </h1>
          </div>

          {needsSetup && (
            <p className="text-sm text-[var(--ink-secondary)]">
              ยังไม่มีบัญชีผู้ดูแลในระบบ กรุณาสร้างบัญชีแรกเพื่อเริ่มควบคุมเกม
            </p>
          )}

          <div className="space-y-1.5">
            <label htmlFor="admin-username" className="block text-sm font-bold">
              ชื่อผู้ใช้ (Username)
            </label>
            <input
              id="admin-username"
              type="text"
              value={username}
              onChange={(e) => setUsername(e.target.value)}
              placeholder="เช่น admin"
              className="h-11 w-full rounded-xl border px-3.5"
              style={{ borderColor: "var(--border-subtle)" }}
            />
          </div>

          {needsSetup && (
            <div className="space-y-1.5">
              <label htmlFor="admin-display" className="block text-sm font-bold">
                ชื่อที่แสดง
              </label>
              <input
                id="admin-display"
                type="text"
                value={displayName}
                onChange={(e) => setDisplayName(e.target.value)}
                placeholder="เช่น พี่บอส (MC)"
                className="h-11 w-full rounded-xl border px-3.5"
                style={{ borderColor: "var(--border-subtle)" }}
              />
            </div>
          )}

          <div className="space-y-1.5">
            <label htmlFor="admin-password" className="block text-sm font-bold">
              รหัสผ่าน
            </label>
            <input
              id="admin-password"
              type="password"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              placeholder="กรอกรหัสผ่าน"
              className="h-11 w-full rounded-xl border px-3.5"
              style={{ borderColor: "var(--border-subtle)" }}
            />
          </div>

          {needsSetup && (
            <div className="space-y-1.5">
              <label htmlFor="admin-pin" className="block text-sm font-bold">
                รหัสยืนยันตั้งค่า (ADMIN_PIN)
              </label>
              <input
                id="admin-pin"
                type="password"
                value={setupPin}
                onChange={(e) => setSetupPin(e.target.value)}
                placeholder="ค่า ADMIN_PIN จาก .env.local"
                className="h-11 w-full rounded-xl border px-3.5"
                style={{ borderColor: "var(--border-subtle)" }}
              />
            </div>
          )}

          {authError && (
            <p role="alert" className="text-sm font-semibold text-[var(--state-buzzer)]">
              {authError}
            </p>
          )}

          <button
            type="submit"
            disabled={authBusy}
            className="h-11 w-full cursor-pointer rounded-xl font-bold text-[var(--ink-on-accent)] disabled:opacity-60"
            style={{ backgroundColor: "var(--accent-primary)" }}
          >
            {authBusy ? "กำลังตรวจสอบ…" : needsSetup ? "สร้างบัญชีและเข้าสู่ระบบ" : "เข้าสู่ระบบ"}
          </button>
        </form>

        <a
          href="/"
          className="inline-flex min-h-[44px] items-center justify-center gap-1.5 text-sm font-semibold text-[var(--ink-secondary)] hover:underline"
        >
          <ArrowLeft className="h-4 w-4" aria-hidden="true" />
          กลับไปหน้าผู้เล่น
        </a>
      </main>
    );
  }

  const { config } = state;

  return (
    <main className="mx-auto max-w-5xl space-y-5 p-4 sm:p-6">
      <header className="flex flex-wrap items-center justify-between gap-3">
        <div style={{ minWidth: 0 }}>
          <div className="flex flex-wrap items-center gap-2">
            <h1 className="text-2xl font-extrabold" style={{ overflowWrap: "break-word", minWidth: 0 }}>
              {config.eventTitle} (รอบที่ {state.roundId})
            </h1>
            {config.segmentTitle && (
              <span
                className="rounded-lg px-2.5 py-0.5 text-xs font-bold"
                style={{ backgroundColor: "var(--bg-muted)", color: "var(--accent-primary)" }}
              >
                {config.segmentTitle}
              </span>
            )}
          </div>
          <p className="text-sm text-[var(--ink-secondary)]">
            ผู้ดูแล: <strong>{currentAdmin.displayName}</strong> ({currentAdmin.username})
            {config.joinLocked && " | ห้องถูกล็อกไม่รับคนใหม่"}
          </p>
        </div>

        <div className="flex flex-wrap gap-2">
          <a
            href="/"
            className="flex h-10 items-center gap-1.5 rounded-xl border px-3 text-sm font-semibold"
            style={{ backgroundColor: "var(--bg-surface)", borderColor: "var(--border-subtle)" }}
          >
            <ArrowLeft className="h-4 w-4" aria-hidden="true" />
            หน้าผู้เล่น
          </a>
          <button
            type="button"
            onClick={() => setQrOpen(true)}
            className="flex h-10 cursor-pointer items-center gap-2 rounded-xl border px-3.5 text-sm font-semibold"
            style={{ backgroundColor: "var(--bg-surface)", borderColor: "var(--border-subtle)" }}
          >
            <QrCode className="h-4 w-4" aria-hidden="true" />
            QR เข้าห้อง
          </button>
          <a
            href="/display"
            target="_blank"
            rel="noreferrer"
            className="flex h-10 items-center gap-2 rounded-xl border px-3.5 text-sm font-semibold"
            style={{ backgroundColor: "var(--bg-surface)", borderColor: "var(--border-subtle)" }}
          >
            <Tv className="h-4 w-4" aria-hidden="true" />
            จอกลางโปรเจกเตอร์
          </a>
          <button
            type="button"
            onClick={handleLogout}
            className="flex h-10 cursor-pointer items-center gap-1.5 rounded-xl border px-3 text-sm font-semibold text-[var(--state-buzzer)]"
            style={{ backgroundColor: "var(--bg-surface)", borderColor: "var(--border-subtle)" }}
          >
            <LogOut className="h-4 w-4" aria-hidden="true" />
            ออกจากระบบ
          </button>
        </div>
      </header>

      <RuleBanner config={config} variant="player" />

      {state.stateVersion === 0 && (
        <p
          role="alert"
          className="rounded-xl px-4 py-2.5 text-sm font-bold"
          style={{ backgroundColor: "var(--bg-error-soft)", color: "var(--state-buzzer)" }}
        >
          ฐานข้อมูลยังไม่พบ migration 004_flexible_buzzer.sql — กรุณารันไฟล์ SQL นี้ใน Supabase SQL Editor ก่อนใช้งานโหมดใหม่
        </p>
      )}

      <div className="space-y-2">
        {config.hideScores && (
          <p className="text-xs font-bold text-[var(--ink-warn)]">
            หมายเหตุ: ขณะนี้เปิดซ่อนคะแนนบนจอกลางอยู่ (ผู้ดูแลยังเห็นเลขจริงบนหน้านี้)
          </p>
        )}
        {config.playMode === "TEAM" ? (
          <ScoreBar
            years={state.years}
            activeYearId={state.activeYearId}
            variant="compact"
            groupLabel={config.groupLabel}
          />
        ) : (
          <div className="space-y-2">
            <SoloLeaderboard
              entries={state.soloLeaderboard}
              activePlayerTag={state.activePlayerTag}
              variant="compact"
              maxRows={5}
            />
            {config.soloCreditTeam && (
              <ScoreBar
                years={state.years}
                activeYearId={state.activeYearId}
                variant="compact"
                groupLabel={config.groupLabel}
              />
            )}
          </div>
        )}
      </div>

      <nav aria-label="แท็บการทำงานผู้ดูแล" className="flex gap-2 border-b pb-3" style={{ borderColor: "var(--border-subtle)" }}>
        <button
          type="button"
          onClick={() => setActiveTab("live")}
          aria-current={activeTab === "live" ? "page" : undefined}
          className="inline-flex h-10 cursor-pointer items-center gap-2 whitespace-nowrap rounded-xl border px-4 text-sm font-bold"
          style={{
            backgroundColor: activeTab === "live" ? "var(--accent-primary)" : "var(--bg-surface)",
            borderColor: activeTab === "live" ? "var(--accent-primary)" : "var(--border-subtle)",
            color: activeTab === "live" ? "var(--ink-on-accent)" : "var(--ink-primary)",
          }}
        >
          คุมเวทีสด (Live Deck)
        </button>
        <button
          type="button"
          onClick={() => setActiveTab("setup")}
          aria-current={activeTab === "setup" ? "page" : undefined}
          className="inline-flex h-10 cursor-pointer items-center gap-2 whitespace-nowrap rounded-xl border px-4 text-sm font-bold"
          style={{
            backgroundColor: activeTab === "setup" ? "var(--accent-primary)" : "var(--bg-surface)",
            borderColor: activeTab === "setup" ? "var(--accent-primary)" : "var(--border-subtle)",
            color: activeTab === "setup" ? "var(--ink-on-accent)" : "var(--ink-primary)",
          }}
        >
          <Sliders className="h-4 w-4" aria-hidden="true" />
          ตั้งค่าและห้อง (Setup)
        </button>
      </nav>

      {activeTab === "live" ? (
        <LiveDeckTab
          state={state}
          busyAction={busyAction}
          feedback={feedback}
          onRoundAction={(action, opts) => void runRoundAction(action, opts)}
          onUpdateSettings={(patch) => void updateSettings(patch)}
        />
      ) : (
        <div className="space-y-4">
          {feedback && (
            <p
              role="status"
              className="rounded-xl px-3.5 py-2 text-sm font-semibold"
              style={{ backgroundColor: "var(--bg-warn-soft)", color: "var(--ink-warn)" }}
            >
              {feedback}
            </p>
          )}
          <SetupTab
            state={state}
            currentAdminId={currentAdmin.id}
            players={players}
            admins={admins}
            onApplyPreset={applyPreset}
            onUpdateSettings={updateSettings}
            onUpdateYear={updateYear}
            onAddYear={addYear}
            onDeleteYear={deleteYear}
            onUpdatePlayerScore={updatePlayerScore}
            onRemovePlayer={removePlayer}
            onRefreshPlayers={loadPlayers}
            onClearScope={clearScope}
            onResetCounter={() => runRoundAction("reset_counter")}
            onAddAdmin={handleAddAdmin}
            onDeleteAdmin={handleDeleteAdmin}
          />
        </div>
      )}

      <QrCodeModal open={qrOpen} onClose={() => setQrOpen(false)} joinUrl={joinUrl} />
    </main>
  );
}
