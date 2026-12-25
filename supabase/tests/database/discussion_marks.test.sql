begin;
select plan(1);
do $test$
declare u uuid:=gen_random_uuid(); v uuid:=gen_random_uuid(); p uuid:=gen_random_uuid(); q uuid:=gen_random_uuid(); c uuid:=gen_random_uuid();
begin
 begin
 insert into auth.users(id,raw_user_meta_data,email_confirmed_at) select x,'{"nick":"QA","first_name":"Test","last_name":"Test"}'::jsonb,now() from unnest(array[u,v]) x;
 insert into public.article_comment_approvals(user_id) values(u),(v);
 perform set_config('request.jwt.claim.sub',u::text,true);
 set local role authenticated;
 insert into public.community_posts(id,body,poll_question) values(p,'QA','QA?');
 insert into public.community_votes(post_id,answer) values(p,true);
 begin insert into public.community_votes(post_id,answer) values(p,false); raise exception 'double vote'; exception when unique_violation then null; end;
 if not exists(select from public.community_poll_result(p) where yes_count=1 and mine) then raise exception 'poll failed'; end if;
 insert into public.community_comments(id,post_id,body) values(c,p,'Test');
 insert into public.community_marks(post_id,kind) values(p,'saved'),(p,'watch');
 if (select count(*) from public.community_marks where post_id=p)<>2 then raise exception 'missing marks'; end if;
 begin insert into public.community_marks(post_id,kind) values(p,'pin'); raise exception 'pin allowed'; exception when insufficient_privilege then null; end;
 perform set_config('request.jwt.claim.sub',v::text,true);
 if exists(select from public.community_poll_result(p) where mine is not null) then raise exception 'other vote'; end if;
 if exists(select from public.community_marks where post_id=p) then raise exception 'privacy'; end if;
 insert into public.community_posts(id,body) values(q,'Other');
 begin insert into public.community_comments(post_id,body,reply_to) values(q,'wrong',c); raise exception 'cross thread'; exception when foreign_key_violation then null; end;
 insert into public.community_comments(post_id,body,reply_to) values(p,'ok',c);
 perform set_config('request.jwt.claim.sub',u::text,true);
 delete from public.community_comments where id=c;
 if not exists(select from public.community_comments where post_id=p and reply_to is null and body='ok') then raise exception 'lost reply'; end if;
 delete from public.community_marks where post_id=p and kind='saved';
 if not found then raise exception 'delete failed'; end if;
 reset role;
 raise exception 'rollback_fixture' using errcode='ZX001';
 exception when sqlstate 'ZX001' then null;
 end;
end $test$;
select pass('private marks, pins and reply integrity');
select * from finish();
rollback;
