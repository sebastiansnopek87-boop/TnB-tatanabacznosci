-- Private per-account bookmarks and resume points. No links, scripts or audio paths.
create table public.podcast_listener_state (
  user_id uuid not null references auth.users(id) on delete cascade,
  episode_id uuid not null references public.podcast_episodes(id) on delete cascade,
  favorite boolean not null default false,
  position_seconds integer not null default 0 check (position_seconds between 0 and 86400),
  primary key(user_id,episode_id)
);
alter table public.podcast_listener_state enable row level security;
revoke all on public.podcast_listener_state from public, anon, authenticated;
grant select,insert,update on public.podcast_listener_state to service_role;
