alter table public.community_comments add column reply_to uuid,
 add constraint community_comment_pair unique(post_id,id),
 add constraint community_reply_parent foreign key(post_id,reply_to) references public.community_comments(post_id,id) on delete set null (reply_to),
 add constraint community_not_self check(reply_to is distinct from id);
create index community_reply_idx on public.community_comments(post_id,reply_to);
grant select(reply_to) on public.community_comments to anon;
create function public.community_reply_lock() returns trigger language plpgsql set search_path='' as $$
begin
 if new.id<>old.id or (new.reply_to is distinct from old.reply_to and new.reply_to is not null) then
   raise exception 'invalid_reply';
 end if;
 return new;
end $$;
revoke all on function public.community_reply_lock() from public,anon,authenticated;
create trigger community_reply_lock before update on public.community_comments for each row execute function public.community_reply_lock();

create table public.community_marks (
 user_id uuid not null default auth.uid() references auth.users on delete cascade,
 post_id uuid not null references public.community_posts on delete cascade,
 kind text not null check(kind in ('saved','watch','pin')),
 created_at timestamptz not null default now(),
 primary key(user_id,post_id,kind)
);
create unique index community_one_pin on public.community_marks(post_id) where kind='pin';
create index community_mark_post on public.community_marks(post_id);
alter table public.community_marks enable row level security;
revoke all on public.community_marks from public,anon,authenticated;
grant select(post_id,kind,created_at),insert(post_id,kind),delete on public.community_marks to authenticated;
create policy read_marks on public.community_marks for select to authenticated using
 ((kind='pin' or user_id=(select auth.uid())) and exists(select from public.community_posts p where p.id=post_id and p.status='published'));
create policy add_marks on public.community_marks for insert to authenticated with check
 (user_id=(select auth.uid()) and (kind<>'pin' or (select public.has_role(auth.uid(),'admin'))) and exists(select from public.community_posts p where p.id=post_id and p.status='published'));
create policy remove_marks on public.community_marks for delete to authenticated using
 (case when kind='pin' then (select public.has_role(auth.uid(),'admin')) else user_id=(select auth.uid()) end);
