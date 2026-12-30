# Drift migracji — stan na 2026-12-30

## Podsumowanie

Lokalne pliki migracji i historia bazy są rozbieżne. Drift ma dwie strony:

1. **25 plików migracji bez wpisu w historii** — pliki istnieją w repozytorium, ale `supabase_migrations` nie zarejestrowało ich wykonania. Brak wpisu nie oznacza, że SQL nie został uruchomiony: ręczne uruchomienie w edytorze SQL nie zapisuje historii.
2. **20 wpisów w historii bez lokalnego pliku** — wersje zarejestrowane w bazie jako wykonane, ale brak odpowiadającego pliku w repozytorium.

## Pliki bez wpisu w historii (25)

| Plik migracji | Uwagi |
|---|---|
| 20261201043000_harden_security_definer_temp_search_path.sql | |
| 20261216173000_library_browser_column_privileges.sql | |
| 20261216190000_library_form_body_access.sql | |
| 20261226093000_podcast_listener_state.sql | |
| 20261227065000_event_delivery.sql | |
| 20261227123000_tnb_center.sql | |
| 20261227130000_meeting_hub.sql | |
| 20261227171000_tnb_member_codes.sql | |
| 20261227190000_entry_intro.sql | |
| 20261228094000_tnb_isolated_shop_trials.sql | |
| 20261228124000_library_file_flag_for_catalogue.sql | |
| 20261228141000_free_collection_notices.sql | |
| 20261228180000_tnb_cart.sql | tabele koszyka: tnb_cart_orders, tnb_cart_settings, tnb_cart_ledger |
| 20261228193000_tnb_transfer_sales.sql | |
| 20261228220500_tnb_commerce.sql | |
| 20261228222500_tnb_payu_cancel.sql | |
| 20261228234500_tnb_save_library_product.sql | |
| 20261229003500_library_trash.sql | |
| 20261229004500_admin_content_trash.sql | |
| 20261229090000_tnb_unified_catalog.sql | |
| 20261229103000_tnb_consumer_invoices.sql | tnb_consumer_invoices |
| 20261229124000_tnb_order_accounting.sql | |
| 20261229143500_tnb_opinions.sql | tnb_opinions |
| 20261229200000_tnb_inpost.sql | InPost: kolumny, funkcje nadawania paczek |
| 20261230140000_tnb_promo_codes.sql | kody rabatowe i reklamacje |

## Wpisy historii bez pliku (20)

| Wersja w bazie | Nazwa |
|---|---|
| 20261228114853 | library_file_flag_for_catalogue |
| 20261228151146 | free_collection_notices |
| 20261228165249 | tnb_cart |
| 20261228173445 | tnb_transfer_sales |
| 20261228220238 | tnb_commerce |
| 20261228220539 | tnb_payu_cancel |
| 20261228223110 | tnb_save_library_product |
| 20261228232841 | library_trash |
| 20261228233141 | admin_content_trash |
| 20261229071557 | tnb_unified_catalog |
| 20261229100918 | tnb_consumer_invoices |
| 20261229112004 | tnb_order_accounting |
| 20261229130543 | tnb_opinions |
| 20261230042020 | kolumny_i_funkcje_do_nadawania_paczek_inpost |
| 20261230074420 | rpc_tnb_promo_use_atomowa_rezerwacja_u_ycia_kodu_rabatowego_w_ |
| 20261230074600 | trigger_tnb_promo_consume_atomowe_zu_ycie_kodu_rabatowego_w_ |
| 20261230074812 | rpc_tnb_promo_use_atomowa_rezerwacja_u_ycia_kodu_rabatowego_w_ |
| 20261230074816 | trigger_tnb_promo_consume_atomowe_zu_ycie_kodu_rabatowego_w_ |
| 20261230080021 | naprawa_triggera_tnb_promo_consume_nie_zu_ywa_kodu_dla_zam_w |
| 20261230095411 | kody_rabatowe_i_reklamacje_zam_wie_ |

## Korelacja

Wiele plików bez wpisu odpowiada wpisom historii bez pliku — różnią się tylko sygnaturą czasową:

| Plik repozytorium | Wersja w bazie | Nazwa |
|---|---|---|
| 20261228124000_library_file_flag_for_catalogue.sql | 20261228114853 | library_file_flag_for_catalogue |
| 20261228141000_free_collection_notices.sql | 20261228151146 | free_collection_notices |
| 20261228180000_tnb_cart.sql | 20261228165249 | tnb_cart |
| 20261228193000_tnb_transfer_sales.sql | 20261228173445 | tnb_transfer_sales |
| 20261228220500_tnb_commerce.sql | 20261228220238 | tnb_commerce |
| 20261228222500_tnb_payu_cancel.sql | 20261228220539 | tnb_payu_cancel |
| 20261228234500_tnb_save_library_product.sql | 20261228223110 | tnb_save_library_product |
| 20261229003500_library_trash.sql | 20261228232841 | library_trash |
| 20261229004500_admin_content_trash.sql | 20261228233141 | admin_content_trash |
| 20261229090000_tnb_unified_catalog.sql | 20261229071557 | tnb_unified_catalog |
| 20261229103000_tnb_consumer_invoices.sql | 20261229100918 | tnb_consumer_invoices |
| 20261229124000_tnb_order_accounting.sql | 20261229112004 | tnb_order_accounting |
| 20261229143500_tnb_opinions.sql | 20261229130543 | tnb_opinions |
| 20261229200000_tnb_inpost.sql | 20261230042020 | kolumny_i_funkcje_do_nadawania_paczek_inpost |
| 20261230140000_tnb_promo_codes.sql | 20261230095411 | kody_rabatowe_i_reklamacje_zam_wie_ |

Pięć wpisów historii bez pliku (rpc/trigger tnb_promo_use i tnb_promo_consume, wersje 20261230074420–20261230080021) to iteracyjne poprawki triggera zużycia kodu rabatowego, uruchomione ręcznie w edytorze SQL.

## Rekomendacja

1. **Nie oznaczać zbiorczo 25 plików jako wykonanych.** Brak wpisu nie rozstrzyga, czy SQL został uruchomiony w całości, częściowo, czy wcale.
2. **Dla każdej migracji bez wpisu** sprawdzić, czy jej skutek (tabela, kolumna, funkcja, trigger, polityka RLS) istnieje w bazie przez `db_list_tables` i odczyt schematu.
3. **Odzyskać pliki** dla 5 wpisów historii bez lokalnego pliku (iteracje promo triggera) — albo odtworzyć je z edytora SQL, albo uznać, że ich skutek pokrywa się z ostateczną wersją triggera.
4. **Na środowisku testowym** zweryfikować pełne odtworzenie bazy od zera z lokalnych plików migracji.
5. **Historię uzgadniać narzędziem migracji** (`supabase migration repair`) tylko dla wersji, których skutki potwierdzono w bazie.

## Zagrożenia

- Rozbieżność repozytorium i bazy utrudnia odtworzenie bazy na nowym środowisku.
- Ręczne migracje bez wpisu w historii mogą zawierać operacje, których nie ma w plikach repozytorium.
- Iteracyjne poprawki triggera promo (5 wersji) pokazują, że trigger był modyfikowany wielokrotnie; ostateczny stan wymaga weryfikacji w bazie.
