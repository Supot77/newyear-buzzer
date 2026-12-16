"use client";

import { useEffect, useState } from "react";
import { Minus, Plus, RefreshCw, RotateCcw, Search, Trash2, UserPlus } from "lucide-react";
import { GAME_PRESETS, isStructuralSettingChange } from "@/lib/presets";
import type { BuzzMode, GameConfig, PlayMode, PublicGameState, WrongAction } from "@/types/game";

export interface AdminPlayerRow {
  id: string;
  nickname: string;
  year_id: string;
  score: number;
}

export interface AdminAccountRow {
  id: string;
  username: string;
  display_name: string;
}

interface SetupTabProps {
  state: PublicGameState;
  currentAdminId: string;
  players: AdminPlayerRow[];
  admins: AdminAccountRow[];
  onApplyPreset: (presetId: string) => Promise<void>;
  onUpdateSettings: (patch: Partial<GameConfig>) => Promise<void>;
  onUpdateYear: (yearId: string, payload: Record<string, unknown>) => Promise<void>;
  onAddYear: (label: string) => Promise<boolean>;
  onDeleteYear: (yearId: string) => Promise<void>;
  onUpdatePlayerScore: (playerId: string, scoreDelta: number) => Promise<void>;
  onRemovePlayer: (playerId: string) => Promise<void>;
  onRefreshPlayers: () => Promise<void>;
  onClearScope: (scope: "players" | "scores" | "team_scores" | "solo_scores") => Promise<void>;
  onResetCounter: () => Promise<void>;
  onAddAdmin: (payload: { username: string; displayName: string; password: string }) => Promise<string | null>;
  onDeleteAdmin: (adminId: string) => Promise<void>;
}

const GROUP_COLORS = ["#dc2626", "#16a34a", "#2563eb", "#d97706", "#9333ea", "#0f766e"];

export function SetupTab({
  state,
  currentAdminId,
  players,
  admins,
  onApplyPreset,
  onUpdateSettings,
  onUpdateYear,
  onAddYear,
  onDeleteYear,
  onUpdatePlayerScore,
  onRemovePlayer,
  onRefreshPlayers,
  onClearScope,
  onResetCounter,
  onAddAdmin,
  onDeleteAdmin,
}: SetupTabProps) {
  const { config } = state;

  const [eventTitle, setEventTitle] = useState(config.eventTitle);
  const [segmentTitle, setSegmentTitle] = useState(config.segmentTitle);
  const [groupLabel, setGroupLabel] = useState(config.groupLabel);
  const [customPoints, setCustomPoints] = useState(String(config.roundPoints));
  const [customPenalty, setCustomPenalty] = useState(String(config.wrongPenalty));

  const [newYearLabel, setNewYearLabel] = useState("");
  const [editingLabels, setEditingLabels] = useState<Record<string, string>>({});
  const [playerQuery, setPlayerQuery] = useState("");

  const [newAdminUser, setNewAdminUser] = useState("");
  const [newAdminDisplay, setNewAdminDisplay] = useState("");
  const [newAdminPass, setNewAdminPass] = useState("");
  const [adminMsg, setAdminMsg] = useState<string | null>(null);

  useEffect(() => {
    setEventTitle(config.eventTitle);
    setSegmentTitle(config.segmentTitle);
    setGroupLabel(config.groupLabel);
    setCustomPoints(String(config.roundPoints));
    setCustomPenalty(String(config.wrongPenalty));
  }, [config.eventTitle, config.segmentTitle, config.groupLabel, config.roundPoints, config.wrongPenalty]);

  const isRoundActive =
    state.status !== "LOCKED" ||
    state.queueVisible ||
    state.eliminatedYearIds.length > 0 ||
    state.eliminatedPlayerTags.length > 0;

  function confirmStructuralIfNeeded(patch: Partial<GameConfig>): boolean {
    if (!isRoundActive) return true;
    if (!isStructuralSettingChange(config, patch)) return true;
    return window.confirm("รอบปัจจุบันยังเปิดหรือมีคิวค้างอยู่ การเปลี่ยนโหมดกติกาจะรีเซ็ตรอบนี้ ยืนยันหรือไม่?");
  }

  async function handlePresetClick(presetId: string, patch: Partial<GameConfig>) {
    if (!confirmStructuralIfNeeded(patch)) return;
    await onApplyPreset(presetId);
  }

  async function handleStructuralUpdate(patch: Partial<GameConfig>) {
    if (!confirmStructuralIfNeeded(patch)) return;
    await onUpdateSettings(patch);
  }

  async function handleTextSave(e: React.FormEvent) {
    e.preventDefault();
    await onUpdateSettings({
      eventTitle: eventTitle.trim() || config.eventTitle,
      segmentTitle: segmentTitle.trim(),
      groupLabel: groupLabel.trim() || config.groupLabel,
    });
  }

  async function handleAddYearSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (!newYearLabel.trim()) return;
    const ok = await onAddYear(newYearLabel.trim());
    if (ok) setNewYearLabel("");
  }

  async function handleAddAdminSubmit(e: React.FormEvent) {
    e.preventDefault();
    setAdminMsg(null);
    const err = await onAddAdmin({
      username: newAdminUser,
      displayName: newAdminDisplay,
      password: newAdminPass,
    });
    if (err) {
      setAdminMsg(err);
    } else {
      setNewAdminUser("");
      setNewAdminDisplay("");
      setNewAdminPass("");
      setAdminMsg("เพิ่มบัญชีผู้ดูแลเรียบร้อยแล้ว");
    }
  }

  const filteredPlayers = players.filter((p) =>
    p.nickname.toLowerCase().includes(playerQuery.trim().toLowerCase())
  );

  return (
    <div className="space-y-6">
      <section
        className="space-y-3 rounded-2xl border p-5"
        style={{ backgroundColor: "var(--bg-surface)", borderColor: "var(--border-subtle)" }}
      >
        <h2 className="text-lg font-bold">ชุดกติกาสำเร็จรูป (1 คลิก)</h2>
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
          {GAME_PRESETS.map((preset) => {
            const isMatch =
              config.playMode === preset.patch.playMode &&
              config.buzzMode === preset.patch.buzzMode &&
              config.wrongAction === preset.patch.wrongAction;
            return (
              <button
                key={preset.id}
                type="button"
                onClick={() => void handlePresetClick(preset.id, preset.patch)}
                className="flex cursor-pointer flex-col items-start gap-1 rounded-xl border-2 p-3.5 text-left"
                style={{
                  borderColor: isMatch ? "var(--accent-primary)" : "var(--border-subtle)",
                  backgroundColor: isMatch ? "var(--bg-muted)" : "var(--bg-canvas)",
                }}
              >
                <span className="font-bold text-[var(--ink-primary)]">{preset.name}</span>
                <span className="text-xs text-[var(--ink-secondary)]">{preset.description}</span>
              </button>
            );
          })}
        </div>
      </section>

      <section
        className="space-y-4 rounded-2xl border p-5"
        style={{ backgroundColor: "var(--bg-surface)", borderColor: "var(--border-subtle)" }}
      >
        <h2 className="text-lg font-bold">ปรับกติกาและควบคุมห้อง</h2>

        <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
          <div className="space-y-1.5">
            <label htmlFor="cfg-play-mode" className="block text-sm font-bold">
              รูปแบบผู้เล่น
            </label>
            <select
              id="cfg-play-mode"
              value={config.playMode}
              onChange={(e) => void handleStructuralUpdate({ playMode: e.target.value as PlayMode })}
              className="h-10 w-full rounded-xl border px-3 text-sm"
              style={{ borderColor: "var(--border-subtle)", backgroundColor: "var(--bg-canvas)" }}
            >
              <option value="TEAM">โหมดกลุ่ม/ทีม ({config.groupLabel})</option>
              <option value="SOLO">โหมดเดี่ยว (แข่งกันทุกคน)</option>
            </select>
          </div>

          <div className="space-y-1.5">
            <label htmlFor="cfg-buzz-mode" className="block text-sm font-bold">
              รูปแบบการกด
            </label>
            <select
              id="cfg-buzz-mode"
              value={config.buzzMode}
              onChange={(e) => void handleStructuralUpdate({ buzzMode: e.target.value as BuzzMode })}
              className="h-10 w-full rounded-xl border px-3 text-sm"
              style={{ borderColor: "var(--border-subtle)", backgroundColor: "var(--bg-canvas)" }}
            >
              <option value="CLASSIC_LOCK">กดก่อนได้ตอบ (ล็อกจอ)</option>
              <option value="SPEED_QUEUE">แข่งความเร็ว (โชว์อันดับ 1–15)</option>
            </select>
          </div>

          <div className="space-y-1.5">
            <label htmlFor="cfg-wrong-action" className="block text-sm font-bold">
              เมื่อตอบผิด
            </label>
            <select
              id="cfg-wrong-action"
              value={config.wrongAction}
              onChange={(e) => void handleStructuralUpdate({ wrongAction: e.target.value as WrongAction })}
              className="h-10 w-full rounded-xl border px-3 text-sm"
              style={{ borderColor: "var(--border-subtle)", backgroundColor: "var(--bg-canvas)" }}
            >
              <option value="ELIMINATE_GROUP">ตัดสิทธิ์ทั้ง{config.groupLabel}</option>
              <option value="ELIMINATE_PLAYER">ตัดสิทธิ์เฉพาะคนกด</option>
              <option value="NONE">ไม่ตัดสิทธิ์</option>
            </select>
          </div>
        </div>

        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
          <div className="flex items-end gap-2">
            <div className="flex-1 space-y-1.5">
              <label htmlFor="cfg-round-points" className="block text-sm font-bold">
                แต้มเมื่อตอบถูก (0–100)
              </label>
              <input
                id="cfg-round-points"
                type="number"
                min={0}
                max={100}
                value={customPoints}
                onChange={(e) => setCustomPoints(e.target.value)}
                className="h-10 w-full rounded-xl border px-3 text-sm"
                style={{ borderColor: "var(--border-subtle)", backgroundColor: "var(--bg-canvas)" }}
              />
            </div>
            <button
              type="button"
              onClick={() => {
                const n = Number(customPoints);
                if (Number.isInteger(n) && n >= 0 && n <= 100) {
                  void onUpdateSettings({ roundPoints: n });
                }
              }}
              className="h-10 cursor-pointer whitespace-nowrap rounded-xl px-4 text-sm font-bold text-[var(--ink-on-accent)]"
              style={{ backgroundColor: "var(--accent-primary)" }}
            >
              ตั้งแต้ม
            </button>
          </div>

          <div className="flex items-end gap-2">
            <div className="flex-1 space-y-1.5">
              <label htmlFor="cfg-wrong-penalty" className="block text-sm font-bold">
                หักแต้มเมื่อตอบผิด (0 = ไม่หัก)
              </label>
              <input
                id="cfg-wrong-penalty"
                type="number"
                min={0}
                max={100}
                value={customPenalty}
                onChange={(e) => setCustomPenalty(e.target.value)}
                className="h-10 w-full rounded-xl border px-3 text-sm"
                style={{ borderColor: "var(--border-subtle)", backgroundColor: "var(--bg-canvas)" }}
              />
            </div>
            <button
              type="button"
              onClick={() => {
                const n = Number(customPenalty);
                if (Number.isInteger(n) && n >= 0 && n <= 100) {
                  void onUpdateSettings({ wrongPenalty: n });
                }
              }}
              className="h-10 cursor-pointer whitespace-nowrap rounded-xl px-4 text-sm font-bold text-[var(--ink-on-accent)]"
              style={{ backgroundColor: "var(--accent-primary)" }}
            >
              ตั้งโทษหัก
            </button>
          </div>
        </div>

        <div className="flex flex-wrap gap-3 pt-1">
          <label className="flex cursor-pointer items-center gap-2 rounded-xl border px-3 py-2 text-sm font-semibold"
            style={{ borderColor: "var(--border-subtle)", backgroundColor: "var(--bg-canvas)" }}
          >
            <input
              type="checkbox"
              checked={config.antiSpamEnabled}
              onChange={(e) => void onUpdateSettings({ antiSpamEnabled: e.target.checked })}
            />
            กันกดรัวสแปมหน้าจอ (ล็อก 3 วิ)
          </label>

          <label className="flex cursor-pointer items-center gap-2 rounded-xl border px-3 py-2 text-sm font-semibold"
            style={{ borderColor: "var(--border-subtle)", backgroundColor: "var(--bg-canvas)" }}
          >
            <input
              type="checkbox"
              checked={config.joinLocked}
              onChange={(e) => void onUpdateSettings({ joinLocked: e.target.checked })}
            />
            ล็อกห้อง (ปิดรับผู้เล่นใหม่)
          </label>

          <label className="flex cursor-pointer items-center gap-2 rounded-xl border px-3 py-2 text-sm font-semibold"
            style={{ borderColor: "var(--border-subtle)", backgroundColor: "var(--bg-canvas)" }}
          >
            <input
              type="checkbox"
              checked={config.soloCreditTeam}
              onChange={(e) => void onUpdateSettings({ soloCreditTeam: e.target.checked })}
            />
            โหมดเดี่ยวบวกแต้มเข้ากลุ่มด้วย
          </label>
        </div>

        <form onSubmit={handleTextSave} className="grid grid-cols-1 gap-3 border-t pt-4 sm:grid-cols-4" style={{ borderColor: "var(--border-subtle)" }}>
          <div className="space-y-1">
            <label htmlFor="cfg-event-title" className="block text-xs font-bold text-[var(--ink-secondary)]">
              ชื่อรายการ / งาน
            </label>
            <input
              id="cfg-event-title"
              type="text"
              maxLength={60}
              value={eventTitle}
              onChange={(e) => setEventTitle(e.target.value)}
              className="h-10 w-full rounded-xl border px-3 text-sm"
              style={{ borderColor: "var(--border-subtle)", backgroundColor: "var(--bg-canvas)" }}
            />
          </div>
          <div className="space-y-1">
            <label htmlFor="cfg-segment-title" className="block text-xs font-bold text-[var(--ink-secondary)]">
              ชื่อช่วงเกม (ไม่ใส่ได้)
            </label>
            <input
              id="cfg-segment-title"
              type="text"
              maxLength={60}
              value={segmentTitle}
              onChange={(e) => setSegmentTitle(e.target.value)}
              placeholder="เช่น ทายเพลงแปลภาษา"
              className="h-10 w-full rounded-xl border px-3 text-sm"
              style={{ borderColor: "var(--border-subtle)", backgroundColor: "var(--bg-canvas)" }}
            />
          </div>
          <div className="space-y-1">
            <label htmlFor="cfg-group-label" className="block text-xs font-bold text-[var(--ink-secondary)]">
              คำเรียกกลุ่ม
            </label>
            <input
              id="cfg-group-label"
              type="text"
              maxLength={20}
              value={groupLabel}
              onChange={(e) => setGroupLabel(e.target.value)}
              placeholder="ทีม / สี / ชั้นปี"
              className="h-10 w-full rounded-xl border px-3 text-sm"
              style={{ borderColor: "var(--border-subtle)", backgroundColor: "var(--bg-canvas)" }}
            />
          </div>
          <div className="flex items-end">
            <button
              type="submit"
              className="h-10 w-full cursor-pointer whitespace-nowrap rounded-xl px-4 text-sm font-bold text-[var(--ink-on-accent)]"
              style={{ backgroundColor: "var(--accent-primary)" }}
            >
              บันทึกข้อความหน้าจอ
            </button>
          </div>
        </form>
      </section>

      <section
        className="space-y-4 rounded-2xl border p-5"
        style={{ backgroundColor: "var(--bg-surface)", borderColor: "var(--border-subtle)" }}
      >
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h2 className="text-lg font-bold">จัดการ{config.groupLabel}และคะแนนกลุ่ม</h2>
          <div className="flex flex-wrap gap-2">
            <button
              type="button"
              onClick={() => void onClearScope("team_scores")}
              className="cursor-pointer whitespace-nowrap rounded-lg border px-3 py-1.5 text-xs font-semibold"
              style={{ borderColor: "var(--border-subtle)" }}
            >
              รีคะแนน{config.groupLabel}เป็น 0
            </button>
            <button
              type="button"
              onClick={() => void onClearScope("solo_scores")}
              className="cursor-pointer whitespace-nowrap rounded-lg border px-3 py-1.5 text-xs font-semibold"
              style={{ borderColor: "var(--border-subtle)" }}
            >
              รีคะแนนเดี่ยวเป็น 0
            </button>
            <button
              type="button"
              onClick={() => void onClearScope("scores")}
              className="cursor-pointer whitespace-nowrap rounded-lg border px-3 py-1.5 text-xs font-semibold"
              style={{ borderColor: "var(--border-subtle)" }}
            >
              รีคะแนนทั้งหมดเป็น 0
            </button>
            <button
              type="button"
              onClick={() => void onResetCounter()}
              className="inline-flex cursor-pointer items-center gap-1 whitespace-nowrap rounded-lg border px-3 py-1.5 text-xs font-semibold"
              style={{ borderColor: "var(--border-subtle)" }}
            >
              <RotateCcw className="h-3.5 w-3.5" aria-hidden="true" />
              รีเลขรอบเป็น 1
            </button>
          </div>
        </div>

        <div className="space-y-2.5">
          {state.years.map((y) => {
            const labelValue = editingLabels[y.id] ?? y.label;
            return (
              <div
                key={y.id}
                className="flex flex-wrap items-center justify-between gap-3 rounded-xl border px-3.5 py-2.5"
                style={{ borderColor: "var(--border-subtle)" }}
              >
                <div className="flex flex-wrap items-center gap-2.5">
                  <div className="flex items-center gap-1" role="group" aria-label={`เลือกสี ${y.label}`}>
                    {GROUP_COLORS.map((hex) => (
                      <button
                        key={hex}
                        type="button"
                        aria-label={`เปลี่ยนสี ${y.label} เป็น ${hex}`}
                        onClick={() => void onUpdateYear(y.id, { colorHex: hex })}
                        className="h-5 w-5 cursor-pointer rounded-sm border"
                        style={{
                          backgroundColor: hex,
                          borderColor: y.colorHex.toLowerCase() === hex ? "var(--ink-primary)" : "transparent",
                          borderWidth: y.colorHex.toLowerCase() === hex ? "2px" : "1px",
                        }}
                      />
                    ))}
                  </div>
                  <input
                    type="text"
                    aria-label={`ชื่อ ${y.label}`}
                    value={labelValue}
                    onChange={(e) => setEditingLabels((prev) => ({ ...prev, [y.id]: e.target.value }))}
                    onBlur={() => {
                      const trimmed = labelValue.trim();
                      if (trimmed && trimmed !== y.label) {
                        void onUpdateYear(y.id, { label: trimmed });
                      }
                    }}
                    className="h-9 w-36 rounded-lg border px-2.5 text-sm font-bold"
                    style={{ borderColor: "var(--border-subtle)", backgroundColor: "var(--bg-canvas)" }}
                  />
                  <span className="tabular-nums text-xs text-[var(--ink-secondary)]">
                    {y.playerCount}/{y.maxPlayers ?? "ไม่จำกัด"} คน
                  </span>
                </div>

                <div className="flex flex-wrap items-center gap-2">
                  <select
                    aria-label={`โควตาผู้เล่น ${y.label}`}
                    value={y.maxPlayers === null ? "unlimited" : String(y.maxPlayers)}
                    onChange={(e) =>
                      void onUpdateYear(y.id, {
                        maxPlayers: e.target.value === "unlimited" ? null : Number(e.target.value),
                      })
                    }
                    className="h-9 rounded-lg border px-2 text-sm"
                    style={{ borderColor: "var(--border-subtle)" }}
                  >
                    <option value="20">จำกัด 20 คน</option>
                    <option value="30">จำกัด 30 คน</option>
                    <option value="50">จำกัด 50 คน</option>
                    <option value="unlimited">ไม่จำกัด</option>
                  </select>

                  <button
                    type="button"
                    aria-label={`ลดคะแนน ${y.label}`}
                    onClick={() => void onUpdateYear(y.id, { scoreDelta: -1 })}
                    className="flex h-9 w-9 cursor-pointer items-center justify-center rounded-lg border"
                    style={{ borderColor: "var(--border-subtle)" }}
                  >
                    <Minus className="h-4 w-4" aria-hidden="true" />
                  </button>
                  <span className="tabular-nums w-8 text-center font-bold">{y.score}</span>
                  <button
                    type="button"
                    aria-label={`เพิ่มคะแนน ${y.label}`}
                    onClick={() => void onUpdateYear(y.id, { scoreDelta: 1 })}
                    className="flex h-9 w-9 cursor-pointer items-center justify-center rounded-lg border"
                    style={{ borderColor: "var(--border-subtle)" }}
                  >
                    <Plus className="h-4 w-4" aria-hidden="true" />
                  </button>

                  {state.years.length > 1 && (
                    <button
                      type="button"
                      aria-label={`ลบ ${y.label}`}
                      onClick={() => void onDeleteYear(y.id)}
                      className="flex h-9 w-9 cursor-pointer items-center justify-center rounded-lg border text-[var(--state-buzzer)]"
                      style={{ borderColor: "var(--border-subtle)" }}
                    >
                      <Trash2 className="h-4 w-4" aria-hidden="true" />
                    </button>
                  )}
                </div>
              </div>
            );
          })}
        </div>

        <form onSubmit={handleAddYearSubmit} className="flex gap-2">
          <input
            type="text"
            aria-label={`ชื่อ${config.groupLabel}ใหม่`}
            value={newYearLabel}
            onChange={(e) => setNewYearLabel(e.target.value)}
            placeholder={`เพิ่ม${config.groupLabel}ใหม่ เช่น สีม่วง / ทีมพิเศษ`}
            className="h-10 flex-1 rounded-xl border px-3 text-sm"
            style={{ borderColor: "var(--border-subtle)" }}
          />
          <button
            type="submit"
            className="h-10 cursor-pointer whitespace-nowrap rounded-xl px-4 text-sm font-bold text-[var(--ink-on-accent)]"
            style={{ backgroundColor: "var(--accent-primary)" }}
          >
            เพิ่ม{config.groupLabel}
          </button>
        </form>
      </section>

      <section
        className="space-y-3 rounded-2xl border p-5"
        style={{ backgroundColor: "var(--bg-surface)", borderColor: "var(--border-subtle)" }}
      >
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h2 className="text-base font-bold">รายชื่อผู้เข้าร่วมและคะแนนเดี่ยว ({players.length} คน)</h2>
          <div className="flex flex-wrap gap-2">
            <button
              type="button"
              onClick={() => void onRefreshPlayers()}
              className="flex cursor-pointer items-center gap-1.5 rounded-lg border px-2.5 py-1 text-xs font-semibold"
              style={{ borderColor: "var(--border-subtle)" }}
            >
              <RefreshCw className="h-3.5 w-3.5" aria-hidden="true" />
              รีเฟรชรายชื่อ
            </button>
            <button
              type="button"
              onClick={() => void onClearScope("players")}
              className="cursor-pointer whitespace-nowrap rounded-lg border px-2.5 py-1 text-xs font-semibold text-[var(--state-buzzer)]"
              style={{ borderColor: "var(--border-subtle)" }}
            >
              ล้างผู้เล่นทั้งหมด
            </button>
          </div>
        </div>

        <div className="relative">
          <Search
            className="pointer-events-none absolute top-2.5 left-3 h-4 w-4 text-[var(--ink-secondary)]"
            aria-hidden="true"
          />
          <input
            type="search"
            value={playerQuery}
            onChange={(e) => setPlayerQuery(e.target.value)}
            placeholder="ค้นหาชื่อผู้เล่น…"
            aria-label="ค้นหาชื่อผู้เล่น"
            className="h-9 w-full rounded-xl border pr-3 pl-9 text-sm"
            style={{ borderColor: "var(--border-subtle)", backgroundColor: "var(--bg-canvas)" }}
          />
        </div>

        <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
          {filteredPlayers.map((p) => {
            const label = state.years.find((y) => y.id === p.year_id)?.label ?? p.year_id;
            return (
              <div
                key={p.id}
                className="flex items-center justify-between gap-2 rounded-xl border px-3 py-2 text-sm"
                style={{ borderColor: "var(--border-subtle)", backgroundColor: "var(--bg-canvas)" }}
              >
                <div className="min-w-0">
                  <span className="font-bold">{p.nickname}</span>{" "}
                  <span className="text-xs text-[var(--ink-secondary)]">({label})</span>
                </div>
                <div className="flex items-center gap-1.5">
                  <button
                    type="button"
                    aria-label={`ลดคะแนนเดี่ยว ${p.nickname}`}
                    onClick={() => void onUpdatePlayerScore(p.id, -1)}
                    className="flex h-7 w-7 cursor-pointer items-center justify-center rounded-md border"
                    style={{ borderColor: "var(--border-subtle)", backgroundColor: "var(--bg-surface)" }}
                  >
                    <Minus className="h-3.5 w-3.5" aria-hidden="true" />
                  </button>
                  <span className="tabular-nums w-6 text-center text-xs font-extrabold">{p.score}</span>
                  <button
                    type="button"
                    aria-label={`เพิ่มคะแนนเดี่ยว ${p.nickname}`}
                    onClick={() => void onUpdatePlayerScore(p.id, 1)}
                    className="flex h-7 w-7 cursor-pointer items-center justify-center rounded-md border"
                    style={{ borderColor: "var(--border-subtle)", backgroundColor: "var(--bg-surface)" }}
                  >
                    <Plus className="h-3.5 w-3.5" aria-hidden="true" />
                  </button>
                  <button
                    type="button"
                    aria-label={`ลบ ${p.nickname}`}
                    onClick={() => void onRemovePlayer(p.id)}
                    className="cursor-pointer rounded p-1 text-[var(--state-buzzer)] hover:opacity-80"
                  >
                    <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                  </button>
                </div>
              </div>
            );
          })}
        </div>
      </section>

      <section
        className="space-y-4 rounded-2xl border p-5"
        style={{ backgroundColor: "var(--bg-surface)", borderColor: "var(--border-subtle)" }}
      >
        <h2 className="text-base font-bold">จัดการบัญชีผู้ดูแลระบบ ({admins.length} บัญชี)</h2>
        <div className="flex flex-wrap gap-2">
          {admins.map((a) => (
            <span
              key={a.id}
              className="inline-flex items-center gap-2 rounded-lg border px-3 py-1.5 text-sm"
              style={{ borderColor: "var(--border-subtle)", backgroundColor: "var(--bg-canvas)" }}
            >
              <span>
                <strong>{a.display_name}</strong> ({a.username})
              </span>
              {a.id !== currentAdminId && (
                <button
                  type="button"
                  aria-label={`ลบบัญชี ${a.username}`}
                  onClick={() => void onDeleteAdmin(a.id)}
                  className="cursor-pointer rounded p-0.5 text-[var(--state-buzzer)] hover:opacity-80"
                >
                  <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                </button>
              )}
            </span>
          ))}
        </div>

        <form onSubmit={handleAddAdminSubmit} className="grid grid-cols-1 gap-2 sm:grid-cols-4">
          <input
            type="text"
            aria-label="ชื่อผู้ใช้แอดมินใหม่"
            value={newAdminUser}
            onChange={(e) => setNewAdminUser(e.target.value)}
            placeholder="Username เช่น staff02"
            className="h-10 rounded-xl border px-3 text-sm"
            style={{ borderColor: "var(--border-subtle)" }}
          />
          <input
            type="text"
            aria-label="ชื่อที่แสดงแอดมินใหม่"
            value={newAdminDisplay}
            onChange={(e) => setNewAdminDisplay(e.target.value)}
            placeholder="ชื่อที่แสดง เช่น สตาฟ 2"
            className="h-10 rounded-xl border px-3 text-sm"
            style={{ borderColor: "var(--border-subtle)" }}
          />
          <input
            type="password"
            aria-label="รหัสผ่านแอดมินใหม่"
            value={newAdminPass}
            onChange={(e) => setNewAdminPass(e.target.value)}
            placeholder="รหัสผ่าน (6+ ตัว)"
            className="h-10 rounded-xl border px-3 text-sm"
            style={{ borderColor: "var(--border-subtle)" }}
          />
          <button
            type="submit"
            className="flex h-10 cursor-pointer items-center justify-center gap-1.5 rounded-xl px-4 text-sm font-bold text-[var(--ink-on-accent)]"
            style={{ backgroundColor: "var(--accent-primary)" }}
          >
            <UserPlus className="h-4 w-4" aria-hidden="true" />
            เพิ่มแอดมิน
          </button>
        </form>
        {adminMsg && <p className="text-sm font-semibold text-[var(--ink-secondary)]">{adminMsg}</p>}
      </section>
    </div>
  );
}
