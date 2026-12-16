CREATE EXTENSION IF NOT EXISTS pgcrypto;

CREATE TABLE IF NOT EXISTS years (
  id TEXT PRIMARY KEY,
  label TEXT NOT NULL,
  color_hex TEXT NOT NULL DEFAULT '#2563eb',
  sort_order INT NOT NULL DEFAULT 0,
  score INT NOT NULL DEFAULT 0,
  max_players INT NULL DEFAULT 30 CHECK (max_players IS NULL OR max_players > 0),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS players (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  nickname TEXT NOT NULL CHECK (char_length(trim(nickname)) BETWEEN 1 AND 24),
  year_id TEXT NOT NULL REFERENCES years(id) ON DELETE CASCADE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_players_year_id ON players(year_id);

CREATE TABLE IF NOT EXISTS game_state (
  id INT PRIMARY KEY DEFAULT 1 CHECK (id = 1),
  round_id BIGINT NOT NULL DEFAULT 1,
  attempt_no INT NOT NULL DEFAULT 1,
  status TEXT NOT NULL DEFAULT 'LOCKED' CHECK (status IN ('LOCKED', 'OPEN', 'LOCKED_WINNER')),
  active_year_id TEXT NULL REFERENCES years(id) ON DELETE SET NULL,
  active_player_id UUID NULL REFERENCES players(id) ON DELETE SET NULL,
  eliminated_year_ids TEXT[] NOT NULL DEFAULT '{}',
  locked_at TIMESTAMPTZ NULL,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS buzz_queue (
  id BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  round_id BIGINT NOT NULL,
  attempt_no INT NOT NULL,
  year_id TEXT NOT NULL REFERENCES years(id) ON DELETE CASCADE,
  player_id UUID NOT NULL REFERENCES players(id) ON DELETE CASCADE,
  pressed_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  UNIQUE (round_id, attempt_no, year_id)
);

CREATE INDEX IF NOT EXISTS idx_buzz_queue_round ON buzz_queue(round_id, attempt_no, id);

CREATE TABLE IF NOT EXISTS round_presses (
  round_id BIGINT NOT NULL,
  attempt_no INT NOT NULL,
  player_id UUID NOT NULL REFERENCES players(id) ON DELETE CASCADE,
  pressed_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  PRIMARY KEY (round_id, attempt_no, player_id)
);

-- Lock down all tables; only service_role (Vercel server API) accesses them
ALTER TABLE years ENABLE ROW LEVEL SECURITY;
ALTER TABLE players ENABLE ROW LEVEL SECURITY;
ALTER TABLE game_state ENABLE ROW LEVEL SECURITY;
ALTER TABLE buzz_queue ENABLE ROW LEVEL SECURITY;
ALTER TABLE round_presses ENABLE ROW LEVEL SECURITY;

INSERT INTO years (id, label, color_hex, sort_order, score, max_players)
VALUES
  ('y1', 'ปี 1', '#dc2626', 1, 0, 30),
  ('y2', 'ปี 2', '#16a34a', 2, 0, 30),
  ('y3', 'ปี 3', '#2563eb', 3, 0, 30),
  ('y4', 'ปี 4', '#d97706', 4, 0, 30)
ON CONFLICT (id) DO NOTHING;

INSERT INTO game_state (id) VALUES (1) ON CONFLICT (id) DO NOTHING;

-- Reset active winner if the active player or year is deleted mid-round
CREATE OR REPLACE FUNCTION reset_deleted_active_winner()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
AS $$
BEGIN
  IF TG_TABLE_NAME = 'players' THEN
    UPDATE game_state
    SET status = 'LOCKED',
        active_year_id = NULL,
        active_player_id = NULL,
        locked_at = NULL,
        updated_at = now()
    WHERE id = 1 AND active_player_id = OLD.id;
  ELSIF TG_TABLE_NAME = 'years' THEN
    UPDATE game_state
    SET status = 'LOCKED',
        active_year_id = NULL,
        active_player_id = NULL,
        locked_at = NULL,
        eliminated_year_ids = array_remove(eliminated_year_ids, OLD.id),
        updated_at = now()
    WHERE id = 1 AND (active_year_id = OLD.id OR OLD.id = ANY(eliminated_year_ids));
  END IF;
  RETURN OLD;
END;
$$;

DROP TRIGGER IF EXISTS trg_players_reset_active ON players;
CREATE TRIGGER trg_players_reset_active
AFTER DELETE ON players
FOR EACH ROW EXECUTE FUNCTION reset_deleted_active_winner();

DROP TRIGGER IF EXISTS trg_years_reset_active ON years;
CREATE TRIGGER trg_years_reset_active
AFTER DELETE ON years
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
  v_active_player_name TEXT;
  v_active_year_label TEXT;
  v_active_player_tag TEXT;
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

  SELECT COALESCE(jsonb_agg(
    jsonb_build_object(
      'id', b.id,
      'yearId', b.year_id,
      'yearLabel', y.label,
      'nickname', p.nickname,
      'pressedAt', b.pressed_at
    ) ORDER BY b.id ASC
  ), '[]'::jsonb)
  INTO v_queue
  FROM buzz_queue b
  JOIN years y ON y.id = b.year_id
  JOIN players p ON p.id = b.player_id
  WHERE b.round_id = v_gs.round_id
    AND b.attempt_no = v_gs.attempt_no;

  IF v_gs.active_player_id IS NOT NULL THEN
    SELECT nickname INTO v_active_player_name FROM players WHERE id = v_gs.active_player_id;
    v_active_player_tag := encode(digest(v_gs.active_player_id::text, 'sha256'), 'hex');
  END IF;
  IF v_gs.active_year_id IS NOT NULL THEN
    SELECT label INTO v_active_year_label FROM years WHERE id = v_gs.active_year_id;
  END IF;

  RETURN jsonb_build_object(
    'roundId', v_gs.round_id,
    'attemptNo', v_gs.attempt_no,
    'status', v_gs.status,
    'activeYearId', v_gs.active_year_id,
    'activeYearLabel', v_active_year_label,
    'activePlayerTag', v_active_player_tag,
    'activePlayerName', v_active_player_name,
    'eliminatedYearIds', to_jsonb(v_gs.eliminated_year_ids),
    'years', v_years,
    'queue', v_queue,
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
  v_year years%ROWTYPE;
  v_count INT;
  v_player players%ROWTYPE;
BEGIN
  IF char_length(v_clean_name) < 1 OR char_length(v_clean_name) > 24 THEN
    RETURN jsonb_build_object('ok', false, 'code', 'INVALID_NICKNAME');
  END IF;

  SELECT * INTO v_year FROM years WHERE id = p_year_id FOR UPDATE;
  IF NOT FOUND THEN
    RETURN jsonb_build_object('ok', false, 'code', 'YEAR_NOT_FOUND');
  END IF;

  IF p_existing_player_id IS NOT NULL THEN
    SELECT * INTO v_player FROM players WHERE id = p_existing_player_id;
    IF FOUND AND v_player.year_id = p_year_id THEN
      UPDATE players SET nickname = v_clean_name WHERE id = v_player.id RETURNING * INTO v_player;
      RETURN jsonb_build_object('ok', true, 'player', jsonb_build_object(
        'id', v_player.id,
        'nickname', v_player.nickname,
        'yearId', v_player.year_id,
        'playerTag', encode(digest(v_player.id::text, 'sha256'), 'hex')
      ));
    END IF;
  END IF;

  SELECT COUNT(*) INTO v_count FROM players WHERE year_id = p_year_id;
  IF v_year.max_players IS NOT NULL AND v_count >= v_year.max_players THEN
    RETURN jsonb_build_object('ok', false, 'code', 'YEAR_FULL', 'currentCount', v_count, 'maxPlayers', v_year.max_players);
  END IF;

  IF p_existing_player_id IS NOT NULL THEN
    DELETE FROM players WHERE id = p_existing_player_id;
  END IF;

  INSERT INTO players (nickname, year_id)
  VALUES (v_clean_name, p_year_id)
  RETURNING * INTO v_player;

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
  v_inserted_queue_id BIGINT;
BEGIN
  SELECT * INTO v_player FROM players WHERE id = p_player_id;
  IF NOT FOUND THEN
    RETURN jsonb_build_object('ok', false, 'code', 'PLAYER_NOT_FOUND');
  END IF;

  SELECT * INTO v_gs FROM game_state WHERE id = 1 FOR UPDATE;

  IF v_gs.round_id <> p_round_id OR v_gs.attempt_no <> p_attempt_no THEN
    RETURN jsonb_build_object('ok', false, 'code', 'STALE_ROUND');
  END IF;

  IF v_player.year_id = ANY(v_gs.eliminated_year_ids) THEN
    RETURN jsonb_build_object('ok', false, 'code', 'YEAR_ELIMINATED');
  END IF;

  IF v_gs.status = 'LOCKED' THEN
    RETURN jsonb_build_object('ok', false, 'code', 'ROUND_LOCKED');
  END IF;

  IF v_gs.status = 'LOCKED_WINNER' AND (v_gs.locked_at IS NULL OR (now() - v_gs.locked_at) > interval '3 seconds') THEN
    RETURN jsonb_build_object('ok', false, 'code', 'ROUND_LOCKED');
  END IF;

  INSERT INTO round_presses (round_id, attempt_no, player_id)
  VALUES (v_gs.round_id, v_gs.attempt_no, v_player.id)
  ON CONFLICT DO NOTHING;

  IF NOT FOUND THEN
    RETURN jsonb_build_object('ok', false, 'code', 'ALREADY_PRESSED');
  END IF;

  INSERT INTO buzz_queue (round_id, attempt_no, year_id, player_id)
  VALUES (v_gs.round_id, v_gs.attempt_no, v_player.year_id, v_player.id)
  ON CONFLICT (round_id, attempt_no, year_id) DO NOTHING
  RETURNING id INTO v_inserted_queue_id;

  IF v_gs.status = 'OPEN' THEN
    UPDATE game_state
    SET status = 'LOCKED_WINNER',
        active_year_id = v_player.year_id,
        active_player_id = v_player.id,
        locked_at = now(),
        updated_at = now()
    WHERE id = 1;

    RETURN jsonb_build_object('ok', true, 'isWinner', true, 'queued', true);
  END IF;

  RETURN jsonb_build_object(
    'ok', true,
    'isWinner', false,
    'queued', v_inserted_queue_id IS NOT NULL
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
        locked_at = NULL,
        updated_at = now()
    WHERE id = 1;
  END IF;

  RETURN jsonb_build_object('ok', true);
END;
$$;

CREATE OR REPLACE FUNCTION admin_mark_correct(p_points INT DEFAULT 1)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
AS $$
DECLARE
  v_gs game_state%ROWTYPE;
BEGIN
  SELECT * INTO v_gs FROM game_state WHERE id = 1 FOR UPDATE;

  IF v_gs.active_year_id IS NULL THEN
    RETURN jsonb_build_object('ok', false, 'code', 'NO_ACTIVE_WINNER');
  END IF;

  UPDATE years
  SET score = GREATEST(0, score + p_points), updated_at = now()
  WHERE id = v_gs.active_year_id;

  UPDATE game_state
  SET status = 'LOCKED',
      active_year_id = NULL,
      active_player_id = NULL,
      eliminated_year_ids = '{}',
      locked_at = NULL,
      updated_at = now()
  WHERE id = 1;

  RETURN jsonb_build_object('ok', true);
END;
$$;

CREATE OR REPLACE FUNCTION admin_advance_next_year()
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
AS $$
DECLARE
  v_gs game_state%ROWTYPE;
  v_eliminated TEXT[];
  v_next buzz_queue%ROWTYPE;
BEGIN
  SELECT * INTO v_gs FROM game_state WHERE id = 1 FOR UPDATE;

  v_eliminated := v_gs.eliminated_year_ids;
  IF v_gs.active_year_id IS NOT NULL AND NOT (v_gs.active_year_id = ANY(v_eliminated)) THEN
    v_eliminated := array_append(v_eliminated, v_gs.active_year_id);
  END IF;

  SELECT * INTO v_next
  FROM buzz_queue
  WHERE round_id = v_gs.round_id
    AND attempt_no = v_gs.attempt_no
    AND NOT (year_id = ANY(v_eliminated))
  ORDER BY id ASC
  LIMIT 1;

  IF FOUND THEN
    UPDATE game_state
    SET status = 'LOCKED_WINNER',
        active_year_id = v_next.year_id,
        active_player_id = v_next.player_id,
        eliminated_year_ids = v_eliminated,
        updated_at = now()
    WHERE id = 1;

    RETURN jsonb_build_object('ok', true, 'hasNext', true);
  ELSE
    UPDATE game_state
    SET status = 'LOCKED',
        active_year_id = NULL,
        active_player_id = NULL,
        eliminated_year_ids = v_eliminated,
        locked_at = NULL,
        updated_at = now()
    WHERE id = 1;

    RETURN jsonb_build_object('ok', true, 'hasNext', false);
  END IF;
END;
$$;

CREATE OR REPLACE FUNCTION admin_reset_round()
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
AS $$
BEGIN
  UPDATE game_state
  SET status = 'LOCKED',
      active_year_id = NULL,
      active_player_id = NULL,
      eliminated_year_ids = '{}',
      locked_at = NULL,
      updated_at = now()
  WHERE id = 1;

  RETURN jsonb_build_object('ok', true);
END;
$$;

CREATE OR REPLACE FUNCTION admin_update_year(
  p_year_id TEXT,
  p_label TEXT DEFAULT NULL,
  p_score_delta INT DEFAULT NULL,
  p_score INT DEFAULT NULL,
  p_update_max_players BOOLEAN DEFAULT FALSE,
  p_max_players INT DEFAULT NULL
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

  RETURN jsonb_build_object('ok', true);
END;
$$;

-- Revoke PUBLIC/anon/authenticated execution on all RPCs; allow service_role only
REVOKE ALL ON FUNCTION reset_deleted_active_winner() FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION get_public_state() FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION join_player(TEXT, TEXT, UUID) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION submit_buzz(UUID, BIGINT, INT) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION admin_open_round(BOOLEAN) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION admin_mark_correct(INT) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION admin_advance_next_year() FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION admin_reset_round() FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION admin_update_year(TEXT, TEXT, INT, INT, BOOLEAN, INT) FROM PUBLIC, anon, authenticated;

GRANT EXECUTE ON FUNCTION get_public_state() TO service_role;
GRANT EXECUTE ON FUNCTION join_player(TEXT, TEXT, UUID) TO service_role;
GRANT EXECUTE ON FUNCTION submit_buzz(UUID, BIGINT, INT) TO service_role;
GRANT EXECUTE ON FUNCTION admin_open_round(BOOLEAN) TO service_role;
GRANT EXECUTE ON FUNCTION admin_mark_correct(INT) TO service_role;
GRANT EXECUTE ON FUNCTION admin_advance_next_year() TO service_role;
GRANT EXECUTE ON FUNCTION admin_reset_round() TO service_role;
GRANT EXECUTE ON FUNCTION admin_update_year(TEXT, TEXT, INT, INT, BOOLEAN, INT) TO service_role;

CREATE TABLE IF NOT EXISTS admins (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  username TEXT UNIQUE NOT NULL CHECK (char_length(trim(username)) BETWEEN 3 AND 32),
  display_name TEXT NOT NULL CHECK (char_length(trim(display_name)) BETWEEN 1 AND 32),
  password_hash TEXT NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

ALTER TABLE admins ENABLE ROW LEVEL SECURITY;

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
      locked_at = NULL,
      updated_at = now()
  WHERE id = 1;

  RETURN jsonb_build_object('ok', true);
END;
$$;

REVOKE ALL ON FUNCTION admin_reset_round_counter() FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION admin_reset_round_counter() TO service_role;
