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

DROP FUNCTION IF EXISTS bump_game_state_version();

CREATE OR REPLACE FUNCTION bump_game_state_version(p_clear_undo BOOLEAN DEFAULT FALSE)
RETURNS BIGINT
LANGUAGE plpgsql
SECURITY DEFINER
AS $$
DECLARE
  v_ver BIGINT;
BEGIN
  UPDATE game_state
  SET state_version = state_version + 1,
      undo_snapshot = CASE WHEN p_clear_undo THEN NULL ELSE undo_snapshot END,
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
    WHERE id = 1 AND (
      active_player_id = OLD.id
      OR OLD.id = ANY(eliminated_player_ids)
      OR undo_snapshot IS NOT NULL
    );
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
    WHERE id = 1 AND (
      active_year_id = OLD.id
      OR OLD.id = ANY(eliminated_year_ids)
      OR undo_snapshot IS NOT NULL
    );
  END IF;
  RETURN OLD;
END;
$$;

DROP TRIGGER IF EXISTS trg_players_reset_active ON players;
CREATE TRIGGER trg_players_reset_active
BEFORE DELETE ON players
FOR EACH ROW EXECUTE FUNCTION reset_deleted_active_winner();

DROP TRIGGER IF EXISTS trg_years_reset_active ON years;
CREATE TRIGGER trg_years_reset_active
BEFORE DELETE ON years
FOR EACH ROW EXECUTE FUNCTION reset_deleted_active_winner();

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
  v_found_player BOOLEAN := FALSE;
BEGIN
  IF char_length(v_clean_name) < 1 OR char_length(v_clean_name) > 24 THEN
    RETURN jsonb_build_object('ok', false, 'code', 'INVALID_NICKNAME');
  END IF;

  SELECT * INTO v_gs FROM game_state WHERE id = 1 FOR UPDATE;

  IF p_existing_player_id IS NOT NULL THEN
    SELECT * INTO v_player FROM players WHERE id = p_existing_player_id FOR UPDATE;
    v_found_player := FOUND;
  END IF;

  IF NOT v_found_player AND v_gs.join_locked THEN
    RETURN jsonb_build_object('ok', false, 'code', 'JOIN_LOCKED');
  END IF;

  SELECT * INTO v_year FROM years WHERE id = p_year_id FOR UPDATE;
  IF NOT FOUND THEN
    RETURN jsonb_build_object('ok', false, 'code', 'YEAR_NOT_FOUND');
  END IF;

  IF v_found_player THEN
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
  v_now TIMESTAMPTZ;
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
  SELECT * INTO v_gs FROM game_state WHERE id = 1 FOR UPDATE;
  v_now := clock_timestamp();

  SELECT * INTO v_player FROM players WHERE id = p_player_id FOR UPDATE;
  IF NOT FOUND THEN
    RETURN jsonb_build_object('ok', false, 'code', 'PLAYER_NOT_FOUND');
  END IF;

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

  IF v_player.early_tap_count > 0 OR v_player.spam_locked_until IS NOT NULL THEN
    UPDATE players
    SET early_tap_count = 0,
        last_early_tap_at = NULL,
        spam_locked_until = NULL
    WHERE id = v_player.id;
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

DROP FUNCTION IF EXISTS admin_reset_round();

CREATE OR REPLACE FUNCTION admin_reset_round(p_record_undo BOOLEAN DEFAULT TRUE)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
AS $$
DECLARE
  v_gs game_state%ROWTYPE;
  v_undo JSONB := NULL;
BEGIN
  SELECT * INTO v_gs FROM game_state WHERE id = 1 FOR UPDATE;

  IF p_record_undo AND (
    v_gs.status <> 'LOCKED'
    OR v_gs.queue_visible
    OR array_length(v_gs.eliminated_year_ids, 1) IS NOT NULL
    OR array_length(v_gs.eliminated_player_ids, 1) IS NOT NULL
  ) THEN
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
      undo_snapshot = CASE WHEN p_record_undo THEN COALESCE(v_undo, undo_snapshot) ELSE NULL END,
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
      undo_snapshot = CASE WHEN v_structural_changed THEN NULL ELSE undo_snapshot END,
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
  v_gs game_state%ROWTYPE;
  v_year years%ROWTYPE;
BEGIN
  SELECT * INTO v_gs FROM game_state WHERE id = 1 FOR UPDATE;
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
  v_gs game_state%ROWTYPE;
  v_player players%ROWTYPE;
BEGIN
  SELECT * INTO v_gs FROM game_state WHERE id = 1 FOR UPDATE;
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

REVOKE ALL ON FUNCTION bump_game_state_version(BOOLEAN) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION admin_reset_round(BOOLEAN) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION admin_lock_round() FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION admin_select_queue_entry(BIGINT) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION admin_mark_correct(INT, BIGINT, BOOLEAN) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION admin_mark_wrong(INT) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION admin_undo_last() FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION admin_update_settings(JSONB) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION admin_update_year(TEXT, TEXT, INT, INT, BOOLEAN, INT, TEXT) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION admin_update_player_score(UUID, INT, INT) FROM PUBLIC, anon, authenticated;

GRANT EXECUTE ON FUNCTION bump_game_state_version(BOOLEAN) TO service_role;
GRANT EXECUTE ON FUNCTION admin_reset_round(BOOLEAN) TO service_role;
GRANT EXECUTE ON FUNCTION admin_lock_round() TO service_role;
GRANT EXECUTE ON FUNCTION admin_select_queue_entry(BIGINT) TO service_role;
GRANT EXECUTE ON FUNCTION admin_mark_correct(INT, BIGINT, BOOLEAN) TO service_role;
GRANT EXECUTE ON FUNCTION admin_mark_wrong(INT) TO service_role;
GRANT EXECUTE ON FUNCTION admin_undo_last() TO service_role;
GRANT EXECUTE ON FUNCTION admin_update_settings(JSONB) TO service_role;
GRANT EXECUTE ON FUNCTION admin_update_year(TEXT, TEXT, INT, INT, BOOLEAN, INT, TEXT) TO service_role;
GRANT EXECUTE ON FUNCTION admin_update_player_score(UUID, INT, INT) TO service_role;
