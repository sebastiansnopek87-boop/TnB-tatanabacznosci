-- Security Center: MFA enforcement, security health tracking.
-- Migration 0065 in the drizzle sequence.
-- Mirrors supabase/migrations/20261231070000_security_center.sql.

-- 1. Security policy table (single-row configuration)
CREATE TABLE IF NOT EXISTS public.security_policy (
  id integer PRIMARY KEY CHECK (id = 1),
  admin_mfa_required boolean NOT NULL DEFAULT false
);

INSERT INTO public.security_policy (id) VALUES (1) ON CONFLICT (id) DO NOTHING;

ALTER TABLE public.security_policy ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.security_policy FROM PUBLIC, anon, authenticated;
GRANT SELECT ON public.security_policy TO service_role;

-- 2. admin_mfa_state(): reads the caller's own JWT aal claim.
CREATE OR REPLACE FUNCTION public.admin_mfa_state()
RETURNS text
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $$
  SELECT
    CASE
      WHEN auth.uid() IS NULL THEN 'unavailable'
      WHEN NOT EXISTS (SELECT 1 FROM public.security_policy WHERE id = 1) THEN 'unavailable'
      WHEN NOT (SELECT admin_mfa_required FROM public.security_policy WHERE id = 1) THEN 'off'
      WHEN (auth.jwt() ->> 'aal') = 'aal2' THEN 'verified'
      ELSE 'required'
    END
$$;

REVOKE ALL ON FUNCTION public.admin_mfa_state() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.admin_mfa_state() TO authenticated, service_role;

-- 3. Strengthen RLS policies: admin operations require AAL2 when MFA is enforced.
DROP POLICY IF EXISTS "Admins read events" ON public.admin_events;
CREATE POLICY "Admins read events" ON public.admin_events
  FOR SELECT TO authenticated
  USING (
    public.has_role(auth.uid(), 'admin')
    AND public.admin_mfa_state() IN ('off', 'verified')
  );

DROP POLICY IF EXISTS "Admins read email settings" ON public.email_settings;
CREATE POLICY "Admins read email settings" ON public.email_settings
  FOR SELECT TO authenticated
  USING (
    public.has_role(auth.uid(), 'admin')
    AND public.admin_mfa_state() IN ('off', 'verified')
  );

DROP POLICY IF EXISTS "Admins update email settings" ON public.email_settings;
CREATE POLICY "Admins update email settings" ON public.email_settings
  FOR UPDATE TO authenticated
  USING (
    public.has_role(auth.uid(), 'admin')
    AND public.admin_mfa_state() IN ('off', 'verified')
  )
  WITH CHECK (
    public.has_role(auth.uid(), 'admin')
    AND public.admin_mfa_state() IN ('off', 'verified')
  );

DROP POLICY IF EXISTS "Own identity readable" ON public.user_identities;
CREATE POLICY "Own identity readable" ON public.user_identities
  FOR SELECT TO authenticated
  USING (
    user_id = auth.uid()
    OR (public.has_role(auth.uid(), 'admin') AND public.admin_mfa_state() IN ('off', 'verified'))
  );

-- 4. Security health table
CREATE TABLE IF NOT EXISTS public.security_health (
  source text PRIMARY KEY CHECK (source IN ('database_backup', 'storage_backup', 'restore_drill', 'security_monitor')),
  state text NOT NULL CHECK (state IN ('ok', 'warn')),
  checked_at timestamptz NOT NULL,
  last_success_at timestamptz,
  CHECK (last_success_at IS NULL OR last_success_at <= checked_at),
  CHECK (state <> 'ok' OR last_success_at IS NOT NULL)
);

ALTER TABLE public.security_health ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.security_health FROM PUBLIC, anon, authenticated;
GRANT SELECT ON public.security_health TO service_role;

INSERT INTO public.security_health (source, state, checked_at, last_success_at) VALUES
  ('database_backup', 'warn', '1970-01-01T00:00:00Z', NULL),
  ('storage_backup', 'warn', '1970-01-01T00:00:00Z', NULL),
  ('restore_drill', 'warn', '1970-01-01T00:00:00Z', NULL),
  ('security_monitor', 'warn', '1970-01-01T00:00:00Z', NULL)
ON CONFLICT (source) DO NOTHING;

-- 5. record_security_health(): safe upsert for operator integrations.
CREATE OR REPLACE FUNCTION public.record_security_health(
  p_source text,
  p_state text,
  p_success boolean,
  p_checked_at timestamptz DEFAULT now()
)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
BEGIN
  IF p_source NOT IN ('database_backup', 'storage_backup', 'restore_drill', 'security_monitor') THEN
    RAISE EXCEPTION 'Invalid source: %', p_source;
  END IF;
  IF p_state NOT IN ('ok', 'warn') THEN
    RAISE EXCEPTION 'Invalid state: %', p_state;
  END IF;
  INSERT INTO public.security_health (source, state, checked_at, last_success_at)
  VALUES (
    p_source,
    p_state,
    p_checked_at,
    CASE WHEN p_success THEN p_checked_at ELSE NULL END
  )
  ON CONFLICT (source) DO UPDATE SET
    state = EXCLUDED.state,
    checked_at = EXCLUDED.checked_at,
    last_success_at = CASE
      WHEN EXCLUDED.checked_at > security_health.checked_at THEN
        CASE WHEN p_success THEN EXCLUDED.checked_at ELSE security_health.last_success_at END
      ELSE security_health.last_success_at
    END
  WHERE EXCLUDED.checked_at > security_health.checked_at;
END;
$$;

REVOKE ALL ON FUNCTION public.record_security_health(text, text, boolean, timestamptz) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.record_security_health(text, text, boolean, timestamptz) TO service_role;

-- 5a. Security alerts queue: persists threshold alerts until delivered.
CREATE TABLE IF NOT EXISTS public.security_alerts (
  id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  source text NOT NULL CHECK (source IN ('security_monitor', 'database_backup', 'storage_backup', 'restore_drill')),
  message text NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  delivered_at timestamptz,
  delivery_attempts integer NOT NULL DEFAULT 0,
  CHECK (delivered_at IS NULL OR delivery_attempts > 0)
);

ALTER TABLE public.security_alerts ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.security_alerts FROM PUBLIC, anon, authenticated;
GRANT SELECT ON public.security_alerts TO service_role;

-- 5b. log_mfa_challenge_failed(p_user_id): writable only by service_role
--      (trusted server integration). The edge function passes the verified
--      user id because service_role has auth.uid() = NULL.
CREATE OR REPLACE FUNCTION public.log_mfa_challenge_failed(p_user_id uuid)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
BEGIN
  INSERT INTO public.admin_events (type, actor, result, detail)
  VALUES ('mfa_challenge_failed', p_user_id, 'failed', 'Nieudana weryfikacja TOTP');
END;
$$;

REVOKE ALL ON FUNCTION public.log_mfa_challenge_failed(uuid) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.log_mfa_challenge_failed(uuid) TO service_role;

-- 5c. MFA Verification Hook: Supabase Auth calls this on every TOTP attempt.
--     When valid = false, records the failed attempt via
--     log_mfa_challenge_failed() with the user_id from the verified Auth
--     payload (not from client input). Always returns 'continue' so Supabase
--     Auth applies its default behavior. Requires Teams or Enterprise plan.
CREATE OR REPLACE FUNCTION public.hook_mfa_verification_attempt(event jsonb)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
BEGIN
  IF (event->>'valid')::boolean = false THEN
    PERFORM public.log_mfa_challenge_failed((event->>'user_id')::uuid);
  END IF;
  RETURN jsonb_build_object('decision', 'continue');
END;
$$;

GRANT USAGE ON SCHEMA public TO supabase_auth_admin;
REVOKE ALL ON FUNCTION public.hook_mfa_verification_attempt(jsonb) FROM PUBLIC, anon, authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.hook_mfa_verification_attempt(jsonb) TO supabase_auth_admin;

-- 6. Security monitor: evaluates admin_events access denials and MFA failures.
--    Thresholds: 10 access denials OR 5 failed MFA challenges in 15 minutes.
--    Persists alerts to security_alerts (not cleared by subsequent 'ok').
CREATE OR REPLACE FUNCTION public.check_security_monitor()
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_denied_count integer;
  v_mfa_fail_count integer;
  v_success boolean;
BEGIN
  SELECT COUNT(*) INTO v_denied_count
  FROM public.admin_events
  WHERE created_at > now() - interval '15 minutes'
    AND type IN ('access_denied', 'mfa_required', 'mfa_unavailable');

  -- Sliding 15-minute window: for each recent mfa_challenge_failed event,
  -- the correlated subquery counts same-type events within the 15 minutes
  -- ending at that event. MAX of these counts catches bursts that straddle
  -- two fixed cron windows.
  SELECT COALESCE(MAX((
    SELECT COUNT(*) FROM public.admin_events e2
    WHERE e2.type = 'mfa_challenge_failed'
      AND e2.created_at > e.created_at - interval '15 minutes'
      AND e2.created_at <= e.created_at
  )), 0) INTO v_mfa_fail_count
  FROM public.admin_events e
  WHERE e.type = 'mfa_challenge_failed'
    AND e.created_at > now() - interval '15 minutes';

  v_success := (v_denied_count < 10 AND v_mfa_fail_count < 5);

  PERFORM public.record_security_health(
    'security_monitor',
    CASE WHEN v_success THEN 'ok' ELSE 'warn' END,
    v_success
  );

  IF NOT v_success THEN
    INSERT INTO public.security_alerts (source, message)
    VALUES (
      'security_monitor',
      CASE
        WHEN v_denied_count >= 10 THEN 'Przekroczono próg odmów dostępu: ' || v_denied_count || ' w 15 min'
        ELSE 'Przekroczono próg nieudanych weryfikacji MFA: ' || v_mfa_fail_count || ' w 15 min'
      END
    );
  END IF;
END;
$$;

REVOKE ALL ON FUNCTION public.check_security_monitor() FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.check_security_monitor() TO service_role;

-- 7. pg_cron schedule: monitor threshold check (every 15 min).
--    database_backup and storage_backup are NOT scheduled here — they are
--    written only by external integration via record_security_health() after
--    real backup verification, so a cron job cannot overwrite a confirmed
--    result with a stale 'warn'.
CREATE EXTENSION IF NOT EXISTS pg_cron WITH SCHEMA extensions;

SELECT cron.unschedule('tnb-security-monitor-heartbeat') WHERE EXISTS (
  SELECT 1 FROM cron.job WHERE jobname = 'tnb-security-monitor-heartbeat'
);
SELECT cron.unschedule('tnb-security-monitor-check') WHERE EXISTS (
  SELECT 1 FROM cron.job WHERE jobname = 'tnb-security-monitor-check'
);
SELECT cron.unschedule('tnb-database-backup-check') WHERE EXISTS (
  SELECT 1 FROM cron.job WHERE jobname = 'tnb-database-backup-check'
);
SELECT cron.unschedule('tnb-storage-backup-check') WHERE EXISTS (
  SELECT 1 FROM cron.job WHERE jobname = 'tnb-storage-backup-check'
);

SELECT cron.schedule(
  'tnb-security-monitor-check',
  '*/15 * * * *',
  $$SELECT public.check_security_monitor()$$
);

-- 8. Backup freshness is evaluated in getSecurityStatus() (edge function),
--    which checks last_success_at age against a 26-hour threshold without
--    writing to security_health. No cron job overwrites real backup results.
SELECT cron.unschedule('tnb-backup-freshness-check') WHERE EXISTS (
  SELECT 1 FROM cron.job WHERE jobname = 'tnb-backup-freshness-check'
);

-- 9. Scheduled Storage backup: daily at 02:00 via pg_net calling the
--    tnb-platform edge function action 'scheduledStorageBackup'. The call
--    is authenticated by TNB_CRON_SECRET (no user session). The edge function
--    URL and cron secret are stored in Vault — set their values in Supabase
--    Dashboard → Configuration → Vault before the first run. runStorageBackup
--    (panel, superadmin) remains as a manual action only.
CREATE EXTENSION IF NOT EXISTS pg_net;
CREATE EXTENSION IF NOT EXISTS supabase_vault WITH SCHEMA vault;

SELECT vault.create_secret('', 'tnb_cron_secret',
  'Shared secret for scheduled storage backup — must match TNB_CRON_SECRET in edge function env'
) WHERE NOT EXISTS (SELECT 1 FROM vault.secrets WHERE name = 'tnb_cron_secret');

SELECT vault.create_secret('', 'tnb_platform_url',
  'Full URL of the tnb-platform edge function, e.g. https://PROJECT_REF.supabase.co/functions/v1/tnb-platform'
) WHERE NOT EXISTS (SELECT 1 FROM vault.secrets WHERE name = 'tnb_platform_url');

SELECT cron.unschedule('tnb-storage-backup') WHERE EXISTS (
  SELECT 1 FROM cron.job WHERE jobname = 'tnb-storage-backup'
);

SELECT cron.schedule(
  'tnb-storage-backup',
  '0 2 * * *',
  $$SELECT net.http_post(
    url := (SELECT decrypted_secret FROM vault.decrypted_secrets WHERE name = 'tnb_platform_url'),
    headers := jsonb_build_object('Content-Type', 'application/json'),
    body := jsonb_build_object(
      'action', 'scheduledStorageBackup',
      'cronSecret', (SELECT decrypted_secret FROM vault.decrypted_secrets WHERE name = 'tnb_cron_secret')
    )
  )$$
);
