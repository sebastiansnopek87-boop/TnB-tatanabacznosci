create table public.community_preferences(
 user_id uuid primary key default auth.uid() references auth.users on delete cascade,
 in_app boolean not null default true,
 email boolean not null default false
);
create table public.community_inbox(
 user_id uuid references auth.users on delete cascade,
 comment_id uuid references public.community_comments on delete cascade,
 created_at timestamptz not null default now(), seen boolean not null default false,
 primary key(user_id,comment_id)
);
create index community_inbox_comment on public.community_inbox(comment_id);
create index community_inbox_recent on public.community_inbox(user_id,seen,created_at desc);
alter table public.community_preferences enable row level security;
alter table public.community_inbox enable row level security;
revoke all on public.community_preferences,public.community_inbox from public,anon,authenticated;
grant select,insert,update(in_app,email) on public.community_preferences to authenticated;
grant select,update(seen) on public.community_inbox to authenticated;
create policy manage_settings on public.community_preferences to authenticated using(user_id=(select auth.uid())) with check(user_id=(select auth.uid()));
create policy own_inbox on public.community_inbox for select to authenticated using(user_id=(select auth.uid()) and exists(select from public.community_comments c join public.community_posts p on p.id=c.post_id where c.id=comment_id and p.status='published'));
create policy mark_seen on public.community_inbox for update to authenticated using(user_id=(select auth.uid())) with check(user_id=(select auth.uid()) and seen);
alter table public.account_mail_outbox drop constraint account_mail_outbox_event_key_check,
 add constraint account_mail_outbox_event_key_check check(event_key in ('account_welcome','account_admin_new','account_comments_approved','account_checkout_invite','community_reply'));
create function public.community_notify() returns trigger language plpgsql security definer set search_path='' as $$
begin
 with targets as (
 select author_id as id from public.community_posts where id=new.post_id
 union select author_id from public.community_comments where id=new.reply_to
 union select user_id from public.community_marks where post_id=new.post_id and kind='watch'
 ), eligible as (
 select t.id,coalesce(pref.in_app,true) as in_app,coalesce(pref.email,false) as email
 from targets t join auth.users u on u.id=t.id left join public.community_preferences pref on pref.user_id=t.id
 where t.id<>new.author_id and u.email_confirmed_at is not null and u.deleted_at is null and (u.banned_until is null or u.banned_until<=now())
 ), notices as (
 insert into public.community_inbox(user_id,comment_id) select id,new.id from eligible where in_app on conflict do nothing
 )
 insert into public.account_mail_outbox(event_key,subject_id,event_ref)
 select 'community_reply',id,new.id::text from eligible where email on conflict do nothing;
 return new;
end $$;
revoke all on function public.community_notify() from public,anon,authenticated;
create trigger community_notify after insert on public.community_comments for each row execute function public.community_notify();
create function public.community_alerts() returns table(comment_id uuid,post_id uuid,author_name text,seen boolean,total bigint)
language sql stable security invoker set search_path='' as $$
 select i.comment_id,c.post_id,c.author_name,i.seen,count(*) filter(where not i.seen) over()
 from public.community_inbox i join public.community_comments c on c.id=i.comment_id
 where i.user_id=(select auth.uid()) order by i.seen,i.created_at desc,i.comment_id limit 20
$$;
revoke all on function public.community_alerts() from public,anon;
grant execute on function public.community_alerts() to authenticated;
create function public.community_mail_target(recipient uuid, comment_ref uuid) returns uuid
language sql stable security invoker set search_path='' as $$
 select p.id from public.community_comments c join public.community_posts p on p.id=c.post_id
 join public.community_preferences pref on pref.user_id=recipient and pref.email
 where c.id=comment_ref and p.status='published' and c.author_id<>recipient and
 (p.author_id=recipient or exists(select from public.community_comments original where original.id=c.reply_to and original.author_id=recipient)
 or exists(select from public.community_marks m where m.user_id=recipient and m.kind='watch' and m.post_id=p.id))
$$;
revoke all on function public.community_mail_target(uuid,uuid) from public,anon,authenticated;
grant execute on function public.community_mail_target(uuid,uuid) to service_role;
grant select on public.community_preferences,public.community_marks to service_role;
