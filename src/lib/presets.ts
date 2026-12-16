import type { GameConfig } from "@/types/game";

export interface GamePreset {
  id: string;
  name: string;
  description: string;
  patch: Partial<GameConfig>;
}

export const GAME_PRESETS: GamePreset[] = [
  {
    id: "classic_team",
    name: "ทีมแย่งตอบ (Classic)",
    description: "กดคนแรกได้สิทธิ์ตอบ ตอบผิดตัดสิทธิ์ทั้งกลุ่ม (+1 แต้ม)",
    patch: {
      playMode: "TEAM",
      buzzMode: "CLASSIC_LOCK",
      wrongAction: "ELIMINATE_GROUP",
      roundPoints: 1,
      bonusMultiplier: 1,
      wrongPenalty: 0,
    },
  },
  {
    id: "steal_penalty",
    name: "ทีมชิงไหวพริบ (หักแต้ม)",
    description: "ตอบถูก +2 ตอบผิด -1 ตัดสิทธิ์เฉพาะคนกด เพื่อนในกลุ่มช่วยกดต่อได้",
    patch: {
      playMode: "TEAM",
      buzzMode: "CLASSIC_LOCK",
      wrongAction: "ELIMINATE_PLAYER",
      roundPoints: 2,
      bonusMultiplier: 1,
      wrongPenalty: 1,
    },
  },
  {
    id: "solo_clash",
    name: "เดี่ยวแย่งตอบ",
    description: "ทุกคนแข่งกันเอง กดอิสระไม่ล็อกตามกลุ่ม นับคะแนนรายคน",
    patch: {
      playMode: "SOLO",
      buzzMode: "CLASSIC_LOCK",
      wrongAction: "ELIMINATE_PLAYER",
      roundPoints: 1,
      bonusMultiplier: 1,
      wrongPenalty: 0,
      soloCreditTeam: false,
    },
  },
  {
    id: "speed_order",
    name: "แข่งความเร็ว (Speed Order)",
    description: "ไม่ล็อกจอ แข่งกดเรียงอันดับ 1–15 พร้อมเวลาห่าง แจกแต้มได้หลายคน",
    patch: {
      playMode: "TEAM",
      buzzMode: "SPEED_QUEUE",
      wrongAction: "NONE",
      roundPoints: 1,
      bonusMultiplier: 1,
      wrongPenalty: 0,
    },
  },
];

export function getPresetById(id: string): GamePreset | undefined {
  return GAME_PRESETS.find((p) => p.id === id);
}

export function getEffectiveRoundPoints(config: Pick<GameConfig, "roundPoints" | "bonusMultiplier">): number {
  return config.roundPoints * config.bonusMultiplier;
}

export function formatDeltaSeconds(deltaMs: number): string {
  const safe = Math.max(0, deltaMs);
  return `+${(Math.round(safe / 10) / 100).toFixed(2)} วิ`;
}

export function formatRuleSummary(config: GameConfig): string {
  const modeLabel = config.playMode === "TEAM" ? `โหมด${config.groupLabel}` : "โหมดเดี่ยว";
  const buzzLabel = config.buzzMode === "CLASSIC_LOCK" ? "กดก่อนได้ตอบ" : "แข่งความเร็ว";
  const effectivePts = getEffectiveRoundPoints(config);
  const ptsPart =
    config.bonusMultiplier === 2
      ? `ข้อนี้ +${effectivePts} แต้ม (โบนัส x2)`
      : `ข้อนี้ +${effectivePts} แต้ม`;
  const penaltyPart = config.wrongPenalty > 0 ? ` / ผิด -${config.wrongPenalty}` : "";
  return `${modeLabel} / ${buzzLabel} / ${ptsPart}${penaltyPart}`;
}

export function isStructuralSettingChange(prev: GameConfig, patch: Partial<GameConfig>): boolean {
  if (patch.playMode !== undefined && patch.playMode !== prev.playMode) return true;
  if (patch.buzzMode !== undefined && patch.buzzMode !== prev.buzzMode) return true;
  if (patch.wrongAction !== undefined && patch.wrongAction !== prev.wrongAction) return true;
  return false;
}
