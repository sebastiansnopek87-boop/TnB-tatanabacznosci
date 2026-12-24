begin;
select plan(1);
do $$
declare
  member uuid := gen_random_uuid();
  administrator uuid := gen_random_uuid();
  article uuid := gen_random_uuid();
  cid uuid;
begin
  insert into auth.users(id,email,email_confirmed_at)
    values(administrator,administrator::text||'@example.invalid',now());
  insert into public.user_roles(user_id,role) values(administrator,'admin');
  insert into public.articles(id,title,slug,status,published_at)
    values(article,'Test',article::text,'published',now());
  insert into auth.users(id, email,raw_user_meta_data)
    values(member,member::text||'@example.invalid','{}');
  perform set_config('request.jwt.claim.sub',member::text,true);
  set local role authenticated;
  begin
    insert into public.article_comments(article_id,body) values(article,'Test email');
    raise exception 'Unconfirmed accepted';
  exception when raise_exception then if sqlerrm <> 'email_unconfirmed' then raise; end if; end;
  reset role;
  update auth.users set email_confirmed_at=now() where id=member;
  set local role authenticated;
  perform public.ensure_my_identity();
  insert into public.article_reactions(article_id,user_id,type) values(article,member,'agree') on conflict(article_id,user_id) do update set type=excluded.type;
  insert into public.article_saves(article_id,user_id) values(article,member) on conflict(user_id,article_id) do nothing;
  if not exists(select 1 from public.article_saves join public.article_reactions using(user_id,article_id) where user_id=member) then raise exception 'Interaction missing'; end if;
  begin
    perform public.set_article_comment_approval(member,true);
    raise exception 'Self approval';
  exception when insufficient_privilege then null; end;
  begin
    insert into public.article_comments(article_id,body) values(article,'Test profile');
    raise exception 'Missing profile accepted';
  exception when raise_exception then if sqlerrm <> 'comment_profile_required' then raise; end if; end;
  reset role;
  update auth.users set raw_user_meta_data='{"first_name":"Jan","last_name":"Testowy","nick":"Tester"}' where id=member;
  set local role authenticated;
  perform public.set_my_display_mode('full_name');
  if (select display_name from public.ensure_my_identity()) <> 'Jan Testowy' then raise exception 'Missing full name'; end if;
  perform public.set_my_display_mode('nick');
  begin
    insert into public.article_comments(article_id,body) values(article,'Test approval');
    raise exception 'Missing approval accepted';
  exception when raise_exception then if sqlerrm <> 'comment_approval_required' then raise; end if; end;
  perform set_config('request.jwt.claim.sub',administrator::text,true);
  perform public.set_article_comment_approval(member,true);
  perform set_config('request.jwt.claim.sub',member::text,true);
  insert into public.article_comments(article_id,body) values(article,'Test approved') returning id into cid;
  reset role;
  perform set_config('request.jwt.claim.sub','',true);
  set local role anon;
  perform count(article_id) from public.article_polls;
  perform count(*) from public.article_stats(article);
  if not exists(select 1 from public.article_comments where id=cid and status='visible') then raise exception 'Guest read failed'; end if;
  reset role;
  perform set_config('request.jwt.claim.sub',administrator::text,true);
  set local role authenticated;
  update public.article_comments set status='hidden' where id=cid;
  reset role;
  perform set_config('request.jwt.claim.sub','',true);
  set local role anon;
  if exists(select 1 from public.article_comments where id=cid) then raise exception 'Hidden visible'; end if;
  reset role;
  perform set_config('request.jwt.claim.sub',member::text,true);
  set local role authenticated;
  update public.article_comments set body='Test edit' where id=cid;
  if not exists(select 1 from public.article_comments where id=cid and body='Test edit' and author_name='Tester') then raise exception 'Edit failed'; end if;
  perform set_config('request.jwt.claim.sub',administrator::text,true);
  perform public.set_article_comment_approval(member,false);
  perform set_config('request.jwt.claim.sub',member::text,true);
  begin
    update public.article_comments set body='Test revoked' where id=cid;
    raise exception 'Revoked edit accepted';
  exception when raise_exception then if sqlerrm <> 'comment_approval_required' then raise; end if; end;
  delete from public.article_comments where id=cid;
  delete from public.article_reactions where user_id=member;
  delete from public.article_saves where user_id=member;
  reset role;
end $$;
select pass('Activation, interactions, approval, visibility and revocation');
select * from finish();
rollback;
