import { readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";

const sql = readFileSync(
  path.join(process.cwd(), "supabase/migrations/004_flexible_buzzer.sql"),
  "utf8"
);

function extractFunctionBody(fnName: string): string {
  const start = sql.indexOf(`CREATE OR REPLACE FUNCTION ${fnName}(`);
  expect(start).toBeGreaterThan(-1);
  const nextFn = sql.indexOf("CREATE OR REPLACE FUNCTION ", start + 30);
  return nextFn === -1 ? sql.slice(start) : sql.slice(start, nextFn);
}

describe("004_flexible_buzzer.sql safety invariants", () => {
  it("uses BEFORE DELETE triggers so active_player_id / active_year_id match before ON DELETE SET NULL", () => {
    expect(sql).toMatch(/CREATE TRIGGER trg_players_reset_active\s+BEFORE DELETE ON players/i);
    expect(sql).toMatch(/CREATE TRIGGER trg_years_reset_active\s+BEFORE DELETE ON years/i);
  });

  it("acquires game_state FOR UPDATE first in every multi-table RPC and captures clock_timestamp() after lock", () => {
    for (const fn of ["join_player", "submit_buzz", "admin_update_year", "admin_update_player_score"]) {
      const body = extractFunctionBody(fn);
      const gsLockIdx = body.search(/SELECT \* INTO v_gs FROM game_state WHERE id = 1 FOR UPDATE/i);
      expect(gsLockIdx, `${fn} must lock game_state FOR UPDATE`).toBeGreaterThan(-1);

      const playersLockIdx = body.search(/FROM players .* FOR UPDATE/i);
      const yearsLockIdx = body.search(/FROM years .* FOR UPDATE/i);
      if (playersLockIdx !== -1) {
        expect(gsLockIdx, `${fn} must lock game_state before players`).toBeLessThan(playersLockIdx);
      }
      if (yearsLockIdx !== -1) {
        expect(gsLockIdx, `${fn} must lock game_state before years`).toBeLessThan(yearsLockIdx);
      }

      if (fn === "submit_buzz") {
        const tsIdx = body.indexOf("clock_timestamp()");
        expect(tsIdx).toBeGreaterThan(gsLockIdx);
      }
    }
  });

  it("clears undo_snapshot unconditionally when structural settings change", () => {
    const body = extractFunctionBody("admin_update_settings");
    expect(body).toMatch(/undo_snapshot\s*=\s*CASE WHEN v_structural_changed THEN NULL ELSE undo_snapshot END/i);
  });
});
