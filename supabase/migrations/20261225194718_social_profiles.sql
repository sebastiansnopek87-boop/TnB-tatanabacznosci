create schema if not exists tnb_social;
revoke all on schema tnb_social from public,anon,authenticated;
create table tnb_social.profiles(uid uuid primary key references auth.users on delete cascade,bio text not null check(length(bio)<=300),listed boolean not null,groups text[] not null default '{}');
create table tnb_social.links(owner uuid references auth.users on delete cascade,peer uuid references auth.users on delete cascade,blocked boolean not null,primary key(owner,peer),check(owner<>peer));
create index social_peer on tnb_social.links(peer);
alter table tnb_social.profiles enable row level security;
alter table tnb_social.links enable row level security;
create function tnb_social.blocked(a uuid,b uuid) returns boolean language sql stable security definer set search_path='' as $$
 select exists(select from tnb_social.links where blocked and ((owner=a and peer=b) or (owner=b and peer=a)))
$$;
revoke all on function tnb_social.blocked(uuid,uuid) from public;
grant usage on schema tnb_social to authenticated,service_role;
grant execute on function tnb_social.blocked(uuid,uuid) to authenticated,service_role;
create policy filter_people on public.community_posts as restrictive for select to authenticated using(not tnb_social.blocked((select auth.uid()),author_id));
create policy filter_people on public.community_comments as restrictive for select to authenticated using(not tnb_social.blocked((select auth.uid()),author_id));
create function tnb_social.reply_allowed(target uuid) returns boolean language sql stable security definer set search_path='' as $$
 select exists(select from public.community_comments where id=target and not tnb_social.blocked(auth.uid(),author_id))
$$;
revoke all on function tnb_social.reply_allowed(uuid) from public;
grant execute on function tnb_social.reply_allowed(uuid) to authenticated;
create policy reply_allowed on public.community_comments as restrictive for insert to authenticated with check(reply_to is null or tnb_social.reply_allowed(reply_to));
create function public.social_profile(op text, args jsonb default '{}') returns jsonb language plpgsql security definer set search_path='' as $$
declare u uuid:=auth.uid(); v uuid:=(args->>'peer')::uuid; g text:=args->>'group'; result jsonb;
begin
 if u is null then raise exception 'login'; end if;
 if op='save' then
 insert into tnb_social.profiles(uid,bio,listed) values(u,btrim(args->>'bio'),(args->>'listed')::boolean)
 on conflict(uid) do update set bio=excluded.bio,listed=excluded.listed;
 if not (args->>'listed')::boolean then delete from tnb_social.links where peer=u and not blocked; end if;
 elsif op='group' then
 if g is null or g not in ('ogolne','ojcostwo','malzenstwo','mundur','meskie_rozmowy','rozwoj','sport_zdrowie','wiara') then raise exception 'bad group'; end if;
 insert into tnb_social.profiles(uid,bio,listed) values(u,'',false) on conflict do nothing;
 update tnb_social.profiles set groups=case when (args->>'on')::boolean then array_append(array_remove(groups,g),g) else array_remove(groups,g) end where uid=u;
 elsif op in ('block','follow','remove') then
 if v is null or v=u then raise exception 'bad user'; end if;
 perform pg_advisory_xact_lock(hashtextextended(least(u,v)::text||greatest(u,v)::text,0));
 if op='remove' then delete from tnb_social.links where owner=u and peer=v;
 else
 if op='follow' and (tnb_social.blocked(u,v) or not exists(select from tnb_social.profiles where uid=v and listed for share)) then raise exception 'private'; end if;
 if op='block' then delete from tnb_social.links where owner=v and peer=u and not blocked; end if;
 insert into tnb_social.links values(u,v,op='block') on conflict(owner,peer) do update set blocked=excluded.blocked;
 end if;
 elsif op='person' then
 select jsonb_build_object('bio',bio,'following',exists(select from tnb_social.links where owner=u and peer=v and not blocked)) into result from tnb_social.profiles where uid=v and listed and not tnb_social.blocked(u,v);
 return coalesce(result,'{}'::jsonb);
 elsif op='mine' then
 return jsonb_build_object('profile',(select jsonb_build_object('bio',bio,'listed',listed,'groups',groups) from tnb_social.profiles where uid=u),
 'links',coalesce((select jsonb_agg(jsonb_build_object('peer',peer,'blocked',blocked,'name',case when blocked then null else public.tnb_display_name(peer) end)) from tnb_social.links where owner=u),'[]'),
 'staff',public.has_role(u,'admin') or public.has_role(u,'moderator'));
 else raise exception 'bad action'; end if;
 return '{}'::jsonb;
end $$;
revoke all on function public.social_profile(text,jsonb) from public,anon;
grant execute on function public.social_profile(text,jsonb) to authenticated;
CREATE OR REPLACE FUNCTION public.community_feed(_sort text, _only_mine boolean, _offset integer, _limit integer)
 RETURNS TABLE(id uuid, author_id uuid, author_name text, body text, status text, visibility text, sector text, created_at timestamp with time zone, updated_at timestamp with time zone, comments bigint, reactions bigint, reacted boolean)
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
  WITH base AS (
    SELECT p.*,
      (SELECT count(*) FROM community_comments c WHERE c.post_id = p.id and not tnb_social.blocked(auth.uid(),c.author_id)) AS cc,
      (SELECT count(*) FROM community_reactions r WHERE r.post_id = p.id) AS rc,
      EXISTS (SELECT 1 FROM community_reactions r WHERE r.post_id = p.id AND r.user_id = auth.uid()) AS me
    FROM community_posts p
    WHERE not tnb_social.blocked(auth.uid(),p.author_id) AND CASE
      WHEN auth.uid() IS NULL THEN p.status = 'published' AND p.visibility = 'public'
      WHEN _only_mine THEN p.author_id = auth.uid()
      ELSE p.status = 'published' END
  )
  SELECT b.id, CASE WHEN auth.uid() IS NULL THEN NULL ELSE b.author_id END, b.author_name, b.body, b.status, b.visibility, b.sector,
    b.created_at, b.updated_at, b.cc, b.rc, b.me
  FROM base b
  ORDER BY
    CASE WHEN _sort = 'active' THEN b.cc + b.rc END DESC NULLS LAST,
    CASE WHEN _sort = 'oldest' THEN b.created_at END ASC,
    b.created_at DESC, b.id
  OFFSET greatest(_offset, 0) LIMIT least(greatest(_limit, 1), 50)
$function$
;
CREATE OR REPLACE FUNCTION public.community_feed_filtered(_sort text, _only_mine boolean, _offset integer, _limit integer, _sector text, _author text)
 RETURNS TABLE(id uuid, author_id uuid, author_name text, body text, status text, visibility text, sector text, created_at timestamp with time zone, updated_at timestamp with time zone, comments bigint, reactions bigint, reacted boolean)
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
  WITH base AS (
    SELECT p.*,
      (SELECT count(*) FROM community_comments c WHERE c.post_id = p.id and not tnb_social.blocked(auth.uid(),c.author_id)) AS cc,
      (SELECT count(*) FROM community_reactions r WHERE r.post_id = p.id) AS rc,
      EXISTS (SELECT 1 FROM community_reactions r WHERE r.post_id = p.id AND r.user_id = auth.uid()) AS me
    FROM community_posts p
    WHERE not tnb_social.blocked(auth.uid(),p.author_id) AND CASE
      WHEN auth.uid() IS NULL THEN p.status = 'published' AND p.visibility = 'public'
      WHEN _only_mine THEN p.author_id = auth.uid()
      ELSE p.status = 'published' END
      AND (_sector IS NULL OR p.sector = _sector)
      AND (case when _author='::followed' then exists(select from tnb_social.links l where l.owner=auth.uid() and l.peer=p.author_id and not l.blocked) else _author IS NULL OR p.author_name = _author end)
  )
  SELECT b.id, CASE WHEN auth.uid() IS NULL THEN NULL ELSE b.author_id END, b.author_name, b.body, b.status, b.visibility, b.sector,
    b.created_at, b.updated_at, b.cc, b.rc, b.me
  FROM base b
  ORDER BY
    CASE WHEN _sort = 'active' THEN b.cc + b.rc END DESC NULLS LAST,
    CASE WHEN _sort = 'oldest' THEN b.created_at END ASC,
    b.created_at DESC, b.id
  OFFSET greatest(_offset, 0) LIMIT least(greatest(_limit, 1), 50)
$function$
;
CREATE OR REPLACE FUNCTION public.community_search(_q text)
 RETURNS TABLE(kind text, id uuid, label text, snippet text, sector text)
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
  WITH q AS (SELECT '%' || replace(replace(replace(left(btrim(_q), 80), '\', '\\'), '%', '\%'), '_', '\_') || '%' AS pat),
  vis AS (
    SELECT p.* FROM community_posts p
    WHERE not tnb_social.blocked(auth.uid(),p.author_id) AND p.status = 'published' AND (auth.uid() IS NOT NULL OR p.visibility = 'public')
  )
  (SELECT 'post', v.id, v.author_name, left(v.body, 160), v.sector FROM vis v, q
    WHERE char_length(btrim(_q)) >= 2 AND v.body ILIKE q.pat ORDER BY v.created_at DESC LIMIT 8)
  UNION ALL
  (SELECT 'user', NULL::uuid, v.author_name, count(*)::text, NULL FROM vis v, q
    WHERE char_length(btrim(_q)) >= 2 AND v.author_name ILIKE q.pat GROUP BY v.author_name ORDER BY count(*) DESC LIMIT 5)
$function$
;
CREATE OR REPLACE FUNCTION public.community_notify()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
begin
 with targets as (
 select author_id as id from public.community_posts where id=new.post_id
 union select author_id from public.community_comments where id=new.reply_to
 union select user_id from public.community_marks where post_id=new.post_id and kind='watch'
 ), eligible as (
 select t.id,coalesce(pref.in_app,true) as in_app,coalesce(pref.email,false) as email
 from targets t join auth.users u on u.id=t.id left join public.community_preferences pref on pref.user_id=t.id
 where not tnb_social.blocked(t.id,new.author_id) and not exists(select from public.community_posts pp where pp.id=new.post_id and tnb_social.blocked(t.id,pp.author_id)) and t.id<>new.author_id and u.email_confirmed_at is not null and u.deleted_at is null and (u.banned_until is null or u.banned_until<=now())
 ), notices as (
 insert into public.community_inbox(user_id,comment_id) select id,new.id from eligible where in_app on conflict do nothing
 )
 insert into public.account_mail_outbox(event_key,subject_id,event_ref)
 select 'community_reply',id,new.id::text from eligible where email on conflict do nothing;
 return new;
end $function$
;
CREATE OR REPLACE FUNCTION public.community_mail_target(recipient uuid, comment_ref uuid)
 RETURNS uuid
 LANGUAGE sql
 STABLE
 SET search_path TO ''
AS $function$
 select p.id from public.community_comments c join public.community_posts p on p.id=c.post_id
 join public.community_preferences pref on pref.user_id=recipient and pref.email
 where not tnb_social.blocked(recipient,c.author_id) and not tnb_social.blocked(recipient,p.author_id) and c.id=comment_ref and p.status='published' and c.author_id<>recipient and
 (p.author_id=recipient or exists(select from public.community_comments original where original.id=c.reply_to and original.author_id=recipient)
 or exists(select from public.community_marks m where m.user_id=recipient and m.kind='watch' and m.post_id=p.id))
$function$
;
CREATE OR REPLACE FUNCTION public.community_post_visible(_post uuid)
 RETURNS boolean
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
  SELECT EXISTS (SELECT 1 FROM public.community_posts p WHERE not tnb_social.blocked(auth.uid(),p.author_id) AND p.id = _post
    AND (p.status = 'published' OR p.author_id = auth.uid() OR public.has_role(auth.uid(), 'admin')))
$function$
;
CREATE OR REPLACE FUNCTION public.community_poll_result(target uuid)
 RETURNS TABLE(question text, yes_count bigint, no_count bigint, mine boolean)
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
 select p.poll_question,count(*) filter(where v.answer),count(*) filter(where not v.answer),
 bool_or(v.answer) filter(where v.user_id=auth.uid())
 from public.community_posts p left join public.community_votes v on v.post_id=p.id
 where not tnb_social.blocked(auth.uid(),p.author_id) and auth.uid() is not null and p.id=target and p.status='published' and p.poll_question is not null group by p.id
$function$
;
