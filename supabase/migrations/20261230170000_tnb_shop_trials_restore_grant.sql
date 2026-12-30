-- Naprawa: przywraca grant select,update dla service_role na tnb_shop_trials,
-- cofnięty przez 20261228220500_tnb_commerce.sql:84 (revoke all from service_role).
-- Funkcja Edge tnb-shop-trials czyta tabelę przez service_role,
-- a save_tnb_shop_trial jest SECURITY INVOKER — wymaga uprawnień wywołującego.
grant select,update on public.tnb_shop_trials to service_role;
