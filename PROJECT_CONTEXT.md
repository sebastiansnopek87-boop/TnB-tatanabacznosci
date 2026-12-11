# TNB — Project Context i aktualny stan prac

> Dokument wejściowy dla GPT, Lovable i osób kontynuujących rozwój. Przed każdą pracą sprawdź ten plik, `roadmap.md`, właściwe dokumenty w `docs/` oraz aktualny stan GitHub/Supabase. Ten dokument opisuje ostatni potwierdzony stan, a nie zastępuje bieżącej weryfikacji.

**Stan dokumentacji:** 2026-12-11  
**Repozytorium:** `sebastiansnopek87-boop/TnB-tatanabacznosci`  
**Gałąź docelowa:** `main`  
**Ostatni znany commit main:** `c19020082d8f29585d0efc40bbc2f3d20e1c3fcf` (merge PR #110)  
**Cel nadrzędny:** kompletna, stabilna aplikacja TNB działająca jako React SPA, z zachowaniem funkcjonalności, bezpieczeństwa i zgodności integracji produkcyjnych.

## 1. Zasady prowadzenia projektu

1. Zachowuj istniejące działanie aplikacji. Każda migracja musi mieć testy kontraktowe/regresyjne i potwierdzony CI.
2. Nie usuwaj kodu legacy, middleware ani mechanizmów rollbacku, dopóki wszystkie zależności i przypadki testowe nie mają bezpiecznego odpowiednika.
3. Nie wykonuj zmian produkcyjnych w Supabase, płatnościach, RLS, uprawnieniach, sekretach, cronach ani Edge Functions bez wyraźnej zgody właściciela.
4. Nie uruchamiaj produkcyjnego `push`, migracji ani publikacji na podstawie samego faktu, że CI jest zielone. Wymagana jest osobna, jednoznaczna zgoda.
5. Nie używaj `apply_migration` ani ręcznych wpisów do `schema_migrations` w celu obchodzenia oficjalnego procesu migracji.
6. Przed każdą zmianą sprawdź aktualny `main`, otwarte PR-y, CI i stan produkcji. Nie zakładaj, że historyczne liczniki w roadmapie nadal są aktualne.
7. Sekrety i dane uwierzytelniające nigdy nie trafiają do kodu, logów, dokumentacji ani commitów.
8. W razie rozbieżności dokumentacji z kodem lub produkcją: zatrzymaj ryzykowną operację, wykonaj odczytowy audyt i opisz rozbieżność.

## 2. Architektura docelowa i stan React SPA

Docelowo TNB ma być w pełni działającą aplikacją React SPA. Z dotychczasowych prac wynika, że produkcyjny frontend został już przełączony na statyczny CSR:
- `index.html` i `src/main.tsx` uruchamiają React przez `createRoot` oraz TanStack Router;
- Vite buduje statyczny katalog `dist`;
- produkcyjny runtime nie korzysta już z serwerowego shellu TanStack Start;
- `src/start.ts` i `src/server.ts` zostały usunięte;
- `@tanstack/react-start` pozostawał w `devDependencies` jako pozostałość migracyjna/izolacyjna;
- wiele modułów zostało przeniesionych do adapterów przeglądarkowych `src/lib/api/*` i Supabase Edge Functions.

**Ważne rozróżnienie:** przełączenie frontendu na statyczne React SPA nie oznacza automatycznie zakończenia całej migracji. Pozostawały legacy pliki `*.functions.ts` / `*.server.ts`, middleware i testy historycznie związane z TanStack Start. Liczniki zapisane w starszych sekcjach `roadmap.md` odnoszą się do dat z listopada i nie mogą być traktowane jako aktualny stan. Przed kolejnym usuwaniem kodu należy ponownie policzyć pliki na aktualnym `main`, prześledzić importy, testy i zależności.

### Kryteria zakończenia migracji

- brak TanStack Start w produkcyjnym runtime i w zależnościach, które nie są już potrzebne;
- brak aktywnych wywołań UI do handlerów Start;
- wszystkie potrzebne operacje obsługiwane przez stabilne adaptery API/Edge Functions lub świadomie pozostawione trasy infrastrukturalne;
- testy nie importują przypadkowo usuwanych handlerów; testy kontraktowe pokrywają rzeczywiste adaptery i Edge;
- bezpiecznie usunięte osierocone moduły i middleware po potwierdzeniu braku zależności;
- build, typecheck, lint, testy, smoke test tras głębokich i skan artefaktu produkcyjnego przechodzą;
- wdrożenie statycznego `dist` na docelowym hostingu potwierdzone testami odświeżania tras, logowania, OAuth i przepływów zakupowych;
- regresja gościa, użytkownika, moderatora, administratora i superadministratora w uzgodnionym środowisku testowym.

## 3. Moduły i obszary

Aplikacja obejmuje m.in. publiczną stronę i CMS/Visual Builder, konta i role, Moje TNB, społeczność, artykuły, bibliotekę materiałów, podcast i Głos TNB, spotkania, konsultacje, newsletter, powiadomienia, multimedia, AI redakcyjne, administrację/Centrum Kontroli oraz płatności i zamówienia.

Migracje wielu obszarów do adapterów `src/lib/api/*` i Supabase Edge Functions oraz testy kontraktowe są opisane chronologicznie w `roadmap.md`. Nie uznawaj testu kontraktowego za pełny test E2E: rzeczywiste scenariusze użytkownika, uploady, wysyłka e-maili, publikacje i operacje płatnicze wymagają osobnego potwierdzenia.

### Płatności i zamówienia

Płatności P24, Tpay i PayU mają pozostać w architekturze React SPA + adaptery/Edge Functions. Weryfikacja podpisów i potwierdzeń operatorów pozostaje po stronie serwerowej/Edge. Nie przenoś sekretów ani weryfikacji podpisów do przeglądarki. Zachowaj idempotencję, obsługę ponowień i spójność statusów zamówień. Architektura checkout/idempotency/outbox jest opisana w:
- `docs/architecture/checkout-idempotency-delivery-outbox.md`
- `docs/architecture/payment-provider-extensibility.md`
- `docs/migration/orders-idempotency-outbox-audit.md`
- `docs/operations/library-delivery-outbox.md`

Nie generuj rzeczywistych płatności ani zamówień testowych w produkcji bez osobnej zgody i uzgodnionej procedury.

## 4. Supabase — stan i bezpieczeństwo

Ostatni udokumentowany stan projektu produkcyjnego:
- Project ref: `pmdfiipontreuclfumdh`
- Region: `eu-west-3`
- PostgreSQL: 17.11
- Ostatnio raportowany stan: `ACTIVE_HEALTHY`

Według ostatniego uzgodnienia z 2026-12-11 produkcja miała 71 wersji w historii migracji, a repozytorium 72 pliki SQL. Jedyną brakującą w produkcyjnej historii wersją była `20261201043000`. Przed działaniem ponownie sprawdź listę migracji i pliki na aktualnym `main`.

### Migracja SECURITY DEFINER

- PR #102 scalony wcześniej: `20261201043000_harden_security_definer_temp_search_path.sql`.
- Migracja ustawia `pg_temp` na końcu `search_path` 19 funkcji `SECURITY DEFINER`.
- PR #108 przygotował dokumentację pre-deploy i rollback: `docs/operations/tnb-security-definer-pg-temp-predeploy-2026-12-11.md`.
- PR #109 uzgodnił historię migracji checkout/outbox oraz dodał kontrolę replay i snapshoty katalogów.
- PR #110 dodał kontrolowany workflow GitHub Actions `.github/workflows/supabase-deploy-migration.yml`.

**Stan wdrożenia na 2026-12-11:** migracja nie została potwierdzona jako wdrożona na produkcji. Właściciel ma uruchomić workflow ręcznie w trybie `dry-run`, ponieważ dostępne narzędzie GitHub w poprzedniej sesji nie udostępniało wywołania `workflow_dispatch`. Nie ma potwierdzonego numeru runu ani logów dry-run. Nie uruchamiać `push`.

Parametry uzgodnionego dry-run:
- Workflow: **Supabase production migration deploy**
- `mode=dry-run`
- `commit=83ec7ce30df59645b64a4b1b1d6ef499ff076139`
- oczekiwana dokładnie jedna migracja: `20261201043000`

Po wykonaniu dry-run należy zachować numer runu i pełne logi kroków:
- `Verify checkout and CLI version`
- `List linked migration history`
- `Run linked database push dry-run`
- `Require exactly the approved migration`

Dopiero po analizie wyników właściciel może zdecydować o osobnym uruchomieniu trybu `push`. Bez tej decyzji push jest zabroniony.

### Kontrole i rollback

Przed wdrożeniem istnieje zapisany baseline RPC, Security Advisors, konfiguracji cron i outbox. Szczegóły oraz rollback SQL znajdują się w dokumencie pre-deploy wymienionym wyżej. Po ewentualnym wdrożeniu wykonać uzgodnione testy A–E i porównać wyniki z baseline. W razie odchylenia przerwać dalsze działania i zastosować zatwierdzoną procedurę rollback. Nie modyfikować crona, sekretów, RLS ani innych funkcji w ramach tej migracji.

## 5. Ostatnie potwierdzone zmiany GitHub

| PR | Stan | Zakres |
|---|---|---|
| #102 | scalony | Hardening `search_path` funkcji SECURITY DEFINER; migracja oczekuje na kontrolowane wdrożenie produkcyjne |
| #108 | według ostatniego zapisu otwarty/niescalony | Dokumentacja pre-deploy, baseline i rollback dla migracji #102 |
| #109 | scalony | Uzgodnienie historii migracji checkout/outbox, replay CI i snapshoty katalogów |
| #110 | scalony | Workflow kontrolowanego deployu migracji Supabase; merge commit `c19020082d8f29585d0efc40bbc2f3d20e1c3fcf` |

Dla PR #110 właściciel potwierdził zielone wyniki Build #1065 i Supabase migration replay #180 dla commita `06665f8acb2cad98115837b0388a521589caca9f`. PR scalono metodą merge. Samo scalenie workflow nie uruchamia produkcyjnej migracji.

## 6. Najbliższe zadania

1. Uruchomić ręcznie workflow `Supabase production migration deploy` z parametrami dry-run opisanymi w sekcji 4.
2. Zachować numer runu oraz pełne logi czterech wskazanych kroków; ocenić, czy kontrola wykryła dokładnie migrację `20261201043000`.
3. Zatrzymać się i uzyskać osobną decyzję właściciela. Nie wykonywać push samodzielnie.
4. Po zamknięciu wątku migracji wrócić do React SPA: odświeżyć inwentaryzację legacy na aktualnym `main`, uporządkować otwarte testy/regresje i kontynuować bezpieczne usuwanie pozostałości Start.
5. Potwierdzić na docelowym hostingu pełny runtime statycznego SPA i rzeczywiste krytyczne ścieżki użytkownika, w szczególności logowanie, OAuth, checkout, płatności, zamówienia i dostarczanie biblioteki.
6. Aktualizować roadmapę i kontekst po każdym scalonym PR oraz po każdej istotnej weryfikacji produkcyjnej.

## 7. Jak aktualizować dokumentację po każdej pracy

Po każdym etapie:
- dopisz datę, PR, commit i krótki zakres do `roadmap.md`;
- zaznaczaj `[x]` tylko po wykonaniu i potwierdzeniu; pracę częściową oznaczaj jako częściową, a blokady jako `[ ]`;
- zapisuj dokładne komendy/testy i wynik CI, ale nie wpisuj sekretów ani danych osobowych;
- rozdzielaj: kod scalony, testy zaliczone, wdrożenie produkcyjne i E2E — to cztery różne statusy;
- aktualizuj ten plik, jeśli zmieniły się architektura, stan produkcji, krytyczne decyzje, blokady lub następne kroki;
- nie usuwaj starych wpisów historycznych bez potrzeby; dodawaj nowy, datowany stan bieżący, a nieaktualne liczniki oznaczaj jako historyczne;
- każda zmiana dokumentacji powinna trafić do GitHub i być dostępna na `main`, żeby GPT i Lovable korzystały z tego samego źródła.

## 8. Dokumenty źródłowe

- `roadmap.md` — szczegółowa historia i lista zadań.
- `docs/migration/legacy-runtime-inventory.md` — inwentaryzacja legacy.
- `docs/migration/react-spa-final-cutover-audit-2026-12-01.md` — audyt przełączenia React SPA.
- `docs/migration/react-spa-parity-baseline.md` — baseline parytetu SPA.
- `docs/migration/supabase-migration-reconciliation.md` — uzgodnienie historii migracji.
- `docs/migration/production-edge-parity-audit-2026-12-09.md` — parytet Edge Functions.
- `docs/operations/tnb-security-definer-pg-temp-predeploy-2026-12-11.md` — procedura migracji SECURITY DEFINER, baseline i rollback.
- `docs/architecture/checkout-idempotency-delivery-outbox.md` — checkout i dostarczanie.
- `docs/production-rollout-checklist.md` oraz `docs/release/tnb-production-runbook.md` — wdrożenia.

---
Ten plik jest punktem startowym i podsumowaniem. Przy decyzjach operacyjnych zawsze pierwszeństwo ma świeży, odczytowo zweryfikowany stan repozytorium, CI i Supabase, a działania produkcyjne wymagają zgody właściciela.
