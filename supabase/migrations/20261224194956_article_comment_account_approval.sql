-- Account activation stays with Auth. This decision applies only to article comments.
create table public.article_comment_approvals (
  user_id uuid primary key references auth.users(id) on delete cascade,
  approved_by uuid references auth.users(id) on delete set null,
  approved_at timestamptz not null default now()
);
alter table public.article_comment_approvals enable row level security;
revoke all on public.article_comment_approvals from public, anon, authenticated;

create function public.article_comment_access(target_id uuid default auth.uid())
returns table(confirmed boolean, profile_complete boolean, signed boolean, approved boolean)
language plpgsql stable security definer set search_path = '' as $$
begin
  if auth.uid() is null or (target_id is distinct from auth.uid() and
     not coalesce(public.has_role(auth.uid(),'admin'),false)) then
    raise exception 'forbidden' using errcode='42501';
  end if;
  return query
    select u.email_confirmed_at is not null and (u.banned_until is null or u.banned_until <= now()),
      coalesce(jsonb_typeof(m->'first_name')='string' and jsonb_typeof(m->'last_name')='string'
        and length(m->>'first_name') <= 60 and length(m->>'last_name') <= 80
        and m->>'first_name' ~ '[^[:space:]]' and m->>'last_name' ~ '[^[:space:]]',false),
      coalesce(public.tnb_display_name(u.id) ~ '[^[:space:]]',false),
      exists(select 1 from public.article_comment_approvals a where a.user_id=u.id)
    from auth.users u cross join lateral (select u.raw_user_meta_data as m) meta
    where u.id=target_id and u.deleted_at is null;
end $$;

create function public.set_article_comment_approval(target_id uuid, allow_comments boolean)
returns void language plpgsql security definer set search_path = '' as $$
begin
  if auth.uid() is null or not coalesce(public.has_role(auth.uid(),'admin'),false) then
    raise exception 'forbidden' using errcode='42501';
  end if;
  if allow_comments then
    if not exists(select 1 from public.article_comment_access(target_id) where confirmed) then
      raise exception 'email_unconfirmed';
    end if;
    insert into public.article_comment_approvals(user_id,approved_by)
      values(target_id,auth.uid()) on conflict(user_id) do nothing;
  else
    delete from public.article_comment_approvals where user_id=target_id;
  end if;
  if found then
    insert into public.admin_events(type,actor,object_kind,object_id,result)
    values(case when allow_comments then 'article_comments_approved' else 'article_comments_revoked' end,
      auth.uid(),'user',target_id::text,'ok');
  end if;
end $$;

-- Runs before article_comments_guard. Preserve moderation, deletion and signature updates.
create function public.article_comment_access_guard()
returns trigger language plpgsql security definer set search_path = '' as $$
declare access_row record;
begin
  if tg_op='UPDATE' then
    if new.body is not distinct from old.body and not
      (old.author_id is null and old.status in ('pending_email','confirmed','expired') and new.status='visible')
      then return new; end if;
    if old.author_id is null then raise exception 'comment_account_required'; end if;
  end if;
  if auth.uid() is null then raise exception 'comment_account_required'; end if;
  select * into access_row from public.article_comment_access();
  if not found or not access_row.confirmed then raise exception 'email_unconfirmed'; end if;
  if not access_row.profile_complete then raise exception 'comment_profile_required'; end if;
  if not access_row.signed then raise exception 'display_name_missing'; end if;
  if not access_row.approved then raise exception 'comment_approval_required'; end if;
  if not public.article_is_public(new.article_id) then raise exception 'article_unavailable'; end if;
  return new;
end $$;
revoke all on function public.article_comment_access_guard() from public,anon,authenticated;
revoke all on function public.article_comment_access(uuid), public.set_article_comment_approval(uuid,boolean) from public,anon;
grant execute on function public.article_comment_access(uuid), public.set_article_comment_approval(uuid,boolean) to authenticated;
create trigger article_comments_access before insert or update on public.article_comments
for each row execute function public.article_comment_access_guard();
