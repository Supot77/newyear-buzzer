# Flexible Game Show Buzzer (Phase 1) Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use subagent-driven task dispatch (`invoke_subagent`) or `executing-plans` to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking. Note: `d:\NewYear\new year` is not a git repository, so each task ends with `npm test` and `npm run typecheck` instead of `git commit`.

**Goal:** Upgrade `New Year Buzzer` into a game-agnostic, stage-safe Game Show Buzzer (Phase 1) supporting mid-event `TEAM`/`SOLO` switching, `CLASSIC_LOCK`/`SPEED_QUEUE` modes, flexible wrong-answer & scoring rules, Bonus `x2`, 1-step atomic Undo, 3-second anti-spam tap guard, 2-tab `/admin` Live Deck + Setup with safe hotkeys, and 5-second passerby onboarding UX across `/`, `/admin`, and `/display`.

**Architecture:** Additive Postgres migration (`004_flexible_buzzer.sql`) on existing Supabase tables (`years`, `players`, `game_state`, `buzz_queue`, `round_presses`, `admins`) keeping all race-sensitive buzz/scoring/undo rules atomic inside `FOR UPDATE` Postgres RPCs, capping Realtime broadcast payloads at Top 15 queue/leaderboard entries with monotonic `state_version` ordering, and layering clean TypeScript pure helpers + React UI components on Next.js 15 App Router.

**Tech Stack:** Next.js 15 App Router, React 19, TypeScript 6, Tailwind CSS v4, Supabase Postgres RPC & Realtime Broadcast (`room:main` / `state_sync`), Lucide Icons, Vitest 5.

**Spec:** `d:\NewYear\new year\docs\superpowers\specs\2026-12-13-flexible-buzzer-design.md`

## Global Constraints

- Additive SQL only (`supabase/migrations/004_flexible_buzzer.sql`); preserve `years`, `players`, `game_state`, `buzz_queue`, `round_presses`, `admins` and `service_role`-only RLS.
- Never expose raw `players.id` UUIDs in `PublicGameState`; always hash via `encode(digest(player_id::text, 'sha256'), 'hex')` as `playerTag`.
- `players.year_id` remains `NOT NULL` (players pick a group once at join; `SOLO` unlocks per-player buzzing and individual scoring without re-joining).
- Scores floor at `0` (`GREATEST(0, ...)`).
- Broadcast cap: `PublicGameState.queue` and `soloLeaderboard` return at most 15 rows; `/api/buzz` broadcasts Realtime only when `data.ok && data.shouldBroadcast` (`isWinner || rank <= 15`).
- All visible labels on `/`, `/admin`, and `/display` use plain Thai game-show terminology (no raw enum identifiers on UI buttons); dynamic `config.groupLabel`, `config.eventTitle`, and `config.segmentTitle` replace hardcoded `"ชั้นปี"` and `"งานปีใหม่สาขา"`.
- Working directory for all commands: `d:\NewYear\new year`.

---

## File Structure Map

- **Database:**
  - Create: `supabase/migrations/004_flexible_buzzer.sql`
- **Core Types & Pure Logic:**
  - Modify: `src/types/game.ts`
  - Create: `src/lib/presets.ts`
  - Modify: `src/lib/realtime-order.ts`
  - Modify: `src/lib/game-view.ts`
  - Create: `src/lib/anti-spam.ts`
  - Create: `src/lib/admin-hotkeys.ts`
- **API Routes & Handlers:**
  - Modify: `src/app/api/buzz/handler.ts`
  - Modify: `src/app/api/admin/round/handler.ts`
  - Modify: `src/app/api/admin/round/route.ts`
  - Create: `src/app/api/admin/settings/handler.ts`
  - Create: `src/app/api/admin/settings/route.ts`
  - Modify: `src/app/api/admin/players/route.ts`
  - Modify: `src/app/api/admin/years/route.ts`
  - Modify: `src/app/api/join/route.ts`
- **Shared UI Components & Hooks:**
  - Modify: `src/components/ScoreBar.tsx`
  - Create: `src/components/RuleBanner.tsx`
  - Create: `src/components/SoloLeaderboard.tsx`
  - Create: `src/hooks/useWakeLock.ts`
  - Create: `src/hooks/useAdminHotkeys.ts`
- **Pages:**
  - Modify: `src/app/page.tsx`
  - Create: `src/components/admin/LiveDeckTab.tsx`
  - Create: `src/components/admin/SetupTab.tsx`
  - Modify: `src/app/admin/page.tsx`
  - Modify: `src/app/display/page.tsx`
- **Tests & Tooling:**
  - Modify: `src/__tests__/game-view.test.ts`
  - Modify: `src/__tests__/realtime-sync.test.ts`
  - Modify: `src/__tests__/api-buzz.test.ts`
  - Modify: `src/__tests__/api-admin-round.test.ts`
  - Create: `src/__tests__/presets-and-guards.test.ts`
  - Create: `src/__tests__/api-admin-settings.test.ts`
  - Modify: `scripts/load-test.mjs`
  - Modify: `README.md`

---

### Task 1: Additive Database Migration & Postgres RPCs (`004_flexible_buzzer.sql`)

**Files:**
- Create: `supabase/migrations/004_flexible_buzzer.sql`

**Interfaces:**
- Consumes: Existing schema in `supabase/migrations/001_init.sql`, `002_admin_auth.sql`, `003_reset_round_counter.sql`.
- Produces: Postgres RPCs granted to `service_role` only:
  - `bump_game_state_version() RETURNS BIGINT`
  - `get_public_state() RETURNS JSONB`
  - `join_player(p_nickname TEXT, p_year_id TEXT, p_existing_player_id UUID DEFAULT NULL) RETURNS JSONB`
  - `submit_buzz(p_player_id UUID, p_round_id BIGINT, p_attempt_no INT) RETURNS JSONB`
  - `admin_open_round(p_keep_eliminated BOOLEAN DEFAULT FALSE) RETURNS JSONB`
  - `admin_lock_round() RETURNS JSONB`
  - `admin_select_queue_entry(p_queue_id BIGINT) RETURNS JSONB`
  - `admin_mark_correct(p_points INT DEFAULT NULL, p_queue_id BIGINT DEFAULT NULL, p_close_round BOOLEAN DEFAULT TRUE) RETURNS JSONB`
  - `admin_mark_wrong(p_penalty INT DEFAULT NULL) RETURNS JSONB`
  - `admin_advance_next_year() RETURNS JSONB` (compatibility delegate to `admin_mark_wrong(NULL)`)
  - `admin_reset_round() RETURNS JSONB`
  - `admin_reset_round_counter() RETURNS JSONB`
  - `admin_undo_last() RETURNS JSONB`
  - `admin_update_settings(p_patch JSONB) RETURNS JSONB`
  - `admin_update_year(p_year_id TEXT, p_label TEXT DEFAULT NULL, p_score_delta INT DEFAULT NULL, p_score INT DEFAULT NULL, p_update_max_players BOOLEAN DEFAULT FALSE, p_max_players INT DEFAULT NULL, p_color_hex TEXT DEFAULT NULL) RETURNS JSONB`
  - `admin_update_player_score(p_player_id UUID, p_score_delta INT DEFAULT NULL, p_score INT DEFAULT NULL) RETURNS JSONB`

- [ ] **Step 1: Write `supabase/migrations/004_flexible_buzzer.sql`**

```sql
-- 004_flexible_buzzer.sql
-- Additive upgrade for Phase 1 Flexible Game Show Buzzer

ALTER TABLE players
  ADD COLUMN IF NOT EXISTS score INT NOT NULL DEFAULT 0 CHECK (score >= 0),
  ADD COLUMN IF NOT EXISTS early_tap_count INT NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS last_early_tap_at TIMESTAMPTZ NULL,
  ADD COLUMN IF NOT EXISTS spam_locked_until TIMESTAMPTZ NULL;

ALTER TABLE buzz_queue
  DROP CONSTRAINT IF EXISTS buzz_queue_round_id_attempt_no_year_id_key;

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint
    WHERE conname = 'buzz_queue_round_id_attempt_no_player_id_key'
  ) THEN
    ALTER TABLE buzz_queue
      ADD CONSTRAINT buzz_queue_round_id_attempt_no_player_id_key
      UNIQUE (round_id, attempt_no, player_id);
  END IF;
END $$;

ALTER TABLE buzz_queue
  ADD COLUMN IF NOT EXISTS consumed BOOLEAN NOT NULL DEFAULT FALSE,
  ADD COLUMN IF NOT EXISTS awarded BOOLEAN NOT NULL DEFAULT FALSE;

ALTER TABLE game_state
  ADD COLUMN IF NOT EXISTS state_version BIGINT NOT NULL DEFAULT 1,
  ADD COLUMN IF NOT EXISTS play_mode TEXT NOT NULL DEFAULT 'TEAM' CHECK (play_mode IN ('TEAM', 'SOLO')),
  ADD COLUMN IF NOT EXISTS buzz_mode TEXT NOT NULL DEFAULT 'CLASSIC_LOCK' CHECK (buzz_mode IN ('CLASSIC_LOCK', 'SPEED_QUEUE')),
  ADD COLUMN IF NOT EXISTS wrong_action TEXT NOT NULL DEFAULT 'ELIMINATE_GROUP' CHECK (wrong_action IN ('ELIMINATE_GROUP', 'ELIMINATE_PLAYER', 'NONE')),
  ADD COLUMN IF NOT EXISTS round_points INT NOT NULL DEFAULT 1 CHECK (round_points >= 0),
  ADD COLUMN IF NOT EXISTS bonus_multiplier INT NOT NULL DEFAULT 1 CHECK (bonus_multiplier IN (1, 2)),
  ADD COLUMN IF NOT EXISTS wrong_penalty INT NOT NULL DEFAULT 0 CHECK (wrong_penalty >= 0),
  ADD COLUMN IF NOT EXISTS solo_credit_team BOOLEAN NOT NULL DEFAULT FALSE,
  ADD COLUMN IF NOT EXISTS event_title TEXT NOT NULL DEFAULT 'Game Show Buzzer',
  ADD COLUMN IF NOT EXISTS segment_title TEXT NOT NULL DEFAULT '',
  ADD COLUMN IF NOT EXISTS group_label TEXT NOT NULL DEFAULT 'ทีม',
  ADD COLUMN IF NOT EXISTS hide_scores BOOLEAN NOT NULL DEFAULT FALSE,
  ADD COLUMN IF NOT EXISTS join_locked BOOLEAN NOT NULL DEFAULT FALSE,
  ADD COLUMN IF NOT EXISTS anti_spam_enabled BOOLEAN NOT NULL DEFAULT TRUE,
  ADD COLUMN IF NOT EXISTS queue_visible BOOLEAN NOT NULL DEFAULT FALSE,
  ADD COLUMN IF NOT EXISTS eliminated_player_ids UUID[] NOT NULL DEFAULT '{}',
  ADD COLUMN IF NOT EXISTS undo_snapshot JSONB NULL;

CREATE OR REPLACE FUNCTION bump_game_state_version()
RETURNS BIGINT
LANGUAGE plpgsql
SECURITY DEFINER
AS $$
DECLARE
  v_ver BIGINT;
BEGIN
  UPDATE game_state
  SET state_version = state_version + 1,
      updated_at = now()
  WHERE id = 1
  RETURNING state_version INTO v_ver;
  RETURN v_ver;
END;
$$;

CREATE OR REPLACE FUNCTION reset_deleted_active_winner()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
AS $$
BEGIN
  IF TG_TABLE_NAME = 'players' THEN
    UPDATE game_state
    SET status = CASE WHEN active_player_id = OLD.id THEN 'LOCKED' ELSE status END,
        active_year_id = CASE WHEN active_player_id = OLD.id THEN NULL ELSE active_year_id END,
        active_player_id = CASE WHEN active_player_id = OLD.id THEN NULL ELSE active_player_id END,
        locked_at = CASE WHEN active_player_id = OLD.id THEN NULL ELSE locked_at END,
        eliminated_player_ids = array_remove(eliminated_player_ids, OLD.id),
        undo_snapshot = NULL,
        state_version = state_version + 1,
        updated_at = now()
    WHERE id = 1 AND (active_player_id = OLD.id OR OLD.id = ANY(eliminated_player_ids));
  ELSIF TG_TABLE_NAME = 'years' THEN
    UPDATE game_state
    SET status = CASE WHEN active_year_id = OLD.id THEN 'LOCKED' ELSE status END,
        active_year_id = CASE WHEN active_year_id = OLD.id THEN NULL ELSE active_year_id END,
        active_player_id = CASE WHEN active_year_id = OLD.id THEN NULL ELSE active_player_id END,
        locked_at = CASE WHEN active_year_id = OLD.id THEN NULL ELSE locked_at END,
        eliminated_year_ids = array_remove(eliminated_year_ids, OLD.id),
        undo_snapshot = NULL,
        state_version = state_version + 1,
        updated_at = now()
    WHERE id = 1 AND (active_year_id = OLD.id OR OLD.id = ANY(eliminated_year_ids));
  END IF;
  RETURN OLD;
END;
$$;

CREATE OR REPLACE FUNCTION get_public_state()
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
AS $$
DECLARE
  v_gs game_state%ROWTYPE;
  v_years JSONB;
  v_queue JSONB;
  v_queue_total INT := 0;
  v_show_queue BOOLEAN;
  v_active_player_name TEXT;
  v_active_year_label TEXT;
  v_active_player_tag TEXT;
  v_elim_player_tags JSONB;
  v_solo_leaderboard JSONB;
  v_solo_active_scores JSONB;
BEGIN
  SELECT * INTO v_gs FROM game_state WHERE id = 1;

  SELECT COALESCE(jsonb_agg(
    jsonb_build_object(
      'id', y.id,
      'label', y.label,
      'colorHex', y.color_hex,
      'sortOrder', y.sort_order,
      'score', y.score,
      'maxPlayers', y.max_players,
      'playerCount', (SELECT COUNT(*) FROM players p WHERE p.year_id = y.id)
    ) ORDER BY y.sort_order, y.id
  ), '[]'::jsonb)
  INTO v_years
  FROM years y;

  v_show_queue := v_gs.queue_visible OR v_gs.status IN ('OPEN', 'LOCKED_WINNER');

  IF v_show_queue THEN
    WITH ordered_q AS (
      SELECT
        b.id,
        ROW_NUMBER() OVER (ORDER BY b.id ASC)::INT AS rank,
        b.year_id,
        y.label AS year_label,
        y.color_hex AS year_color_hex,
        encode(digest(b.player_id::text, 'sha256'), 'hex') AS player_tag,
        p.nickname,
        b.pressed_at,
        GREATEST(
          0,
          floor(extract(epoch FROM (b.pressed_at - FIRST_VALUE(b.pressed_at) OVER (ORDER BY b.id ASC))) * 1000)
        )::INT AS delta_ms,
        b.consumed,
        b.awarded
      FROM buzz_queue b
      JOIN years y ON y.id = b.year_id
      JOIN players p ON p.id = b.player_id
      WHERE b.round_id = v_gs.round_id
        AND b.attempt_no = v_gs.attempt_no
    )
    SELECT
      (SELECT COUNT(*)::INT FROM ordered_q),
      COALESCE(
        (
          SELECT jsonb_agg(
            jsonb_build_object(
              'id', o.id,
              'rank', o.rank,
              'yearId', o.year_id,
              'yearLabel', o.year_label,
              'yearColorHex', o.year_color_hex,
              'playerTag', o.player_tag,
              'nickname', o.nickname,
              'pressedAt', o.pressed_at,
              'deltaMs', o.delta_ms,
              'consumed', o.consumed,
              'awarded', o.awarded
            ) ORDER BY o.rank ASC
          )
          FROM ordered_q o
          WHERE o.rank <= 15
        ),
        '[]'::jsonb
      )
    INTO v_queue_total, v_queue;
  ELSE
    v_queue_total := 0;
    v_queue := '[]'::jsonb;
  END IF;

  IF v_gs.active_player_id IS NOT NULL THEN
    SELECT nickname INTO v_active_player_name FROM players WHERE id = v_gs.active_player_id;
    v_active_player_tag := encode(digest(v_gs.active_player_id::text, 'sha256'), 'hex');
  END IF;
  IF v_gs.active_year_id IS NOT NULL THEN
    SELECT label INTO v_active_year_label FROM years WHERE id = v_gs.active_year_id;
  END IF;

  SELECT COALESCE(
    jsonb_agg(encode(digest(pid::text, 'sha256'), 'hex')),
    '[]'::jsonb
  )
  INTO v_elim_player_tags
  FROM unnest(v_gs.eliminated_player_ids) AS pid;

  SELECT COALESCE(jsonb_agg(row_obj ORDER BY score DESC, created_at ASC), '[]'::jsonb)
  INTO v_solo_leaderboard
  FROM (
    SELECT
      p.score,
      p.created_at,
      jsonb_build_object(
        'playerTag', encode(digest(p.id::text, 'sha256'), 'hex'),
        'nickname', p.nickname,
        'yearId', p.year_id,
        'yearLabel', y.label,
        'yearColorHex', y.color_hex,
        'score', p.score
      ) AS row_obj
    FROM players p
    JOIN years y ON y.id = p.year_id
    ORDER BY p.score DESC, p.created_at ASC
    LIMIT 15
  ) sub;

  SELECT COALESCE(
    jsonb_object_agg(encode(digest(p.id::text, 'sha256'), 'hex'), p.score),
    '{}'::jsonb
  )
  INTO v_solo_active_scores
  FROM players p
  WHERE p.score > 0;

  RETURN jsonb_build_object(
    'stateVersion', v_gs.state_version,
    'roundId', v_gs.round_id,
    'attemptNo', v_gs.attempt_no,
    'status', v_gs.status,
    'queueVisible', v_gs.queue_visible,
    'queueTotalCount', v_queue_total,
    'canUndo', v_gs.undo_snapshot IS NOT NULL,
    'activeYearId', v_gs.active_year_id,
    'activeYearLabel', v_active_year_label,
    'activePlayerTag', v_active_player_tag,
    'activePlayerName', v_active_player_name,
    'eliminatedYearIds', to_jsonb(v_gs.eliminated_year_ids),
    'eliminatedPlayerTags', v_elim_player_tags,
    'config', jsonb_build_object(
      'playMode', v_gs.play_mode,
      'buzzMode', v_gs.buzz_mode,
      'wrongAction', v_gs.wrong_action,
      'roundPoints', v_gs.round_points,
      'bonusMultiplier', v_gs.bonus_multiplier,
      'wrongPenalty', v_gs.wrong_penalty,
      'soloCreditTeam', v_gs.solo_credit_team,
      'eventTitle', v_gs.event_title,
      'segmentTitle', v_gs.segment_title,
      'groupLabel', v_gs.group_label,
      'hideScores', v_gs.hide_scores,
      'joinLocked', v_gs.join_locked,
      'antiSpamEnabled', v_gs.anti_spam_enabled
    ),
    'years', v_years,
    'queue', v_queue,
    'soloLeaderboard', v_solo_leaderboard,
    'soloActiveScores', v_solo_active_scores,
    'updatedAt', v_gs.updated_at
  );
END;
$$;

CREATE OR REPLACE FUNCTION join_player(
  p_nickname TEXT,
  p_year_id TEXT,
  p_existing_player_id UUID DEFAULT NULL
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
AS $$
DECLARE
  v_clean_name TEXT := trim(p_nickname);
  v_gs game_state%ROWTYPE;
  v_year years%ROWTYPE;
  v_count INT;
  v_player players%ROWTYPE;
BEGIN
  IF char_length(v_clean_name) < 1 OR char_length(v_clean_name) > 24 THEN
    RETURN jsonb_build_object('ok', false, 'code', 'INVALID_NICKNAME');
  END IF;

  SELECT * INTO v_gs FROM game_state WHERE id = 1;

  IF p_existing_player_id IS NOT NULL THEN
    SELECT * INTO v_player FROM players WHERE id = p_existing_player_id;
  END IF;

  IF v_player.id IS NULL AND v_gs.join_locked THEN
    RETURN jsonb_build_object('ok', false, 'code', 'JOIN_LOCKED');
  END IF;

  SELECT * INTO v_year FROM years WHERE id = p_year_id FOR UPDATE;
  IF NOT FOUND THEN
    RETURN jsonb_build_object('ok', false, 'code', 'YEAR_NOT_FOUND');
  END IF;

  IF v_player.id IS NOT NULL THEN
    IF v_player.year_id <> p_year_id THEN
      SELECT COUNT(*) INTO v_count FROM players WHERE year_id = p_year_id;
      IF v_year.max_players IS NOT NULL AND v_count >= v_year.max_players THEN
        RETURN jsonb_build_object('ok', false, 'code', 'YEAR_FULL', 'currentCount', v_count, 'maxPlayers', v_year.max_players);
      END IF;
    END IF;

    UPDATE players
    SET nickname = v_clean_name, year_id = p_year_id
    WHERE id = v_player.id
    RETURNING * INTO v_player;

    PERFORM bump_game_state_version();

    RETURN jsonb_build_object('ok', true, 'player', jsonb_build_object(
      'id', v_player.id,
      'nickname', v_player.nickname,
      'yearId', v_player.year_id,
      'playerTag', encode(digest(v_player.id::text, 'sha256'), 'hex')
    ));
  END IF;

  SELECT COUNT(*) INTO v_count FROM players WHERE year_id = p_year_id;
  IF v_year.max_players IS NOT NULL AND v_count >= v_year.max_players THEN
    RETURN jsonb_build_object('ok', false, 'code', 'YEAR_FULL', 'currentCount', v_count, 'maxPlayers', v_year.max_players);
  END IF;

  INSERT INTO players (nickname, year_id)
  VALUES (v_clean_name, p_year_id)
  RETURNING * INTO v_player;

  PERFORM bump_game_state_version();

  RETURN jsonb_build_object('ok', true, 'player', jsonb_build_object(
    'id', v_player.id,
    'nickname', v_player.nickname,
    'yearId', v_player.year_id,
    'playerTag', encode(digest(v_player.id::text, 'sha256'), 'hex')
  ));
END;
$$;

CREATE OR REPLACE FUNCTION submit_buzz(
  p_player_id UUID,
  p_round_id BIGINT,
  p_attempt_no INT
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
AS $$
DECLARE
  v_player players%ROWTYPE;
  v_gs game_state%ROWTYPE;
  v_now TIMESTAMPTZ := clock_timestamp();
  v_inserted_queue_id BIGINT;
  v_first_pressed TIMESTAMPTZ;
  v_rank INT := NULL;
  v_delta_ms INT := 0;
  v_is_winner BOOLEAN := FALSE;
  v_should_broadcast BOOLEAN := FALSE;
  v_team_exists BOOLEAN := FALSE;
  v_cooldown_ms INT;
  v_tap_count INT;
BEGIN
  SELECT * INTO v_player FROM players WHERE id = p_player_id;
  IF NOT FOUND THEN
    RETURN jsonb_build_object('ok', false, 'code', 'PLAYER_NOT_FOUND');
  END IF;

  SELECT * INTO v_gs FROM game_state WHERE id = 1 FOR UPDATE;

  IF v_gs.anti_spam_enabled AND v_player.spam_locked_until IS NOT NULL AND v_player.spam_locked_until > v_now THEN
    v_cooldown_ms := GREATEST(1, ceil(extract(epoch FROM (v_player.spam_locked_until - v_now)) * 1000))::INT;
    RETURN jsonb_build_object('ok', false, 'code', 'SPAM_COOLDOWN', 'cooldownMs', v_cooldown_ms);
  END IF;

  IF v_gs.round_id <> p_round_id OR v_gs.attempt_no <> p_attempt_no THEN
    RETURN jsonb_build_object('ok', false, 'code', 'STALE_ROUND');
  END IF;

  IF v_gs.status = 'LOCKED' THEN
    IF v_gs.anti_spam_enabled THEN
      IF v_player.last_early_tap_at IS NOT NULL AND (v_now - v_player.last_early_tap_at) <= interval '1.5 seconds' THEN
        v_tap_count := v_player.early_tap_count + 1;
      ELSE
        v_tap_count := 1;
      END IF;

      IF v_tap_count >= 3 THEN
        UPDATE players
        SET early_tap_count = 0,
            last_early_tap_at = v_now,
            spam_locked_until = v_now + interval '3 seconds'
        WHERE id = v_player.id;
        RETURN jsonb_build_object('ok', false, 'code', 'SPAM_COOLDOWN', 'cooldownMs', 3000);
      ELSE
        UPDATE players
        SET early_tap_count = v_tap_count,
            last_early_tap_at = v_now
        WHERE id = v_player.id;
      END IF;
    END IF;
    RETURN jsonb_build_object('ok', false, 'code', 'ROUND_LOCKED');
  END IF;

  IF v_gs.buzz_mode = 'SPEED_QUEUE' AND v_gs.status <> 'OPEN' THEN
    RETURN jsonb_build_object('ok', false, 'code', 'ROUND_LOCKED');
  END IF;

  IF v_gs.buzz_mode = 'CLASSIC_LOCK'
     AND v_gs.status = 'LOCKED_WINNER'
     AND (v_gs.locked_at IS NULL OR (v_now - v_gs.locked_at) > interval '3 seconds') THEN
    RETURN jsonb_build_object('ok', false, 'code', 'ROUND_LOCKED');
  END IF;

  IF v_player.id = ANY(v_gs.eliminated_player_ids) THEN
    RETURN jsonb_build_object('ok', false, 'code', 'PLAYER_ELIMINATED');
  END IF;

  IF v_gs.play_mode = 'TEAM' AND v_player.year_id = ANY(v_gs.eliminated_year_ids) THEN
    RETURN jsonb_build_object('ok', false, 'code', 'YEAR_ELIMINATED');
  END IF;

  INSERT INTO round_presses (round_id, attempt_no, player_id, pressed_at)
  VALUES (v_gs.round_id, v_gs.attempt_no, v_player.id, v_now)
  ON CONFLICT DO NOTHING;

  IF NOT FOUND THEN
    RETURN jsonb_build_object('ok', false, 'code', 'ALREADY_PRESSED');
  END IF;

  IF v_gs.play_mode = 'TEAM' AND v_gs.wrong_action = 'ELIMINATE_GROUP' THEN
    SELECT EXISTS(
      SELECT 1 FROM buzz_queue
      WHERE round_id = v_gs.round_id
        AND attempt_no = v_gs.attempt_no
        AND year_id = v_player.year_id
    ) INTO v_team_exists;
  END IF;

  IF NOT v_team_exists THEN
    INSERT INTO buzz_queue (round_id, attempt_no, year_id, player_id, pressed_at)
    VALUES (v_gs.round_id, v_gs.attempt_no, v_player.year_id, v_player.id, v_now)
    ON CONFLICT (round_id, attempt_no, player_id) DO NOTHING
    RETURNING id INTO v_inserted_queue_id;
  END IF;

  SELECT pressed_at INTO v_first_pressed
  FROM buzz_queue
  WHERE round_id = v_gs.round_id AND attempt_no = v_gs.attempt_no
  ORDER BY id ASC
  LIMIT 1;

  IF v_first_pressed IS NOT NULL THEN
    v_delta_ms := GREATEST(0, floor(extract(epoch FROM (v_now - v_first_pressed)) * 1000))::INT;
  END IF;

  IF v_inserted_queue_id IS NOT NULL THEN
    SELECT COUNT(*)::INT INTO v_rank
    FROM buzz_queue
    WHERE round_id = v_gs.round_id
      AND attempt_no = v_gs.attempt_no
      AND id <= v_inserted_queue_id;
  END IF;

  IF v_gs.buzz_mode = 'CLASSIC_LOCK' AND v_gs.status = 'OPEN' THEN
    v_is_winner := TRUE;
    v_should_broadcast := TRUE;
    UPDATE game_state
    SET status = 'LOCKED_WINNER',
        active_year_id = v_player.year_id,
        active_player_id = v_player.id,
        locked_at = v_now,
        queue_visible = TRUE,
        undo_snapshot = NULL,
        state_version = state_version + 1,
        updated_at = now()
    WHERE id = 1;
  ELSIF v_inserted_queue_id IS NOT NULL AND v_rank <= 15 THEN
    v_should_broadcast := TRUE;
    UPDATE game_state
    SET queue_visible = TRUE,
        state_version = state_version + 1,
        updated_at = now()
    WHERE id = 1;
  END IF;

  RETURN jsonb_build_object(
    'ok', true,
    'isWinner', v_is_winner,
    'queued', v_inserted_queue_id IS NOT NULL,
    'rank', v_rank,
    'deltaMs', v_delta_ms,
    'shouldBroadcast', v_should_broadcast
  );
END;
$$;

CREATE OR REPLACE FUNCTION admin_open_round(p_keep_eliminated BOOLEAN DEFAULT FALSE)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
AS $$
DECLARE
  v_gs game_state%ROWTYPE;
BEGIN
  SELECT * INTO v_gs FROM game_state WHERE id = 1 FOR UPDATE;

  IF p_keep_eliminated THEN
    UPDATE game_state
    SET attempt_no = v_gs.attempt_no + 1,
        status = 'OPEN',
        active_year_id = NULL,
        active_player_id = NULL,
        locked_at = NULL,
        queue_visible = TRUE,
        undo_snapshot = NULL,
        state_version = state_version + 1,
        updated_at = now()
    WHERE id = 1;
  ELSE
    UPDATE game_state
    SET round_id = v_gs.round_id + 1,
        attempt_no = 1,
        status = 'OPEN',
        active_year_id = NULL,
        active_player_id = NULL,
        eliminated_year_ids = '{}',
        eliminated_player_ids = '{}',
        locked_at = NULL,
        queue_visible = TRUE,
        undo_snapshot = NULL,
        state_version = state_version + 1,
        updated_at = now()
    WHERE id = 1;
  END IF;

  RETURN jsonb_build_object('ok', true);
END;
$$;

CREATE OR REPLACE FUNCTION admin_lock_round()
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
AS $$
BEGIN
  UPDATE game_state
  SET status = 'LOCKED',
      locked_at = NULL,
      queue_visible = TRUE,
      state_version = state_version + 1,
      updated_at = now()
  WHERE id = 1;

  RETURN jsonb_build_object('ok', true);
END;
$$;

CREATE OR REPLACE FUNCTION admin_select_queue_entry(p_queue_id BIGINT)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
AS $$
DECLARE
  v_gs game_state%ROWTYPE;
  v_entry buzz_queue%ROWTYPE;
BEGIN
  SELECT * INTO v_gs FROM game_state WHERE id = 1 FOR UPDATE;

  SELECT * INTO v_entry
  FROM buzz_queue
  WHERE id = p_queue_id
    AND round_id = v_gs.round_id
    AND attempt_no = v_gs.attempt_no;

  IF NOT FOUND THEN
    RETURN jsonb_build_object('ok', false, 'code', 'QUEUE_ENTRY_NOT_FOUND');
  END IF;

  UPDATE game_state
  SET status = 'LOCKED_WINNER',
      active_year_id = v_entry.year_id,
      active_player_id = v_entry.player_id,
      queue_visible = TRUE,
      state_version = state_version + 1,
      updated_at = now()
  WHERE id = 1;

  RETURN jsonb_build_object('ok', true);
END;
$$;

DROP FUNCTION IF EXISTS admin_mark_correct(INT);

CREATE OR REPLACE FUNCTION admin_mark_correct(
  p_points INT DEFAULT NULL,
  p_queue_id BIGINT DEFAULT NULL,
  p_close_round BOOLEAN DEFAULT TRUE
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
AS $$
DECLARE
  v_gs game_state%ROWTYPE;
  v_entry buzz_queue%ROWTYPE;
  v_target_player_id UUID;
  v_target_year_id TEXT;
  v_pts INT;
  v_prev_year_score INT;
  v_prev_player_score INT;
  v_year_snap JSONB := NULL;
  v_player_snap JSONB := NULL;
  v_queue_snap JSONB := NULL;
  v_undo JSONB;
BEGIN
  SELECT * INTO v_gs FROM game_state WHERE id = 1 FOR UPDATE;

  v_pts := COALESCE(p_points, v_gs.round_points * v_gs.bonus_multiplier);
  IF v_pts < 0 THEN
    v_pts := 0;
  END IF;

  IF p_queue_id IS NOT NULL THEN
    SELECT * INTO v_entry
    FROM buzz_queue
    WHERE id = p_queue_id
      AND round_id = v_gs.round_id
      AND attempt_no = v_gs.attempt_no
    FOR UPDATE;

    IF NOT FOUND THEN
      RETURN jsonb_build_object('ok', false, 'code', 'QUEUE_ENTRY_NOT_FOUND');
    END IF;
    IF v_entry.awarded THEN
      RETURN jsonb_build_object('ok', false, 'code', 'ALREADY_AWARDED');
    END IF;

    v_target_player_id := v_entry.player_id;
    v_target_year_id := v_entry.year_id;
  ELSE
    IF v_gs.active_player_id IS NULL AND v_gs.active_year_id IS NULL THEN
      RETURN jsonb_build_object('ok', false, 'code', 'NO_ACTIVE_WINNER');
    END IF;

    v_target_player_id := v_gs.active_player_id;
    v_target_year_id := v_gs.active_year_id;

    IF v_target_player_id IS NOT NULL THEN
      SELECT * INTO v_entry
      FROM buzz_queue
      WHERE round_id = v_gs.round_id
        AND attempt_no = v_gs.attempt_no
        AND player_id = v_target_player_id
      FOR UPDATE;
    END IF;
  END IF;

  IF v_gs.play_mode = 'TEAM' OR v_gs.solo_credit_team THEN
    IF v_target_year_id IS NOT NULL THEN
      SELECT score INTO v_prev_year_score FROM years WHERE id = v_target_year_id FOR UPDATE;
      IF FOUND THEN
        v_year_snap := jsonb_build_object('yearId', v_target_year_id, 'prevScore', v_prev_year_score);
        UPDATE years
        SET score = GREATEST(0, score + v_pts), updated_at = now()
        WHERE id = v_target_year_id;
      END IF;
    END IF;
  END IF;

  IF v_gs.play_mode = 'SOLO' AND v_target_player_id IS NOT NULL THEN
    SELECT score INTO v_prev_player_score FROM players WHERE id = v_target_player_id FOR UPDATE;
    IF FOUND THEN
      v_player_snap := jsonb_build_object('playerId', v_target_player_id, 'prevScore', v_prev_player_score);
      UPDATE players
      SET score = GREATEST(0, score + v_pts)
      WHERE id = v_target_player_id;
    END IF;
  END IF;

  IF v_entry.id IS NOT NULL THEN
    v_queue_snap := jsonb_build_object(
      'id', v_entry.id,
      'consumed', v_entry.consumed,
      'awarded', v_entry.awarded
    );
    UPDATE buzz_queue
    SET consumed = TRUE, awarded = TRUE
    WHERE id = v_entry.id;
  END IF;

  v_undo := jsonb_build_object(
    'action', 'correct',
    'gameState', jsonb_build_object(
      'status', v_gs.status,
      'activeYearId', v_gs.active_year_id,
      'activePlayerId', v_gs.active_player_id,
      'eliminatedYearIds', to_jsonb(v_gs.eliminated_year_ids),
      'eliminatedPlayerIds', to_jsonb(v_gs.eliminated_player_ids),
      'queueVisible', v_gs.queue_visible,
      'bonusMultiplier', v_gs.bonus_multiplier
    ),
    'yearScore', v_year_snap,
    'playerScore', v_player_snap,
    'queueRow', v_queue_snap
  );

  IF p_close_round THEN
    UPDATE game_state
    SET status = 'LOCKED',
        active_year_id = NULL,
        active_player_id = NULL,
        eliminated_year_ids = '{}',
        eliminated_player_ids = '{}',
        locked_at = NULL,
        queue_visible = FALSE,
        bonus_multiplier = 1,
        undo_snapshot = v_undo,
        state_version = state_version + 1,
        updated_at = now()
    WHERE id = 1;
  ELSE
    UPDATE game_state
    SET status = CASE WHEN status = 'LOCKED_WINNER' THEN 'LOCKED' ELSE status END,
        active_year_id = NULL,
        active_player_id = NULL,
        queue_visible = TRUE,
        undo_snapshot = v_undo,
        state_version = state_version + 1,
        updated_at = now()
    WHERE id = 1;
  END IF;

  RETURN jsonb_build_object('ok', true, 'awardedPoints', v_pts);
END;
$$;

CREATE OR REPLACE FUNCTION admin_mark_wrong(p_penalty INT DEFAULT NULL)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
AS $$
DECLARE
  v_gs game_state%ROWTYPE;
  v_entry buzz_queue%ROWTYPE;
  v_next buzz_queue%ROWTYPE;
  v_pen INT;
  v_elim_years TEXT[];
  v_elim_players UUID[];
  v_prev_year_score INT;
  v_prev_player_score INT;
  v_year_snap JSONB := NULL;
  v_player_snap JSONB := NULL;
  v_queue_snap JSONB := NULL;
  v_undo JSONB;
BEGIN
  SELECT * INTO v_gs FROM game_state WHERE id = 1 FOR UPDATE;

  IF v_gs.active_player_id IS NULL AND v_gs.active_year_id IS NULL THEN
    RETURN jsonb_build_object('ok', false, 'code', 'NO_ACTIVE_WINNER');
  END IF;

  v_pen := COALESCE(p_penalty, v_gs.wrong_penalty);
  IF v_pen < 0 THEN
    v_pen := 0;
  END IF;

  IF v_pen > 0 THEN
    IF (v_gs.play_mode = 'TEAM' OR v_gs.solo_credit_team) AND v_gs.active_year_id IS NOT NULL THEN
      SELECT score INTO v_prev_year_score FROM years WHERE id = v_gs.active_year_id FOR UPDATE;
      IF FOUND THEN
        v_year_snap := jsonb_build_object('yearId', v_gs.active_year_id, 'prevScore', v_prev_year_score);
        UPDATE years
        SET score = GREATEST(0, score - v_pen), updated_at = now()
        WHERE id = v_gs.active_year_id;
      END IF;
    END IF;

    IF v_gs.play_mode = 'SOLO' AND v_gs.active_player_id IS NOT NULL THEN
      SELECT score INTO v_prev_player_score FROM players WHERE id = v_gs.active_player_id FOR UPDATE;
      IF FOUND THEN
        v_player_snap := jsonb_build_object('playerId', v_gs.active_player_id, 'prevScore', v_prev_player_score);
        UPDATE players
        SET score = GREATEST(0, score - v_pen)
        WHERE id = v_gs.active_player_id;
      END IF;
    END IF;
  END IF;

  IF v_gs.active_player_id IS NOT NULL THEN
    SELECT * INTO v_entry
    FROM buzz_queue
    WHERE round_id = v_gs.round_id
      AND attempt_no = v_gs.attempt_no
      AND player_id = v_gs.active_player_id
    FOR UPDATE;

    IF FOUND THEN
      v_queue_snap := jsonb_build_object(
        'id', v_entry.id,
        'consumed', v_entry.consumed,
        'awarded', v_entry.awarded
      );
      UPDATE buzz_queue SET consumed = TRUE WHERE id = v_entry.id;
    END IF;
  END IF;

  v_undo := jsonb_build_object(
    'action', 'wrong',
    'gameState', jsonb_build_object(
      'status', v_gs.status,
      'activeYearId', v_gs.active_year_id,
      'activePlayerId', v_gs.active_player_id,
      'eliminatedYearIds', to_jsonb(v_gs.eliminated_year_ids),
      'eliminatedPlayerIds', to_jsonb(v_gs.eliminated_player_ids),
      'queueVisible', v_gs.queue_visible,
      'bonusMultiplier', v_gs.bonus_multiplier
    ),
    'yearScore', v_year_snap,
    'playerScore', v_player_snap,
    'queueRow', v_queue_snap
  );

  v_elim_years := v_gs.eliminated_year_ids;
  v_elim_players := v_gs.eliminated_player_ids;

  IF v_gs.wrong_action = 'ELIMINATE_GROUP' AND v_gs.play_mode = 'TEAM' THEN
    IF v_gs.active_year_id IS NOT NULL AND NOT (v_gs.active_year_id = ANY(v_elim_years)) THEN
      v_elim_years := array_append(v_elim_years, v_gs.active_year_id);
    END IF;
  ELSIF v_gs.wrong_action = 'ELIMINATE_PLAYER'
        OR (v_gs.wrong_action = 'ELIMINATE_GROUP' AND v_gs.play_mode = 'SOLO') THEN
    IF v_gs.active_player_id IS NOT NULL AND NOT (v_gs.active_player_id = ANY(v_elim_players)) THEN
      v_elim_players := array_append(v_elim_players, v_gs.active_player_id);
    END IF;
  END IF;

  IF v_gs.buzz_mode = 'SPEED_QUEUE' THEN
    UPDATE game_state
    SET status = 'LOCKED',
        active_year_id = NULL,
        active_player_id = NULL,
        eliminated_year_ids = v_elim_years,
        eliminated_player_ids = v_elim_players,
        locked_at = NULL,
        queue_visible = TRUE,
        undo_snapshot = v_undo,
        state_version = state_version + 1,
        updated_at = now()
    WHERE id = 1;

    RETURN jsonb_build_object('ok', true, 'hasNext', false);
  END IF;

  SELECT * INTO v_next
  FROM buzz_queue
  WHERE round_id = v_gs.round_id
    AND attempt_no = v_gs.attempt_no
    AND consumed = FALSE
    AND NOT (player_id = ANY(v_elim_players))
    AND NOT (v_gs.play_mode = 'TEAM' AND v_gs.wrong_action = 'ELIMINATE_GROUP' AND year_id = ANY(v_elim_years))
  ORDER BY id ASC
  LIMIT 1;

  IF FOUND THEN
    UPDATE game_state
    SET status = 'LOCKED_WINNER',
        active_year_id = v_next.year_id,
        active_player_id = v_next.player_id,
        eliminated_year_ids = v_elim_years,
        eliminated_player_ids = v_elim_players,
        queue_visible = TRUE,
        undo_snapshot = v_undo,
        state_version = state_version + 1,
        updated_at = now()
    WHERE id = 1;

    RETURN jsonb_build_object('ok', true, 'hasNext', true);
  ELSE
    UPDATE game_state
    SET status = 'LOCKED',
        active_year_id = NULL,
        active_player_id = NULL,
        eliminated_year_ids = v_elim_years,
        eliminated_player_ids = v_elim_players,
        locked_at = NULL,
        queue_visible = FALSE,
        undo_snapshot = v_undo,
        state_version = state_version + 1,
        updated_at = now()
    WHERE id = 1;

    RETURN jsonb_build_object('ok', true, 'hasNext', false);
  END IF;
END;
$$;

CREATE OR REPLACE FUNCTION admin_advance_next_year()
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
AS $$
BEGIN
  RETURN admin_mark_wrong(NULL);
END;
$$;

CREATE OR REPLACE FUNCTION admin_reset_round()
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
AS $$
DECLARE
  v_gs game_state%ROWTYPE;
  v_undo JSONB := NULL;
BEGIN
  SELECT * INTO v_gs FROM game_state WHERE id = 1 FOR UPDATE;

  IF v_gs.status <> 'LOCKED'
     OR v_gs.queue_visible
     OR array_length(v_gs.eliminated_year_ids, 1) IS NOT NULL
     OR array_length(v_gs.eliminated_player_ids, 1) IS NOT NULL THEN
    v_undo := jsonb_build_object(
      'action', 'reset',
      'gameState', jsonb_build_object(
        'status', v_gs.status,
        'activeYearId', v_gs.active_year_id,
        'activePlayerId', v_gs.active_player_id,
        'eliminatedYearIds', to_jsonb(v_gs.eliminated_year_ids),
        'eliminatedPlayerIds', to_jsonb(v_gs.eliminated_player_ids),
        'queueVisible', v_gs.queue_visible,
        'bonusMultiplier', v_gs.bonus_multiplier
      ),
      'yearScore', NULL,
      'playerScore', NULL,
      'queueRow', NULL
    );
  END IF;

  UPDATE game_state
  SET status = 'LOCKED',
      active_year_id = NULL,
      active_player_id = NULL,
      eliminated_year_ids = '{}',
      eliminated_player_ids = '{}',
      locked_at = NULL,
      queue_visible = FALSE,
      bonus_multiplier = 1,
      undo_snapshot = COALESCE(v_undo, undo_snapshot),
      state_version = state_version + 1,
      updated_at = now()
  WHERE id = 1;

  RETURN jsonb_build_object('ok', true);
END;
$$;

CREATE OR REPLACE FUNCTION admin_reset_round_counter()
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
AS $$
BEGIN
  DELETE FROM buzz_queue;
  DELETE FROM round_presses;

  UPDATE game_state
  SET round_id = 1,
      attempt_no = 1,
      status = 'LOCKED',
      active_year_id = NULL,
      active_player_id = NULL,
      eliminated_year_ids = '{}',
      eliminated_player_ids = '{}',
      locked_at = NULL,
      queue_visible = FALSE,
      bonus_multiplier = 1,
      undo_snapshot = NULL,
      state_version = state_version + 1,
      updated_at = now()
  WHERE id = 1;

  RETURN jsonb_build_object('ok', true);
END;
$$;

CREATE OR REPLACE FUNCTION admin_undo_last()
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
AS $$
DECLARE
  v_gs game_state%ROWTYPE;
  v_snap JSONB;
  v_gs_snap JSONB;
  v_year_snap JSONB;
  v_player_snap JSONB;
  v_queue_snap JSONB;
  v_elim_years TEXT[];
  v_elim_players UUID[];
BEGIN
  SELECT * INTO v_gs FROM game_state WHERE id = 1 FOR UPDATE;

  IF v_gs.undo_snapshot IS NULL THEN
    RETURN jsonb_build_object('ok', false, 'code', 'NOTHING_TO_UNDO');
  END IF;

  v_snap := v_gs.undo_snapshot;
  v_gs_snap := v_snap->'gameState';
  v_year_snap := v_snap->'yearScore';
  v_player_snap := v_snap->'playerScore';
  v_queue_snap := v_snap->'queueRow';

  IF v_year_snap IS NOT NULL AND v_year_snap <> 'null'::jsonb THEN
    UPDATE years
    SET score = GREATEST(0, (v_year_snap->>'prevScore')::INT),
        updated_at = now()
    WHERE id = v_year_snap->>'yearId';
  END IF;

  IF v_player_snap IS NOT NULL AND v_player_snap <> 'null'::jsonb THEN
    UPDATE players
    SET score = GREATEST(0, (v_player_snap->>'prevScore')::INT)
    WHERE id = (v_player_snap->>'playerId')::UUID;
  END IF;

  IF v_queue_snap IS NOT NULL AND v_queue_snap <> 'null'::jsonb THEN
    UPDATE buzz_queue
    SET consumed = COALESCE((v_queue_snap->>'consumed')::BOOLEAN, FALSE),
        awarded = COALESCE((v_queue_snap->>'awarded')::BOOLEAN, FALSE)
    WHERE id = (v_queue_snap->>'id')::BIGINT;
  END IF;

  SELECT COALESCE(ARRAY(SELECT jsonb_array_elements_text(v_gs_snap->'eliminatedYearIds')), '{}'::TEXT[])
  INTO v_elim_years;

  SELECT COALESCE(ARRAY(SELECT (jsonb_array_elements_text(v_gs_snap->'eliminatedPlayerIds'))::UUID), '{}'::UUID[])
  INTO v_elim_players;

  UPDATE game_state
  SET status = v_gs_snap->>'status',
      active_year_id = NULLIF(v_gs_snap->>'activeYearId', ''),
      active_player_id = CASE
        WHEN v_gs_snap->>'activePlayerId' IS NOT NULL AND v_gs_snap->>'activePlayerId' <> ''
        THEN (v_gs_snap->>'activePlayerId')::UUID
        ELSE NULL
      END,
      eliminated_year_ids = v_elim_years,
      eliminated_player_ids = v_elim_players,
      queue_visible = COALESCE((v_gs_snap->>'queueVisible')::BOOLEAN, FALSE),
      bonus_multiplier = COALESCE((v_gs_snap->>'bonusMultiplier')::INT, 1),
      undo_snapshot = NULL,
      state_version = state_version + 1,
      updated_at = now()
  WHERE id = 1;

  RETURN jsonb_build_object('ok', true, 'undoneAction', v_snap->>'action');
END;
$$;

CREATE OR REPLACE FUNCTION admin_update_settings(p_patch JSONB)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
AS $$
DECLARE
  v_gs game_state%ROWTYPE;
  v_next_play_mode TEXT;
  v_next_buzz_mode TEXT;
  v_next_wrong_action TEXT;
  v_next_round_points INT;
  v_next_bonus_mult INT;
  v_next_wrong_penalty INT;
  v_next_solo_credit BOOLEAN;
  v_next_event_title TEXT;
  v_next_segment_title TEXT;
  v_next_group_label TEXT;
  v_next_hide_scores BOOLEAN;
  v_next_join_locked BOOLEAN;
  v_next_anti_spam BOOLEAN;
  v_structural_changed BOOLEAN := FALSE;
  v_round_active BOOLEAN := FALSE;
BEGIN
  SELECT * INTO v_gs FROM game_state WHERE id = 1 FOR UPDATE;

  v_next_play_mode := COALESCE(p_patch->>'playMode', v_gs.play_mode);
  v_next_buzz_mode := COALESCE(p_patch->>'buzzMode', v_gs.buzz_mode);
  v_next_wrong_action := COALESCE(p_patch->>'wrongAction', v_gs.wrong_action);
  v_next_round_points := COALESCE((p_patch->>'roundPoints')::INT, v_gs.round_points);
  v_next_bonus_mult := COALESCE((p_patch->>'bonusMultiplier')::INT, v_gs.bonus_multiplier);
  v_next_wrong_penalty := COALESCE((p_patch->>'wrongPenalty')::INT, v_gs.wrong_penalty);
  v_next_solo_credit := COALESCE((p_patch->>'soloCreditTeam')::BOOLEAN, v_gs.solo_credit_team);
  v_next_event_title := CASE
    WHEN p_patch ? 'eventTitle' THEN COALESCE(NULLIF(trim(p_patch->>'eventTitle'), ''), v_gs.event_title)
    ELSE v_gs.event_title
  END;
  v_next_segment_title := CASE
    WHEN p_patch ? 'segmentTitle' THEN left(trim(COALESCE(p_patch->>'segmentTitle', '')), 60)
    ELSE v_gs.segment_title
  END;
  v_next_group_label := CASE
    WHEN p_patch ? 'groupLabel' THEN COALESCE(NULLIF(left(trim(p_patch->>'groupLabel'), 20), ''), v_gs.group_label)
    ELSE v_gs.group_label
  END;
  v_next_hide_scores := COALESCE((p_patch->>'hideScores')::BOOLEAN, v_gs.hide_scores);
  v_next_join_locked := COALESCE((p_patch->>'joinLocked')::BOOLEAN, v_gs.join_locked);
  v_next_anti_spam := COALESCE((p_patch->>'antiSpamEnabled')::BOOLEAN, v_gs.anti_spam_enabled);

  IF v_next_play_mode NOT IN ('TEAM', 'SOLO')
     OR v_next_buzz_mode NOT IN ('CLASSIC_LOCK', 'SPEED_QUEUE')
     OR v_next_wrong_action NOT IN ('ELIMINATE_GROUP', 'ELIMINATE_PLAYER', 'NONE')
     OR v_next_round_points < 0 OR v_next_round_points > 100
     OR v_next_bonus_mult NOT IN (1, 2)
     OR v_next_wrong_penalty < 0 OR v_next_wrong_penalty > 100 THEN
    RETURN jsonb_build_object('ok', false, 'code', 'INVALID_SETTINGS');
  END IF;

  v_structural_changed :=
    v_next_play_mode <> v_gs.play_mode
    OR v_next_buzz_mode <> v_gs.buzz_mode
    OR v_next_wrong_action <> v_gs.wrong_action;

  v_round_active :=
    v_gs.status <> 'LOCKED'
    OR v_gs.queue_visible
    OR array_length(v_gs.eliminated_year_ids, 1) IS NOT NULL
    OR array_length(v_gs.eliminated_player_ids, 1) IS NOT NULL;

  UPDATE game_state
  SET play_mode = v_next_play_mode,
      buzz_mode = v_next_buzz_mode,
      wrong_action = v_next_wrong_action,
      round_points = v_next_round_points,
      bonus_multiplier = v_next_bonus_mult,
      wrong_penalty = v_next_wrong_penalty,
      solo_credit_team = v_next_solo_credit,
      event_title = left(v_next_event_title, 60),
      segment_title = v_next_segment_title,
      group_label = v_next_group_label,
      hide_scores = v_next_hide_scores,
      join_locked = v_next_join_locked,
      anti_spam_enabled = v_next_anti_spam,
      status = CASE WHEN v_structural_changed AND v_round_active THEN 'LOCKED' ELSE status END,
      active_year_id = CASE WHEN v_structural_changed AND v_round_active THEN NULL ELSE active_year_id END,
      active_player_id = CASE WHEN v_structural_changed AND v_round_active THEN NULL ELSE active_player_id END,
      eliminated_year_ids = CASE WHEN v_structural_changed AND v_round_active THEN '{}' ELSE eliminated_year_ids END,
      eliminated_player_ids = CASE WHEN v_structural_changed AND v_round_active THEN '{}' ELSE eliminated_player_ids END,
      locked_at = CASE WHEN v_structural_changed AND v_round_active THEN NULL ELSE locked_at END,
      queue_visible = CASE WHEN v_structural_changed AND v_round_active THEN FALSE ELSE queue_visible END,
      undo_snapshot = CASE WHEN v_structural_changed AND v_round_active THEN NULL ELSE undo_snapshot END,
      state_version = state_version + 1,
      updated_at = now()
  WHERE id = 1;

  RETURN jsonb_build_object('ok', true, 'roundReset', v_structural_changed AND v_round_active);
END;
$$;

DROP FUNCTION IF EXISTS admin_update_year(TEXT, TEXT, INT, INT, BOOLEAN, INT);

CREATE OR REPLACE FUNCTION admin_update_year(
  p_year_id TEXT,
  p_label TEXT DEFAULT NULL,
  p_score_delta INT DEFAULT NULL,
  p_score INT DEFAULT NULL,
  p_update_max_players BOOLEAN DEFAULT FALSE,
  p_max_players INT DEFAULT NULL,
  p_color_hex TEXT DEFAULT NULL
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
AS $$
DECLARE
  v_year years%ROWTYPE;
BEGIN
  SELECT * INTO v_year FROM years WHERE id = p_year_id FOR UPDATE;
  IF NOT FOUND THEN
    RETURN jsonb_build_object('ok', false, 'code', 'YEAR_NOT_FOUND');
  END IF;

  UPDATE years
  SET label = COALESCE(NULLIF(trim(p_label), ''), label),
      color_hex = CASE
        WHEN p_color_hex ~ '^#[0-9a-fA-F]{6}$' THEN p_color_hex
        ELSE color_hex
      END,
      score = CASE
        WHEN p_score IS NOT NULL THEN GREATEST(0, p_score)
        WHEN p_score_delta IS NOT NULL THEN GREATEST(0, score + p_score_delta)
        ELSE score
      END,
      max_players = CASE
        WHEN p_update_max_players THEN p_max_players
        ELSE max_players
      END,
      updated_at = now()
  WHERE id = p_year_id;

  PERFORM bump_game_state_version();

  RETURN jsonb_build_object('ok', true);
END;
$$;

CREATE OR REPLACE FUNCTION admin_update_player_score(
  p_player_id UUID,
  p_score_delta INT DEFAULT NULL,
  p_score INT DEFAULT NULL
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
AS $$
DECLARE
  v_player players%ROWTYPE;
BEGIN
  SELECT * INTO v_player FROM players WHERE id = p_player_id FOR UPDATE;
  IF NOT FOUND THEN
    RETURN jsonb_build_object('ok', false, 'code', 'PLAYER_NOT_FOUND');
  END IF;

  UPDATE players
  SET score = CASE
    WHEN p_score IS NOT NULL THEN GREATEST(0, p_score)
    WHEN p_score_delta IS NOT NULL THEN GREATEST(0, score + p_score_delta)
    ELSE score
  END
  WHERE id = p_player_id;

  PERFORM bump_game_state_version();

  RETURN jsonb_build_object('ok', true);
END;
$$;

REVOKE ALL ON FUNCTION bump_game_state_version() FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION admin_lock_round() FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION admin_select_queue_entry(BIGINT) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION admin_mark_correct(INT, BIGINT, BOOLEAN) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION admin_mark_wrong(INT) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION admin_undo_last() FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION admin_update_settings(JSONB) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION admin_update_year(TEXT, TEXT, INT, INT, BOOLEAN, INT, TEXT) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION admin_update_player_score(UUID, INT, INT) FROM PUBLIC, anon, authenticated;

GRANT EXECUTE ON FUNCTION bump_game_state_version() TO service_role;
GRANT EXECUTE ON FUNCTION admin_lock_round() TO service_role;
GRANT EXECUTE ON FUNCTION admin_select_queue_entry(BIGINT) TO service_role;
GRANT EXECUTE ON FUNCTION admin_mark_correct(INT, BIGINT, BOOLEAN) TO service_role;
GRANT EXECUTE ON FUNCTION admin_mark_wrong(INT) TO service_role;
GRANT EXECUTE ON FUNCTION admin_undo_last() TO service_role;
GRANT EXECUTE ON FUNCTION admin_update_settings(JSONB) TO service_role;
GRANT EXECUTE ON FUNCTION admin_update_year(TEXT, TEXT, INT, INT, BOOLEAN, INT, TEXT) TO service_role;
GRANT EXECUTE ON FUNCTION admin_update_player_score(UUID, INT, INT) TO service_role;
```

- [ ] **Step 2: Sanity-check SQL syntax and function signatures**

Verify every `GRANT EXECUTE` matches exact function parameter types above and every new column on `game_state`, `players`, `buzz_queue` uses `IF NOT EXISTS` so re-running is safe.

---

### Task 2: Shared Types, Presets, Realtime Ordering, Game View, Anti-Spam & Hotkey Logic (TDD)

**Files:**
- Modify: `src/types/game.ts`
- Create: `src/lib/presets.ts`
- Modify: `src/lib/realtime-order.ts`
- Modify: `src/lib/game-view.ts`
- Create: `src/lib/anti-spam.ts`
- Create: `src/lib/admin-hotkeys.ts`
- Modify: `src/__tests__/realtime-sync.test.ts`
- Modify: `src/__tests__/game-view.test.ts`
- Create: `src/__tests__/presets-and-guards.test.ts`

**Interfaces:**
- Consumes: None (foundation module).
- Produces:
  - `src/types/game.ts`: `PlayMode`, `BuzzMode`, `WrongAction`, `GameConfig`, `QueueEntry`, `SoloScoreEntry`, `PublicGameState`, `PlayerViewMode`, `BuzzReceipt`, `DEFAULT_GAME_CONFIG`.
  - `src/lib/presets.ts`: `GamePreset`, `GAME_PRESETS`, `getPresetById(id: string)`, `getEffectiveRoundPoints(config: GameConfig): number`, `formatDeltaSeconds(deltaMs: number): string`, `formatRuleSummary(config: GameConfig): string`, `isStructuralSettingChange(prev: GameConfig, patch: Partial<GameConfig>): boolean`.
  - `src/lib/realtime-order.ts`: `isNewerOrEqualState(prev: PublicGameState | null, next: PublicGameState): boolean`.
  - `src/lib/game-view.ts`: `derivePlayerViewMode(state: PublicGameState, player: PlayerSession | null, hasPressedThisAttempt: boolean, options?: { isSpamLocked?: boolean }): PlayerViewMode`.
  - `src/lib/anti-spam.ts`: `SPAM_TAP_THRESHOLD`, `SPAM_WINDOW_MS`, `SPAM_COOLDOWN_MS`, `recordLockedTap(timestamps: number[], nowMs: number): { nextTimestamps: number[]; triggeredCooldownUntil: number | null }`, `getRemainingCooldownMs(cooldownUntilMs: number | null, nowMs: number): number`.
  - `src/lib/admin-hotkeys.ts`: `AdminHotkeyAction`, `resolveAdminHotkeyAction(input: { key: string; activeTab: "live" | "setup"; isTypingTarget: boolean; hasModifier: boolean; busy: boolean; state: PublicGameState; nowMs: number; lastOpenAtMs: number }): AdminHotkeyAction | null`.

- [ ] **Step 1: Update `src/types/game.ts`**

```ts
export type GameStatus = "LOCKED" | "OPEN" | "LOCKED_WINNER";
export type PlayMode = "TEAM" | "SOLO";
export type BuzzMode = "CLASSIC_LOCK" | "SPEED_QUEUE";
export type WrongAction = "ELIMINATE_GROUP" | "ELIMINATE_PLAYER" | "NONE";

export interface GameConfig {
  playMode: PlayMode;
  buzzMode: BuzzMode;
  wrongAction: WrongAction;
  roundPoints: number;
  bonusMultiplier: 1 | 2;
  wrongPenalty: number;
  soloCreditTeam: boolean;
  eventTitle: string;
  segmentTitle: string;
  groupLabel: string;
  hideScores: boolean;
  joinLocked: boolean;
  antiSpamEnabled: boolean;
}

export const DEFAULT_GAME_CONFIG: GameConfig = {
  playMode: "TEAM",
  buzzMode: "CLASSIC_LOCK",
  wrongAction: "ELIMINATE_GROUP",
  roundPoints: 1,
  bonusMultiplier: 1,
  wrongPenalty: 0,
  soloCreditTeam: false,
  eventTitle: "Game Show Buzzer",
  segmentTitle: "",
  groupLabel: "ทีม",
  hideScores: false,
  joinLocked: false,
  antiSpamEnabled: true,
};

export interface YearGroup {
  id: string;
  label: string;
  colorHex: string;
  sortOrder: number;
  score: number;
  maxPlayers: number | null;
  playerCount: number;
}

export interface PlayerSession {
  id: string;
  nickname: string;
  yearId: string;
  playerTag: string;
  playerToken: string;
}

export interface QueueEntry {
  id: number;
  rank: number;
  yearId: string;
  yearLabel: string;
  yearColorHex: string;
  playerTag: string;
  nickname: string;
  pressedAt: string;
  deltaMs: number;
  consumed: boolean;
  awarded: boolean;
}

export interface SoloScoreEntry {
  playerTag: string;
  nickname: string;
  yearId: string;
  yearLabel: string;
  yearColorHex: string;
  score: number;
}

export interface PublicGameState {
  stateVersion: number;
  roundId: number;
  attemptNo: number;
  status: GameStatus;
  queueVisible: boolean;
  queueTotalCount: number;
  canUndo: boolean;
  activeYearId: string | null;
  activeYearLabel: string | null;
  activePlayerTag: string | null;
  activePlayerName: string | null;
  eliminatedYearIds: string[];
  eliminatedPlayerTags: string[];
  config: GameConfig;
  years: YearGroup[];
  queue: QueueEntry[];
  soloLeaderboard: SoloScoreEntry[];
  soloActiveScores: Record<string, number>;
  updatedAt: string;
}

export interface BuzzReceipt {
  roundKey: string;
  rank: number | null;
  deltaMs: number;
  isWinner: boolean;
}

export type PlayerViewMode =
  | "JOIN"
  | "LOCKED"
  | "SPAM_COOLDOWN"
  | "OPEN"
  | "PRESSED_WAITING"
  | "SPEED_RANKED"
  | "ACTIVE_SELF"
  | "ACTIVE_TEAMMATE"
  | "ELIMINATED_YEAR"
  | "ELIMINATED_PLAYER"
  | "LOCKED_OTHER";
```

- [ ] **Step 2: Write failing tests in `src/__tests__/realtime-sync.test.ts`, `src/__tests__/game-view.test.ts`, and `src/__tests__/presets-and-guards.test.ts`**

`src/__tests__/realtime-sync.test.ts`:
```ts
import { describe, expect, it } from "vitest";
import { isNewerOrEqualState } from "@/lib/realtime-order";
import { DEFAULT_GAME_CONFIG, type PublicGameState } from "@/types/game";

const mkState = (overrides: Partial<PublicGameState>): PublicGameState => ({
  stateVersion: 1,
  roundId: 1,
  attemptNo: 1,
  status: "LOCKED",
  queueVisible: false,
  queueTotalCount: 0,
  canUndo: false,
  activeYearId: null,
  activeYearLabel: null,
  activePlayerTag: null,
  activePlayerName: null,
  eliminatedYearIds: [],
  eliminatedPlayerTags: [],
  config: DEFAULT_GAME_CONFIG,
  years: [],
  queue: [],
  soloLeaderboard: [],
  soloActiveScores: {},
  updatedAt: "2026-12-08T15:00:00.000Z",
  ...overrides,
});

describe("isNewerOrEqualState", () => {
  it("accepts any state when prev is null", () => {
    expect(isNewerOrEqualState(null, mkState({}))).toBe(true);
  });

  it("uses stateVersion as primary monotonic order including after reset_counter", () => {
    const round5 = mkState({ stateVersion: 10, roundId: 5, attemptNo: 2 });
    const resetTo1 = mkState({ stateVersion: 11, roundId: 1, attemptNo: 1 });
    const staleVersion = mkState({ stateVersion: 9, roundId: 6, attemptNo: 1 });

    expect(isNewerOrEqualState(round5, resetTo1)).toBe(true);
    expect(isNewerOrEqualState(round5, staleVersion)).toBe(false);
  });

  it("falls back to round/attempt/timestamp when stateVersion matches", () => {
    const current = mkState({ stateVersion: 5, roundId: 2, attemptNo: 1, updatedAt: "2026-12-08T15:00:05.000Z" });
    const olderRound = mkState({ stateVersion: 5, roundId: 1, attemptNo: 3, updatedAt: "2026-12-08T15:00:10.000Z" });
    const olderTs = mkState({ stateVersion: 5, roundId: 2, attemptNo: 1, updatedAt: "2026-12-08T15:00:01.000Z" });
    const newerTs = mkState({ stateVersion: 5, roundId: 2, attemptNo: 1, updatedAt: "2026-12-08T15:00:06.000Z" });

    expect(isNewerOrEqualState(current, olderRound)).toBe(false);
    expect(isNewerOrEqualState(current, olderTs)).toBe(false);
    expect(isNewerOrEqualState(current, newerTs)).toBe(true);
  });
});
```

`src/__tests__/game-view.test.ts`:
```ts
import { describe, expect, it } from "vitest";
import { derivePlayerViewMode } from "@/lib/game-view";
import { DEFAULT_GAME_CONFIG, type PlayerSession, type PublicGameState } from "@/types/game";

const baseState: PublicGameState = {
  stateVersion: 1,
  roundId: 1,
  attemptNo: 1,
  status: "LOCKED",
  queueVisible: false,
  queueTotalCount: 0,
  canUndo: false,
  activeYearId: null,
  activeYearLabel: null,
  activePlayerTag: null,
  activePlayerName: null,
  eliminatedYearIds: [],
  eliminatedPlayerTags: [],
  config: DEFAULT_GAME_CONFIG,
  years: [
    { id: "y1", label: "ปี 1", colorHex: "#dc2626", sortOrder: 1, score: 0, maxPlayers: 30, playerCount: 5 },
    { id: "y2", label: "ปี 2", colorHex: "#16a34a", sortOrder: 2, score: 1, maxPlayers: 30, playerCount: 5 },
  ],
  queue: [],
  soloLeaderboard: [],
  soloActiveScores: {},
  updatedAt: "2026-12-08T15:00:00Z",
};

const playerFah: PlayerSession = { id: "p-fah", nickname: "น้องฟ้า", yearId: "y2", playerTag: "tag-fah", playerToken: "tok-fah" };
const playerMin: PlayerSession = { id: "p-min", nickname: "น้องมิน", yearId: "y2", playerTag: "tag-min", playerToken: "tok-min" };
const playerTon: PlayerSession = { id: "p-ton", nickname: "น้องต้น", yearId: "y1", playerTag: "tag-ton", playerToken: "tok-ton" };

describe("derivePlayerViewMode", () => {
  it("returns JOIN when player session is null", () => {
    expect(derivePlayerViewMode(baseState, null, false)).toBe("JOIN");
  });

  it("returns ACTIVE_SELF / ACTIVE_TEAMMATE / LOCKED_OTHER in TEAM mode", () => {
    const wonState: PublicGameState = {
      ...baseState,
      status: "LOCKED_WINNER",
      activeYearId: "y2",
      activeYearLabel: "ปี 2",
      activePlayerTag: "tag-fah",
      activePlayerName: "น้องฟ้า",
    };
    expect(derivePlayerViewMode(wonState, playerFah, true)).toBe("ACTIVE_SELF");
    expect(derivePlayerViewMode(wonState, playerMin, false)).toBe("ACTIVE_TEAMMATE");
    expect(derivePlayerViewMode(wonState, playerTon, false)).toBe("LOCKED_OTHER");
  });

  it("returns LOCKED_OTHER (not ACTIVE_TEAMMATE) for same-group player in SOLO mode", () => {
    const soloWon: PublicGameState = {
      ...baseState,
      config: { ...DEFAULT_GAME_CONFIG, playMode: "SOLO" },
      status: "LOCKED_WINNER",
      activeYearId: "y2",
      activeYearLabel: "ปี 2",
      activePlayerTag: "tag-fah",
      activePlayerName: "น้องฟ้า",
    };
    expect(derivePlayerViewMode(soloWon, playerFah, true)).toBe("ACTIVE_SELF");
    expect(derivePlayerViewMode(soloWon, playerMin, false)).toBe("LOCKED_OTHER");
  });

  it("distinguishes ELIMINATED_PLAYER vs ELIMINATED_YEAR", () => {
    const elimPlayerState: PublicGameState = {
      ...baseState,
      status: "OPEN",
      eliminatedPlayerTags: ["tag-fah"],
    };
    expect(derivePlayerViewMode(elimPlayerState, playerFah, false)).toBe("ELIMINATED_PLAYER");
    expect(derivePlayerViewMode(elimPlayerState, playerMin, false)).toBe("OPEN");

    const elimYearState: PublicGameState = {
      ...baseState,
      status: "OPEN",
      eliminatedYearIds: ["y2"],
    };
    expect(derivePlayerViewMode(elimYearState, playerFah, false)).toBe("ELIMINATED_YEAR");
    expect(derivePlayerViewMode(elimYearState, playerTon, false)).toBe("OPEN");
  });

  it("returns SPAM_COOLDOWN when locked by anti-spam even if round opens", () => {
    const openState: PublicGameState = { ...baseState, status: "OPEN" };
    expect(derivePlayerViewMode(openState, playerTon, false, { isSpamLocked: true })).toBe("SPAM_COOLDOWN");
  });

  it("returns SPEED_RANKED in SPEED_QUEUE after pressing and keeps showing rank when locked for grading", () => {
    const speedOpen: PublicGameState = {
      ...baseState,
      config: { ...DEFAULT_GAME_CONFIG, buzzMode: "SPEED_QUEUE" },
      status: "OPEN",
      queueVisible: true,
    };
    expect(derivePlayerViewMode(speedOpen, playerTon, true)).toBe("SPEED_RANKED");
    expect(derivePlayerViewMode(speedOpen, playerFah, false)).toBe("OPEN");

    const speedLockedGrading: PublicGameState = { ...speedOpen, status: "LOCKED", queueVisible: true };
    expect(derivePlayerViewMode(speedLockedGrading, playerTon, true)).toBe("SPEED_RANKED");
    expect(derivePlayerViewMode(speedLockedGrading, playerFah, false)).toBe("LOCKED");
  });
});
```

`src/__tests__/presets-and-guards.test.ts`:
```ts
import { describe, expect, it } from "vitest";
import {
  GAME_PRESETS,
  formatDeltaSeconds,
  formatRuleSummary,
  getEffectiveRoundPoints,
  getPresetById,
  isStructuralSettingChange,
} from "@/lib/presets";
import { SPAM_COOLDOWN_MS, getRemainingCooldownMs, recordLockedTap } from "@/lib/anti-spam";
import { resolveAdminHotkeyAction } from "@/lib/admin-hotkeys";
import { DEFAULT_GAME_CONFIG, type PublicGameState } from "@/types/game";

const baseState: PublicGameState = {
  stateVersion: 1,
  roundId: 1,
  attemptNo: 1,
  status: "LOCKED",
  queueVisible: false,
  queueTotalCount: 0,
  canUndo: false,
  activeYearId: null,
  activeYearLabel: null,
  activePlayerTag: null,
  activePlayerName: null,
  eliminatedYearIds: [],
  eliminatedPlayerTags: [],
  config: DEFAULT_GAME_CONFIG,
  years: [],
  queue: [],
  soloLeaderboard: [],
  soloActiveScores: {},
  updatedAt: "2026-12-13T10:00:00Z",
};

describe("presets helpers", () => {
  it("exposes 4 built-in presets and computes effective round points with bonus x2", () => {
    expect(GAME_PRESETS).toHaveLength(4);
    expect(getPresetById("solo_clash")?.patch.playMode).toBe("SOLO");
    expect(getEffectiveRoundPoints({ ...DEFAULT_GAME_CONFIG, roundPoints: 2, bonusMultiplier: 2 })).toBe(4);
    expect(formatDeltaSeconds(285)).toBe("+0.29 วิ");
    expect(formatRuleSummary({ ...DEFAULT_GAME_CONFIG, roundPoints: 2, bonusMultiplier: 2, wrongPenalty: 1 })).toContain(
      "โบนัส x2"
    );
  });

  it("identifies structural vs live-safe setting changes", () => {
    expect(isStructuralSettingChange(DEFAULT_GAME_CONFIG, { roundPoints: 3, hideScores: true })).toBe(false);
    expect(isStructuralSettingChange(DEFAULT_GAME_CONFIG, { playMode: "SOLO" })).toBe(true);
    expect(isStructuralSettingChange(DEFAULT_GAME_CONFIG, { buzzMode: "SPEED_QUEUE" })).toBe(true);
  });
});

describe("anti-spam 3-second tap guard", () => {
  it("ignores 1-2 taps and triggers 3-second cooldown on 3rd tap within 1.5s", () => {
    const t1 = recordLockedTap([], 1000);
    expect(t1.triggeredCooldownUntil).toBeNull();
    const t2 = recordLockedTap(t1.nextTimestamps, 1400);
    expect(t2.triggeredCooldownUntil).toBeNull();
    const t3 = recordLockedTap(t2.nextTimestamps, 2200);
    expect(t3.triggeredCooldownUntil).toBe(2200 + SPAM_COOLDOWN_MS);
    expect(t3.nextTimestamps).toEqual([]);
  });

  it("drops stale taps older than 1.5s before counting", () => {
    const t1 = recordLockedTap([], 1000);
    const t2 = recordLockedTap(t1.nextTimestamps, 2600);
    const t3 = recordLockedTap(t2.nextTimestamps, 3000);
    expect(t3.triggeredCooldownUntil).toBeNull();
    expect(getRemainingCooldownMs(6000, 4500)).toBe(1500);
    expect(getRemainingCooldownMs(4000, 4500)).toBe(0);
  });
});

describe("admin hotkeys guard", () => {
  it("blocks hotkeys on setup tab or inside typing targets", () => {
    expect(
      resolveAdminHotkeyAction({
        key: " ",
        activeTab: "setup",
        isTypingTarget: false,
        hasModifier: false,
        busy: false,
        state: baseState,
        nowMs: 5000,
        lastOpenAtMs: 0,
      })
    ).toBeNull();

    expect(
      resolveAdminHotkeyAction({
        key: "c",
        activeTab: "live",
        isTypingTarget: true,
        hasModifier: false,
        busy: false,
        state: { ...baseState, status: "LOCKED_WINNER" },
        nowMs: 5000,
        lastOpenAtMs: 0,
      })
    ).toBeNull();
  });

  it("guards Space against double-tap within 1.5s and active non-LOCKED rounds", () => {
    expect(
      resolveAdminHotkeyAction({
        key: " ",
        activeTab: "live",
        isTypingTarget: false,
        hasModifier: false,
        busy: false,
        state: baseState,
        nowMs: 5000,
        lastOpenAtMs: 4000,
      })
    ).toBeNull();

    expect(
      resolveAdminHotkeyAction({
        key: " ",
        activeTab: "live",
        isTypingTarget: false,
        hasModifier: false,
        busy: false,
        state: { ...baseState, status: "OPEN" },
        nowMs: 5000,
        lastOpenAtMs: 0,
      })
    ).toBeNull();

    expect(
      resolveAdminHotkeyAction({
        key: " ",
        activeTab: "live",
        isTypingTarget: false,
        hasModifier: false,
        busy: false,
        state: baseState,
        nowMs: 5000,
        lastOpenAtMs: 3000,
      })
    ).toBe("open");
  });

  it("maps C, X, Z, Esc appropriately by game state", () => {
    expect(
      resolveAdminHotkeyAction({
        key: "c",
        activeTab: "live",
        isTypingTarget: false,
        hasModifier: false,
        busy: false,
        state: { ...baseState, status: "LOCKED_WINNER" },
        nowMs: 5000,
        lastOpenAtMs: 0,
      })
    ).toBe("correct");

    expect(
      resolveAdminHotkeyAction({
        key: "z",
        activeTab: "live",
        isTypingTarget: false,
        hasModifier: false,
        busy: false,
        state: { ...baseState, canUndo: true },
        nowMs: 5000,
        lastOpenAtMs: 0,
      })
    ).toBe("undo");

    expect(
      resolveAdminHotkeyAction({
        key: "Escape",
        activeTab: "live",
        isTypingTarget: false,
        hasModifier: false,
        busy: false,
        state: { ...baseState, status: "OPEN", config: { ...DEFAULT_GAME_CONFIG, buzzMode: "SPEED_QUEUE" } },
        nowMs: 5000,
        lastOpenAtMs: 0,
      })
    ).toBe("lock");
  });
});
```

- [ ] **Step 3: Run tests to verify failure**

Run: `Set-Location "d:\NewYear\new year"; npm test`
Expected: FAIL (missing modules `presets`, `anti-spam`, `admin-hotkeys` and outdated `game-view` / `realtime-order`).

- [ ] **Step 4: Implement `src/lib/presets.ts`, `src/lib/realtime-order.ts`, `src/lib/game-view.ts`, `src/lib/anti-spam.ts`, and `src/lib/admin-hotkeys.ts`**

`src/lib/presets.ts`:
```ts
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
  return `+${(safe / 1000).toFixed(2)} วิ`;
}

export function formatRuleSummary(config: GameConfig): string {
  const modeLabel = config.playMode === "TEAM" ? `โหมด${config.groupLabel}` : "โหมดเดี่ยว";
  const buzzLabel = config.buzzMode === "CLASSIC_LOCK" ? "กดก่อนได้ตอบ" : "แข่งความเร็ว";
  const effectivePts = getEffectiveRoundPoints(config);
  const ptsPart =
    config.bonusMultiplier === 2
      ? `ข้อนี้ +${effectivePts} แต้ม (โบนัส x2)`
      : `ข้อนี้ +${effectivePts} แต้ม`;
  const penaltyPart = config.wrongPenalty > 0 ? ` • ผิด -${config.wrongPenalty}` : "";
  return `${modeLabel} • ${buzzLabel} • ${ptsPart}${penaltyPart}`;
}

export function isStructuralSettingChange(prev: GameConfig, patch: Partial<GameConfig>): boolean {
  if (patch.playMode !== undefined && patch.playMode !== prev.playMode) return true;
  if (patch.buzzMode !== undefined && patch.buzzMode !== prev.buzzMode) return true;
  if (patch.wrongAction !== undefined && patch.wrongAction !== prev.wrongAction) return true;
  return false;
}
```

`src/lib/realtime-order.ts`:
```ts
import type { PublicGameState } from "@/types/game";

export function isNewerOrEqualState(prev: PublicGameState | null, next: PublicGameState): boolean {
  if (!prev) return true;

  if (
    typeof prev.stateVersion === "number" &&
    typeof next.stateVersion === "number" &&
    prev.stateVersion !== next.stateVersion
  ) {
    return next.stateVersion > prev.stateVersion;
  }

  if (next.roundId !== prev.roundId) return next.roundId > prev.roundId;
  if (next.attemptNo !== prev.attemptNo) return next.attemptNo > prev.attemptNo;

  const prevMs = Date.parse(prev.updatedAt);
  const nextMs = Date.parse(next.updatedAt);
  if (!Number.isNaN(prevMs) && !Number.isNaN(nextMs) && nextMs !== prevMs) {
    return nextMs > prevMs;
  }

  return next.queue.length >= prev.queue.length;
}
```

`src/lib/game-view.ts`:
```ts
import type { PlayerSession, PlayerViewMode, PublicGameState } from "@/types/game";

export interface DeriveViewOptions {
  isSpamLocked?: boolean;
}

export function derivePlayerViewMode(
  state: PublicGameState,
  player: PlayerSession | null,
  hasPressedThisAttempt: boolean,
  options: DeriveViewOptions = {}
): PlayerViewMode {
  if (!player) {
    return "JOIN";
  }

  const playMode = state.config?.playMode ?? "TEAM";
  const buzzMode = state.config?.buzzMode ?? "CLASSIC_LOCK";
  const eliminatedPlayers = state.eliminatedPlayerTags ?? [];

  if (state.status === "LOCKED_WINNER") {
    if (state.activePlayerTag && state.activePlayerTag === player.playerTag) {
      return "ACTIVE_SELF";
    }
    if (playMode === "TEAM" && state.activeYearId === player.yearId) {
      return "ACTIVE_TEAMMATE";
    }
    if (eliminatedPlayers.includes(player.playerTag)) {
      return "ELIMINATED_PLAYER";
    }
    if (playMode === "TEAM" && state.eliminatedYearIds.includes(player.yearId)) {
      return "ELIMINATED_YEAR";
    }
    return "LOCKED_OTHER";
  }

  if (eliminatedPlayers.includes(player.playerTag)) {
    return "ELIMINATED_PLAYER";
  }
  if (playMode === "TEAM" && state.eliminatedYearIds.includes(player.yearId)) {
    return "ELIMINATED_YEAR";
  }

  if (buzzMode === "SPEED_QUEUE") {
    if (hasPressedThisAttempt && (state.status === "OPEN" || state.queueVisible)) {
      return "SPEED_RANKED";
    }
    if (options.isSpamLocked) {
      return "SPAM_COOLDOWN";
    }
    return state.status === "OPEN" ? "OPEN" : "LOCKED";
  }

  if (options.isSpamLocked) {
    return "SPAM_COOLDOWN";
  }

  if (state.status === "OPEN") {
    return hasPressedThisAttempt ? "PRESSED_WAITING" : "OPEN";
  }

  return "LOCKED";
}
```

`src/lib/anti-spam.ts`:
```ts
export const SPAM_TAP_THRESHOLD = 3;
export const SPAM_WINDOW_MS = 1500;
export const SPAM_COOLDOWN_MS = 3000;

export function recordLockedTap(
  timestamps: number[],
  nowMs: number
): { nextTimestamps: number[]; triggeredCooldownUntil: number | null } {
  const recent = timestamps.filter((t) => nowMs - t <= SPAM_WINDOW_MS);
  recent.push(nowMs);

  if (recent.length >= SPAM_TAP_THRESHOLD) {
    return {
      nextTimestamps: [],
      triggeredCooldownUntil: nowMs + SPAM_COOLDOWN_MS,
    };
  }

  return {
    nextTimestamps: recent,
    triggeredCooldownUntil: null,
  };
}

export function getRemainingCooldownMs(cooldownUntilMs: number | null, nowMs: number): number {
  if (!cooldownUntilMs) return 0;
  return Math.max(0, cooldownUntilMs - nowMs);
}
```

`src/lib/admin-hotkeys.ts`:
```ts
import type { PublicGameState } from "@/types/game";

export type AdminHotkeyAction =
  | "open"
  | "correct"
  | "wrong"
  | "reopen_remaining"
  | "lock"
  | "reset"
  | "undo";

export const SPACE_OPEN_COOLDOWN_MS = 1500;

export interface HotkeyInput {
  key: string;
  activeTab: "live" | "setup";
  isTypingTarget: boolean;
  hasModifier: boolean;
  busy: boolean;
  state: PublicGameState;
  nowMs: number;
  lastOpenAtMs: number;
}

export function resolveAdminHotkeyAction(input: HotkeyInput): AdminHotkeyAction | null {
  if (input.activeTab !== "live" || input.isTypingTarget || input.hasModifier || input.busy) {
    return null;
  }

  const lower = input.key.toLowerCase();

  if (input.key === " ") {
    if (input.state.status !== "LOCKED") return null;
    if (input.nowMs - input.lastOpenAtMs < SPACE_OPEN_COOLDOWN_MS) return null;
    return "open";
  }

  if (lower === "c") {
    return input.state.status === "LOCKED_WINNER" ? "correct" : null;
  }

  if (lower === "x") {
    return input.state.status === "LOCKED_WINNER" ? "wrong" : null;
  }

  if (lower === "r") {
    const hasElim =
      input.state.eliminatedYearIds.length > 0 || input.state.eliminatedPlayerTags.length > 0;
    return input.state.status === "LOCKED" && hasElim ? "reopen_remaining" : null;
  }

  if (lower === "z") {
    return input.state.canUndo ? "undo" : null;
  }

  if (input.key === "Escape") {
    if (input.state.config.buzzMode === "SPEED_QUEUE" && input.state.status === "OPEN") {
      return "lock";
    }
    return "reset";
  }

  return null;
}
```

- [ ] **Step 5: Run tests and typecheck**

Run: `Set-Location "d:\NewYear\new year"; npm test; npm run typecheck`
Expected: PASS on all new unit tests (`realtime-sync`, `game-view`, `presets-and-guards`); existing page/API files may report type errors until Tasks 3–7 update them to the expanded `PublicGameState` — confirm the new test files pass with `npx vitest run src/__tests__/realtime-sync.test.ts src/__tests__/game-view.test.ts src/__tests__/presets-and-guards.test.ts`.

---

### Task 3: Backend API Routes & Handlers (TDD)

**Files:**
- Modify: `src/app/api/buzz/handler.ts`
- Modify: `src/app/api/admin/round/handler.ts`
- Modify: `src/app/api/admin/round/route.ts`
- Create: `src/app/api/admin/settings/handler.ts`
- Create: `src/app/api/admin/settings/route.ts`
- Modify: `src/app/api/admin/players/route.ts`
- Modify: `src/app/api/admin/years/route.ts`
- Modify: `src/app/api/join/route.ts`
- Modify: `src/__tests__/api-buzz.test.ts`
- Modify: `src/__tests__/api-admin-round.test.ts`
- Create: `src/__tests__/api-admin-settings.test.ts`

**Interfaces:**
- Consumes: Task 1 RPC names & Task 2 `getPresetById`, `PublicGameState`.
- Produces:
  - `POST /api/buzz`: returns `{ ok, isWinner, queued, rank, deltaMs, cooldownMs, code, state }`; calls `broadcast()` only when `data.ok && data.shouldBroadcast` (with legacy fallback `data.shouldBroadcast ?? Boolean(data.isWinner || data.queued)`).
  - `POST /api/admin/round`: accepts `{ action: "open" | "reopen_remaining" | "lock" | "select_queue" | "correct" | "wrong" | "next_year" | "reset" | "reset_counter" | "undo", points?, penalty?, queueId?, closeRound? }`.
  - `PATCH /api/admin/settings`: accepts `{ presetId?, playMode?, buzzMode?, wrongAction?, roundPoints?, bonusMultiplier?, wrongPenalty?, soloCreditTeam?, eventTitle?, segmentTitle?, groupLabel?, hideScores?, joinLocked?, antiSpamEnabled? }`.
  - `GET /api/admin/players`: includes `score` per player.
  - `PATCH /api/admin/players`: `{ playerId, scoreDelta?, score? }` -> `admin_update_player_score`.
  - `DELETE /api/admin/players`: supports `playerId` and `scope = players | scores | team_scores | solo_scores`.
  - `PATCH /api/admin/years`: accepts `colorHex` alongside `label`, `scoreDelta`, `score`, `maxPlayers`.
  - `POST /api/join`: maps `JOIN_LOCKED` to HTTP `403`.

- [ ] **Step 1: Write failing tests in `src/__tests__/api-buzz.test.ts`, `src/__tests__/api-admin-round.test.ts`, and `src/__tests__/api-admin-settings.test.ts`**

Update `src/__tests__/api-buzz.test.ts`:
```ts
import { describe, expect, it, vi } from "vitest";
import { handleBuzzRequest } from "@/app/api/buzz/handler";
import { createPlayerToken } from "@/lib/admin-auth";

describe("handleBuzzRequest", () => {
  const secret = "test-secret-key-32-chars-minimum";
  const playerId = "11111111-1111-4111-8111-111111111111";
  const playerToken = createPlayerToken(playerId, secret);

  it("rejects missing or invalid fields with 400", async () => {
    const res = await handleBuzzRequest(
      { playerId: "not-a-uuid", roundId: 1, attemptNo: 1, playerToken },
      { rpc: vi.fn(), broadcast: vi.fn(), fetchState: vi.fn(), verifyToken: () => true }
    );
    expect(res.status).toBe(400);
  });

  it("rejects invalid playerToken with 401", async () => {
    const res = await handleBuzzRequest(
      { playerId, roundId: 1, attemptNo: 1, playerToken: "forged" },
      { rpc: vi.fn(), broadcast: vi.fn(), fetchState: vi.fn(), verifyToken: () => false }
    );
    expect(res.status).toBe(401);
  });

  it("broadcasts updated state when shouldBroadcast is true", async () => {
    const rpc = vi.fn().mockResolvedValue({
      data: { ok: true, isWinner: true, queued: true, rank: 1, deltaMs: 0, shouldBroadcast: true },
      error: null,
    });
    const broadcast = vi.fn().mockResolvedValue({ roundId: 1, status: "LOCKED_WINNER" });

    const res = await handleBuzzRequest(
      { playerId, roundId: 1, attemptNo: 1, playerToken },
      { rpc, broadcast, fetchState: vi.fn(), verifyToken: () => true }
    );
    expect(res.status).toBe(200);
    expect(broadcast).toHaveBeenCalledTimes(1);
  });

  it("skips Realtime broadcast when rank > 15 (shouldBroadcast is false) while returning personal rank", async () => {
    const rpc = vi.fn().mockResolvedValue({
      data: { ok: true, isWinner: false, queued: true, rank: 22, deltaMs: 640, shouldBroadcast: false },
      error: null,
    });
    const broadcast = vi.fn();
    const fetchState = vi.fn().mockResolvedValue({ roundId: 1, status: "OPEN" });

    const res = await handleBuzzRequest(
      { playerId, roundId: 1, attemptNo: 1, playerToken },
      { rpc, broadcast, fetchState, verifyToken: () => true }
    );
    const json = await res.json();
    expect(res.status).toBe(200);
    expect(broadcast).not.toHaveBeenCalled();
    expect(fetchState).toHaveBeenCalledTimes(1);
    expect(json.rank).toBe(22);
    expect(json.deltaMs).toBe(640);
  });

  it("returns fresh state without broadcasting when buzz was rejected as SPAM_COOLDOWN", async () => {
    const rpc = vi.fn().mockResolvedValue({
      data: { ok: false, code: "SPAM_COOLDOWN", cooldownMs: 3000 },
      error: null,
    });
    const broadcast = vi.fn();
    const fetchState = vi.fn().mockResolvedValue({ roundId: 1, status: "LOCKED" });

    const res = await handleBuzzRequest(
      { playerId, roundId: 1, attemptNo: 1, playerToken },
      { rpc, broadcast, fetchState, verifyToken: () => true }
    );
    const json = await res.json();
    expect(res.status).toBe(200);
    expect(broadcast).not.toHaveBeenCalled();
    expect(json.code).toBe("SPAM_COOLDOWN");
    expect(json.cooldownMs).toBe(3000);
  });
});
```

Update `src/__tests__/api-admin-round.test.ts`:
```ts
import { describe, expect, it, vi } from "vitest";
import { handleAdminRoundAction } from "@/app/api/admin/round/handler";

describe("handleAdminRoundAction", () => {
  it("dispatches reset_counter, lock, undo, select_queue, wrong, and multi-award correct", async () => {
    const rpc = vi.fn().mockResolvedValue({ data: { ok: true }, error: null });
    const broadcast = vi.fn().mockResolvedValue({ roundId: 1, attemptNo: 1, status: "LOCKED" });

    await handleAdminRoundAction({ action: "reset_counter" }, { rpc, broadcast });
    expect(rpc).toHaveBeenLastCalledWith("admin_reset_round_counter", undefined);

    await handleAdminRoundAction({ action: "lock" }, { rpc, broadcast });
    expect(rpc).toHaveBeenLastCalledWith("admin_lock_round", undefined);

    await handleAdminRoundAction({ action: "undo" }, { rpc, broadcast });
    expect(rpc).toHaveBeenLastCalledWith("admin_undo_last", undefined);

    await handleAdminRoundAction({ action: "select_queue", queueId: 42 }, { rpc, broadcast });
    expect(rpc).toHaveBeenLastCalledWith("admin_select_queue_entry", { p_queue_id: 42 });

    await handleAdminRoundAction({ action: "wrong", penalty: 2 }, { rpc, broadcast });
    expect(rpc).toHaveBeenLastCalledWith("admin_mark_wrong", { p_penalty: 2 });

    await handleAdminRoundAction(
      { action: "correct", queueId: 9, closeRound: false },
      { rpc, broadcast }
    );
    expect(rpc).toHaveBeenLastCalledWith("admin_mark_correct", {
      p_points: null,
      p_queue_id: 9,
      p_close_round: false,
    });
  });

  it("rejects select_queue without valid queueId and unknown actions with 400", async () => {
    const badSelect = await handleAdminRoundAction(
      { action: "select_queue" },
      { rpc: vi.fn(), broadcast: vi.fn() }
    );
    expect(badSelect.status).toBe(400);

    const res = await handleAdminRoundAction(
      { action: "unknown_action" },
      { rpc: vi.fn(), broadcast: vi.fn() }
    );
    expect(res.status).toBe(400);
  });
});
```

Create `src/__tests__/api-admin-settings.test.ts`:
```ts
import { describe, expect, it, vi } from "vitest";
import { handleAdminSettingsPatch } from "@/app/api/admin/settings/handler";

describe("handleAdminSettingsPatch", () => {
  it("merges preset patch with explicit overrides and calls admin_update_settings", async () => {
    const rpc = vi.fn().mockResolvedValue({ data: { ok: true, roundReset: false }, error: null });
    const broadcast = vi.fn().mockResolvedValue({ stateVersion: 2 });

    const res = await handleAdminSettingsPatch(
      { presetId: "steal_penalty", roundPoints: 3 },
      { rpc, broadcast }
    );
    expect(res.status).toBe(200);
    expect(rpc).toHaveBeenCalledWith("admin_update_settings", {
      p_patch: {
        playMode: "TEAM",
        buzzMode: "CLASSIC_LOCK",
        wrongAction: "ELIMINATE_PLAYER",
        roundPoints: 3,
        bonusMultiplier: 1,
        wrongPenalty: 1,
      },
    });
    expect(broadcast).toHaveBeenCalledTimes(1);
  });

  it("rejects unknown presetId or empty patch with 400", async () => {
    const badPreset = await handleAdminSettingsPatch(
      { presetId: "nonexistent" },
      { rpc: vi.fn(), broadcast: vi.fn() }
    );
    expect(badPreset.status).toBe(400);

    const empty = await handleAdminSettingsPatch({}, { rpc: vi.fn(), broadcast: vi.fn() });
    expect(empty.status).toBe(400);
  });
});
```

- [ ] **Step 2: Run API tests to verify failure**

Run: `Set-Location "d:\NewYear\new year"; npx vitest run src/__tests__/api-buzz.test.ts src/__tests__/api-admin-round.test.ts src/__tests__/api-admin-settings.test.ts`
Expected: FAIL.

- [ ] **Step 3: Implement API handlers and routes**

Update `src/app/api/buzz/handler.ts`:
```ts
import { NextResponse } from "next/server";
import type { PublicGameState } from "@/types/game";

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export interface BuzzRpcData {
  ok: boolean;
  isWinner?: boolean;
  queued?: boolean;
  rank?: number | null;
  deltaMs?: number;
  shouldBroadcast?: boolean;
  cooldownMs?: number;
  code?: string;
}

export interface BuzzDeps {
  rpc: (
    fn: string,
    args: { p_player_id: string; p_round_id: number; p_attempt_no: number }
  ) => PromiseLike<{
    data: BuzzRpcData | null;
    error: { message: string } | null;
  }>;
  broadcast: () => Promise<PublicGameState>;
  fetchState: () => Promise<PublicGameState>;
  verifyToken: (playerId: string, token: string | undefined) => boolean;
}

export async function handleBuzzRequest(
  body: { playerId?: unknown; roundId?: unknown; attemptNo?: unknown; playerToken?: unknown },
  deps: BuzzDeps
): Promise<NextResponse> {
  if (
    typeof body.playerId !== "string" ||
    !UUID_RE.test(body.playerId) ||
    typeof body.roundId !== "number" ||
    !Number.isInteger(body.roundId) ||
    typeof body.attemptNo !== "number" ||
    !Number.isInteger(body.attemptNo)
  ) {
    return NextResponse.json({ ok: false, code: "INVALID_BODY" }, { status: 400 });
  }

  const token = typeof body.playerToken === "string" ? body.playerToken : undefined;
  if (!deps.verifyToken(body.playerId, token)) {
    return NextResponse.json({ ok: false, code: "UNAUTHORIZED_PLAYER" }, { status: 401 });
  }

  const { data, error } = await deps.rpc("submit_buzz", {
    p_player_id: body.playerId,
    p_round_id: body.roundId,
    p_attempt_no: body.attemptNo,
  });

  if (error || !data) {
    return NextResponse.json({ ok: false, error: error?.message || "RPC_ERROR" }, { status: 500 });
  }

  const shouldBroadcast =
    data.ok && (typeof data.shouldBroadcast === "boolean" ? data.shouldBroadcast : Boolean(data.isWinner || data.queued));

  const state = shouldBroadcast ? await deps.broadcast() : await deps.fetchState();

  return NextResponse.json({ ...data, state });
}
```

Update `src/app/api/admin/round/handler.ts`:
```ts
import { NextResponse } from "next/server";
import type { PublicGameState } from "@/types/game";

export type RoundAction =
  | "open"
  | "reopen_remaining"
  | "lock"
  | "select_queue"
  | "correct"
  | "wrong"
  | "next_year"
  | "reset"
  | "reset_counter"
  | "undo";

export interface RoundDeps {
  rpc: (
    fn: string,
    args?: Record<string, unknown>
  ) => PromiseLike<{
    data: { ok?: boolean; code?: string; hasNext?: boolean; awardedPoints?: number; undoneAction?: string } | null;
    error: { message: string } | null;
  }>;
  broadcast: () => Promise<PublicGameState>;
}

export async function handleAdminRoundAction(
  body: {
    action?: unknown;
    points?: unknown;
    penalty?: unknown;
    queueId?: unknown;
    closeRound?: unknown;
  },
  deps: RoundDeps
): Promise<NextResponse> {
  const points =
    typeof body.points === "number" && Number.isInteger(body.points) && body.points >= 0
      ? body.points
      : null;
  const penalty =
    typeof body.penalty === "number" && Number.isInteger(body.penalty) && body.penalty >= 0
      ? body.penalty
      : null;
  const queueId =
    typeof body.queueId === "number" && Number.isInteger(body.queueId) && body.queueId > 0
      ? body.queueId
      : null;
  const closeRound = typeof body.closeRound === "boolean" ? body.closeRound : true;

  let rpcResult: {
    data: { ok?: boolean; code?: string; hasNext?: boolean; awardedPoints?: number; undoneAction?: string } | null;
    error: { message: string } | null;
  };

  switch (body.action) {
    case "open":
      rpcResult = await deps.rpc("admin_open_round", { p_keep_eliminated: false });
      break;
    case "reopen_remaining":
      rpcResult = await deps.rpc("admin_open_round", { p_keep_eliminated: true });
      break;
    case "lock":
      rpcResult = await deps.rpc("admin_lock_round", undefined);
      break;
    case "select_queue":
      if (queueId === null) {
        return NextResponse.json({ ok: false, code: "MISSING_QUEUE_ID" }, { status: 400 });
      }
      rpcResult = await deps.rpc("admin_select_queue_entry", { p_queue_id: queueId });
      break;
    case "correct":
      rpcResult = await deps.rpc("admin_mark_correct", {
        p_points: points,
        p_queue_id: queueId,
        p_close_round: closeRound,
      });
      break;
    case "wrong":
    case "next_year":
      rpcResult = await deps.rpc("admin_mark_wrong", { p_penalty: penalty });
      break;
    case "reset":
      rpcResult = await deps.rpc("admin_reset_round", undefined);
      break;
    case "reset_counter":
      rpcResult = await deps.rpc("admin_reset_round_counter", undefined);
      break;
    case "undo":
      rpcResult = await deps.rpc("admin_undo_last", undefined);
      break;
    default:
      return NextResponse.json({ ok: false, code: "INVALID_ACTION" }, { status: 400 });
  }

  if (rpcResult.error) {
    return NextResponse.json({ ok: false, error: rpcResult.error.message }, { status: 500 });
  }

  if (rpcResult.data && rpcResult.data.ok === false) {
    return NextResponse.json({ ok: false, code: rpcResult.data.code || "ACTION_REJECTED" }, { status: 400 });
  }

  const state = await deps.broadcast();
  return NextResponse.json({ ok: true, result: rpcResult.data, state });
}
```

Update `src/app/api/admin/round/route.ts` to forward `penalty`, `queueId`, `closeRound` cleanly (casting `body` as `Record<string, unknown>`).

Create `src/app/api/admin/settings/handler.ts`:
```ts
import { NextResponse } from "next/server";
import { getPresetById } from "@/lib/presets";
import type { GameConfig, PublicGameState } from "@/types/game";

const ALLOWED_KEYS: Array<keyof GameConfig> = [
  "playMode",
  "buzzMode",
  "wrongAction",
  "roundPoints",
  "bonusMultiplier",
  "wrongPenalty",
  "soloCreditTeam",
  "eventTitle",
  "segmentTitle",
  "groupLabel",
  "hideScores",
  "joinLocked",
  "antiSpamEnabled",
];

export interface SettingsDeps {
  rpc: (
    fn: string,
    args: { p_patch: Record<string, unknown> }
  ) => PromiseLike<{
    data: { ok?: boolean; code?: string; roundReset?: boolean } | null;
    error: { message: string } | null;
  }>;
  broadcast: () => Promise<PublicGameState>;
}

export async function handleAdminSettingsPatch(
  body: Record<string, unknown>,
  deps: SettingsDeps
): Promise<NextResponse> {
  const merged: Record<string, unknown> = {};

  if (body.presetId !== undefined) {
    if (typeof body.presetId !== "string") {
      return NextResponse.json({ ok: false, code: "INVALID_PRESET" }, { status: 400 });
    }
    const preset = getPresetById(body.presetId);
    if (!preset) {
      return NextResponse.json({ ok: false, code: "UNKNOWN_PRESET" }, { status: 400 });
    }
    Object.assign(merged, preset.patch);
  }

  for (const key of ALLOWED_KEYS) {
    if (body[key] !== undefined) {
      merged[key] = body[key];
    }
  }

  if (Object.keys(merged).length === 0) {
    return NextResponse.json({ ok: false, code: "EMPTY_PATCH" }, { status: 400 });
  }

  const { data, error } = await deps.rpc("admin_update_settings", { p_patch: merged });
  if (error) {
    return NextResponse.json({ ok: false, error: error.message }, { status: 500 });
  }
  if (data && data.ok === false) {
    return NextResponse.json({ ok: false, code: data.code || "INVALID_SETTINGS" }, { status: 400 });
  }

  const state = await deps.broadcast();
  return NextResponse.json({ ok: true, result: data, state });
}
```

Create `src/app/api/admin/settings/route.ts`:
```ts
import { NextResponse } from "next/server";
import { requireAdmin } from "@/lib/route-auth";
import { getSupabaseAdmin } from "@/lib/supabase-server";
import { fetchAndBroadcastState } from "@/lib/state-snapshot";
import { handleAdminSettingsPatch } from "./handler";

export async function PATCH(req: Request) {
  const denied = await requireAdmin();
  if (denied) return denied;

  try {
    const body = (await req.json()) as Record<string, unknown>;
    const supabase = getSupabaseAdmin();
    return handleAdminSettingsPatch(body, {
      rpc: (fn, args) => supabase.rpc(fn, args),
      broadcast: fetchAndBroadcastState,
    });
  } catch {
    return NextResponse.json({ ok: false, code: "BAD_JSON" }, { status: 400 });
  }
}
```

Update `src/app/api/admin/players/route.ts`:
- `GET`: `.select("id, nickname, year_id, score, created_at").order("score", { ascending: false }).order("created_at", { ascending: true })`
- Add `PATCH`: validate `playerId` (UUID), `scoreDelta` / `score`, call `admin_update_player_score`, broadcast.
- `DELETE`: handle `playerId`, `scope === "players"`, `scope === "scores"` (reset both `years.score = 0` AND `players.score = 0`), `scope === "team_scores"` (`years.score = 0`), `scope === "solo_scores"` (`players.score = 0`), calling `supabase.rpc("bump_game_state_version")` before `fetchAndBroadcastState()`.

Update `src/app/api/admin/years/route.ts`:
- `POST`: call `supabase.rpc("bump_game_state_version")` before `fetchAndBroadcastState()`.
- `PATCH`: pass `p_color_hex: typeof body.colorHex === "string" ? body.colorHex : null` to `admin_update_year`.
- `DELETE`: call `supabase.rpc("bump_game_state_version")` before `fetchAndBroadcastState()`.

Update `src/app/api/join/route.ts`:
- Return status `403` when `result.code === "JOIN_LOCKED"`, `409` when `result.code === "YEAR_FULL"`, `400` otherwise.

- [ ] **Step 4: Run API tests**

Run: `Set-Location "d:\NewYear\new year"; npx vitest run src/__tests__/api-buzz.test.ts src/__tests__/api-admin-round.test.ts src/__tests__/api-admin-settings.test.ts`
Expected: PASS.

---

### Task 4: Shared UI Components & Hooks

**Files:**
- Modify: `src/components/ScoreBar.tsx`
- Create: `src/components/RuleBanner.tsx`
- Create: `src/components/SoloLeaderboard.tsx`
- Create: `src/hooks/useWakeLock.ts`
- Create: `src/hooks/useAdminHotkeys.ts`

**Interfaces:**
- Consumes: `src/types/game.ts`, `src/lib/presets.ts`, `src/lib/admin-hotkeys.ts`.
- Produces:
  - `ScoreBar({ years, activeYearId, variant, hideScores, groupLabel, showLeader })`
  - `RuleBanner({ config, variant })`
  - `SoloLeaderboard({ entries, activePlayerTag, currentPlayerTag, hideScores, variant, maxRows })`
  - `useWakeLock(enabled: boolean)`
  - `useAdminHotkeys({ activeTab, busy, state, onAction })`

- [ ] **Step 1: Update `src/components/ScoreBar.tsx`**

Add props `hideScores?: boolean`, `groupLabel?: string`, `showLeader?: boolean`. Compute `maxScore = Math.max(0, ...years.map((y) => y.score))`. When `!hideScores && showLeader && maxScore > 0 && year.score === maxScore`, show a subtle `Crown` badge next to the team name. When `hideScores` is true, render `???` (stage) or `?` (compact) instead of `year.score`. Update `aria-label` to `แถบคะแนนสะสมแยกตาม${groupLabel}`.

- [ ] **Step 2: Create `src/components/RuleBanner.tsx`**

Displays a compact, high-contrast plain-Thai pill strip using `formatRuleSummary(config)` plus an emphasized gold `โบนัส x2` badge whenever `config.bonusMultiplier === 2`, styled cleanly for `variant: "player" | "stage"`.

- [ ] **Step 3: Create `src/components/SoloLeaderboard.tsx`**

Renders Top-N `SoloScoreEntry` rows (`maxRows` defaults to `5` on stage, `3` on player compact) with rank `#1..N`, team color dot, nickname, subtle `(กลุ่ม)` badge, leader crown on `#1` when `score > 0 && !hideScores`, highlight border for `activePlayerTag` or `currentPlayerTag`, and masked `?` / `???` when `hideScores` is true.

- [ ] **Step 4: Create `src/hooks/useWakeLock.ts`**

Acquires `navigator.wakeLock.request("screen")` when `enabled` is true, re-acquires on `document.visibilitychange` (`visible`), and releases on unmount/disable. Silently no-ops if unsupported or rejected.

- [ ] **Step 5: Create `src/hooks/useAdminHotkeys.ts`**

Listens to `window` `keydown`, checks `isTypingTarget` (`INPUT`, `TEXTAREA`, `SELECT`, or `isContentEditable`), invokes `resolveAdminHotkeyAction`, calls `e.preventDefault()` when matched, updates `lastOpenAtRef` on `"open"`, and calls `onAction(action)`.

- [ ] **Step 6: Verify compilation of new components/hooks**

Run: `Set-Location "d:\NewYear\new year"; npm test`
Expected: PASS.

---

### Task 5: Player Screen (`/`) — 5-Second Passerby UX & 3-Second Anti-Spam

**Files:**
- Modify: `src/app/page.tsx`

**Interfaces:**
- Consumes: `useGameRealtime`, `derivePlayerViewMode`, `recordLockedTap`, `getRemainingCooldownMs`, `formatDeltaSeconds`, `ScoreBar`, `RuleBanner`, `SoloLeaderboard`, `useWakeLock`.

- [ ] **Step 1: Upgrade `src/app/page.tsx`**

Implement all Phase 1 Player UX behaviors:
1. **Wake Lock**: Call `useWakeLock(viewMode !== "JOIN")` so phones stay awake while waiting.
2. **3-Second Anti-Spam Tap Guard**:
   - Store `spamCooldownUntil` in state synced with `sessionStorage` key `ny_buzzer_spam_until_v1`.
   - Maintain a `100ms` tick interval ONLY while `spamCooldownUntil > Date.now()` to display live `"กดรัวเกินไป! ล็อกปุ่ม 2.4 วิ"` countdown.
   - When `state.config.antiSpamEnabled` is true and user taps the locked buzzer button, call `recordLockedTap(tapWindowRef.current, Date.now())`; if triggered, lock for `3000ms` and vibrate `[50, 40, 50]`.
   - If server returns `code === "SPAM_COOLDOWN"`, set `spamCooldownUntil = Date.now() + (json.cooldownMs ?? 3000)`.
3. **Passerby Join & Spectator View**:
   - Display `state.config.eventTitle`, optional `state.config.segmentTitle`, and `RuleBanner`.
   - Replace hardcoded `"ชั้นปี"` with `state.config.groupLabel`.
   - If `state.config.joinLocked && !player`: show friendly plain-Thai notice `"ขณะนี้ปิดรับผู้เล่นใหม่ชั่วคราว"` with a **"ดูคะแนนสด"** spectator toggle that displays live `ScoreBar` / `SoloLeaderboard` and current stage status without error text.
   - Keep subtle small-text team links (`/admin`, `/display`) ONLY at the bottom of the join screen; remove the `ShieldCheck` `/admin` icon from the active game header!
   - Replace icon-only profile switch button with a clear labeled button `เปลี่ยนชื่อ/${state.config.groupLabel}`.
4. **Mode-Switch Toast**:
   - Track `prevModeKey = ${playMode}:${buzzMode}` in a ref; when it changes mid-session for an active player, show a 4-second plain-Thai banner (`"เปลี่ยนเป็นโหมดเดี่ยวแล้ว — ทุกคนแย่งกดกันเอง!"` / `"เปลี่ยนเป็นโหมด${groupLabel}แล้ว"` / `"เปลี่ยนเป็นโหมดแข่งความเร็ว — กดเรียงอันดับ!"`).
5. **Fixed Buzzer Button Position & Transparent Delay Feedback**:
   - Keep a consistent large centered buzzer surface (`min-h-[240px] max-w-sm rounded-3xl`) across `LOCKED` (clickable gray locked pad for spam detection with text `"รอพิธีกรเปิดรอบ"` + `"วางนิ้วรอตรงนี้ได้เลย"`), `SPAM_COOLDOWN` (amber/red countdown pad), and `OPEN` (bright red `"กดแย่งตอบ!"` button).
   - Store `lastReceipt: BuzzReceipt | null` from `/api/buzz` (`rank`, `deltaMs`, `isWinner`) keyed by `${roundId}:${attemptNo}`.
   - In `SPEED_RANKED` and `LOCKED_OTHER` (when player pressed this attempt): show exact rank and delay from `state.queue` (matching `player.playerTag`) or fallback to `lastReceipt`, e.g. `"คุณกดได้อันดับ #4 (ช้ากว่า 0.28 วิ)"`.
   - Show distinct plain-Thai copy for `ELIMINATED_PLAYER` (`"คุณตอบผิดในข้อนี้แล้ว"`) vs `ELIMINATED_YEAR` (`"${groupLabel} ของคุณตอบผิดในข้อนี้แล้ว"`).
   - In `SOLO` mode: render player's live score pill (`state.soloActiveScores[player.playerTag] ?? 0`, masked as `?` when `hideScores`) + `SoloLeaderboard` (`maxRows={3}`); in `TEAM` mode render `ScoreBar` (`hideScores`, `groupLabel`).

- [ ] **Step 2: Run tests**

Run: `Set-Location "d:\NewYear\new year"; npm test`
Expected: PASS.

---

### Task 6: Admin Panel (`/admin`) — 2-Tab Live Deck & Setup

**Files:**
- Create: `src/components/admin/LiveDeckTab.tsx`
- Create: `src/components/admin/SetupTab.tsx`
- Modify: `src/app/admin/page.tsx`

**Interfaces:**
- Consumes: `useGameRealtime`, `GAME_PRESETS`, `getEffectiveRoundPoints`, `formatDeltaSeconds`, `isStructuralSettingChange`, `useAdminHotkeys`, `ScoreBar`, `SoloLeaderboard`.

- [ ] **Step 1: Create `src/components/admin/LiveDeckTab.tsx`**

Contains everything needed while running live on stage — clean, uncluttered, plain-Thai:
- Quick Stage Strip: `RoundPoints` quick buttons (`+1`, `+2`, `+3`, `+5`), **โบนัส `x2`** toggle button (gold highlight when active), **ซ่อนคะแนน** toggle button.
- Round Control Card with **next-step highlight** (primary ring/emphasis on whichever action comes next: `เปิดรอบใหม่` when `LOCKED`, `ตอบถูก` / `ตอบผิด` when `LOCKED_WINNER`, `ปิดรับกด (คงอันดับ)` when `SPEED_QUEUE && OPEN`):
  - Plain-Thai buttons with subtle hotkey badge: `เปิดรอบใหม่ [Space]`, `ตอบถูก (+N) [C]`, `ตอบผิด (-P) / คิวถัดไป [X]`, `ปิดรับกด [Esc]` (in `SPEED_QUEUE` open), `จบข้อ / ล้างจอ [Esc]`, `เปิดให้ฝ่ายที่เหลือแย่งกด [R]` (shown when `LOCKED` & eliminations exist), and **ย้อนกลับ 1 ขั้น (Undo) [Z]** (shown/enabled whenever `state.canUndo`).
- Queue Panel:
  - Header shows `คิวรอบนี้ (แสดง ${state.queue.length} จาก ${state.queueTotalCount} คน)`.
  - Each row shows `#rank`, color swatch, nickname, group label, `formatDeltaSeconds(entry.deltaMs)`, and status chip (`กำลังตอบ`, `ได้แต้มแล้ว`, `ตอบผิดแล้ว`, `รอคิว`).
  - In `SPEED_QUEUE`: each un-awarded row gets two inline buttons: **"ให้ +N แต้ม"** (`correct` with `{ queueId: entry.id, closeRound: false }`) and **"เลือกขึ้นจอ"** (`select_queue` with `{ queueId: entry.id }`). Awarded rows show disabled `"ได้แต้มแล้ว"` badge.

- [ ] **Step 2: Create `src/components/admin/SetupTab.tsx`**

Contains all pre-show / between-segment configuration:
- **ชุดกติกาสำเร็จรูป (Presets)** — 4 cards from `GAME_PRESETS` (active highlight when matching current config; confirms before applying if a round is currently active).
- **ปรับกติกาและข้อความจอกลาง**:
  - โหมดการเล่น (`โหมดทีม` / `โหมดเดี่ยว`), โหมดการกด (`กดก่อนได้ตอบ` / `แข่งความเร็ว`), กฎตอบผิด (`ตัดทั้งกลุ่ม` / `ตัดเฉพาะคนกด` / `ไม่ตัดสิทธิ์`) — confirms if structural change occurs mid-round.
  - แต้มต่อข้อ (number input `0..100`), หักแต้มเมื่อตอบผิด (`0 / 1 / 2 / กำหนดเอง`), สวิตช์ `แต้มเดี่ยวบวกเข้ากลุ่มด้วย` (when `SOLO`), สวิตช์ `ล็อกไม่ให้คนใหม่เข้าห้อง`, สวิตช์ `กันกดรัวสแปม 3 วิ`.
  - ข้อความบนจอ: ชื่อรายการ (`eventTitle`), ชื่อช่วงเกม (`segmentTitle` เช่น `"ช่วงที่ 1: ทายเพลงแปลภาษา"`), คำเรียกกลุ่ม (`groupLabel` เช่น `"ทีม"`, `"สี"`, `"ชั้นปี"`) with save button.
- **จัดการกลุ่ม & คะแนนกลุ่ม**: Rename label, color swatch picker (6 preset high-contrast hex colors), player quota selector, `+/-` score buttons, add new group, delete group (with confirm).
- **จัดการผู้เล่น & คะแนนเดี่ยว**: Search filter by nickname, display player score + `+/-` score buttons (`PATCH /api/admin/players`), remove player, split reset buttons (`รีคะแนนกลุ่ม`, `รีคะแนนเดี่ยว`, `รีคะแนนทั้งหมด`, `ล้างรายชื่อผู้เล่น`, `รีเลขรอบเป็น 1`).
- **จัดการบัญชีผู้ดูแลระบบ**: Keep existing admin list + add/delete admin form unchanged.

- [ ] **Step 3: Refactor `src/app/admin/page.tsx`**

Keep auth gate (`checkingAuth`, setup/login form, logout) untouched. Once authenticated, render:
- Compact top header (Event/Segment title, round badge, live status summary, QR button, `/display` link, logout).
- 2-tab switcher (`คุมเวทีสด` vs `ตั้งค่าและห้อง`) defaulting to `"live"`.
- Compact `ScoreBar` (or `SoloLeaderboard` when `SOLO`).
- Wire `useAdminHotkeys` to `runRoundAction`, plus `updateSettings` (`PATCH /api/admin/settings`), `updatePlayerScore` (`PATCH /api/admin/players`), and expanded `clearScope` (`players | scores | team_scores | solo_scores`).

- [ ] **Step 4: Run tests and typecheck**

Run: `Set-Location "d:\NewYear\new year"; npm test; npm run typecheck`
Expected: PASS (or only `/display` remaining).

---

### Task 7: Projector Display (`/display`), Load Test, README & Full Verification

**Files:**
- Modify: `src/app/display/page.tsx`
- Modify: `scripts/load-test.mjs`
- Modify: `README.md`

**Interfaces:**
- Consumes: `useGameRealtime`, `ScoreBar`, `RuleBanner`, `SoloLeaderboard`, `formatDeltaSeconds`.

- [ ] **Step 1: Upgrade `src/app/display/page.tsx`**

- Header: dynamic `state.config.eventTitle` + `(รอบที่ ${state.roundId})` + prominent `state.config.segmentTitle` pill (if non-empty) + QR toggle button.
- Show `RuleBanner` (`variant="stage"`) right under header with bold gold `โบนัส x2` callout when active.
- Scoreboard section:
  - In `TEAM` mode: `ScoreBar` (`variant="stage"`, `showLeader`, `hideScores={state.config.hideScores}`, `groupLabel={state.config.groupLabel}`).
  - In `SOLO` mode: `SoloLeaderboard` (`variant="stage"`, `maxRows={5}`, `activePlayerTag={state.activePlayerTag}`, `hideScores={state.config.hideScores}`), plus compact team `ScoreBar` underneath when `state.config.soloCreditTeam` is true.
- Main stage card:
  - `SPEED_QUEUE` when `state.status === "OPEN" || state.queueVisible` (and not spotlighting a single `LOCKED_WINNER`): show Speed Order Podium (Top 10 entries with rank badge, color dot, nickname + group, `+0.00 วิ`, and green checkmark if `awarded === true`, plus `"มีผู้กดทั้งหมด N คน"` footer when `queueTotalCount > 10`).
  - `LOCKED_WINNER`: show active winner (`${activeYearLabel}: ${activePlayerName}` in `TEAM`, or `${activePlayerName} (${activeYearLabel})` in `SOLO`) + backup queue (in `CLASSIC_LOCK`).
  - `OPEN` (`CLASSIC_LOCK`): `"เปิดให้กดแล้ว!"`
  - `LOCKED` (`!queueVisible`): `"รอคำถามจากพิธีกร"` + `"เตรียมมือให้พร้อมบนหน้าจอมือถือ"`
- QR Footer: hide or note `"ปิดรับผู้เล่นใหม่ชั่วคราว"` when `state.config.joinLocked` is true; otherwise show QR with dynamic `"กรอกชื่อเล่นแล้วเลือก${state.config.groupLabel}ได้เลย"`.

- [ ] **Step 2: Update `scripts/load-test.mjs`**

Extend load test to run:
1. Classic Team test (`presetId: "classic_team"`): 120 concurrent buzzers -> assert `winners === 1`, `afterState.queue.length <= 4`.
2. Speed Queue test (`presetId: "speed_order"`): 120 concurrent buzzers -> assert `afterState.queue.length === 15` (Top 15 broadcast cap), `afterState.queueTotalCount === joined.length`, and every response received a valid numeric `rank` (`1..joined.length`).
3. Restore `classic_team` preset and clean up test players.

- [ ] **Step 3: Update `README.md`**

Add `004_flexible_buzzer.sql` to Supabase migration setup instructions and list Phase 1 features (Team/Solo, Classic/Speed Order, Presets, Bonus `x2`, Undo, Anti-Spam 3s, 2-tab Admin).

- [ ] **Step 4: Full Verification Gate**

Run:
```powershell
Set-Location "d:\NewYear\new year"
npm test
npm run typecheck
npm run build
```
Expected: All Vitest tests pass, `tsc --noEmit` exits 0, `next build` succeeds cleanly with zero errors.

---

## Self-Review Checklist (Completed)

- **Spec coverage:** Every Phase 1 requirement in `2026-12-13-flexible-buzzer-design.md` maps cleanly to Tasks 1–7 (`004_flexible_buzzer.sql`, Top 15 cap, `soloActiveScores`, `queue_visible`, `bonus_multiplier`, `admin_undo_last`, `anti_spam_enabled` 3s client+server, `join_locked` + Spectator view, Wake Lock, Fixed buzzer button, 5-second passerby copy, 2-tab `/admin` with safe hotkeys, updated `/display`, load-test & README).
- **Placeholder scan:** Zero `TBD`/`TODO` placeholders; all core SQL, types, logic, API handlers, and test code are fully specified.
- **Type consistency:** Every field name (`stateVersion`, `queueVisible`, `queueTotalCount`, `canUndo`, `eliminatedPlayerTags`, `soloLeaderboard`, `soloActiveScores`, `bonusMultiplier`, `antiSpamEnabled`, `joinLocked`, `shouldBroadcast`, `cooldownMs`) matches identically across SQL JSONB output, `src/types/game.ts`, handlers, tests, and UI tasks.
