begin;
select plan(1);
do $test$
declare u uuid:=gen_random_uuid(); v uuid:=gen_random_uuid(); p uuid:=gen_random_uuid(); q uuid:=gen_random_uuid(); c uuid:=gen_random_uuid();
begin
 begin
 insert into auth.users(id,raw_user_meta_data,email_confirmed_at) select x,'{"nick":"QA","first_name":"Test","last_name":"Test"}'::jsonb,now() from unnest(array[u,v]) x;
 insert into public.article_comment_approvals(user_id) values(u),(v);
 perform set_config('request.jwt.claim.sub',u::text,true);
 select id into q from tnb_social.activities where category='challenge' limit 1;
 set local role authenticated;
 perform public.social_activity('join',jsonb_build_object('id',q));
 perform public.social_activity('progress',jsonb_build_object('id',q,'step',0));
 if not exists(select from jsonb_array_elements(public.social_activity('list')->'items') x where x->>'id'=q::text and x->>'progress'='1') then raise exception 'progress'; end if;
 begin perform public.social_activity('create','{"category":"event","title":"Test","description":"Test activity","starts":"2030-01-01"}');raise exception 'unauthorized'; exception when raise_exception then if sqlerrm<>'unavailable' then raise; end if;end;
 insert into public.community_posts(id,body) values(p,'QA');
 insert into public.community_comments(id,post_id,body) values(c,p,'Test');
 insert into public.community_marks(post_id,kind) values(p,'saved'),(p,'watch');
 if (select count(*) from public.community_marks where post_id=p)<>2 then raise exception 'missing marks'; end if;
 begin insert into public.community_marks(post_id,kind) values(p,'pin'); raise exception 'pin allowed'; exception when insufficient_privilege then null; end;
 perform set_config('request.jwt.claim.sub',v::text,true);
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
select pass('social_activities');
select * from finish();
rollback;
