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
