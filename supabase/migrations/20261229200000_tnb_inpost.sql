-- Nadawanie paczek InPost (ShipX).
-- tnb_cart_settings.inpost: {key, organization, size, weight}; sam token leży w Vault pod "key".
-- tnb_cart_orders.shipment: null → reserved → created → numbered (supabase/functions/tnb-library-delivery/inpost.ts).
alter table public.tnb_cart_settings add column if not exists inpost jsonb not null default '{}';
alter table public.tnb_cart_orders add column if not exists shipment jsonb;

-- Pusty token zostawia zapisany wcześniej i zmienia tylko pozostałe ustawienia.
create or replace function public.tnb_inpost_save(p_token text, p_organization text, p_size text, p_weight numeric, p_rev integer)
returns void language plpgsql security definer set search_path = '' as $$
declare k uuid;
begin
  if length(trim(coalesce(p_organization, ''))) < 1 or p_size is null or p_size not in ('A', 'B', 'C') or p_weight is null or p_weight <= 0 or p_weight > 25 then
    raise exception 'invalid_inpost_settings';
  end if;
  select (inpost->>'key')::uuid into k from public.tnb_cart_settings where id and revision = p_rev for update;
  if not found then raise exception 'conflict'; end if;
  if length(trim(coalesce(p_token, ''))) > 0 then
    select vault.create_secret(jsonb_build_object('token', trim(p_token))::text, 'tnb_inpost_' || gen_random_uuid()) into k;
  end if;
  if k is null then raise exception 'token_missing'; end if;
  update public.tnb_cart_settings
    set inpost = jsonb_build_object('key', k, 'organization', trim(p_organization), 'size', p_size, 'weight', p_weight), revision = revision + 1
    where id;
end $$;

create or replace function public.tnb_inpost_get(p_k uuid)
returns jsonb language sql stable security definer set search_path = '' as $$
  select decrypted_secret::jsonb from vault.decrypted_secrets where id = p_k and starts_with(name, 'tnb_inpost_')
$$;

revoke all on function public.tnb_inpost_save(text, text, text, numeric, integer), public.tnb_inpost_get(uuid) from public, anon, authenticated;
grant execute on function public.tnb_inpost_save(text, text, text, numeric, integer), public.tnb_inpost_get(uuid) to service_role;

notify pgrst, 'reload schema';
