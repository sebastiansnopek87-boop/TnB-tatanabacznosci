# Roadmap

- [x] Przedpremiera — usunięcie błysku strony głównej (2026-12-18): PR #149 scalony do `main` (merge commit `0cd9d214db1b60110728b82e8f02ea02fb8db55a`). `MaintenanceGate` działa fail-closed: ekran oczekiwania podczas odczytu, ekran błędu przy braku ustawień, a treść publiczna dopiero po odczycie flagi; trasy admin/auth/prawne/API pozostają wyłączone z bramki. Test regresji włączony do `vitest.unit.config.ts`. CI dla późniejszego HEAD `2c95fa41ae9e437d03d01aaa2d9d029389cf0efa` zakończone sukcesem (run #50468767494). Nadal niepotwierdzone na hostingu produkcyjnym — wymaga działającego buildu i publikacji `dist`. Pełna strona przedpremierowa w pierwszym HTML wymaga osobnego mechanizmu hostingu/edge.


- [x] Diagnostyka globalnej blokady logowania (2026-12-16): znaleziono błąd `adminOnly = ... || settingsError` w `src/routes/auth.tsx`. Awaria pobrania publicznych ustawień wymuszała kontrolę roli admin na każdym logowaniu i wylogowywała zwykłe konta. Poprawka w `fix/auth-public-settings-fail-open-login`: tryb admin-only wynika wyłącznie z jawnego wejścia admin lub potwierdzonego `maintenance_enabled === true`; dodano testy regresji. Nie zmieniono Auth/Supabase/sekretów ani nie wykonano deployu. Weryfikacja CI po PR.

- [x] Ustawienia platformy — dodano test kontraktu React SPA ↔ `tnb-platform` dla wszystkich 6 akcji, sesji Bearer, błędów 403/pustej odpowiedzi, publicznych odczytów i allowlisty danych. Test włączony do CI; bez zmian w backendzie i bazie.

- [x] Panel administratora: pięć grup menu i czytelne karty; 25 linków klikniętych, 5 grup zwijanych/rozwijanych, 10 statystyk identycznych przed/po, aktywna pozycja i widoki 1280/1207/768/390/320 px PASS; 19 testów Centrum kontroli + 40 stron PASS, build OK i brak błędów JS. Gość przekierowany do logowania; innych ról nie testowano na osobnych sesjach. Bez zmian bazy/uprawnień/CMS/strony publicznej i publikacji.
- [x] Głos TNB: poprzedni/następny i rekomendacje bez duplikatów z istniejącego katalogu/kategorii/kolejności; 8 testów nawigacji + 40 stron + 19 Centrum kontroli PASS, build OK; rzeczywiste kliknięcia trzech opublikowanych odcinków, odtwarzanie/pauza/przewijanie/reset i 1280/390/320 px PASS. Tylko 3 odcinki publiczne — brak możliwości rzeczywistego sprawdzenia 4 rekomendacji i chronionego odcinka, te przypadki sprawdzone w testach danych, nie pełnym E2E. Bez zapisów danych/migracji/publikacji.
- [x] Przycisk społeczności w filmowym HERO: osobne cele gościa/zalogowanego, tryb stały/sesyjny i widoczność w CMS; 40 testów stron + 19 regresji PASS, build OK; trwały zapis obu adresów/etykiety po odświeżeniu i oba podglądy PASS, rzeczywiste kliknięcia gość→rejestracja oraz zalogowany→społeczność PASS, brak błędów JS. Próbne wartości przywrócone, domyślne ustawienia zapisane w szkicu; bez publikacji (home już opublikowane 19:52 przed tym zadaniem).
- [x] Jawne zatwierdzanie dokumentów prawnych: checkbox dla konkretnej treści, SHA-256 + wersja publish + zweryfikowany dziennik, warunkowy zapis updated_at; 28 testów CMS i 19 regresji PASS, build OK; podgląd potwierdza blokadę/reset checkboxa i 5 tras HTTP 200 bez błędów. Zatwierdzenie/publikacja tylko w pamięci testów — żadnych zapisów i publikacji rzeczywistych dokumentów, bez migracji.
- [x] Strony prawne: istniejący CMS i Visual Builder, stałe adresy, ostrzeżenia i serwerowa blokada publikacji bez treści/zatwierdzenia; 15 testów w pamięci PASS, 19 testów regresji PASS, odczytowy podgląd 5 tras i formularza PASS; bez migracji, zapisów dokumentów i publikacji. Zapis/odczyt prawdziwego dokumentu pozostaje nieprzetestowany — treści i zatwierdzenie to osobny etap.
- [x] Centrum kontroli 360°: parametr record (UUID) otwiera istniejące szczegóły zamówienia/konta; tytuły i slugi materiałów; e-mail related_id + trzeci offset historii. 19 testów PASS i zalogowane E2E tylko odczytowe PASS; bez zmian bazy i publikacji.
- [x] Centrum kontroli Etap 3: historia dokładnych obiektów oddzielona od aktora, jawne błędy/limity, powiązania user_id/e-mail, wspólny hasAccess, slugi i pełne nazwisko, istniejące linki; 8 testów PASS, E2E odczytowe PASS, zamówienie 1010 niezmienione, bez zmian bazy; raport Etap-3-Centrum-kontroli-TNB.md.
- [x] Moje TNB: ograniczony audyt 0057 i aktualnych zabezpieczeń; regresja tylko do odczytu 1280/390 px, 9 testów PASS i raport; wykryto nadmiarowe ACL (TRUNCATE), bez zmian bazy i danych
- [ ] Moje TNB: ograniczenie nadmiarowych uprawnień user_avatars — wymaga osobnej zgody właściciela; audyt nie wprowadza napraw
- [ ] Moje TNB: pełny zapis/odczyt profilu oraz avatary wpisu i komentarza — potrzebne uzgodnione konto testowe i izolowane środowisko; brak zgody na zmianę rzeczywistych danych
- [x] Moje TNB: analiza istniejących funkcji, avatarów i uprawnień; minimalny plan oraz SQL przygotowane — wdrożenie czeka na osobną zgodę na bazę
- [x] Moje TNB: powitanie, cztery szybkie akcje, uporządkowana przestrzeń oraz osobne ustawienia konta
- [x] Moje TNB: bezpieczne własne avatary, wspólny widok w nagłówku i społeczności, skróty zgodne z faktycznym dostępem
- [x] Moje TNB: avatar dodanie/podgląd/zapis/odświeżenie/zmiana/usunięcie, SVG i fałszywy WebP, obcy identyfikator, walidacja profilu/hasła, skróty, superadmin i desktop/390 px; 9 testów automatycznych PASS
- [ ] Moje TNB: pełne E2E zwykłego konta, moderatora i administratora — potrzebne wskazanie istniejących kont oraz zgoda na sesje
- [ ] Moje TNB: skuteczna zmiana hasła — wymaga istniejącego konta testowego i uzgodnienia; hasła właściciela nie zmieniano
- [x] Slogan marki: diagnoza, zaakceptowany minimalny plan i finalny SQL aktualizacji walidacji
- [x] Slogan marki: migracja 0055, pola panelu, wspólny odczyt; E2E zapisu/odświeżenia/edycji/ukrycia/pustego tekstu w nagłówku, menu, stopce, logowaniu i rejestracji 1280/390 px; logi potwierdzone, próbny tekst przywrócony
- [x] Logo logowania/rejestracji z useBrand → brand_settings.logo; E2E 1280/390 px: proporcje, niezmienione pola/przyciski/teksty, przełączanie ekranów, brak przepełnienia i błędów; bez zmian bazy
- [x] Menu premium: istniejące linki i logowanie, nieprzezroczysta nakładka, blokada tła, klawiatura i zamykanie
- [x] E2E menu 1280/1206/768/390/320 px: 7 tras, logowanie/rejestracja, zalogowane Moje TNB i wylogowanie, X/Escape, focus i blokada tła; Hero 320 px/tablet bez przepełnienia; 3 testy widoczności PASS, bez migracji
- [x] Nagłówek: nazwa widoczna, menu pod trzema kreskami, przezroczysty stały pasek i lupa; E2E 1440/1920/390 px, wyszukanie i otwarcie artykułu, zalogowane menu, bez przepełnienia i błędów
- [x] Edytor tekstu w istniejącym CMS: formatowanie, czcionki, wyrównanie, położenie, bez migracji
- [x] E2E: czcionka Arial, 24 px, pogrubienie, justowanie, szerokość 80%, położenie centralne; zapis szkicu, odczyt po przeładowaniu, wyczyszczenie próbnego formatowania; mobile 390 px bez przepełnienia

- [x] Finalny SQL jednej migracji brand_settings — zatwierdzony i wykonany (0054)
- [x] Ustawienia marki jak na nagraniu — zakończone, bez dalszej rozbudowy

- [x] Podmiana logo TNB: strona, logowanie, favicon i znak wodny nowych PDF
- [x] Przełączniki widoczności modułów w menu i na stronie — zapis, odczyt po odświeżeniu, ukrycie i przywrócenie Głosu TNB w E2E; mobile bez przepełnienia

- [x] Głos TNB: trwałe ręczne metadane YouTube + raport synchronizacji
- [x] Głos TNB: zunifikowana lista materiałów, najnowszy materiał, filtry tylko dla realnych źródeł
- [x] Głos TNB: migracja external_url + youtube_id opcjonalne (0052, zaakceptowana)
- [x] Głos TNB: panel admina — edycja, archiwizacja, wyróżnienie, kolejność, dodawanie ręczne, raport synchronizacji
- [x] Głos TNB: testy E2E + tabela wyników

## ETAP — Ustawienia marki (brand_settings) — ZAKOŃCZONY 2026-10-14
- [x] Migracja brand_settings (walidacja publicznych danych, CHECK, GRANT SELECT) — wykonana za zgodą
- [x] Panel: logo, favicon, obraz udostępowania, obraz w nagłówku + rozmiar, SEO strony głównej, publiczny adres witryny
- [x] Serwer: createBrandUpload / finalizeBrandUpload / saveBrandSettings (superadmin, logowanie, usuwanie zastąpionych plików)
- [x] Serwowanie prywatnych plików marki przez /api/public/brand/$file po sprawdzeniu referencji
- [x] Nagłówek/stopka używają logo marki; favicon/og:image/SEO strony głównej z ustawień
- [x] E2E: przesyłanie, zapis, serwowanie 200/404, favicon+og+tytuł, sprzątanie, mobile 390px, dziennik zdarzeń

## Centralne ustawienia danych firmy (2026-10-18) — ZROBIONE
- Migracja 0058: platform_settings +18 kolumn (firma, kontakt, faktury, stopka)
- /admin/ustawienia: sekcje firma/faktury/stopka; SiteFooter i /kontakt podpięte pod ustawienia
- Testy: platform.test.ts 5/5 PASS; E2E PASS

- [x] Strona główna w Visual Builderze: wspólny renderer, 7 edytowalnych sekcji, przełącznik Niezalogowany/Zalogowany, szkic bez publikacji.
- [ ] Nagłówek, menu i stopka w edytorze wizualnym (globalne) — osobny etap.
## ETAP 1 — Hardening platform_settings (2026-11-09)
- [x] getPlatformSettings: odczyt danych administracyjnych przez serwerowy klient po assertAdmin
- [x] Przygotować (nie stosować) migrację ograniczającą odczyt anon/authenticated do publicznych kolumn — db-proposals/platform_settings_least_privilege.sql
- [x] Testy: lokalna próba migracji z rolami, panel admina, zapis, strona publiczna
- [ ] Zastosowanie migracji w bazie projektu — czeka na akceptację właściciela

- [x] Filmowa sekcja „pięć etapów życia”: jeden blok na początku istniejącego szkicu home, pięć obrazów i edytowalne pola; 33 testy stron i 19 regresji PASS, build OK, zapis/odczyt i przywrócenie próbnego nagłówka PASS; 7 dotychczasowych sekcji oraz publiczna / niezmienione, bez publikacji. Przesyłanie nowych zdjęć w tym etapie nie było testowane.

## React SPA migration — continuation 2026-11-16
- [x] Usunięto legacy handlery TanStack Start: komentarze gościnne (#39), newsletter (#40), newsletter artykułów (#41), rekomendacje (#42), kontakt (#43), podcast (#44) oraz szablony (#47). Każdy etap miał test kontraktowy i CI PASS; PR #45 wydzielił wspólny schemat sekcji CMS. Stan i licznik z tego wpisu są historyczne; aktualny stan opisuje sekcja „Status migracji — 2026-12-11” poniżej.
- [x] Synchronize the 10 deployed Supabase Edge Functions missing from the repository into `supabase/functions`, including their deployed source files and Deno import maps.
- [x] Align `supabase/config.toml` JWT settings for those functions with the active Supabase deployment.
- [x] Verify Supabase/GitHub Edge Function parity: 29 active functions, 29 source directories and 29 explicit config sections. Compared every deployed function file (including shared modules and Deno import maps) byte-for-byte with GitHub; all match. Found and deployed the newer GitHub `tnb-contact` source as version 7; `verify_jwt=false` remains as configured.
- [x] Guest article comments now call `tnb-guest-comments` directly from the browser API adapter; form and confirmation route no longer use `useServerFn` for these actions.
- [x] Free library delivery/history now calls `tnb-library-delivery` directly; history UI no longer wraps those actions with `useServerFn`.
- [x] Consultations: `src/lib/api/consult.ts` invokes `tnb-consult` directly; public booking, token lookup, user booking history/cancellation and all admin actions use the Edge Function. No consultation UI call site uses `useServerFn`. Existing server implementation retained as rollback reference; build/E2E still pending.
- [x] Editorial AI assistant: all actions invoke `tnb-editor-ai` through the browser API adapter; no related UI call site uses `useServerFn`.
- [x] Meetings: all 16 actions now invoke `tnb-meetings` through the browser API adapter; public detail/registration, participant history and withdrawal, token confirmation, and admin CRUD/registration/image actions no longer use `useServerFn` in their UI call sites. Server implementation retained as rollback reference; build/E2E still pending.
- [x] Głos TNB / Instagram: story submissions, admin review, public Instagram feed, Instagram settings, OAuth start, sync and disconnect now call `tnb-voice` directly from the browser adapter. YouTube already uses `tnb-youtube`; the Meta GET OAuth callback remains a server route and is tracked with the remaining SSR/API handlers.
- [x] AI materials workflow: all 15 actions invoke `tnb-editor-materials` through the browser API adapter; preview, generation, image handling, editing, version restore and handoff UI no longer uses `useServerFn`. Edge authorization remains superadmin-only, matching the previous server implementation.
- [x] Article newsletter: read, prepare, edit, test-send, explicit superadmin send and unmark actions invoke `tnb-article-newsletter` directly; role checks and explicit send confirmation remain enforced by the Edge Function.
- [x] Library administration: list/edit/status, signed downloads, cover previews, secure file upload and PDF watermark processing use `tnb-library-admin`; uploads use signed Storage upload URLs followed by server-side validation/finalization.
- [x] Library AI recommender invokes the public `tnb-recommend` Edge Function directly.
- [x] Removed remaining `useServerFn` wrappers from the consultation history/cancellation UI and free-library request/redeem UI; route and custom-component inventory now has no remaining `useServerFn` call sites.
- [x] Moved the shared platform settings types out of the legacy TanStack server module; the browser API layer now has no type-only dependency on `platform.functions.ts`.
- [x] Payment callbacks: `tnb-orders` sends new provider notifications directly to `tnb-payments?provider=...`; P24/Tpay/PayU signature checks and provider confirmation remain in the Edge Function. The live database had no orders for these providers, so the three obsolete TanStack webhook routes were removed.
- [x] Public media: article, avatar, brand, page, library, meeting and podcast image URLs now always target their existing Supabase Edge Functions; the seven duplicate TanStack image-serving routes and their local fallbacks were removed. Publication/reference checks and private-avatar visibility checks remain in the Edge Functions.
- [x] Instagram OAuth callback: `tnb-voice` now accepts the Meta GET callback, validates the existing single-use 10-minute state, exchanges the code server-side and redirects to the admin panel. `public/.htaccess` forwards the existing callback path to the Edge Function, so the Meta redirect URI remains unchanged.
- [x] Cron: konsultacje i Instagram przeniesione do aktywnych zadań pg_cron → Supabase Edge Functions; sekret TNB_CRON_SECRET w Vault, walidacja w obu funkcjach; potwierdzono aktywne harmonogramy co 15 i 30 minut. Usunięto zbędne endpointy cron TanStack Start z aplikacji. Test wykonania zadań i dostarczenia wiadomości pozostaje osobnym sprawdzeniem operacyjnym.
- [x] Frontend SPA — statyczny CSR: `index.html` + `src/main.tsx` uruchamiają React przez `createRoot` i TanStack Router; Vite używa bezpośrednio pluginów React/Router/Tailwind/tsconfig-paths. Brak SSR shell i `Scripts`; metadane tras są obsługiwane przez `HeadContent` renderowany do `document.head`.
- [x] Produkcyjny runtime odłączony od TanStack Start: Vite buduje statyczne `dist`; usunięto `src/start.ts` i `src/server.ts`, nazwę pakietu zmieniono na `tnb-react-spa`. Handlery i middleware TanStack Start zostały usunięte z `src/` (PR #104), a `@tanstack/react-start` nie występuje już w `package.json`; czyszczenie `bun.lock` pozostaje otwarte.
- [x] CI po przełączeniu: `bun install --frozen-lockfile`, `vite build`, smoke test 14 tras głębokich i `.htaccess`, `tsc --noEmit`, 98 testów jednostkowych, skan `dist` pod kątem kodu/sekretów serwerowych i lint — PASS.
- [ ] Zweryfikować wdrożenie `dist` na CyberFolks: fallback, odświeżanie tras, logowanie, callback Instagrama i przepływy zakupowe. Następnie wykonać autoryzowane E2E gość/użytkownik/admin/superadmin.
- [ ] Reconcile the generated Supabase types and migration inventory with the live project. Current read-only check (2026-11-27): 69 migrations in Supabase vs 70 SQL files in repo; only `20261125190000_checkout_idempotency.sql` is pending in production. Apply it only through the documented backup → migration → Edge Function → CyberFolks release sequence in `docs/migration/supabase-migration-reconciliation.md`.
- [x] Consultation calendar regression tests: Warsaw winter/summer conversion, DST transition, round-trip, date arithmetic and exact 2-hour cancellation boundary; included in Vitest CI (PR #11, all checks PASS).
- [x] Added a CI isolation gate scanning the full `src/` tree: browser/runtime source cannot import legacy `*.functions.ts` / `*.server.ts` modules or the server-only Supabase admin client. The historical inventory counts are superseded by the verified 2026-12-11 status below.
- [x] Biblioteka — rekomendacje: test kontraktu `recommendLibrary` React SPA ↔ `tnb-recommend` sprawdza payload, limity wejścia (10–600 znaków), brak treści premium w katalogu, propagację błędów i pustą odpowiedź. Po CI PASS usunięto `recommend.functions.ts` i `ai/recommend.server.ts` w PR #42.
- [x] Extracted the platform settings validation schema and public-column allowlist into `src/lib/platform-schema.ts`; its regression tests no longer import the legacy `platform.functions.ts` module. This is the first test module decoupled from TanStack Start.
- [x] CI on commit `9b9c1c0c`: static build, deep-route fallback, TypeScript, SPA boundary, legacy-runtime isolation, 29 Edge Function source/config checks, 104 unit tests, dist secret scan and changed-file lint — PASS.
- [x] Extracted payment signature primitives (P24, Tpay, PayU) into `src/lib/payments/provider-signatures.ts`; payment signature regression tests no longer import `providers.server.ts`. Server adapter continues to use the same verified helpers.
- [x] CI on commit `6dd12da9`: build, route fallback, typecheck, SPA boundary, legacy import isolation, Edge Function coverage, all 104 unit tests, dist secret scan and lint — PASS.
- [x] Payment signature verification tests now import the exact helper module used by deployed `tnb-payments` (P24 registration/notification, Tpay MD5, PayU MD5/SHA-256 and constant-time comparison); the Edge Function provider adapter no longer maintains a separate copy of these algorithms. Legacy server helper remains only as rollback reference until the wider Start cleanup.
- [x] Extracted the paid-order entitlement rule into `src/lib/orders-access.ts`; its regression tests no longer load `orders.server.ts` or any TanStack Start code.
- [x] Removed the last dynamic legacy import from the platform schema tests. Runtime isolation gate now scans production source separately from test-only rollback fixtures; current production UI has no imports of the legacy server modules.
- [x] CI on commit `10079ee9`: build, SPA route smoke test, TypeScript, SPA boundary, legacy isolation, Edge Function coverage, unit tests, static secret scan and lint — PASS.

- [x] Added an explicit legacy-runtime test allowlist: only the two existing mocked integration suites may still load Start handlers; all other test/source files are scanned for static, multiline, dynamic and `require()` imports. Removed the platform test's dynamic import of `platform.functions.ts`.
- [x] Added consultation SPA adapter contract tests for all 11 actions. Tests verify each action is still represented by the legacy contract and `tnb-consult` Edge Function, every SPA operation invokes the intended Edge Function with its action/payload, and invocation errors are propagated. CI on commit `ce322fd8`: build, route fallback, TypeScript, SPA boundary, legacy isolation, Edge Function coverage, unit tests, static secret scan and lint — PASS.

- [x] Biblioteka: dodano test kontraktu React SPA ↔ Supabase dla 11 akcji administracyjnych i 4 akcji dostarczania materiałów; testy obejmują wywołania adapterów, obecność akcji w legacy i Edge, granice admin auth, kontrolę `library_can_read` przed signed URL, hashowanie tokenu i powiązanie z materiałem oraz zgodność parametrów watermark. Wynik CI dla aktualnego commitu jest jeszcze oczekiwany; pełne E2E i wizualna inspekcja PDF pozostają osobne.

- [x] Przygotowano wspólny transport SMTP dla powiadomień, newslettera, zamówień, konsultacji, kontaktu i bezpłatnych materiałów. Dodano double opt-in z wysyłką i stroną potwierdzenia. Tryb produkcyjny wymaga kompletnych sekretów oraz udanego testu połączenia. Instrukcja obejmuje Cyber_Folks i osobną konfigurację Supabase Auth. CI PASS: run `43918013467` dla `09877e4a3347ed9c75b08dc2fd6fd24573309021`. Sekrety nie są jeszcze ustawione, więc produkcyjna wysyłka pozostaje wyłączona.

- [ ] Zamówienia/płatności — audyt pierwszej inspekcji zapisany w `docs/migration/legacy-runtime-inventory.md` (2026-11-16). Przed usunięciem legacy: potwierdzić powiązanie `providerRef` z rekordem zamówienia dla P24/Tpay/PayU; zaprojektować retry/outbox dla skutków ubocznych webhooka; dodać idempotencję tworzenia zamówień; pokryć kontrakt SPA ↔ Edge ↔ legacy i przejścia statusów testami. Nie zmieniać live operatorów ani DB bez testów.

- [x] Płatności — potwierdzono kontrakty referencji P24 (`sessionId`), Tpay (`title` ↔ `tr_id`, `hiddenDescription` ↔ `tr_crc`) i PayU (`orderId` ↔ zapisany identyfikator PayU); Edge Function porównuje niezależnie zapisaną referencję operatora. Naprawiono P24: brak udanej weryfikacji `transaction/verify` nie otrzymuje ACK i może być ponowiony. Dodano testy referencji, bramki P24 i adapterów SPA. Testy CI dla najnowszego commitu są w toku.
- [ ] Płatności — dodać idempotency key przy tworzeniu zamówienia oraz trwały outbox/retry dla skutków ubocznych po zmianie statusu na `paid`; wymaga migracji schematu i planu bezpiecznej obsługi istniejących zamówień.


- [x] Zamówienia/płatności — audyt idempotencji i dostaw wykonany read-only 2026-11-16; potwierdzono brak idempotency key zamówienia, brak outbox/worker, nieatomowe `afterPaid` i blokadę automatycznego retry przez stały unikalny klucz wiadomości. Schemat live ma 40+ migracji w historii, repo zawiera obecnie tylko jeden plik migracji — przed nową migracją wymagane uzgodnienie pełnej historii. Raport: `docs/migration/orders-idempotency-outbox-audit.md`. Brak zmian w DB i danych.
- [ ] Zamówienia/płatności — uzgodnić kompletny łańcuch migracji repo ↔ Supabase, następnie wdrożyć idempotency key i atomowy outbox z workerem retry. Nie stosować zmian live przed uzgodnieniem schematu i testami współbieżności.

- [x] React SPA boundary — potwierdzono statyczny entrypoint Vite/React/TanStack Router oraz brak importów legacy w UI. Licznik z tego etapu jest historyczny; aktualny stan podaje sekcja „Status migracji — 2026-12-11”.
- [x] Supabase migration drift — odczytano 66 wersji migracji w aktywnym projekcie; repo zawiera 1 plik SQL, którego timestamp nie zgadza się z wpisem historii. Lista i plan uzgodnienia: `docs/migration/supabase-migration-reconciliation.md`. Nie wykonano zmian w DB.
- [ ] Supabase migration recovery — odzyskać oryginalne pliki migracji z wiarygodnego źródła lub zatwierdzić pełny baseline/snapshot; bez tego nie wdrażać nowych zmian schematu.
- [ ] React SPA completion — dokończyć czyszczenie lockfile, pełne E2E logowania, przegląd różnic Edge, dry-run migracji i weryfikację hostingu CyberFolks; statusy szczegółowe w sekcji „Status migracji — 2026-12-11”.

- [x] Powiadomienia — dodano test kontraktu dla 11 akcji `tnb-notifications`: payloady, token Bearer, brak sesji, propagacja 403 i pustej odpowiedzi oraz kontrola uprawnień admin/superadmin. Weryfikacja SMTP `live` pozostaje wymagana; produkcyjne sekrety SMTP nie są ustawione.
- [x] Biblioteka — adapter odrzuca pustą odpowiedź Edge Function; test dodano do istniejącego `library-api.test.ts`, bez duplikowania wcześniej pokrytych 11 akcji administracyjnych i 4 akcji dostarczania materiałów.

- [x] Kontakt i newsletter — dodano testy kontraktu adapterów `tnb-contact` i `tnb-newsletter`; obejmują payloady, walidację, błędy, ochronę antyspamową, allowlistę originów, zgodę i double opt-in. Testy Edge nie uruchamiają rzeczywistej wysyłki; produkcyjny SMTP pozostaje nieaktywny.

- [x] Newsletter artykułów — dodano test kontraktu 6 akcji `tnb-article-newsletter`, w tym role admin/superadmin, potwierdzenie liczby odbiorców przed wysyłką, claim statusu, tryb testowy i klucze idempotencji na odbiorcę. Wysłanie produkcyjne nie jest uruchamiane przez testy.

- [x] Multimedia — dodano test kontraktu 5 akcji `tnb-media-admin`: token Bearer, brak sesji, błędy 403, walidacja typu/rozmiaru uploadu, finalna weryfikacja metadanych pliku oraz fail-closed przy usuwaniu obiektów używanych przez inne moduły. Publiczne serwowanie okładek i avatarów pozostaje osobną Edge Function.

- [x] Materiały redakcyjne AI — dodano test kontraktu 15 akcji `tnb-editor-materials`; potwierdzono zgodność allowlisty, dispatch do współdzielonej logiki i wymóg superadministratora w Edge oraz w legacy. Test nie wywołuje zewnętrznego dostawcy AI ani nie publikuje artykułów.

- [x] Komentarze gościnne — dodano test kontraktu 3 akcji `tnb-guest-comments`; objęto zgodę, antyspam, limity IP/e-mail, hashowanie tokenów, 48-godzinny TTL, jednokrotne potwierdzenie i limity ponownej wysyłki.

- [x] Asystent redakcyjny AI — dodano test kontraktu 15 akcji `tnb-editor-ai`; sprawdza zgodność SPA/legacy/Edge, bramkę superadmin, schematy wejścia i filtrowanie danych osobowych. Nie uruchamiano zewnętrznego dostawcy AI ani rzeczywistych analiz.

- [x] Spotkania — dodano test kontraktu 16 akcji `tnb-meetings`; obejmuje publiczne odczyty, operacje zalogowanego użytkownika, panel admina, zgody, antyspam i limity uploadu. Test nie tworzy rezerwacji ani nie uruchamia powiadomień.

- [x] Podcast — dodano test kontraktu 11 akcji `tnb-podcast`; obejmuje anonimowe odczyty publiczne, wymóg sesji dla panelu, błędy Edge, dostęp premium/admin do audio i signed URL. Test nie publikuje odcinków ani nie przesyła plików.

- [x] Artykuły — dodano test kontraktu 15 akcji Edge `tnb-articles` oraz testy bezpośrednich odczytów admina przez RLS po kontroli roli. Zakres obejmuje trash/restore/purge, upload, ankiety i moderację komentarzy.

- [x] Marka — dodano test kontraktu 4 akcji `tnb-brand`; obejmuje płaskie payloady, Bearer, odmowę bez sesji, admin read/superadmin writes, MIME i limity 2 MB oraz weryfikację metadanych przesłanego pliku.

- [x] Strony CMS — dodano test kontraktu 13 akcji `tnb-pages`; obejmuje public anonymous read, 12 akcji admina, sesję Bearer, walidację, draft/version, kontrolę legalConfirmed i digest przed publikacją.


## React SPA migration — continuation 2026-11-27 (Voice TNB / YouTube)
- [x] Zweryfikowano produkcyjne Edge Functions: `tnb-voice` v4 i `tnb-youtube` v2 są aktywne; pliki produkcyjne `index.ts` są identyczne z `main`.
- [x] Potwierdzono, że publiczne i administracyjne komponenty Głosu TNB używają adapterów `src/lib/api/voice.ts` oraz `src/lib/api/youtube.ts`, a nie TanStack Start.
- [x] Dodano testy kontraktowe 11 akcji przeglądarkowych Głosu TNB oraz 12 akcji YouTube; sprawdzają dispatch, payloady, sesję, walidację zgłoszenia, bramki admin/cron i zgodność z Edge.
- [x] Usunięto `src/lib/voice.functions.ts` i `src/lib/youtube.server.ts` z gałęzi migracyjnej. Licznik z tego etapu jest historyczny; aktualny stan podaje sekcja „Status migracji — 2026-12-11”.
- [ ] Potwierdzić CI dla PR i przeprowadzić regresję Głos TNB: zgłoszenie historii, status/notatka administratora, lista filmów publicznych, synchronizacja YouTube, edycja i publikacja filmu oraz OAuth Instagram.


## React SPA migration — continuation 2026-11-27 (platform settings)
- [x] Potwierdzono produkcyjną Edge Function `tnb-platform` v5 ACTIVE; `index.ts` jest identyczny z `main`.
- [x] Potwierdzono, że ekran ustawień, efekty wizualne i widoczność modułów korzystają z adaptera `src/lib/api/platform.ts`; publiczne ustawienia i układ podcastu korzystają z bezpośredniego odczytu anon z allowlistą kolumn.
- [x] Rozszerzono test kontraktu o brakującą akcję `setPrelaunchSettings`, wszystkie 7 akcji Edge, role admin/superadmin oraz brak publicznego dostępu do pól billing.
- [x] Usunięto `src/lib/platform.functions.ts` z gałęzi migracyjnej. Licznik z tego wpisu jest historyczny; aktualny stan opisuje sekcja „Status migracji — 2026-12-11” poniżej.
- [ ] CI i regresja panelu ustawień: zapis platformy, prelaunch, efekty wizualne, widoczność modułów, layout podcastu i odczyt bezpieczeństwa.


## React SPA migration — continuation 2026-11-27 (brand settings)
- [x] Potwierdzono produkcyjną Edge Function `tnb-brand` v4 ACTIVE; `index.ts` jest identyczny z `main`.
- [x] Potwierdzono, że panel marki korzysta z `src/lib/api/brand.ts` i Edge Function, w tym uploadu podpisanego, finalnej weryfikacji pliku oraz ograniczeń superadmin.
- [x] Test kontraktu obejmuje wszystkie 4 akcje, dokładne payloady, Bearer, błędy uprawnień, limity uploadu i granicę storage.
- [x] Usunięto `src/lib/brand.functions.ts` z gałęzi migracyjnej. Licznik z tego wpisu jest historyczny; aktualny stan opisuje sekcja „Status migracji — 2026-12-11” poniżej.
- [ ] CI i regresja uploadu logo, favicon, obrazu OG oraz nagłówka strony na środowisku testowym.


## React SPA migration — continuation 2026-11-27 (user administration)
- [x] Potwierdzono produkcyjną Edge Function `tnb-users` v4 ACTIVE; `index.ts` jest identyczny z `main`.
- [x] Potwierdzono, że ekran zarządzania użytkownikami korzysta z `src/lib/api/users.ts` i `tnb-users` dla listy, szczegółów oraz zmian ról.
- [x] Test kontraktu zachowuje kontrolę Bearer, admin/superadmin, RPC `admin_set_user_role` i ochronę ostatniego superadministratora; usunięto zależność testu od pliku legacy.
- [x] Usunięto `src/lib/users.functions.ts` z gałęzi migracyjnej. Licznik z tego wpisu jest historyczny; aktualny stan opisuje sekcja „Status migracji — 2026-12-11” poniżej.
- [ ] Regresja panelu użytkowników na środowisku testowym: wyszukiwanie, szczegóły konta, nadawanie i odbieranie ról z próbą ochrony ostatniego superadministratora.


## React SPA migration — continuation 2026-11-27 (articles CMS)
- [x] Potwierdzono produkcyjną Edge Function `tnb-articles` v1 ACTIVE; `index.ts` jest identyczny z `main`.
- [x] Test kontraktu obejmuje 15 wywołań Edge i 2 odczyty bezpośrednie admina z kontrolą roli/RLS; zachowuje walidację slugów, operacje trash/restore/purge, upload, ankiety i moderację komentarzy.
- [x] Usunięto `src/lib/articles.functions.ts` z gałęzi migracyjnej; test nie zależy już od pliku Start.
- [x] Licznik z tego etapu jest historyczny; aktualny stan podaje sekcja „Status migracji — 2026-12-11”.
- [ ] Regresja CMS artykułów na środowisku testowym: tworzenie/edycja, publikacja, upload obrazu, ankieta, komentarze, kosz i trwałe usuwanie.


## React SPA migration — continuation 2026-11-27 (media library)
- [x] Potwierdzono produkcyjną Edge Function `tnb-media-admin` v1 ACTIVE; `index.ts` jest identyczny z `main`.
- [x] Test kontraktu obejmuje 5 akcji, Bearer, allowlistę originów, limit i MIME uploadu, weryfikację metadanych oraz fail-closed przy usuwaniu używanego pliku.
- [x] Usunięto `src/lib/media.functions.ts` z gałęzi migracyjnej; test nie zależy już od Start.
- [x] Licznik z tego etapu jest historyczny; aktualny stan podaje sekcja „Status migracji — 2026-12-11”.
- [ ] Regresja biblioteki mediów: filtrowanie, podgląd szczegółów, upload, finalizacja i próba usunięcia pliku wykorzystywanego przez inne moduły.


## React SPA migration — continuation 2026-11-27 (admin and control center)
- [x] Potwierdzono produkcyjną Edge Function `tnb-admin` v3 ACTIVE; pełny plik `source/index.ts` jest identyczny z `main`.
- [x] Potwierdzono, że panel administracyjny i Centrum Kontroli korzystają z `src/lib/api/admin.ts`; adapter `src/lib/api/control-center.ts` re-eksportuje dwie akcje z tego samego transportu.
- [x] Istniejący test kontraktu obejmuje wszystkie 14 akcji Edge, sesję Bearer, kontrolę admin/superadmin, walidację oraz guard nawigacyjny `getAdminStatus`.
- [x] Usunięto `src/lib/admin.functions.ts`; panel korzysta z `src/lib/api/admin.ts` i Edge.
- [ ] Przenieść test `control-center-360.test.ts` z handlerów Start na Edge `tnb-admin`, a następnie usunąć `control-center.functions.ts`.
- [x] Licznik z tego etapu jest historyczny; aktualny stan podaje sekcja „Status migracji — 2026-12-11”.
- [ ] Regresja panelu i Centrum Kontroli: dashboard, wiadomości, subskrybenci, społeczność, raporty, dziennik zdarzeń, wyszukiwanie i historia.


## React SPA migration — continuation 2026-11-27 (AI editorial materials)
- [x] Potwierdzono produkcyjną Edge Function `tnb-editor-materials` v2 ACTIVE; `index.ts` jest identyczny z `main`, a moduły logic/auth są wdrożone.
- [x] Panel AI korzysta z `src/lib/api/editor-materials.ts` dla wszystkich 15 akcji; typy i reguły UI pochodzą z `src/lib/editor-materials.ts`, nie z handlera Start.
- [x] Test kontraktu sprawdza 15 akcji, Edge allowlist, server-side auth, superadmin guard i odmowę uprawnień.
- [x] Usunięto `src/lib/editor-materials.functions.ts`; test nie zależy już od Start.
- [x] Licznik z tego etapu jest historyczny; aktualny stan podaje sekcja „Status migracji — 2026-12-11”.
- [ ] Regresja AI materials: tworzenie, generowanie tekstu i obrazu, aktualizacja, wersjonowanie, status, przekazanie do publikacji.


## React SPA migration — reconciliation 2026-11-27
- [x] Uzgodnienie liczników z 2026-11-27 zachowano jako historię; wartości nie opisują aktualnego drzewa.
- [x] PR #51, #52, #53, #54, #55, #56, #57 i #59 są scalone; PR #58 celowo zamknięto bez scalania, ponieważ `legal-pages.test.ts` nadal zależy od `pages.functions.ts`.



## React SPA migration — continuation 2026-11-27 (editor AI)
- [x] Potwierdzono produkcyjną Edge Function `tnb-editor-ai` v1 ACTIVE; `index.ts` jest identyczny z `main`.
- [x] Panel asystenta redakcyjnego korzysta z `src/lib/api/editor-ai.ts` dla 15 akcji; test obejmuje dashboard, źródła, ustawienia, analizę, propozycje, role superadmin i scrubPii.
- [x] Usunięto `src/lib/editor-ai.functions.ts`; test nie zależy już od handlera Start.
- [x] Licznik z tego wpisu jest historyczny; aktualny stan opisuje sekcja „Status migracji — 2026-12-11” poniżej.
- [ ] Regresja asystenta: dodawanie źródeł, ustawienia, test połączenia AI, analiza, propozycje i rozwijanie propozycji na środowisku testowym.


## React SPA migration — continuation 2026-11-27 (meetings)
- [x] Potwierdzono produkcyjną Edge Function `tnb-meetings` v2 ACTIVE; `index.ts` jest identyczny z `main`.
- [x] Adapter `src/lib/api/meetings.ts` obejmuje 16 akcji publicznych, użytkownika i administratora; Edge rozdziela ADMIN_ACTIONS/AUTH_ACTIONS, wymusza zgody, honeypot, elapsedMs i limity uploadu.
- [x] Test kontraktu zachowuje parytet 16 akcji, role, walidację i granice uploadu, bez importu Start.
- [x] Usunięto `src/lib/meetings.functions.ts`; `meetings-notify.server.ts` pozostaje do sprawdzenia zależności pozostałych modułów.
- [x] Licznik z tego wpisu jest historyczny; aktualny stan opisuje sekcja „Status migracji — 2026-12-11” poniżej.
- [ ] Regresja spotkań: publiczna lista i szczegóły, rejestracja, zgody, odwołanie, lista uczestników, statusy, obraz i powiadomienia.


## React SPA migration — cleanup 2026-11-27 (orphaned Start helpers)
- [x] Przeszukano pozostałe moduły legacy pod kątem zależności od czterech helperów; nie znaleziono importerów.
- [x] Usunięto `instagram.server.ts`, `ai/editor.server.ts`, `ai/run-id.server.ts` i `meetings-notify.server.ts`, które pozostały osierocone po migracji Voice/YouTube, AI i Spotkań.
- [x] Rozszerzono testy kontraktowe Voice, Editor AI i Meetings o asercje braku tych helperów.
- [x] Licznik z tego etapu jest historyczny; aktualny stan podaje sekcja „Status migracji — 2026-12-11”.
- [ ] Potwierdzić pełny CI i kontynuować migrację pozostałych modułów; middleware pozostają do czasu usunięcia wszystkich zależności.


## React SPA migration — continuation 2026-11-27 (consultations)
- [x] Potwierdzono produkcyjną Edge Function `tnb-consult` v5 ACTIVE; obsługuje wszystkie 11 akcji adaptera oraz cron `processReminders` z kontrolą `requireCron`.
- [x] Potwierdzono, że SPA używa `src/lib/api/consult.ts`; test pokrywa 11 akcji, zgody, błędy i osobne role ADMIN/AUTH.
- [x] Przeszukano pozostałe moduły; `consult.server.ts` nie miał importerów poza `consult.functions.ts`.
- [x] Usunięto `consult.functions.ts` i `consult.server.ts`; test sprawdza brak obu handlerów i obecność cron guard w Edge.
- [x] Po scaleniu etapu usunięto wskazane handlery; licznik pozostałych plików jest historyczny. Aktualny stan opisuje sekcja „Status migracji — 2026-12-11” poniżej.
- [ ] Regresja konsultacji: dostępne terminy, rezerwacja, token, konto użytkownika, anulowanie, panel admina, availability i blokowanie dat.

## Status migracji — 2026-12-12

- **Zrobione i scalone**
  - [x] 0 plików `*.functions.ts` / `*.server.ts` oraz 0 middleware Start w `src/` — potwierdzone wcześniej w PR #104.
  - [x] Brak `@tanstack/react-start` w `package.json`.
  - [x] 61 tras React w wygenerowanym drzewie tras.
  - [x] PR #112 — porządek dokumentacji/roadmapy scalony.
  - [x] PR #113 — konfiguracja i obsługa testów auth scalona; samo pełne uwierzytelnione E2E użytkownika/admina pozostaje niepotwierdzone.
  - [x] PR #114 — usunięto 21 nieosiągalnych wpisów z `bun.lock`; temat czyszczenia lockfile zamknięty.
  - [x] PR #116 — scalono plan audytu i bezpiecznego wdrażania Edge Functions w `docs/edge-functions-deploy-plan.md`; to dokumentacja, nie wdrożenie.
  - [x] CI potwierdziło build SPA, fallback tras, pokrycie 61 tras i smoke test 14 publicznych/deep tras.
  - [x] Run #1104 (PR #119, commit `c5d629ddbec5e1f8047ee3cd9fe5fcc5a45c5ffa`) — pełny workflow zakończony sukcesem: build, fallback SPA, 61 tras, smoke test Chromium, TypeScript, granice SPA, izolacja legacy, testy Edge/Deno, 163+ testów jednostkowych, lint, skan artefaktu i authenticated React SPA E2E (read-only) PASS.

- **W toku**
  - [x] PR #118 — bezpieczny guard typów w `src/lib/home-content.ts` scalony po pełnym zielonym CI run #1103 (ID `48912073688`); merge `20dc1efeb51d63a76dcacf5f6f7c48bf22bc05eb`. Usunięto jawne `any` bez osłabiania reguł lint.
  - [x] PR #117 — zamknięty jako zastąpiony przez #121; raport gotowości odświeżono w #121, a późniejsze poprawki audytu i roadmapy scalono w #122/#123.
  - [x] PR #115 — zamknięty jako zastąpiony przez #122. Bloker `tnb-brand` 404 jest nieaktualny: cztery obrazy marki istnieją w Storage, a logi Edge potwierdzają HTTP 200.

- **Otwarte decyzje i weryfikacje**
  - [ ] Pełne authenticated E2E użytkownika i administratora na dedykowanych kontach testowych. Potwierdzono w logach CI run #1115 (12.12.2026), że oba zestawy zostały POMINIĘTE z powodu pustych sekretów `TNB_E2E_USER_*` i `TNB_E2E_ADMIN_*`; zielony CI nie potwierdza logowania ani tras chronionych.
  - [ ] Przejrzeć różnice i warunki wdrożenia Edge Functions opisane w `docs/edge-functions-deploy-plan.md`; żadnego deployu automatycznie.
  - [ ] Zweryfikować hosting CyberFolks: zmienne `VITE_*`, fallback `index.html`, odświeżanie deep-linków, logowanie i przepływy zakupowe.
  - [ ] Wykonać dry-run migracji produkcyjnej `20261201043000`; wdrożenie wymaga osobnej akceptacji właściciela.
  - [ ] Zaktualizować PR #103 względem aktualnego `main` i zapisać decyzję właściciela.
  - [ ] Dostarczyć fixture/testowe rekordy dla dynamicznych tras bez publicznych danych.
  - [ ] Potwierdzić produkcyjne przepływy płatności, webhooków i SMTP w sandbox/docelowym środowisku.

- **Granice bezpieczeństwa**
  - Nie zmieniono produkcyjnej bazy Supabase, danych, sekretów, CORS ani ustawień repo.
  - Nie wdrażano Edge Functions ani migracji produkcyjnych.
  - PR #115 i #117 są zamknięte jako zastąpione; PR #118 został scalony po pełnym zielonym CI.


## Aktualizacja po PR #122 — 2026-12-12
- [x] PR #122 scalony (`2f5f8dae16da5ac910ad23bd0277cedb4f39d458`) po pełnym zielonym CI run #1112 (`48942231372`): `build` i `edge-payment-helper-tests` PASS. Build obejmował fallback SPA, 61 tras, Chromium deep-link smoke, TypeScript, granice SPA, izolację legacy runtime, testy jednostkowe, skan artefaktu, lint i read-only authenticated React SPA E2E.
- [x] Audyt publicznych treści/zasobów uruchomiony ponownie z poprawionym oczekiwaniem na montowanie React i widoczność przycisku Menu. Zachowano asercje tras, obrazów, zasobów, błędów przeglądarki oraz linków menu/stopki.
- [x] PR #115 zamknięty jako zastąpiony przez #122. Wcześniejszy opis 404 obrazów marki jest nieaktualny: read-only kontrola Storage i logów Edge wykazała cztery obrazy obecne oraz HTTP 200.
- [ ] Pozostaje potwierdzić audyt na realnym hostingu CyberFolks i dynamiczne trasy bez fixture; CI na lokalnym preview nie zastępuje testu hostingu.
- [ ] Nadal wymagają decyzji właściciela: dry-run migracji `20261201043000`, decyzja PR #103, plan wdrożenia Edge Functions, konfiguracja CyberFolks oraz sandbox płatności/SMTP. Bez automatycznych zmian produkcyjnych.


## Aktualizacja — testy uprawnień biblioteki, 2026-12-12
- [x] PR #126 scalony do `main` (`03e944443618f24eba8d65d57397d488fda6f9ff`) po zielonym CI run #1121 (`49026062013`): `build` i `edge-payment-helper-tests` PASS.
- [x] Reguła dostępu zamówienia wydzielona do testowalnego helpera bez zmiany semantyki; testuje potwierdzoną płatność, dozwolone statusy, brak `paid_at` oraz cofnięcie dostępu.
- [ ] Dalsza regresja integracyjna: rzeczywisty dostęp do plików premium, odmowa dostępu innemu użytkownikowi, podpisane URL i ich TTL, ścieżka oryginału/oznaczonego PDF oraz zachowanie po błędzie watermarkingu. Wymaga izolowanego środowiska i kont testowych.
- [ ] Przetestować pełny zakup w sandbox operatora i powiązanie potwierdzonego webhooka z uprawnieniem oraz dostarczeniem pliku.
- Granice: PR #126 nie zmieniał danych, Storage, webhooków, konfiguracji operatorów, sekretów, migracji ani wdrożeń produkcyjnych.


## Aktualizacja po PR #128 — 2026-12-12
- [x] PR #128 scalony do `main`: `38b13172ebaaa349572169d17fe1ab636fc1bf3f`, po zielonym CI run #1126 (ID `49026972161`).
- [x] CI potwierdziło build React SPA, fallback i smoke test deep-linków, TypeScript, testy jednostkowe, lint, skan artefaktu oraz read-only authenticated E2E; job `edge-payment-helper-tests` również zakończył się sukcesem.
- [x] Dodano deterministyczne wektory podpisów Przelewy24 (rejestracja i powiadomienie SHA-384), Tpay (MD5), PayU (MD5/SHA-256 oraz odrzucanie nieobsługiwanych/błędnych podpisów) i testy `safeEq`.
- [ ] Audyt integracyjny biblioteki pozostaje otwarty: trzeba przetestować rzeczywiste wydawanie plików premium, odmowę dla nieuprawnionego użytkownika, signed URL i TTL, ścieżkę final/original PDF oraz błędy watermarkingu w izolowanym środowisku.
- [ ] Do wyjaśnienia przed zmianą logiki: reguła dostępu obecnie dopuszcza status `refunded`, o ile istnieje `paid_at` i brak `access_revoked_at`. Kod ma osobną decyzję administratora `revokeAccess` przy finalizacji zwrotu; bez odczytu pełnej procedury zwrotu i ustalenia reguły biznesowej nie zmieniać tej semantyki.
- Granice: PR #128 dodaje testy, nie zmienia logiki webhooków, konfiguracji operatorów, transakcji, bazy, sekretów ani wdrożeń. Nie wykonywano operacji produkcyjnych.


## Etap 2026-12-15 — raportowanie E2E i reguły hostingu statycznego
- [x] `scripts/spa-auth-e2e.mjs` raportuje `guest` / `user` / `admin` osobno jako PASS, FAIL lub SKIP (log, adnotacje, podsumowanie joba). Brak sekretów = SKIP, nigdy PASS; połowa pary, zły adres, konto z listy zakazanej lub to samo konto w obu rolach = FAIL. `TNB_E2E_REQUIRE_AUTH=1` zamienia SKIP w FAIL. Dodano asercje: sesja po odświeżeniu, zwykłe konto widzi „Brak dostępu” na `/admin`, `/admin` po wylogowaniu wraca do `/auth`.
- [x] `public/.htaccess`: 404 dla brakujących `/assets/*`, cache `immutable` dla `/assets/`, `no-cache` dla `index.html`, `nosniff`; sprawdzone na Apache 2.4.71. Nowy krok CI `scripts/check-static-hosting.mjs`.
- [x] Dokumentacja: `docs/operations/authenticated-e2e-accounts.md`, `docs/operations/cyberfolks-static-hosting.md`.
- [ ] Właściciel: dwa dedykowane konta testowe i sekrety `TNB_E2E_USER_EMAIL`, `TNB_E2E_USER_PASSWORD`, `TNB_E2E_ADMIN_EMAIL`, `TNB_E2E_ADMIN_PASSWORD`; do tego czasu zestawy `user` i `admin` pozostają SKIP (niepotwierdzone).
- [ ] Potwierdzić reguły `.htaccess` na LiteSpeed (staging CyberFolks) oraz wymuszenie HTTPS/adresu kanonicznego w panelu hostingu.
- [ ] Powrót po logowaniu: gość wchodzący na chronioną trasę głęboką (np. `/admin/zamowienia?record=…`) po zalogowaniu trafia na stronę domyślną, nie na pierwotny adres — do decyzji, czy rozszerzyć bezpieczną listę adresów powrotu.
- Granice: bez zmian bazy, danych, sekretów, Storage, CORS, Edge Functions i hostingu; bez integracji płatności.


## Etap 2026-12-15 — renderowanie treści CMS i publicznych modułów
- [x] `normalizeSections` naprawia uszkodzone wiersze JSON (złe typy, brak/duplikat id, nieznany typ sekcji, elementy niebędące sekcjami) zamiast wywracać stronę; poprawne sekcje wracają bez zmian, skrót SHA-256 dokumentu prawnego pozostaje identyczny (test z wartością sprzed zmiany).
- [x] `getPublicPage` sprawdza kształt odpowiedzi (`normalizePublicPage`): `null` = brak publikacji, zła odpowiedź = błąd odczytu; flaga `legal_approved` liczy się tylko jako boolean.
- [x] Adresy z CMS przez wspólny `CmsLink`: adresy wewnętrzne z `?`/`#` (np. `/auth?tryb=rejestracja`) otwierają się bez przeładowania aplikacji, `https` w nowej karcie, `mailto` w programie pocztowym, pozostałe nie są odnośnikiem. Goście nie widzą przycisków bez etykiety lub z niedozwolonym adresem.
- [x] Błąd odczytu strony CMS/prawnej pokazuje „Nie udało się wczytać tej strony” z ponowieniem zamiast „nie istnieje”, „W przygotowaniu” lub ostrzeżenia o braku zatwierdzenia; `noindex` zachowany.
- [x] Podcast i spotkania: niemożliwy slug = „nie znaleziono” bez zapytania; lista, która nie jest listą = czytelny błąd.
- [ ] Sprawdzić te ścieżki na backendzie produkcyjnym (podgląd Lovable nie ma funkcji `tnb-*`; weryfikacja w przeglądarce użyła odpowiedzi podstawionych w teście).
- [x] Artykuły: błąd odczytu szczegółu trafia na ogólny ekran błędu bez nagłówka i stopki — zamknięte w etapie 2026-12-16 (także odcinki i spotkania).
- Granice: tylko kod klienta i testy; bez zmian bazy, danych, Edge Functions i wdrożeń.


## Etap 2026-12-16 — błędy odczytu szczegółów, newsletter i formularze
- [x] Szczegóły artykułu, odcinka i spotkania: nieudany odczyt pokazuje wspólny widok błędu (`PageLoadError`) z nagłówkiem, stopką, „Spróbuj ponownie” i powrotem do listy; „nie znaleziono” pozostaje osobnym widokiem bez ponawiania. Odpowiedź, która nie jest rekordem ani `null`, to błąd odczytu (`readDetail`), nigdy „nie znaleziono”.
- [x] Newsletter: sukces zapisu, potwierdzenia i wypisu tylko po jednoznacznej odpowiedzi backendu (`status` z listy / `ok: true`); inna odpowiedź = komunikat błędu, formularz zachowuje dane. Czytelne komunikaty dla limitu prób, filtra antyspamowego i niedostępnej wysyłki potwierdzeń.
- [x] `/newsletter/potwierdz` i `/newsletter/wypisz`: uszkodzony token w adresie nie wywraca strony i nie wysyła żądania; nieudane potwierdzenie ma ponowienie i mówi wprost, że zapis nie jest potwierdzony; nieudany wypis mówi, że zgoda nie została wycofana.
- [x] Strona przedpremierowa ma odnośnik do wypisu obok informacji o wycofaniu zgody.
- [x] Zgłoszenie na spotkanie i bezpłatny materiał: odpowiedź bez tokenu/trybu nie jest traktowana jak przyjęte zgłoszenie.
- [x] Testy: 22 nowe (trasy szczegółów ×3, kształt odpowiedzi, zgoda newslettera, odpowiedzi formularzy); opis w `docs/operations/newsletter-and-forms-audit-2026-12-16.md`.
- [ ] Decyzja właściciela: double opt-in przed startem (dziś zależny od `email_settings.newsletter_double_opt_in`; bez niego cudzy adres trafia na listę od razu).
- [ ] Decyzja właściciela: akceptacja Regulaminu/Polityki przy rejestracji konta (ekran rejestracji nie ma dziś żadnej zgody) oraz rozdzielenie zgody na przetwarzanie od akceptacji Regulaminu w zgłoszeniu na spotkanie (wymaga zmiany `tnb-meetings`).
- [ ] Backend (wymaga zgody na zmianę Edge Functions): wypis po samym adresie e-mail bez potwierdzenia; odpowiedź `already` ujawnia, że adres jest na liście; limit prób liczony tylko po IP.
- [ ] Sprawdzić zapis, potwierdzenie i wypis na backendzie z funkcją `tnb-newsletter` (podgląd Lovable jej nie ma; w przeglądarce użyto odpowiedzi podstawionych w teście).
- Granice: tylko kod klienta, testy i dokumentacja; bez zmian bazy, danych, Edge Functions, sekretów, SMTP i wdrożeń; żadna wiadomość nie została wysłana.


- [x] Weryfikacja lockfile po migracji SPA (2026-12-16): `@tanstack/react-start` nie występuje w `package.json` ani `bun.lock`; `bun install --frozen-lockfile` przechodzi w CI run `49864307378`. Historyczna adnotacja o czyszczeniu lockfile jest nieaktualna.

## Etap 2026-12-16 — biblioteka, Storage i dostarczanie materiałów (klient)
- [x] Audyt przepływu: bucket `library-files` (prywatny, bez polityk na `storage.objects`), tabele, RLS, 15 akcji funkcji i adaptery — opis w `docs/operations/library-storage-delivery-audit-2026-12-16.md`.
- [x] Adaptery biblioteki i zamówień sprawdzają każdą odpowiedź: plik otwiera się tylko dla podpisanego adresu `https`; ścieżka Storage, zły kształt lub `{ ok: true }` w miejscu danych = błąd, nie sukces.
- [x] `/biblioteka/pobierz`: błąd API ma własny widok z ponowieniem (nie „link nieprawidłowy”); po 4 minutach odnośnik zamienia się w „Przygotuj plik ponownie” (adres żyje 5 minut).
- [x] Strona materiału: nieudany odczyt treści to błąd z ponowieniem, nie panel zakupu/logowania; ścieżka pliku nie trafia do stanu strony.
- [x] Formularz bezpłatnego materiału: przyjęte zgłoszenie bez adresu pliku = komunikat i ponowienie pobrania, bez „Gotowe”.
- [x] `/zakup/$token`: nieudany odczyt zamówienia pokazuje błąd z ponowieniem zamiast wiecznego ładowania.
- [x] Panel admina: przyciski wersji dla czytelników i oryginału nazwane wprost; zachowanie bez zmian.
- [x] Testy: 45 nowych w `src/lib/library-files.test.tsx` (odpowiedzi backendu to mocki; kontrakty czytane z kodu repozytorium).
- [x] B1 naprawiony w repozytorium 2026-12-16 (niewdrożony): `tnb-library-delivery` używa `hashFreeMaterialToken` i `FREE_MATERIAL_TTL_HOURS.email`; `deno check` PASS, 10 testów obsługi żądań na podstawionym backendzie PASS, wymagane kroki w CI. Wdrożenie wymaga osobnej decyzji.
- [x] B2 — ograniczenie odczytu kolumn Biblioteki: PR #139 scalony do `main` jako `9be71a9b59e42b4c5ebc5ac828faa19a7db74ddc`. Migracja `20261216173000_library_browser_column_privileges.sql`, pgTAP `library_column_privileges.test.sql` i testy SPA przeszły Build CI oraz replay migracji na izolowanej bazie (runy `49846633234` i `49846632595`). Produkcyjna baza nie była zmieniana.
- [x] B3 — ochrona `body` materiałów z dostawą `form_download` / `email`: PR #140 scalony do `main` jako `82097dd4bab774d3459e4a5bfdc8be2226bc330f`. Migracja `20261216190000_library_form_body_access.sql` ogranicza bezpośredni odczyt publicznej treści do `free_delivery = direct`, zachowując dotychczasowe uprawnienia admina i roli premium. Formularz pozostaje widoczny, gdy RLS ukrywa wiersz treści. Build CI i replay migracji na izolowanej bazie PASS (runy `49848373624` i `49848373645`). Produkcja bez zmian; migracja niewdrożona.
- [x] B4 — polityka ponownego użycia tokenu potwierdzona testem regresji: token pozostaje wielokrotnego użytku do wygaśnięcia, aby UI mogło ponownie uzyskać podpisany URL; test potwierdza dwa pobrania i dwa wydania signed URL. Commit `4b924b7da99c42742c1ab8fc211899d6845350af`; pełny CI PASS, run `49864307378` (build, testy pomocnicze, 29/29 kontroli typów Edge Functions). Nie wdrażano funkcji na produkcję.
- [ ] Nadal niezweryfikowane na działających funkcjach: wydanie pliku, wygaśnięcie adresu, odmowa dla innego użytkownika, ścieżka admina (brak dedykowanych kont testowych i sekretów E2E).
- Granice: tylko kod klienta, testy i dokumentacja; bez zmian bazy, danych, Storage, polityk, Edge Functions, sekretów, SMTP, płatności i wdrożeń.


## Etap 2026-12-16 — autoryzacja, role, panel administracyjny i wiarygodność CI
- [x] Audyt macierzy uprawnień (gość / zalogowany / admin / superadmin) dla tras i akcji 29 funkcji — `docs/operations/access-roles-ci-audit-2026-12-16.md`. Nie znaleziono akcji admina chronionej wyłącznie przez frontend (dotyczy źródeł w repo).
- [x] Panel otwiera się tylko dla potwierdzonej sesji i odpowiedzi o roli dla tego samego konta (dokładne `true`); osobne widoki „Brak dostępu” i „Nie udało się sprawdzić uprawnień” z ponowieniem; koniec sesji zamyka panel.
- [x] Powrót po logowaniu na stronę chronioną (`/admin/*`, `/moje-tnb`, `/ustawienia-konta`) z listą dozwolonych ścieżek; bez pętli i otwartych przekierowań.
- [x] Wyniki: 397/397 testów PASS, typecheck, build, lint zmienionych plików, 61 tras, granice SPA, izolacja legacy, skan sekretów PASS; 9 kontroli w przeglądarce z podstawioną sesją PASS; E2E gość PASS.
- [x] Testy: `src/lib/access.test.tsx` (macierz ról, bramka panelu, strażnik sesji, powrót, kontrakty ról w źródłach funkcji; sesja i odpowiedzi to mocki).
- [x] CI: osobny status typów dla każdej funkcji (`edge-function-types`), osobne zadanie `auth-e2e`, kontrola pominiętych plików testów, `.htaccess` w artefakcie `dist`. Workflow nieuruchomiony na GitHub z tego środowiska (SKIP).
- [x] `tnb-library-delivery` naprawiona w repozytorium (bez wdrożenia) — kontrola typów teraz 21 PASS / 8 FAIL; testy Deno z CI: 21 poleceń PASS.
- [ ] FAIL (jawny, bez naprawy): 8 z 29 funkcji nie przechodzi kontroli typów — `tnb-templates` (podwójna deklaracja `ALLOWED_ORIGINS`), `tnb-article-newsletter` (brak `mode`), `tnb-consult`, `tnb-editor-ai`, `tnb-editor-materials`, `tnb-media-admin`, `tnb-meetings`, `tnb-platform`. Naprawa i wdrożenie wymagają osobnej zgody.
- [x] A1 naprawione w repozytorium (2026-12-16, niewdrożone): kontrola roli na połączeniu serwisowym czyta `user_roles` przez `_shared/role-check.ts`. Zob. etap niżej.
- [ ] SKIP/BLOCKED: E2E użytkownika i admina — brak sekretów `TNB_E2E_USER_EMAIL`, `TNB_E2E_USER_PASSWORD`, `TNB_E2E_ADMIN_EMAIL`, `TNB_E2E_ADMIN_PASSWORD` (tworzy właściciel).
- [ ] Decyzja właściciela: role `moderator`, `editor`, `support` niczego dziś nie otwierają.
- Granice: tylko klient, testy, CI i dokumentacja; bez zmian bazy, RLS, Storage, Edge Functions, danych, ról, sekretów, SMTP, płatności i wdrożeń.


## Etap 2026-12-16 — „Brak uprawnień administratora.” dla superadmina (panel)

Szczegóły: `docs/operations/admin-panel-superadmin-403-2026-12-16.md`.

- [x] Przyczyna: 16 funkcji pytało `has_role` połączeniem serwisowym; definicja z migracji `0060` wymaga `auth.uid()`, więc odpowiadała `false` każdemu. Przeglądarka pyta własnym tokenem, dlatego układ panelu się otwierał, a pulpit (`tnb-admin`) zwracał 403.
- [x] Poprawka w repozytorium: `supabase/functions/_shared/role-check.ts` (odczyt `user_roles` konta zweryfikowanego z tokenu, odmowa przy każdej wątpliwości), 27 wywołań w 16 funkcjach. Model ról, komunikaty i kody bez zmian.
- [x] Ta sama reguła w moderacji społeczności: „ukryj/przywróć wpis” szło połączeniem serwisowym, wyzwalacz `community_set_author` po cichu przywracał status, a panel zgłaszał sukces. `tnb-admin` zmienia status tokenem zweryfikowanego admina i sprawdza zwrócony status.
- [x] Testy: `role-check.test.ts` (7), `tnb-admin/handler.test.ts` (11, atrapa backendu z `has_role` = false), 4 kontrakty źródeł; dwa wymagane kroki CI.
- [x] Wyniki: Vitest 401/401 PASS (MOCK), polecenia Deno z CI 29/29 PASS (atrapy), typecheck/lint/build/kontrole PASS; typy funkcji 20 PASS, 9 FAIL (8 znanych + `tnb-health` tylko lokalnie).
- [ ] BLOKER: wdrożenie 16 funkcji (minimum `tnb-admin`) — osobna zgoda właściciela. **Produkcja nienaprawiona do czasu wdrożenia i testu na koncie superadmina.**
- [ ] NIE POTWIERDZONO: definicji `has_role` w bazie produkcyjnej (brak dostępu z tego środowiska). Jeśli po wdrożeniu objaw zostanie — sprawdzić, czy konto ma wiersz `admin` obok `superadmin`.
- [ ] SKIP/BLOCKED: E2E user/admin (brak kont testowych), GitHub Actions.

## Etap 2026-12-16 — zapisy na otwarcie (strona przedpremierowa) w panelu

Szczegóły, źródła danych i kroki wdrożenia: `docs/operations/prelaunch-signups-admin-2026-12-16.md`.

- [x] Ustalenie: formularz przedpremierowy zapisuje przez `tnb-newsletter` do `newsletter_subscribers` (nie ma osobnej tabeli ani atrapy); lista jest w panelu pod `/admin/subskrybenci`, czytana przez `tnb-admin` → `listSubscribers`.
- [x] Formularz przekazuje źródło `prelaunch`; funkcja zapisuje je przy pierwszym zapisie, dopasowuje adres dokładnie (bez wieloznaczników `_`/`%`), obsługuje równoległy zapis tego samego adresu i zgłasza błąd, gdy baza niczego nie zapisała.
- [x] Panel: pozycja menu „Zapisy na otwarcie / Newsletter”, źródło w tabeli i filtrze, licznik, błąd odczytu z ponowieniem zamiast pustej listy.
- [x] Testy: prawdziwy kod `tnb-newsletter` i `tnb-admin` na atrapie bazy (wymagane kroki CI), testy adapterów i widoku (mock), kontrola w przeglądarce z podstawionym backendem.
- [ ] WYMAGA ZGODY: wdrożenie `tnb-newsletter` i `tnb-admin` na produkcji, potem kontrolny zapis i odczyt na koncie admina. Do tego czasu produkcja działa po staremu.
- [ ] DO SPRAWDZENIA NA PRODUKCJI (tylko odczyt): czy `newsletter_subscribers` ma kolumnę `first_name` (migracja `20261122175213`); bez niej nie działa ani zapis, ani lista. Baza podglądu tej kolumny nie ma.
- [ ] Zapisy sprzed tej zmiany mają źródło `homepage` i nie da się ich wiarygodnie przypisać do przedpremiery; rekordów nie zmieniano.
- [ ] Gałąź `fix/prelaunch-signups-admin` zawiera równoległą wersję tej zmiany; przed scaleniem trzeba wybrać jedną, żeby uniknąć konfliktu.

## Etap 2026-12-16 — awaria logowania (Google/Apple i hasło)

- Przyczyna Google/Apple w podglądzie: od `8d76e13` strona pytała serwer logowania bezpośrednio, a backend Lovable Cloud obsługuje Google/Apple tylko przez pośrednika Lovable → `400 missing OAuth secret` i surowy JSON.
- Przyczyna hasła: konto właściciela w backendzie podglądu ma tylko tożsamość Google, bez hasła (`invalid_credentials`, `user_repeated_signup` w dzienniku). To osobna sprawa, nie awaria logowania hasłem.
- Zmiana: `src/lib/api/sign-in.ts` (kanał wg adresu strony, sprawdzenie dostawcy przed opuszczeniem strony, komunikaty), `src/routes/auth.tsx`, te same komunikaty połączenia w zmianie hasła (`AccountForms.tsx`) i `reset-password.tsx`; biblioteka `@lovable.dev/cloud-auth-js`.
- Testy: `src/lib/sign-in.test.tsx` 72 (MOCK) PASS; przeglądarka 8 kontroli PASS (6 na backendzie podglądu, 2 MOCK).
- NIE SPRAWDZONO: Google/Apple przez pośrednika na adresie podglądu, logowanie prawdziwym kontem, produkcja. Niczego nie wdrożono.
- Do decyzji właściciela: konfiguracja Google/Apple w projekcie produkcyjnym; Google/Apple w trybie przedpremierowym dla administratora bez hasła.
- Szczegóły: `docs/operations/sign-in-outage-2026-12-16.md`.

## Aktualizacja po PR #131 — 2026-12-15
- [x] PR #131 scalony do `main`: merge commit `32a854ea9885c8b51031770295d8c3ab65b0a993`; PR head `f191c8af24bd04b10822841edbf02a485fe2a6aa`.
- [x] CI PR #131 run #1134 (ID `49065840683`) zakończył się sukcesem dla obu jobów: `build` oraz `edge-payment-helper-tests`.
- [x] Publiczna ścieżka dostępu do plików biblioteki jest jawnie ograniczona do finalnego `file_path`; wybór `original_path` pozostaje wyłącznie w ścieżce administracyjnej. Dodano testy helpera i zaktualizowano test kontraktu API.
- [x] Push CI dla merge commita #131, run ID `49478732678`, zakończył się sukcesem dla obu jobów.
- [ ] Dalsza regresja integracyjna biblioteki: awarie zapisu statusu i przypisania PDF, sprzątanie osieroconych plików, signed URL/TTL i izolacja użytkowników — wyłącznie w izolowanym środowisku testowym.
- [ ] Ustalić i udokumentować mechanizm autodeployu SPA na CyberFolks. Obecny `.github/workflows/ci.yml` uruchamia build, testy i publikuje artefakt Actions (retencja 14 dni); w tym workflow nie ma kroku wdrożenia na hosting. Nie potwierdzono, czy CyberFolks ma osobny webhook lub pipeline.
- Granice: PR #131 nie zmieniał danych, Storage, Edge Functions, migracji, sekretów ani hostingu. Nie wykonano wdrożenia produkcyjnego.


## Aktualizacja po PR #133 — 2026-12-15

- [x] PR #133 scalony do `main`: merge commit `0c2670c35fa61ccc74eb9a916491b0f7b179841a`.
- [x] CI PR #133 run #1139 (ID `49481130485`) zakończył się sukcesem dla obu jobów: `build` oraz `edge-payment-helper-tests`.
- [x] Przetwarzanie PDF biblioteki wydzielono do testowalnego pipeline'u. Błędy zapisów pending/processing są obsługiwane, awaria przypisania finalnego pliku uruchamia sprzątanie Storage, a błędy sprzątania i zapisu statusu failed są zachowywane w wyniku.
- [x] Test kontraktowy SPA zaktualizowano do nowego podziału odpowiedzialności; nie usunięto asercji zachowania oryginału, osobnego finalnego pliku i watermarkingu.
- [ ] Dalsza integracyjna regresja biblioteki: signed URL/TTL, odmowa dostępu innemu użytkownikowi, odczyt wyłącznie finalnego PDF dla odbiorcy publicznego i ścieżka oryginału wyłącznie dla admina. Wymaga dedykowanych kont i izolowanego środowiska.
- [ ] Sprawdzić wynik push CI po merge commicie `0c2670c`; w chwili aktualizacji workflow był w toku.
- [ ] Ustalić staging/hosting CyberFolks i sposób autodeployu; obecny CI buduje artefakt, ale nie publikuje go na hosting.
- Granice: brak zmian produkcyjnej bazy, Storage, sekretów, CORS, hostingu, migracji i wdrożeń Edge Functions.


## Kontrola końcowa architektury SPA — 2026-12-16

- [x] Potwierdzono w main: src/main.tsx uruchamia React przez createRoot, router jest dostarczany przez @tanstack/react-router, a vite.config.ts nie ładuje TanStack Start ani Nitro.
- [x] Kontrole granicy SPA (check-spa-boundary.sh i check-legacy-runtime-isolation.sh) blokują legacy server functions, moduły .server/.functions, API routes i serwerowe referencje w src/; są wymagane w CI.
- [x] bun.lock nie zawiera @tanstack/react-start; bun install --frozen-lockfile i pełny CI PASS, run 49864307378.
- [x] public/.htaccess jest częścią dist/.htaccess; CI sprawdza fallback SPA, brakujące zasoby, reguły hostingu i pliki wskazane w index.html.
- [ ] Hosting CyberFolks: brak potwierdzonego dostępu do katalogu docelowego, stagingu i mechanizmu wdrożenia. Repo publikuje artefakt Actions, nie wdraża go. Wymaga stagingu i weryfikacji na LiteSpeed przed produkcją.
- [ ] Uwierzytelnione E2E user/admin: brak kompletu dedykowanych sekretów testowych; wyniki mocków i testów gościa nie potwierdzają rzeczywistych sesji/rol.
- [ ] Supabase produkcja: poprawki części Edge Functions i migracje są w repo, ale nie są wdrożone. Przed aktywacją wymagają kontrolowanego okna, planu wycofania i osobnej zgody.
- [ ] Płatności: pozostają ostatnim etapem; nie aktywować bramek przed zakończeniem testów i decyzją właściciela.
- [ ] Przegląd otwartych PR: istnieją starsze PR-y dotyczące dokumentacji, hostingu i przedpremierowej listy. Przed scaleniem sprawdzić aktualność względem main i konflikty; nie scalać automatycznie.
- Granica tej kontroli: odczyt repozytorium i aktualizacja dokumentacji. Bez deployu, zmian produkcyjnej bazy/Storage/RLS, sekretów, kont testowych, SMTP i bramek płatniczych.


## Inwentaryzacja kompletności React SPA — 2026-12-16

- [x] Pełne drzewo Git main przejrzane: 875 ścieżek, bez truncation; 61 plików tras React.
- [x] Granica frontend/backend: brak plików *.functions.ts i *.server.ts w src/ oraz brak middleware auth-middleware/auth-attacher. Jedyny editor.server.ts znajduje się wewnątrz supabase/functions/tnb-editor-materials i jest częścią Edge Function.
- [x] Zasoby śledzone w repo: 17 plików w src/assets/ oraz public/favicon.png, public/robots.txt i public/.htaccess. Treści CMS, obrazy i pliki użytkowników przechowywane w Supabase/Storage nie są kompletne w drzewie Git i wymagają osobnej weryfikacji ich referencji/URL oraz dostępności na stagingu.
- [x] Trasa callback Instagram jest w drzewie React, ale public/.htaccess przekazuje istniejący callback bezpośrednio do tnb-voice przed fallbackiem SPA; zachowano dotychczasowy adres Meta.
- [x] Wykryto nieaktualne migawki historyczne w docs/migration/react-spa-parity-baseline.md i docs/spa-readiness-report.md (stare liczniki 41/43 plików legacy i wcześniejsze blokery). Oba dokumenty uzupełniono korektą stanu na 2026-12-16, nadrzędną wobec historycznych sekcji. Commity: f534053e41af9d08fdfc3172c838e0d4075b7d26 i af609b477199496a96da4eddcd8ec7e293c3f211.
- [ ] Zasoby z Supabase Storage i treści CMS: wykonać read-only porównanie wszystkich publicznych referencji z obiektami Storage i renderowaniem na stagingu; nie da się potwierdzić kompletności samym drzewem Git.
- [ ] Testy realnych przepływów: potwierdzić logowanie, sesje i role kont testowych; obecne mocki nie zastępują E2E.
- [ ] CyberFolks/LiteSpeed: staging i deep-link/cache/callback testy na docelowym serwerze przed produkcją.
- [ ] CI dla dokumentacyjnego commita 81ea23c031e598e4d1d43587ed257d73d391d597 nadal trwało w chwili audytu; sprawdzić wynik przed kolejnym scaleniem lub zmianą.
- Granice: read-only audyt Git i aktualizacja dokumentacji; bez zmian produkcyjnego Supabase/Storage, deployu, danych, sekretów i hostingu.


## Aktualizacja 2026-12-18 — poprawka bramki przedpremierowej

- [x] PR #149 scalony do `main` jako commit `0cd9d214db1b60110728b82e8f02ea02fb8db55a`; CI PR #149 Build PASS (run `50303236714`), w tym build Bun, testy jednostkowe, typecheck, testy przeglądarkowe SPA i kontrole 29 Edge Functions.
- [x] CodeMindAI zsynchronizował `main` do SHA `0cd9d214db1b60110728b82e8f02ea02fb8db55a` (4 pliki: 1 dodany, 3 zmienione).
- [ ] Produkcja nadal NIE wdrożona: autodeploy `build` ma błąd `CYBERFOLKS_SOURCE_FILE_MISSING: package-lock.json`; repo używa `bun.lock`. Nie dodawać sztucznego `package-lock.json`. Konieczne dopasowanie buildera do Bun albo udokumentowany przepływ publikacji gotowego `dist`.
- [ ] Niepotwierdzony first-byte prelaunch: `MaintenanceGate` blokuje render strony głównej podczas pobierania ustawień React, ale statyczny `index.html` i reguły `.htaccess` nie odczytują flagi z Supabase. Pełne serwowanie przedpremiery przed uruchomieniem JS wymaga hostingu/edge z bezpiecznym odczytem stanu albo kontrolowanego statycznego wariantu. Nie wdrażać bez weryfikacji hostingu i ścieżek admin/auth.
- [ ] Nie wyłączać `maintenance_enabled`; po naprawie publikacji wykonać cold-load na produkcji i potwierdzić brak błysku strony głównej.


- [ ] Ponowna kontrola 2026-12-18, po scaleniu #149: CI dla aktualizacji roadmapy zakończone sukcesem (Build run `50304906163`). CodeMindAI ponownie próbował wdrożyć SHA `0cd9d214db1b60110728b82e8f02ea02fb8db55a` (18.12, 13:28) i ponownie zakończył błędem `CYBERFOLKS_SOURCE_FILE_MISSING: package-lock.json`; `files_total=0`, `files_done=0`. Cel FTP ma `target_verified=false`, więc nie zmieniono trybu źródła ani ścieżki publikacji i nie ponawiano deployu. Nie ma potwierdzonego dostępu do katalogu hostingu ani możliwości bezpiecznego przełączenia build → dist.
- [ ] Test produkcyjnego cold-load pozostaje zablokowany: publiczny adres nie jest dostępny w narzędziu przeglądarkowym w tej sesji; brak potwierdzenia aktualnej zawartości serwera po merge.


## Audyt operacyjny produkcji — 2026-12-18 (read-only)

- [x] Build CI dla `c05790ee30fa389398a306837c8d9a17879d8a0f` zakończony sukcesem: run `50310699833` / #1206; wszystkie joby, w tym build SPA, testy płatności/outbox, kontrole typów 29 Edge Functions i testy Deno — PASS.
- [x] Supabase ACTIVE_HEALTHY; 29 funkcji Edge aktywnych. Nie wdrażano nowych wersji funkcji.
- [x] Harmonogramy pg_cron aktywne: konsultacje co 15 min, Instagram co 30 min, dostawy biblioteki co 1 min. Ostatnie wykonania 18.12 zwracają HTTP 200; endpoint outbox raportuje claimed=0, sent=0, simulated=0, skipped=0, needsReview=0. Cron działa, ale nie ma oczekujących wpisów w outbox.
- [x] Dane zamówień: jeden rekord live, paid, `delivery_status=not_sent`, `is_test=false` (z 02.10). Dwa pozostałe zamówienia testowe. Outbox biblioteki pusty. Nie uruchamiano ponownej dostawy ani nie zmieniano statusu zamówienia.
- [x] Powiadomienia e-mail: `email_settings.delivery_mode=test`, provider `lovable`; historia zawiera wyłącznie symulacje w trybie test oraz stare wpisy skipped z powodu `sender_domain_not_configured`. Kod `tnb-notifications` ma jawnie odłączone wysyłanie SMTP i wymusza `mode=test`. Brak podstaw do przełączenia live bez prawidłowej domeny nadawcy, konfiguracji dostawcy i testu kontrolowanego.
- [x] Reguły `notification_rules` nie mają rekordów; część zdarzeń używa ustawień legacy. Włączone są powiadomienia kontaktowe, newsletterowe wyłączone. Nie zmieniano preferencji użytkowników.
- [ ] Pilne operacyjne: wyjaśnić pojedyncze opłacone zamówienie live bez dostawy. Wymaga ręcznej weryfikacji płatności, pozycji i uprawnienia odbiorcy przed ewentualnym ponowieniem dostawy; nie wykonywać automatycznego retry.
- [ ] Pilne operacyjne: skonfigurować i zweryfikować nadawcę SMTP/provider (domena, DNS, dozwolony port Supabase Edge, sekrety) oraz dopiero potem przygotować kontrolowany test live. Nie przełączać `delivery_mode` samą zmianą bazy.
- [ ] Hosting nadal blokuje publikację: `target_verified=false`; CodeMindAI builder oczekuje `package-lock.json`, a repo używa Bun. Ostatnia próba deployu nie wysłała plików. Nie zmieniano ścieżki FTP, trybu źródła, flagi maintenance ani nie wykonywano deployu.
- Granice: tylko odczyt danych produkcyjnych i dokumentacja; bez zmiany statusów zamówień, wysyłek e-mail, płatności, sekretów, maintenance i wdrożeń.

- [x] Doprecyzowanie zamówienia wymagającego ręcznej obsługi: `TNB-2026-1010` to opłacone zamówienie `bank_transfer` na opublikowany materiał z dostawą `email_attachment`; zdarzenia: created → paid → access_granted → access_resent, `delivery_error=simulated`, bez `delivered_at`. Nie wysyłano ponownie pliku ani nie zmieniano uprawnień. Przed ręczną interwencją sprawdzić historię płatności bankowej i potwierdzić, czy klient otrzymał wcześniejszą wiadomość.



## Kontynuacja zamykania migracji React SPA — 2026-12-19

- [x] PR #147 scalony do main (squash: 9c866eb7e6fc09a6db327869a99a6a82f5084126): audyt gotowości produkcyjnej React SPA. Werdykt audytu: NO-GO do cutover z powodu Storage, zgodności Edge Functions, Auth/E2E i hostingu.
- [x] PR #146 scalony do main (squash: 4ac006b0796c1b47d1ce6265fa89c9b890e36e17): potwierdzono źródło poprzednich danych jako osobny projekt Supabase `dgyeadkyuguuuruzkbmu` oraz manifesty assetów R2. Projekt nie jest widoczny na aktualnie autoryzowanej integracji Supabase; nie wykonano eksportu ani zapisu.
- [x] Ponowny audyt GitHub: aktualny main jest React SPA; 61 tras React, brak plików TanStack Start runtime w `src/`, brak zależności `@tanstack/react-start`. Jedyny `editor.server.ts` jest częścią Edge Function.
- [x] Ostatni odczyt CI main przed scaleniami: build dla SHA `8270313e2a4a9d0776e5bc52f9bc64bfe1ba2939` PASS (run 50338752420). Po scaleniu PR #146/#147 wymagany jest nowy push CI dla aktualnego main.
- [ ] PR #148 ma konflikt (GitHub `mergeable_state=dirty`); nie scalać bez odświeżenia i ręcznego uzgodnienia zmian roadmapy. Jego aktualizacja dotyczy wdrożenia `tnb-library-delivery v2`, ale nie potwierdza testu runtime.
- [ ] PR #135/#136 zawierają istotne korekty dotyczące pominiętych authenticated E2E i odroczenia operatora płatności, ale ich podstawa jest starsza niż obecny main; przenieść aktualne fakty do bieżącej dokumentacji, nie scalać starych gałęzi w ciemno.
- [ ] PR #106 nie scalać w obecnej postaci: dodaje wygenerowany `package-lock.json` i zmiany CI z 11.12; trzeba rozwiązać builder CyberFolks w zgodzie z Bun i zweryfikować nowy lockfile na aktualnym main.
- [ ] PR #103/#25/#17 są starszymi, nakładającymi się próbami strony przedpremierowej/listy zapisów; porównać z aktualnym modelem przedpremiery i zamknąć duplikaty dopiero po potwierdzeniu, że nie zawierają unikalnej funkcjonalności.
- [ ] Źródło starego Supabase `dgyeadkyuguuuruzkbmu`: uzyskać autoryzowany dostęp read-only lub kompletny eksport. Aktualna integracja Supabase pokazuje wyłącznie projekt docelowy `pmdfiipontreuclfumdh`. Bez eksportu nie przenosić i nie kasować danych.
- [ ] Storage: odzyskać oryginalne binaria ze starego Storage/R2; zweryfikować bucket, ścieżkę, MIME, rozmiar i SHA-256. Nie zastępować oryginałów generowanymi obrazami.
- [ ] Edge Functions: wykonać pełne porównanie 29/29 katalogów i wdrażać wyłącznie pojedyncze, przetestowane różnice z planem rollbacku.
- [ ] Auth/E2E: przygotować odrębne konta testowe i sekrety CI poza rozmową; potwierdzić, że scenariusze user/admin wykonują się, a nie są SKIP.
- [ ] Hosting: CodeMindAI GitHub sync jest aktywny i wskazuje SHA main; autodeploy pozostaje nieskuteczny, `target_verified=false`, ostatni deploy failed z `CYBERFOLKS_SOURCE_FILE_MISSING: package-lock.json`, `files_total=0`. Nie dodawać sztucznego npm lockfile ani nie uruchamiać deployu, dopóki nie zostanie zweryfikowany target i sposób budowania Bun.
- [ ] Płatności pozostają ostatnim etapem zgodnie z decyzją właściciela; nie aktywować operatora LIVE ani nie wykonywać transakcji.
- [ ] Nie usuwać starego projektu, danych, bucketów ani archiwalnych gałęzi przed zakończeniem eksportu, walidacji parytetu, backupu i testu odtworzenia.



## Weryfikacja wdrożonej funkcji dostawy biblioteki — 2026-12-19

- [x] Odczyt Supabase potwierdza `tnb-library-delivery` ACTIVE, version 2, `verify_jwt=false` (zgodnie z konfiguracją funkcji i wewnętrznymi kontrolami).
- [x] Porównano byte-for-byte wszystkie 9 plików funkcji live z aktualnym `main`: `index.ts`, `registry.ts`, `render.ts`, `delivery-policy.ts`, `token.ts`, `deno.json`, `_shared/smtp.ts`, `_shared/library-file-access.ts`, `_shared/role-check.ts`. Wynik: 9/9 zgodnych.
- [x] PR #148 nie jest już wymagany jako źródło zmian funkcji: wdrożona wersja v2 i zgodność jej plików zostały potwierdzone bezpośrednio w produkcji. Nie wykonano dodatkowego deployu.
- [ ] Pozostaje test runtime/E2E na izolowanych danych: bezpłatny materiał, token/TTL, odmowa dostępu, uprawnienia admina i symulacja SMTP. Zgodność plików nie zastępuje testu zachowania.
- [ ] Nie przełączać poczty z trybu test na live w ramach migracji.



## Korekta stanu E2E i płatności — 2026-12-19

- [x] Potwierdzono ponownie: CI dla aktualnego main nie może być uznane za authenticated E2E PASS, jeśli sekrety kont testowych są puste i scenariusze user/admin są oznaczone SKIP. Dedykowane konta i sekrety pozostają do skonfigurowania przez właściciela w ustawieniach GitHub Actions; nie używać danych logowania produkcyjnych.
- [x] Zachowana decyzja właściciela: operator płatności LIVE pozostaje ostatnim etapem, po uruchomieniu i weryfikacji React SPA na produkcji. Do tego czasu bez produkcyjnych kluczy operatorów, webhooków LIVE, obciążeń i zwrotów.


## Kontrola otwartych PR i blokery uruchomienia — 2026-12-19
- [x] Zamknięto wszystkie otwarte PR-y repozytorium: #108, #106, #103, #25, #17. Żaden z nich nie został scalony. #108 zamknięto z powodu konfliktu i nierozstrzygniętego driftu migracji; #106 z powodu niezgodnego kierunku package-lock vs bun.lock; #103/#25/#17 jako stare, nakładające się propozycje przedpremierowe. Stan potwierdzony ponownym odczytem GitHub: lista otwartych PR jest pusta.
- [x] CI dla commita aktualizującego roadmapę `db8e1a175a2068c71a3c89c033645fb5fc043333`: Build run #1216 zakończony sukcesem.
- [x] Zweryfikowano, że `src/routes/_authenticated/admin.tsx` ma pozycję „Poczta SMTP” w grupie „System i konfiguracja”, a `src/routeTree.gen.ts` zawiera trasę `/admin/ustawienia-email`.
- [ ] SMTP — widoczność na produkcji niepotwierdzona, ponieważ ostatni deploy nie publikuje plików. Aktualna strona ustawień nie udostępnia jeszcze bezpiecznego formularza zapisu parametrów SMTP do Vault; status dostawcy odczytuje sekrety środowiskowe Edge Functions. Wymaga implementacji serwerowego zapisu do Supabase Vault, endpointu admin-only, formularza i testów; nie zbierać hasła w przeglądarce ani w logach.
- [ ] E2E pełnych ról — nie wykonano. Diagnostyczny browser CodeMindAI odrzucił uruchomienie z powodu polityki projektu `browser_requires_unrestricted_project_policy`. Brak autoryzowanych kont testowych/sesji dla gościa, użytkownika, administratora i superadministratora. Testów nie wolno oznaczać jako PASS na podstawie samych testów jednostkowych.
- [ ] Migracja starego Supabase — z dostępnych integracji widoczny jest wyłącznie projekt docelowy `pmdfiipontreuclfumdh`; stary projekt `dgyeadkyuguuuruzkbmu` nie jest dostępny. Nie można wykonać kopii tabel, Storage ani migracji danych bez dostępu read-only do starego projektu lub kompletnego eksportu. Nie usuwać ani nie nadpisywać danych docelowych.
- [ ] Produkcyjny deploy React SPA — autodeploy nadal skonfigurowany na tryb build, target `tatanabacznosci/dist`, ale `target_verified=false`; ostatnie próby kończą się `CYBERFOLKS_SOURCE_FILE_MISSING: package-lock.json`. Projekt używa `bun.lock`; nie dodawać sztucznego npm lockfile. Nie uznawać aplikacji za wdrożoną, dopóki nie zostanie poprawiony i zweryfikowany mechanizm buildu/transferu.


## Kontynuacja SMTP i dostawy — 2026-12-19

- [x] PR #151: formularz superadmina i zapis konfiguracji SMTP w Supabase Vault; migracja `tnb_smtp_vault_management` jest zastosowana w projekcie docelowym.
- [x] Poprawiono obsługę wartości SSL/TLS zwracanej przez Vault oraz walidację portu w formularzu.
- [x] Wysyłka i ponawianie powiadomień korzystają z adresu nadawcy przechowywanego razem z konfiguracją SMTP w Vault; usunięto rozjazd z historycznym `email_settings.sender_local_part/domain`.
- [x] PR #151 scalony metodą squash do `main` jako commit `351e99698987936246a59a86f72e2f2ca5331b67`; HEAD PR `7af4cf4b6486bd7528dcc80cfbc89f7a0392e6c0`. Wszystkie 30 zadań CI dla PR zakończyło się sukcesem.
- [x] `tnb-notifications` wdrożono z `main` do Supabase `pmdfiipontreuclfumdh`: aktywna wersja 2, `verify_jwt=true`. Odczyt po wdrożeniu potwierdził obecność `configureSmtp`, RPC Vault `tnb_smtp_get_config`, obsługę `smtpSender` i plików współdzielonych SMTP/role-check.
- [ ] Pozostaje runtime/E2E z autoryzowanym kontem superadmina i skonfigurowanym SMTP; bez zgody nie wysyłać wiadomości. Weryfikacja plików i aktywnej wersji nie potwierdza jeszcze połączenia z serwerem pocztowym.
- [ ] Autodeploy React SPA nadal nie działa: target CyberFolks ma `target_verified=false`, a builder oczekuje `package-lock.json`, którego repo celowo nie zawiera (projekt używa `bun.lock`). Nie dodawać sztucznego lockfile; wymagane jest zweryfikowanie targetu i zgodnego z Bun sposobu publikacji.
- [ ] Archiwum multimediów z 2026-12-19 pozostaje do bezpiecznego importu do Storage po porównaniu manifestu, bucketów, ścieżek i SHA-256. Nie nadpisano żadnego obiektu ani referencji.


## Zamknięcie PR #151 i wdrożenie SMTP — 2026-12-20

- [x] PR #151 przeszedł wszystkie 30 zadań CI (run #1231, conclusion: success) i został scalony do `main` metodą squash; commit: `351e99698987936246a59a86f72e2f2ca5331b67`.
- [x] Funkcja Supabase `tnb-notifications` wdrożona z plików aktualnego `main`; aktywna wersja 2, `verify_jwt=true`. Potwierdzono odczytem produkcyjnym: `configureSmtp`, pobieranie konfiguracji przez `tnb_smtp_get_config`, użycie nadawcy z Vault oraz obecność współdzielonych modułów SMTP i kontroli ról.
- [x] Workflow CI dla commita dokumentacji `212f08513633e8ccff3487ae55e68624e996d7db` zakończył się sukcesem (run #50626507289): build, edge-payment-helper-tests i wszystkie 29 kontroli typów Edge Functions PASS.
- [ ] Runtime SMTP nadal wymaga wprowadzenia prawidłowych danych przez superadministratora i testu połączenia. Nie wykonano wysyłki testowej ani rzeczywistej.
- [ ] Autodeploy React SPA nadal zablokowany: `target_verified=false`, błąd źródła CyberFolks `package-lock.json` przy repo opartym na `bun.lock`. Nie deklarować wdrożenia strony na podstawie samego merge.


## Ponowna kontrola buildu i autodeploy — 2026-12-20

- [x] Potwierdzono w GitHub: `package-lock.json` nie istnieje na `main`, `bun.lock` istnieje; nie odtwarzać npm lockfile.
- [x] CI dla aktualnego commita `212f08513633e8ccff3487ae55e68624e996d7db` zakończone sukcesem: build, edge-payment-helper-tests i 29/29 kontroli typów Edge Functions.
- [x] CodeMindAI GitHub sync wskazuje ten sam SHA jako zsynchronizowany; audyt manifestu źródeł na CyberFolks ma status `ok`.
- [ ] Autodeploy nadal nie działa: ostatnia próba 2026-12-20 12:57 UTC zakończyła się `CYBERFOLKS_SOURCE_FILE_MISSING: package-lock.json`, `files_total=0`. Ustawienie `source_mode=build` nadal uruchamia builder npm. `target_verified=false` blokuje zmianę trybu dostawy przez dostępne API ustawień; nie zmieniać ustawień z pominięciem walidacji targetu.
- [ ] Wymagana operacja: zweryfikować/odblokować istniejący target CyberFolks w panelu połączenia, następnie przełączyć dostawę na gotowy katalog `dist` (tryb `dir`, źródło `dist`) albo na jawne ścieżki artefaktu i wykonać deploy. Nie przywracać `package-lock.json`.
- [ ] Po publikacji sprawdzić HTTP/HTTPS, index.html, assety JS/CSS, fallback SPA dla głębokich tras i zgodność wdrożonego SHA/manifestu. Do tego czasu React SPA nie jest potwierdzone na produkcji.


### Diagnostyka środowiska CodeMindAI — 2026-12-20 21:29 UTC

- [x] Uruchomiono istniejącą, bezpieczną Native Action preflight (run `1bd1b5e1-b8d6-4bc6-950d-8ff9dc2ecdbf`): projekt `tnb-react-spa`, build `vite build`, obecny `bun.lock`, test i typecheck skonfigurowane.
- [x] Preflight potwierdził Node.js `v22.24.0` i brak Bun (`BUN_MISSING`) w izolowanym workerze. Action nie wykonuje SSH ani publikacji.
- [ ] Nie ma dostępnej Native Action instalującej/uruchamiającej Bun ani weryfikującej target CyberFolks. App-core runner health/release endpoints zwracają `admin_required` w obecnym kontekście.
- [ ] Wymaga rozwiązania na poziomie środowiska runnera i dostępu administracyjnego do konfiguracji targetu. Nie zmieniać lockfile ani nie tworzyć `server.js` zastępczego.


### Ujednolicenie środowisk i produkcji — kontynuacja 2026-12-20 22:10 UTC

- [x] Potwierdzono, że CodeMindAI jest zsynchronizowany z GitHub `main`, commit `930e3e67ddb66d1eb462a563b45efd239fd8478b`.
- [x] Otworzono podgląd CodeMindAI. Jest uruchamiany przez środowisko Vite/esbuild-wasm; sam podgląd nie stanowi publikacji na CyberFolks ani potwierdzenia wersji produkcyjnej.
- [x] Potwierdzono ponownie, że autodeploy CyberFolks ma `target_verified=false`, tryb `build`, a ostatnia próba nie wysłała żadnych plików (`files_total=0`) z błędem braku `package-lock.json`.
- [ ] Podgląd aplikacji przez izolowany browser został zablokowany polityką projektu (`browser_requires_unrestricted_project_policy`); nie uzyskano z niego obrazu działającej aplikacji.
- [ ] Produkcja `tatanabacznosci.pl` nie została jeszcze porównana pod kątem HTML/assetów z podglądem CodeMindAI. Nie można zatem wskazać konkretnego hasha starego frontendu produkcji.
- [ ] Następny etap wykonawczy: odblokować i zweryfikować target CyberFolks oraz dostarczyć statyczny build `dist` z aktualnego `main`; następnie sprawdzić domenę główną, zasoby i fallback tras SPA. Nie zmieniać Supabase ani nie przywracać `package-lock.json`.
