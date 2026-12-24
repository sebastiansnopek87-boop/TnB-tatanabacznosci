-- Keep authenticated owner and moderator visibility. Anonymous readers cannot call has_role.
alter policy "read visible comments of public articles" on public.article_comments to authenticated;
create policy "anonymous read public article comments" on public.article_comments
  for select to anon using (status = 'visible' and public.article_is_public(article_id));
alter policy "read polls of public articles" on public.article_polls to authenticated;
create policy "anonymous read public article polls" on public.article_polls
  for select to anon using (public.article_is_public(article_id));
