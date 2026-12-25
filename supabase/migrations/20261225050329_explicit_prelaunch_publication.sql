-- Ordinary maintenance toggles (including QA) must not send a launch campaign.
-- Only this explicit, role-checked publication action arms the existing worker.
drop trigger if exists tnb_prelaunch_on_open on public.platform_settings;
create function public.tnb_publish_prelaunch(p_confirm boolean)
returns boolean language plpgsql security definer set search_path='' as $$
begin
 if auth.uid() is null or not public.has_role(auth.uid(),'admin'::public.app_role) then
   raise exception 'Brak uprawnień administratora.' using errcode='42501';
 end if;
 if p_confirm is distinct from true then
   raise exception 'Wymagane potwierdzenie publikacji.' using errcode='22023';
 end if;
 update public.platform_settings set maintenance_enabled=false,notice_enabled=false,updated_at=now(),updated_by=auth.uid() where id=1;
 update public.prelaunch_release set opened_at=coalesce(opened_at,now()) where id=1;
 return true;
end $$;
revoke all on function public.tnb_publish_prelaunch(boolean) from public,anon,authenticated;
grant execute on function public.tnb_publish_prelaunch(boolean) to authenticated;
grant select (id,opened_at) on public.prelaunch_release to authenticated;
create policy "Admins can inspect the release state" on public.prelaunch_release for select to authenticated using (public.has_role(auth.uid(),'admin'::public.app_role));
