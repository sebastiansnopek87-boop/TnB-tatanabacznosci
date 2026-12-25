alter table public.community_posts add column poll_question text check(poll_question is null or length(btrim(poll_question)) between 3 and 180);
create function public.lock_community_question() returns trigger language plpgsql set search_path='' as $$
begin
 if new.poll_question is distinct from old.poll_question then raise exception 'immutable_poll'; end if;
 return new;
end $$;
revoke all on function public.lock_community_question() from public,anon,authenticated;
create trigger community_question before update on public.community_posts for each row execute function public.lock_community_question();
create table public.community_votes(
 post_id uuid references public.community_posts on delete cascade,
 user_id uuid default auth.uid() references auth.users on delete cascade,
 answer boolean not null, primary key(post_id,user_id)
);
create index community_votes_user on public.community_votes(user_id);
alter table public.community_votes enable row level security;
revoke all on public.community_votes from public,anon,authenticated;
grant insert(post_id,answer) on public.community_votes to authenticated;
create policy vote on public.community_votes for insert to authenticated with check(
 user_id=(select auth.uid()) and exists(select from public.community_posts p where p.id=post_id and p.status='published' and p.poll_question is not null)
 and exists(select from public.article_comment_access() where confirmed and approved and profile_complete and signed));
create function public.community_poll_result(target uuid) returns table(question text,yes_count bigint,no_count bigint,mine boolean)
language sql stable security definer set search_path='' as $$
 select p.poll_question,count(*) filter(where v.answer),count(*) filter(where not v.answer),
 bool_or(v.answer) filter(where v.user_id=auth.uid())
 from public.community_posts p left join public.community_votes v on v.post_id=p.id
 where auth.uid() is not null and p.id=target and p.status='published' and p.poll_question is not null group by p.id
$$;
revoke all on function public.community_poll_result(uuid) from public,anon;
grant execute on function public.community_poll_result(uuid) to authenticated;
