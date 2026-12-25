-- SMTP has replaced the legacy provider. Keep metadata aligned with the actual sender.
-- Do not change delivery mode, SMTP credentials or sender addresses.
alter table public.email_settings alter column provider set default 'smtp';
update public.email_settings set provider = 'smtp', updated_at = now() where provider = 'lovable';
