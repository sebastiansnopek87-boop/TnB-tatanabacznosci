# Roadmap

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
- [x] Usunięto legacy handlery TanStack Start: komentarze gościnne (#39), newsletter (#40), newsletter artykułów (#41), rekomendacje (#42), kontakt (#43), podcast (#44) oraz szablony (#47). Każdy etap miał test kontraktowy i CI PASS; PR #45 wydzielił wspólny schemat sekcji CMS. Stan po scaleniu: 33 pliki `*.functions.ts` / `*.server.ts` i 2 middleware nadal wymagają audytu oraz migracji testów.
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
- [x] Produkcyjny runtime odłączony od TanStack Start: Vite buduje statyczne `dist`; usunięto `src/start.ts` i `src/server.ts`, nazwę pakietu zmieniono na `tnb-react-spa`. Legacy `*.functions.ts` / `*.server.ts` pozostają jeszcze w źródłach dla testów regresyjnych i rollbacku. `@tanstack/react-start` jest wyłącznie w `devDependencies`; `nitro` i `@lovable.dev/vite-tanstack-config` zostały usunięte z manifestu i lockfile.
- [x] CI po przełączeniu: `bun install --frozen-lockfile`, `vite build`, smoke test 14 tras głębokich i `.htaccess`, `tsc --noEmit`, 98 testów jednostkowych, skan `dist` pod kątem kodu/sekretów serwerowych i lint — PASS.
- [ ] Przenieść testy logiki pozostałych modułów `*.functions.ts` do testów Supabase Edge Functions, następnie usunąć nieużywane moduły TanStack Start i samą zależność `@tanstack/react-start` z `devDependencies`. Nie usuwać modułów, dopóki ich przypadki testowe nie mają odpowiedników.
- [ ] Zweryfikować wdrożenie `dist` na CyberFolks: fallback, odświeżanie tras, logowanie, callback Instagrama i przepływy zakupowe. Następnie wykonać autoryzowane E2E gość/użytkownik/admin/superadmin.
- [ ] Reconcile the generated Supabase types and migration inventory with the live project. Current read-only check (2026-11-27): 69 migrations in Supabase vs 70 SQL files in repo; only `20261125190000_checkout_idempotency.sql` is pending in production. Apply it only through the documented backup → migration → Edge Function → CyberFolks release sequence in `docs/migration/supabase-migration-reconciliation.md`.
- [x] Consultation calendar regression tests: Warsaw winter/summer conversion, DST transition, round-trip, date arithmetic and exact 2-hour cancellation boundary; included in Vitest CI (PR #11, all checks PASS).
- [x] Added a CI isolation gate scanning the full `src/` tree: browser/runtime source cannot import legacy `*.functions.ts` / `*.server.ts` modules or the server-only Supabase admin client. The 33 remaining `*.functions.ts` / `*.server.ts` files and 2 Start middleware files are retained as isolated migration/rollback references; they are not yet deleted.
- [ ] Complete the remaining 33-file legacy inventory and 2 Start middleware files module by module: verify each operation has a matching Supabase Edge Function/API adapter and regression coverage, then remove obsolete sources and `@tanstack/react-start`. Do not remove rollback references before equivalent tests pass.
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

- [x] React SPA boundary — potwierdzono statyczny entrypoint Vite/React/TanStack Router oraz brak importów legacy w UI. Pozostaje 41 plików `.functions.ts`/`.server.ts` i 2 middleware TanStack Start (43 łącznie); `@tanstack/react-start` pozostaje w devDependencies do czasu bezpiecznego usunięcia tych modułów.
- [x] Supabase migration drift — odczytano 66 wersji migracji w aktywnym projekcie; repo zawiera 1 plik SQL, którego timestamp nie zgadza się z wpisem historii. Lista i plan uzgodnienia: `docs/migration/supabase-migration-reconciliation.md`. Nie wykonano zmian w DB.
- [ ] Supabase migration recovery — odzyskać oryginalne pliki migracji z wiarygodnego źródła lub zatwierdzić pełny baseline/snapshot; bez tego nie wdrażać nowych zmian schematu.
- [ ] React SPA completion — migracja wszystkich 43 pozostałych modułów legacy, usunięcie `@tanstack/react-start` z manifestu i lockfile, testy regresji oraz czysta instalacja.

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
- [x] Usunięto `src/lib/voice.functions.ts` i `src/lib/youtube.server.ts` z gałęzi migracyjnej. Po tym etapie pozostają 31 plików `*.functions.ts` / `*.server.ts` i 2 middleware Start; usunięcie zależności Start nastąpi dopiero po migracji wszystkich pozostałych modułów.
- [ ] Potwierdzić CI dla PR i przeprowadzić regresję Głos TNB: zgłoszenie historii, status/notatka administratora, lista filmów publicznych, synchronizacja YouTube, edycja i publikacja filmu oraz OAuth Instagram.


## React SPA migration — continuation 2026-11-27 (platform settings)
- [x] Potwierdzono produkcyjną Edge Function `tnb-platform` v5 ACTIVE; `index.ts` jest identyczny z `main`.
- [x] Potwierdzono, że ekran ustawień, efekty wizualne i widoczność modułów korzystają z adaptera `src/lib/api/platform.ts`; publiczne ustawienia i układ podcastu korzystają z bezpośredniego odczytu anon z allowlistą kolumn.
- [x] Rozszerzono test kontraktu o brakującą akcję `setPrelaunchSettings`, wszystkie 7 akcji Edge, role admin/superadmin oraz brak publicznego dostępu do pól billing.
- [x] Usunięto `src/lib/platform.functions.ts` z gałęzi migracyjnej. Pozostaje 30 plików `*.functions.ts` / `*.server.ts` oraz 2 middleware Start.
- [ ] CI i regresja panelu ustawień: zapis platformy, prelaunch, efekty wizualne, widoczność modułów, layout podcastu i odczyt bezpieczeństwa.


## React SPA migration — continuation 2026-11-27 (brand settings)
- [x] Potwierdzono produkcyjną Edge Function `tnb-brand` v4 ACTIVE; `index.ts` jest identyczny z `main`.
- [x] Potwierdzono, że panel marki korzysta z `src/lib/api/brand.ts` i Edge Function, w tym uploadu podpisanego, finalnej weryfikacji pliku oraz ograniczeń superadmin.
- [x] Test kontraktu obejmuje wszystkie 4 akcje, dokładne payloady, Bearer, błędy uprawnień, limity uploadu i granicę storage.
- [x] Usunięto `src/lib/brand.functions.ts` z gałęzi migracyjnej. Pozostaje 29 plików `*.functions.ts` / `*.server.ts` oraz 2 middleware Start.
- [ ] CI i regresja uploadu logo, favicon, obrazu OG oraz nagłówka strony na środowisku testowym.


## React SPA migration — continuation 2026-11-27 (user administration)
- [x] Potwierdzono produkcyjną Edge Function `tnb-users` v4 ACTIVE; `index.ts` jest identyczny z `main`.
- [x] Potwierdzono, że ekran zarządzania użytkownikami korzysta z `src/lib/api/users.ts` i `tnb-users` dla listy, szczegółów oraz zmian ról.
- [x] Test kontraktu zachowuje kontrolę Bearer, admin/superadmin, RPC `admin_set_user_role` i ochronę ostatniego superadministratora; usunięto zależność testu od pliku legacy.
- [x] Usunięto `src/lib/users.functions.ts` z gałęzi migracyjnej. Pozostaje 28 plików `*.functions.ts` / `*.server.ts` oraz 2 middleware Start.
- [ ] Regresja panelu użytkowników na środowisku testowym: wyszukiwanie, szczegóły konta, nadawanie i odbieranie ról z próbą ochrony ostatniego superadministratora.


## React SPA migration — continuation 2026-11-27 (articles CMS)
- [x] Potwierdzono produkcyjną Edge Function `tnb-articles` v1 ACTIVE; `index.ts` jest identyczny z `main`.
- [x] Test kontraktu obejmuje 15 wywołań Edge i 2 odczyty bezpośrednie admina z kontrolą roli/RLS; zachowuje walidację slugów, operacje trash/restore/purge, upload, ankiety i moderację komentarzy.
- [x] Usunięto `src/lib/articles.functions.ts` z gałęzi migracyjnej; test nie zależy już od pliku Start.
- [x] Po scaleniu bieżącego etapu pozostanie 27 plików `*.functions.ts` / `*.server.ts` i 2 middleware Start.
- [ ] Regresja CMS artykułów na środowisku testowym: tworzenie/edycja, publikacja, upload obrazu, ankieta, komentarze, kosz i trwałe usuwanie.


## React SPA migration — continuation 2026-11-27 (media library)
- [x] Potwierdzono produkcyjną Edge Function `tnb-media-admin` v1 ACTIVE; `index.ts` jest identyczny z `main`.
- [x] Test kontraktu obejmuje 5 akcji, Bearer, allowlistę originów, limit i MIME uploadu, weryfikację metadanych oraz fail-closed przy usuwaniu używanego pliku.
- [x] Usunięto `src/lib/media.functions.ts` z gałęzi migracyjnej; test nie zależy już od Start.
- [x] Po scaleniu etapu pozostanie 26 plików `*.functions.ts` / `*.server.ts` i 2 middleware Start.
- [ ] Regresja biblioteki mediów: filtrowanie, podgląd szczegółów, upload, finalizacja i próba usunięcia pliku wykorzystywanego przez inne moduły.


## React SPA migration — continuation 2026-11-27 (admin and control center)
- [x] Potwierdzono produkcyjną Edge Function `tnb-admin` v3 ACTIVE; pełny plik `source/index.ts` jest identyczny z `main`.
- [x] Potwierdzono, że panel administracyjny i Centrum Kontroli korzystają z `src/lib/api/admin.ts`; adapter `src/lib/api/control-center.ts` re-eksportuje dwie akcje z tego samego transportu.
- [x] Istniejący test kontraktu obejmuje wszystkie 14 akcji Edge, sesję Bearer, kontrolę admin/superadmin, walidację oraz guard nawigacyjny `getAdminStatus`.
- [x] Usunięto `src/lib/admin.functions.ts`; panel korzysta z `src/lib/api/admin.ts` i Edge.
- [ ] Przenieść test `control-center-360.test.ts` z handlerów Start na Edge `tnb-admin`, a następnie usunąć `control-center.functions.ts`.
- [x] Po scaleniu bieżącej części etapu pozostało 25 plików `*.functions.ts` / `*.server.ts` i 2 middleware Start.
- [ ] Regresja panelu i Centrum Kontroli: dashboard, wiadomości, subskrybenci, społeczność, raporty, dziennik zdarzeń, wyszukiwanie i historia.


## React SPA migration — continuation 2026-11-27 (AI editorial materials)
- [x] Potwierdzono produkcyjną Edge Function `tnb-editor-materials` v2 ACTIVE; `index.ts` jest identyczny z `main`, a moduły logic/auth są wdrożone.
- [x] Panel AI korzysta z `src/lib/api/editor-materials.ts` dla wszystkich 15 akcji; typy i reguły UI pochodzą z `src/lib/editor-materials.ts`, nie z handlera Start.
- [x] Test kontraktu sprawdza 15 akcji, Edge allowlist, server-side auth, superadmin guard i odmowę uprawnień.
- [x] Usunięto `src/lib/editor-materials.functions.ts`; test nie zależy już od Start.
- [x] Po scaleniu etapu pozostały 24 pliki `*.functions.ts` / `*.server.ts` oraz 2 middleware Start.
- [ ] Regresja AI materials: tworzenie, generowanie tekstu i obrazu, aktualizacja, wersjonowanie, status, przekazanie do publikacji.


## React SPA migration — reconciliation 2026-11-27
- [x] Uzgodniono licznik na podstawie aktualnego drzewa `main`: 24 pliki `*.functions.ts` / `*.server.ts` oraz 2 middleware Start, łącznie 26 pozostałych plików legacy.
- [x] PR #51, #52, #53, #54, #55, #56, #57 i #59 są scalone; PR #58 celowo zamknięto bez scalania, ponieważ `legal-pages.test.ts` nadal zależy od `pages.functions.ts`.
- [ ] Przenieść testy logiki Centrum Kontroli i publikacji dokumentów prawnych z handlerów Start do warstwy współdzielonej/Edge przed usunięciem odpowiednio `control-center.functions.ts` i `pages.functions.ts`.
- [ ] Kontynuować modułową migrację pozostałych 24 modułów/pliki legacy; nie usuwać `auth-middleware.ts` i `auth-attacher.ts` przed migracją wszystkich zależności.


## React SPA migration — continuation 2026-11-27 (editor AI)
- [x] Potwierdzono produkcyjną Edge Function `tnb-editor-ai` v1 ACTIVE; `index.ts` jest identyczny z `main`.
- [x] Panel asystenta redakcyjnego korzysta z `src/lib/api/editor-ai.ts` dla 15 akcji; test obejmuje dashboard, źródła, ustawienia, analizę, propozycje, role superadmin i scrubPii.
- [x] Usunięto `src/lib/editor-ai.functions.ts`; test nie zależy już od handlera Start.
- [x] Po scaleniu etapu pozostaną 23 pliki `*.functions.ts` / `*.server.ts` oraz 2 middleware Start.
- [ ] Regresja asystenta: dodawanie źródeł, ustawienia, test połączenia AI, analiza, propozycje i rozwijanie propozycji na środowisku testowym.


## React SPA migration — continuation 2026-11-27 (meetings)
- [x] Potwierdzono produkcyjną Edge Function `tnb-meetings` v2 ACTIVE; `index.ts` jest identyczny z `main`.
- [x] Adapter `src/lib/api/meetings.ts` obejmuje 16 akcji publicznych, użytkownika i administratora; Edge rozdziela ADMIN_ACTIONS/AUTH_ACTIONS, wymusza zgody, honeypot, elapsedMs i limity uploadu.
- [x] Test kontraktu zachowuje parytet 16 akcji, role, walidację i granice uploadu, bez importu Start.
- [x] Usunięto `src/lib/meetings.functions.ts`; `meetings-notify.server.ts` pozostaje do sprawdzenia zależności pozostałych modułów.
- [x] Po scaleniu etapu pozostaną 22 pliki `*.functions.ts` / `*.server.ts` i 2 middleware Start.
- [ ] Regresja spotkań: publiczna lista i szczegóły, rejestracja, zgody, odwołanie, lista uczestników, statusy, obraz i powiadomienia.


## React SPA migration — cleanup 2026-11-27 (orphaned Start helpers)
- [x] Przeszukano pozostałe moduły legacy pod kątem zależności od czterech helperów; nie znaleziono importerów.
- [x] Usunięto `instagram.server.ts`, `ai/editor.server.ts`, `ai/run-id.server.ts` i `meetings-notify.server.ts`, które pozostały osierocone po migracji Voice/YouTube, AI i Spotkań.
- [x] Rozszerzono testy kontraktowe Voice, Editor AI i Meetings o asercje braku tych helperów.
- [x] Po scaleniu pozostanie 18 plików `*.functions.ts` / `*.server.ts` oraz 2 middleware Start.
- [ ] Potwierdzić pełny CI i kontynuować migrację pozostałych modułów; middleware pozostają do czasu usunięcia wszystkich zależności.


## React SPA migration — continuation 2026-11-27 (consultations)
- [x] Potwierdzono produkcyjną Edge Function `tnb-consult` v5 ACTIVE; obsługuje wszystkie 11 akcji adaptera oraz cron `processReminders` z kontrolą `requireCron`.
- [x] Potwierdzono, że SPA używa `src/lib/api/consult.ts`; test pokrywa 11 akcji, zgody, błędy i osobne role ADMIN/AUTH.
- [x] Przeszukano pozostałe moduły; `consult.server.ts` nie miał importerów poza `consult.functions.ts`.
- [x] Usunięto `consult.functions.ts` i `consult.server.ts`; test sprawdza brak obu handlerów i obecność cron guard w Edge.
- [x] Po scaleniu etapu pozostaną 16 plików `*.functions.ts` / `*.server.ts` oraz 2 middleware Start.
- [ ] Regresja konsultacji: dostępne terminy, rezerwacja, token, konto użytkownika, anulowanie, panel admina, availability i blokowanie dat.


---

## Bieżący stan projektu — 2026-12-11 (uzupełnienie po PR #110)

> Ten wpis jest aktualnym punktem odniesienia dla dalszych prac. Starsze liczniki plików TanStack Start w sekcjach z 16–27 listopada są historyczne i nie opisują bieżącego drzewa. Przed kolejnym etapem trzeba ponownie policzyć pliki i zależności na aktualnym `main`.

### React SPA
- [x] Produkcyjny frontend przełączony na statyczny CSR: `index.html`, `src/main.tsx`, React `createRoot`, TanStack Router i Vite `dist`.
- [x] Usunięto `src/start.ts` i `src/server.ts`; produkcyjny runtime nie używa już TanStack Start.
- [ ] Dokończyć odświeżoną inwentaryzację legacy `*.functions.ts` / `*.server.ts` i middleware na aktualnym `main`; historyczne wartości 16/18/23/24/33/41 nie mogą być używane jako aktualny licznik.
- [ ] Przenieść pozostałe testy zależne od handlerów Start do testów współdzielonych/Edge, usunąć tylko potwierdzone osierocone moduły i zależność `@tanstack/react-start` dopiero po wykazaniu braku zależności.
- [ ] Potwierdzić pełną regresję krytycznych ścieżek i wdrożenie statycznego `dist` na docelowym hostingu.

### Supabase — uzgodnienie migracji i deploy
- [x] PR #109 scalony: uzgodniono historię migracji checkout/outbox, dodano replay CI oraz snapshoty katalogów CI/produkcji.
- [x] PR #110 scalony merge commitem `c19020082d8f29585d0efc40bbc2f3d20e1c3fcf`; workflow `.github/workflows/supabase-deploy-migration.yml` jest na `main`.
- [x] Build #1065 i Supabase migration replay #180 dla commita PR #110 potwierdzone przez właściciela jako zielone.
- [ ] Uruchomić workflow **Supabase production migration deploy** w trybie `dry-run`, commit `83ec7ce30df59645b64a4b1b1d6ef499ff076139`.
- [ ] Zachować numer runu i pełne logi kroków `Verify checkout and CLI version`, `List linked migration history`, `Run linked database push dry-run`, `Require exactly the approved migration`.
- [ ] Zatrzymać się po dry-run i uzyskać osobną zgodę właściciela. **Nie uruchamiać trybu `push` bez tej zgody.**
- [ ] Po ewentualnym zatwierdzonym wdrożeniu wykonać kontrole A–E i porównać je z baseline opisanym w `docs/operations/tnb-security-definer-pg-temp-predeploy-2026-12-11.md`.

### Reguła aktualizacji
Każdy scalony etap musi dopisać do roadmapy datę, PR/commit, zakres, testy i wynik CI. Oddzielnie zapisuj status kodu, CI, wdrożenia produkcyjnego i E2E. Szczegółowy kontekst, decyzje bezpieczeństwa i aktualne priorytety znajdują się w `PROJECT_CONTEXT.md`.
