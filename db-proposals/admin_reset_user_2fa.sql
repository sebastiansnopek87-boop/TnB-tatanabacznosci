-- Migracja: administracyjny reset 2FA + tabela blokad moderacji
-- operation_id: tnb_admin_reset_user_2fa
-- Wymaga zgody użytkownika przed wykonaniem na bazie produkcyjnej.

BEGIN;

-- 1. Tabela blokad moderacji (globalny lock dla ban/suspend)
CREATE TABLE IF NOT EXISTS public.moderation_locks (
  id uuid PRIMARY KEY,
  holder uuid NOT NULL,
  acquired_at timestamptz NOT NULL
);

ALTER TABLE public.moderation_locks ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON TABLE public.moderation_locks FROM PUBLIC, anon, authenticated;
GRANT SELECT, INSERT, DELETE ON TABLE public.moderation_locks TO service_role;

-- 2. Zmiana CHECK: method='none' nie wymaga responsibility_acknowledged_at
-- (reset administracyjny ustawia none bez zgody użytkownika)
ALTER TABLE public.user_2fa_settings DROP CONSTRAINT IF EXISTS user_2fa_settings_check1;
ALTER TABLE public.user_2fa_settings
  ADD CONSTRAINT user_2fa_settings_check1
  CHECK (method = 'none' OR responsibility_acknowledged_at IS NULL);

-- 3. Atomowa funkcja resetu 2FA + zatwierdzenie zdarzenia
-- Sprawdza, że zdarzenie dotyczy właściwego użytkownika (object_id) i wykonawcy (actor).
-- Idempotentna: ponowienie z już zatwierdzonym zdarzeniem zwraca sukces bez ponownego resetu.
-- FOR UPDATE blokuje wiersz admin_events, więc równoległe ponowienie czeka i widzi result='ok'.
CREATE OR REPLACE FUNCTION public.tnb_admin_reset_user_2fa(_user_id uuid, _event_id uuid, _actor_id uuid)
RETURNS void
LANGUAGE plpgsql
SECURITY INVOKER
SET search_path TO ''
AS $$
DECLARE
  v_result text;
BEGIN
  -- _event_id nie może być NULL
  IF _event_id IS NULL THEN
    RAISE EXCEPTION 'event_id_required';
  END IF;

  -- Zablokuj wiersz zdarzenia na czas całej operacji — równoległe ponowienie czeka na blokadzie
  -- Sprawdź typ, aby nie zatwierdzić zdarzenia innej operacji (np. zawieszenia konta)
  SELECT result INTO v_result
    FROM public.admin_events
    WHERE id = _event_id
      AND type = 'resetUser2fa'
      AND object_id = _user_id::text
      AND actor = _actor_id
    FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'unexpected_event';
  END IF;

  -- Jeśli zdarzenie zostało już zatwierdzone (result = 'ok'), zwróć sukces — idempotentność
  IF v_result = 'ok' THEN
    RETURN;
  END IF;

  -- Zatwierdź zdarzenie tylko jeśli jest jeszcze pending
  IF v_result <> 'pending' THEN
    RAISE EXCEPTION 'event_not_pending';
  END IF;

  UPDATE public.admin_events SET result = 'ok'
    WHERE id = _event_id
      AND type = 'resetUser2fa';

  -- Reset ustawień 2FA do none
  INSERT INTO public.user_2fa_settings
    (user_id, method, revision, verified_email, responsibility_acknowledged_at, updated_at)
  VALUES
    (_user_id, 'none', pg_catalog.gen_random_uuid(), NULL, NULL, pg_catalog.now())
  ON CONFLICT (user_id) DO UPDATE SET
    method = EXCLUDED.method,
    revision = EXCLUDED.revision,
    verified_email = NULL,
    responsibility_acknowledged_at = NULL,
    responsibility_notice_version = NULL,
    updated_at = EXCLUDED.updated_at;

  -- Usuń wszystkie wyzwania użytkownika
  DELETE FROM public.user_2fa_challenges WHERE user_id = _user_id;
END;
$$;

REVOKE ALL ON FUNCTION public.tnb_admin_reset_user_2fa(uuid, uuid, uuid) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.tnb_admin_reset_user_2fa(uuid, uuid, uuid) TO service_role;

COMMIT;
