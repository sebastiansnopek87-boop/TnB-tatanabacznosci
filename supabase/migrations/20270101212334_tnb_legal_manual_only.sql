drop trigger if exists tnb_link_legal_drafts_v2 on public.platform_settings;
drop function if exists public.tnb_link_legal_drafts_v2();
drop function if exists public.tnb_legal_fields_v2(public.platform_settings);
-- Empty entries are allowed. Never publish editor prompts or unresolved template expressions.
create or replace function public.tnb_check_legal_fields_v2()
returns trigger language plpgsql security invoker set search_path = '' as $$
begin
 if new.system_key in ('regulamin','polityka-prywatnosci') and new.status='published' and new.sections @> '[{"id":"tnbv2p1"}]'::jsonb
 and (new.sections::text like '%[Uzupełnij:%' or new.sections::text like '%{{%') then
   raise exception 'Usuń techniczne znaczniki z dokumentu. Pola mogą pozostać puste.';
 end if;
 return new;
end $$;