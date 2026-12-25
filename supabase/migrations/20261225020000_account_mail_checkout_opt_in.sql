-- Durable, server-only transactional mail jobs, no historical backfill.
alter table public.library_orders add column checkout_create_account boolean not null default false;

create table public.account_mail_outbox (
  id uuid primary key default gen_random_uuid(),
  event_key text not null check (event_key in ('account_welcome','account_admin_new','account_comments_approved','account_checkout_invite')),
  subject_id uuid not null,
  event_ref text not null default '',
  status text not null default 'pending' check (status in ('pending','processing','sent','simulated','skipped','needs_review')),
  created_at timestamptz not null default now(),
  locked_at timestamptz,
  completed_at timestamptz,
  last_error text,
  unique (event_key, subject_id, event_ref)
);
alter table public.account_mail_outbox enable row level security;
revoke all on public.account_mail_outbox from public, anon, authenticated;
grant select, update on public.account_mail_outbox to service_role;
create index account_mail_pending_idx on public.account_mail_outbox(created_at) where status = 'pending';

create function public.enqueue_account_activation_mail() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if new.email_confirmed_at is not null and new.email is not null then
    if tg_op = 'INSERT' or old.email_confirmed_at is null then
      insert into public.account_mail_outbox(event_key,subject_id) values
        ('account_welcome',new.id),('account_admin_new',new.id)
      on conflict do nothing;
    end if;
  end if;
  return new;
end $$;
revoke all on function public.enqueue_account_activation_mail() from public, anon, authenticated;
create trigger tnb_account_activation_mail after insert or update of email_confirmed_at on auth.users
for each row execute function public.enqueue_account_activation_mail();

create function public.enqueue_comment_approval_mail() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  insert into public.account_mail_outbox(event_key,subject_id,event_ref)
  values ('account_comments_approved',new.user_id,new.approved_at::text) on conflict do nothing;
  return new;
end $$;
revoke all on function public.enqueue_comment_approval_mail() from public, anon, authenticated;
create trigger tnb_comment_approval_mail after insert on public.article_comment_approvals
for each row execute function public.enqueue_comment_approval_mail();

-- Queue initial order mail instead of waiting for SMTP before provider redirect.
alter table public.library_delivery_outbox drop constraint library_delivery_outbox_event_key_check;
alter table public.library_delivery_outbox add constraint library_delivery_outbox_event_key_check
check (event_key in ('order_created','order_admin_new','order_paid','order_access_delivered','order_guest_access'));

create function public.enqueue_checkout_ready_mail() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if new.checkout_state = 'ready' and old.checkout_state is distinct from 'ready' then
    insert into public.library_delivery_outbox(order_id,event_key)
    values (new.id,'order_created'),(new.id,'order_admin_new') on conflict do nothing;
    if new.checkout_create_account and new.user_id is null and not new.is_test and new.environment <> 'sandbox' then
      insert into public.account_mail_outbox(event_key,subject_id)
      values ('account_checkout_invite',new.id) on conflict do nothing;
    end if;
  end if;
  return new;
end $$;
revoke all on function public.enqueue_checkout_ready_mail() from public, anon, authenticated;
create trigger tnb_checkout_ready_mail after update of checkout_state on public.library_orders
for each row execute function public.enqueue_checkout_ready_mail();

create function public.claim_account_mail_outbox(p_limit integer default 3)
returns table(id uuid,event_key text,subject_id uuid,event_ref text)
language plpgsql security definer set search_path = '' as $$
begin
  -- An interrupted call could have sent a mail; require manual review, never blindly resend.
  update public.account_mail_outbox j set status='needs_review', last_error='worker_lease_expired', completed_at=now()
    where j.status='processing' and j.locked_at < now() - interval '5 minutes';
  return query with picked as (
    select j.id from public.account_mail_outbox j where j.status='pending'
    order by j.created_at,j.id for update skip locked limit least(greatest(coalesce(p_limit,3),1),10)
  )
  update public.account_mail_outbox j set status='processing',locked_at=now()
  from picked p where j.id=p.id returning j.id,j.event_key,j.subject_id,j.event_ref;
end $$;
revoke all on function public.claim_account_mail_outbox(integer) from public, anon, authenticated;
grant execute on function public.claim_account_mail_outbox(integer) to service_role;

-- Guest purchase ownership follows a confirmed e-mail, never an unverified claim or someone else's account.
create or replace function public.library_can_read(_item uuid)
returns boolean language sql stable security definer set search_path = '' as $$
  select exists (
    select 1 from public.library_items i where i.id = _item and (
      public.has_role(auth.uid(),'admin') or (i.status = 'published' and (
        i.access = 'public'
        or (i.access = 'members' and auth.uid() is not null)
        or (i.access = 'premium' and auth.uid() is not null and exists (
          select 1 from public.library_orders o where o.item_id = i.id
            and not o.is_test and o.environment <> 'sandbox'
            and (
              o.user_id = auth.uid()
              or (o.user_id is null and exists (
                select 1 from auth.users u where u.id = auth.uid()
                  and u.email_confirmed_at is not null and u.deleted_at is null
                  and lower(u.email) = lower(o.buyer_email)
              ))
            )
            and o.paid_at is not null and o.access_revoked_at is null
            and o.status in ('paid','refund_pending','refunded')
        ))
      ))
    )
  );
$$;

-- Support both current and legacy PostgREST JWT claims; service-role-only grants are retained.
CREATE OR REPLACE FUNCTION public.tnb_smtp_get_config()
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare result jsonb;
begin
  if coalesce(auth.role(), '') <> 'service_role' then
    raise exception 'forbidden';
  end if;
  select jsonb_build_object(
    'host', max(decrypted_secret) filter (where name = 'tnb_smtp_host'),
    'port', max(decrypted_secret) filter (where name = 'tnb_smtp_port'),
    'secure', max(decrypted_secret) filter (where name = 'tnb_smtp_secure'),
    'username', max(decrypted_secret) filter (where name = 'tnb_smtp_username'),
    'password', max(decrypted_secret) filter (where name = 'tnb_smtp_password'),
    'from', max(decrypted_secret) filter (where name = 'tnb_smtp_from')
  ) into result
  from vault.decrypted_secrets
  where name in ('tnb_smtp_host','tnb_smtp_port','tnb_smtp_secure','tnb_smtp_username','tnb_smtp_password','tnb_smtp_from');
  return coalesce(result, '{}'::jsonb);
end;
$function$
;

CREATE OR REPLACE FUNCTION public.tnb_smtp_set_config(p_config jsonb)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  item record;
  existing_id uuid;
begin
  if coalesce(auth.role(), '') <> 'service_role' then
    raise exception 'forbidden';
  end if;
  if jsonb_typeof(p_config) <> 'object'
     or nullif(trim(p_config->>'host'), '') is null
     or nullif(trim(p_config->>'username'), '') is null
     or nullif(p_config->>'password', '') is null
     or nullif(trim(p_config->>'from'), '') is null
     or coalesce((p_config->>'port')::integer, 0) not between 1 and 65535
     or jsonb_typeof(p_config->'secure') <> 'boolean' then
    raise exception 'invalid_smtp_config';
  end if;
  if (p_config->>'port')::integer in (25, 587) then
    raise exception 'smtp_port_blocked_on_edge';
  end if;
  for item in
    select * from (values
      ('tnb_smtp_host', trim(p_config->>'host')),
      ('tnb_smtp_port', (p_config->>'port')),
      ('tnb_smtp_secure', (p_config->>'secure')),
      ('tnb_smtp_username', trim(p_config->>'username')),
      ('tnb_smtp_password', p_config->>'password'),
      ('tnb_smtp_from', lower(trim(p_config->>'from')))
    ) as v(secret_name, secret_value)
  loop
    select s.id into existing_id from vault.secrets s where s.name = item.secret_name limit 1;
    if existing_id is null then
      perform vault.create_secret(item.secret_value, item.secret_name, 'TNB SMTP configuration', null);
    else
      perform vault.update_secret(existing_id, item.secret_value, item.secret_name, 'TNB SMTP configuration', null);
    end if;
    existing_id := null;
  end loop;
end;
$function$
;
