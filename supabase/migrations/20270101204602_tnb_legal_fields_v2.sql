-- Only prepared TnB v2 drafts. Published snapshots and approval proofs are never rewritten.
create or replace function public.tnb_legal_fields_v2(s public.platform_settings)
returns jsonb language sql stable security invoker set search_path = '' as $$
 select jsonb_build_object(
 'tnbfieldfirma',case when nullif(trim(s.company_legal_name),'') is null then '[Uzupełnij: nazwa firmy]' else
 concat_ws(', ',trim(s.company_legal_name),nullif(trim(s.company_legal_form),''),
 'NIP '|| nullif(trim(s.company_nip),''),'REGON '||nullif(trim(s.company_regon),''),'KRS '||nullif(trim(s.company_krs),'')) end,
 'tnbfieldadres',case when nullif(trim(s.company_address_street),'') is null or nullif(trim(s.company_address_postal),'') is null or nullif(trim(s.company_address_city),'') is null then '[Uzupełnij: adres]' else
 concat_ws(', ',trim(s.company_address_street),trim(s.company_address_postal)||' '||trim(s.company_address_city),nullif(trim(s.company_address_country),'')) end,
 'tnbfieldkontakt',case when nullif(trim(s.contact_email),'') is null or nullif(trim(s.contact_phone),'') is null then '[Uzupełnij: e-mail i telefon]' else trim(s.contact_email)||', tel. '||trim(s.contact_phone) end)
$$;
revoke all on function public.tnb_legal_fields_v2(public.platform_settings) from public, anon, authenticated;
grant execute on function public.tnb_legal_fields_v2(public.platform_settings) to service_role;
create or replace function public.tnb_link_legal_drafts_v2()
returns trigger language plpgsql security definer set search_path = '' as $$
declare
 before_fields jsonb := public.tnb_legal_fields_v2(old);
 after_fields jsonb := public.tnb_legal_fields_v2(new);
 p record; src jsonb; updated jsonb;
begin
 if new.id<>1 or after_fields=before_fields then return new; end if;
 for p in select * from public.site_pages where system_key in ('regulamin','polityka-prywatnosci')
   and coalesce(draft->'sections',sections) @> '[{"id":"tnbv2p1"}]'::jsonb order by id for update loop
   src:=coalesce(p.draft,jsonb_build_object('slug',p.slug,'title',p.title,'intro',coalesce(p.intro,''),'sections',p.sections,'seo_title',coalesce(p.seo_title,''),'seo_description',coalesce(p.seo_description,'')));
   select jsonb_agg(case when before_fields ? (e->>'id')
    and (e->>'body')=(before_fields->>(e->>'id')) and (before_fields->>(e->>'id')) is distinct from (after_fields->>(e->>'id'))
    then jsonb_set(e-'textFormats','{body}',after_fields->(e->>'id')) else e end order by i)
    into updated from jsonb_array_elements(src->'sections') with ordinality as x(e,i);
   if updated is distinct from src->'sections' then
    insert into public.site_page_versions(page_id,kind,snapshot) values (p.id,'draft',src);
    update public.site_pages set draft=jsonb_set(src,'{sections}',updated),draft_updated_at=now() where id=p.id;
   end if;
 end loop;
 return new;
end $$;
revoke all on function public.tnb_link_legal_drafts_v2() from public, anon, authenticated;
drop trigger if exists tnb_link_legal_drafts_v2 on public.platform_settings;
create trigger tnb_link_legal_drafts_v2 after update of company_legal_name, company_legal_form, company_nip, company_regon, company_krs, company_address_street, company_address_postal, company_address_city, company_address_country, contact_phone, contact_email on public.platform_settings for each row execute function public.tnb_link_legal_drafts_v2();
create or replace function public.tnb_check_legal_fields_v2()
returns trigger language plpgsql security invoker set search_path = '' as $$
declare k text;
begin
 if new.system_key in ('regulamin','polityka-prywatnosci') and new.status='published' and new.sections @> '[{"id":"tnbv2p1"}]'::jsonb then
  foreach k in array (array['date','firma','adres','kontakt','reg'] || case when new.system_key='regulamin' then array['returns'] else array['iod','logs','booking','signup','desc','guest','copies'] end) loop
   if not exists(select from jsonb_array_elements(new.sections) e where e->>'id'='tnbfield'||k and coalesce(e->>'hidden','false')='false' and nullif(btrim(e->>'body'),'') is not null) then
    raise exception 'Brak wymaganego pola dokumentu: %',k;
   end if;
  end loop;
  if new.sections::text like '%[Uzupełnij:%' or new.sections::text like '%{{%' then raise exception 'Uzupełnij pola dokumentu przed publikacją.'; end if;
 end if;
 return new;
end $$;
revoke all on function public.tnb_check_legal_fields_v2() from public, anon, authenticated;
drop trigger if exists tnb_check_legal_fields_v2 on public.site_pages;
create trigger tnb_check_legal_fields_v2 before update of sections,status on public.site_pages for each row execute function public.tnb_check_legal_fields_v2();