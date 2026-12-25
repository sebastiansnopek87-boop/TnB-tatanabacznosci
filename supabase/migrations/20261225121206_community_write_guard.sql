create table public.community_write_windows (
  user_id uuid references auth.users(id) on delete cascade,
  kind text not null,
  last_write timestamptz not null,
  started timestamptz not null,
  total integer not null,
  primary key(user_id,kind)
);
alter table public.community_write_windows enable row level security;
revoke all on public.community_write_windows from public, anon, authenticated;

create function public.community_write_guard() returns trigger
language plpgsql security definer set search_path = '' as $$
declare
  actor uuid := auth.uid();
  access_row record;
  stamp timestamptz := clock_timestamp();
  posting boolean := tg_table_name = 'community_posts';
begin
  if tg_op='UPDATE' and new.body is not distinct from old.body then
    if not posting or (to_jsonb(new)->'sector' = to_jsonb(old)->'sector'
      and to_jsonb(new)->'visibility' = to_jsonb(old)->'visibility')
      or coalesce(auth.role(),'')='service_role' or public.has_role(actor,'admin') then
      return new;
    end if;
  end if;
  if actor is null then raise exception 'comment_account_required'; end if;
  select * into access_row from public.article_comment_access(actor);
  if not found or not access_row.confirmed then raise exception 'email_unconfirmed'; end if;
  if not access_row.profile_complete then raise exception 'comment_profile_required'; end if;
  if not access_row.signed then raise exception 'display_name_missing'; end if;
  if not access_row.approved then raise exception 'comment_approval_required'; end if;
  if new.body !~ '[^[:space:]]' then raise exception 'community_empty'; end if;
  if not posting then if not exists(select from public.community_posts p
    where p.id=new.post_id and p.status='published') then raise exception 'community_closed'; end if; end if;
  if tg_op='INSERT' then
    insert into public.community_write_windows as w values(actor,tg_table_name,stamp,stamp,1)
    on conflict(user_id,kind) do update set last_write=stamp,
      started=case when stamp>=w.started+interval '1 hour' then stamp else w.started end,
      total=case when stamp>=w.started+interval '1 hour' then 1 else w.total+1 end
    where stamp>=w.last_write+interval '20 seconds'
      and (stamp>=w.started+interval '1 hour' or w.total<30);
    if not found then raise exception 'community_too_fast'; end if;
    if posting then
      if exists(select from public.community_posts p where p.author_id=actor
        and p.created_at>stamp-interval '1 hour' and btrim(p.body)=btrim(new.body))
        then raise exception 'community_duplicate'; end if;
    elsif exists(select from public.community_comments c where c.author_id=actor
        and c.post_id=new.post_id and c.created_at>stamp-interval '1 hour' and btrim(c.body)=btrim(new.body))
      then raise exception 'community_duplicate'; end if;
  end if;
  return new;
end $$;
revoke all on function public.community_write_guard() from public,anon,authenticated;
create trigger community_posts_access before insert or update on public.community_posts
for each row execute function public.community_write_guard();
create trigger community_comments_access before insert or update on public.community_comments
for each row execute function public.community_write_guard();
create index community_posts_author_time on public.community_posts(author_id,created_at desc);
create index community_comments_author_time on public.community_comments(author_id,created_at desc);
create index article_approvals_by_admin on public.article_comment_approvals(approved_by);
