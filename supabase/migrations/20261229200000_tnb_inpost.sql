-- Integracja przewoźnika InPost ShipX dla wysyłki fizycznej.
-- Token API i ID organizacji przechowywane w Vault, analogicznie do bramek płatności.

alter table public.tnb_cart_settings add column if not exists inpost jsonb not null default '{}';

-- Zapis tokenu InPost API i ID organizacji w Vault.
CREATE OR REPLACE FUNCTION public.tnb_inpost_save(p_token text, p_organization text, p_rev integer)
RETURNS uuid
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE k uuid;
BEGIN
  IF length(trim(p_token)) < 10 OR length(trim(p_organization)) < 1 THEN
    RAISE EXCEPTION 'invalid_inpost_credentials';
  END IF;
  SELECT vault.create_secret(
    jsonb_build_object('token', p_token, 'organization', p_organization)::text,
    'tnb_inpost_' || gen_random_uuid()
  ) INTO k;
  UPDATE public.tnb_cart_settings
  SET inpost = jsonb_build_object('key', k, 'organization', p_organization),
      revision = revision + 1
  WHERE id AND revision = p_rev;
  IF NOT FOUND THEN RAISE EXCEPTION 'conflict'; END IF;
  RETURN k;
END;
$$;

-- Odczyt tokenu InPost API z Vault po ID klucza.
CREATE OR REPLACE FUNCTION public.tnb_inpost_get(p_k uuid)
RETURNS jsonb
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $$
  SELECT decrypted_secret::jsonb
  FROM vault.decrypted_secrets
  WHERE id = p_k AND starts_with(name, 'tnb_inpost_')
$$;

REVOKE ALL ON FUNCTION public.tnb_inpost_save(text, text, integer) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.tnb_inpost_get(uuid) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.tnb_inpost_save(text, text, integer) TO service_role;
GRANT EXECUTE ON FUNCTION public.tnb_inpost_get(uuid) TO service_role;

NOTIFY pgrst, 'reload schema';
