# TnB React SPA — audyt przed zamknięciem migracji

Data odczytu: 2026-12-01  
Repozytorium: `sebastiansnopek87-boop/TnB-tatanabacznosci`  
Punkt odniesienia: `6eac27d03f67666950553ba176212c8dfe7839e7`  
Projekt Supabase: `pmdfiipontreuclfumdh`

## Potwierdzony stan SPA i CI

Odczyt drzewa Git dla wskazanego SHA potwierdził:
- 61 tras React w `src/routes`;
- 0 plików `*.functions.ts` i `*.server.ts` w `src/`;
- 29 katalogów funkcji Edge z entrypointami w repo;
- 29 sekcji funkcji w `supabase/config.toml`;
- 71 plików SQL w `supabase/migrations`;
- 71 pozycji w historii migracji odczytanej z projektu Supabase.

Dla aktualnego SHA PR #101 `9bf01252e899309fc221e96488d05366a40bf36e` workflow GitHub Actions `46566620742` zakończył się sukcesem. Oba zadania zakończone jako `success`:
- `build`: instalacja lockfile, build Vite, test fallbacku tras SPA, pokrycie tras i polskie fallbacki, TypeScript, granica SPA, izolacja legacy runtime, pokrycie źródeł Edge, testy checkout fingerprint, testy jednostkowe, skan builda i upload artefaktu;
- `edge-payment-helper-tests`: testy podpisów webhooków, idempotencji checkoutu, autoryzacji cron, delivery outbox, kontraktów CMS i admina oraz typowanie funkcji Edge.

Zielone CI potwierdza jakość sprawdzanych źródeł i builda. Nie potwierdza parytetu E2E, poprawności danych produkcyjnych ani działania wdrożenia na hostingu.

## Ponowny odczyt i porównanie Edge

Ponownie pobrano zawartość funkcji z projektu Supabase. Dla 11 wcześniej problematycznych funkcji odczytano pliki wdrożone, także w dwóch przypadkach, w których poprzedni odczyt nie zwrócił pliku pod prostą nazwą `index.ts`. Po normalizacji ścieżek:
- 10 z 11 entrypointów różni się od `main`;
- `tnb-newsletter/index.ts` jest zgodny z `main`;
- `tnb-admin/index.ts` został odzyskany i różni się od `main`.

| Funkcja | Wdrożony index.ts względem main |
|---|---|
| `tnb-pages` | różny |
| `tnb-library-admin` | różny |
| `tnb-library-delivery` | różny |
| `tnb-orders` | różny |
| `tnb-contact` | różny |
| `tnb-notifications` | różny |
| `tnb-payments` | różny |
| `tnb-consult` | różny |
| `tnb-article-newsletter` | różny |
| `tnb-admin` | różny |
| `tnb-newsletter` | zgodny |

Pozostałe 18 funkcji miało zgodny entrypoint w poprzednim porównaniu. Łącznie aktualny obraz porównania entrypointów to 19 zgodnych i 10 rozbieżnych z 29 funkcji.

### Pełniejsze porównanie plików płatności i zamówień

Wykonano porównanie wszystkich plików zwróconych przez API dla `tnb-orders` i `tnb-payments`:

| Funkcja / plik | Wynik |
|---|---|
| `tnb-orders/index.ts` | różny (wdrożony 31 866 znaków, repo 44 472) |
| `tnb-orders/providers.ts` | zgodny |
| `tnb-orders/registry.ts` | zgodny |
| `tnb-orders/render.ts` | zgodny |
| `tnb-orders/deno.json` | zgodny |
| `tnb-payments/index.ts` | różny (wdrożony 22 109 znaków, repo 23 818) |
| `tnb-payments/providers.ts` | różny (wdrożony 13 879 znaków, repo 12 496) |
| `tnb-payments/registry.ts` | zgodny |
| `tnb-payments/render.ts` | zgodny |
| `tnb-payments/deno.json` | zgodny |

W repozytorium `tnb-orders/index.ts` korzysta z dodatkowych mechanizmów: fingerprintu checkoutu, trwałej kolejki dostarczeń, walidacji cron i SMTP. Wdrożony entrypoint ma starszą, krótszą implementację i nie zawiera tych importów. W repozytorium `tnb-payments/index.ts` występują dodatkowe zabezpieczenia webhooków i jawny fail-closed przełącznik `TNB_PAYMENTS_OPERATIONS_ENABLED`; tych elementów nie ma w odczytanym wdrożonym entrypoincie. Różni się też adapter `providers.ts`.

To jest istotny drift funkcjonalny i bezpieczeństwa, nie kosmetyczna różnica. Nie można jednak zakładać, że proste wdrożenie aktualnych plików jest bezpieczne: trzeba przeanalizować cały katalog, zależności współdzielone, zmienne środowiskowe, schematy tabel, kontrakty frontendowe i zachowanie istniejących zamówień. Nie wykonywano deployu ani testów transakcyjnych.

Dla pozostałych rozbieżnych funkcji potwierdzono różnice entrypointów, ale pełne porównanie ich katalogów, zależności i ustawień pozostaje do wykonania. API odczytu zwraca pliki wdrożone, lecz nazwy ścieżek dla `tnb-admin` i `tnb-newsletter` zawierają prefiksy techniczne; po normalizacji można porównać właściwe entrypointy. Nie wolno uznawać samego zgodnego `index.ts` za zgodność całego katalogu.

## Stan danych odczytany z projektu Supabase

Odczyt wybranych liczników (bez zmian w bazie):

| Tabela / zasób | Liczba |
|---|---:|
| `site_pages` | 0 |
| `articles` | 0 |
| `library_items` | 0 |
| `podcast_episodes` | 0 |
| `meetings` | 0 |
| `community_posts` | 0 |
| `contact_messages` | 0 |
| `newsletter_subscribers` | 1 |
| `auth.users` | 1 |
| `storage.objects` | 4 |

Sześć prywatnych bucketów Storage: `article-images`, `library-files`, `media`, `meeting-images`, `page-images`, `podcast-files`.

W tym projekcie nie ma obecnie rekordów CMS, artykułów, biblioteki, podcastu, spotkań ani społeczności. Nie wolno uznać migracji treści za zakończoną ani wypełniać tabel danymi demonstracyjnymi. Trzeba ustalić właściwe źródło poprzedniej aplikacji, wykonać kopię, przenieść rekordy i pliki oraz porównać liczbę rekordów i sumy kontrolne. Nie wykonano zapisów ani kasowania danych.

## Płatności — zakres zaakceptowany dla etapu SPA

Dane sprzedawcy, sekrety i konfiguracja operatorów mają być uzupełniane po przeniesieniu aplikacji na produkcję. Przed cutover wymagane są:
- kompletne UI administracyjne i checkout w React SPA;
- komunikacja przez SPA i Supabase Edge Functions;
- brak sekretów operatorów w przeglądarce;
- obsługa statusów, błędów i bezpiecznego powrotu z checkoutu;
- idempotencja zamówień i webhooków oraz weryfikacja podpisów;
- czytelny status „oczekuje na konfigurację” dla niepodłączonych operatorów;
- brak transakcji rzeczywistych, aktywacji LIVE i prób obciążenia przed konfiguracją po wdrożeniu.

Migracje `checkout_idempotency` i `library_delivery_outbox` istnieją w historii Supabase. To nie dowodzi, że wdrożone funkcje Edge korzystają z aktualnych mechanizmów.

## Hosting i synchronizacja

Odczyt CodeMindAI wskazuje:
- automatyczny deploy wyłączony;
- skonfigurowany i wcześniej zweryfikowany cel CyberFolks: `tatanabacznosci/dist`;
- ostatni zapisany deployment zakończony 23.11.2026 (192/192 pliki), a nie aktualny build PR #101;
- synchronizacja GitHub ↔ CodeMindAI wskazuje SHA `6eac27d...`, podczas gdy PR #101 zawiera nowszy commit i nie jest scalony.

Nie włączono deployu ani synchronizacji push/pull. Obecny stan nie potwierdza opublikowania aktualnej paczki SPA.

## Pozostałe bramki przed ukończeniem migracji

1. Dokończyć porównanie całych katalogów wszystkich rozbieżnych funkcji Edge, wraz z zależnościami `_shared`, plikami `deno.json`, ustawieniami JWT i wymaganymi env; ustalić, które różnice są celowymi poprawkami produkcyjnymi.
2. Przygotować bezpieczny staging i testy kontraktowe/E2E przed jakimkolwiek wdrożeniem Edge, szczególnie dla płatności, zamówień, dostawy materiałów, CMS i admina.
3. Odzyskać oryginalne grafiki z oficjalnych zasobów projektu, sprawdzić format, rozmiar i SHA-256; nie zastępować ich grafikami generowanymi.
4. Odzyskać oryginalną zawartość i pliki poprzedniej aplikacji; obecny projekt Supabase ma puste tabele treści.
5. Przeprowadzić macierz testów funkcjonalnych dla gościa, użytkownika, admina i superadmina, w tym deep links, odświeżanie, back/forward, formularze, uploady, bibliotekę, CMS, artykuły, podcast, spotkania, społeczność i zamówienia.
6. Wykonać porównanie wizualne desktop/mobile z poprzednią aplikacją na tych samych widokach.
7. Zweryfikować aktualny build statyczny na docelowym hostingu: routing SPA, nagłówki, cache, MIME, fallback i ścieżki assetów.
8. Wykonać backup, próbę odtworzenia i plan rollbacku przed przełączeniem ruchu.
9. Po cutover sprawdzić ścieżki produkcyjne i dopiero wtedy skonfigurować operatorów płatności.

## Zasady bezpieczeństwa

- Nie resetować podłączonego projektu Supabase.
- Nie wykonywać importu danych bez ustalenia źródła i kopii zapasowej.
- Nie wdrażać funkcji Edge bez porównania całego katalogu i testów.
- Nie włączać płatności LIVE i nie zmieniać sekretów na etapie migracji SPA.
- Nie scalać starych PR-ów ani draftów bez aktualizacji do bieżącego main i audytu diff.
- Zielone CI nie potwierdza parytetu funkcjonalnego ani gotowości produkcyjnej.

## Dodatkowy przegląd bezpieczeństwa Supabase

Odczyt Supabase Database Linter przez `get_issues(type=all, severity=warning)` zwrócił kompletne wyniki kontroli security/performance/health. Wśród ostrzeżeń:
- 8 funkcji `SECURITY DEFINER` dostępnych dla roli `anon`;
- 13 funkcji `SECURITY DEFINER` dostępnych dla `authenticated`;
- 94 polityki RLS z wywołaniami auth/current_setting, które mogą być niepotrzebnie ewaluowane dla każdego wiersza;
- 10 przypadków wielu permissive policies dla tej samej roli i akcji;
- wyłączona ochrona haseł przed wyciekami w Supabase Auth;
- rozszerzenie `pg_net` zainstalowane w schemacie `public`.

Wśród funkcji widocznych w ostrzeżeniach są m.in. `article_is_public`, `article_stats`, `community_feed`, `community_feed_filtered`, `community_post_stats`, `community_search`, `community_sector_counts`, `library_can_read`, `has_role` i `ensure_my_identity`. Samo ostrzeżenie o dostępności nie dowodzi podatności: część RPC może być celowo publiczna, a funkcje `SECURITY DEFINER` mogą mieć poprawne ograniczenia wewnętrzne. Każdą trzeba sprawdzić pod kątem `search_path`, weryfikacji `auth.uid()`, walidacji parametrów i zakresu zwracanych danych przed zmianą grantów lub trybu wykonania.

Nie zmieniono żadnych grantów, polityk RLS, funkcji SQL, ustawień Auth ani rozszerzeń. Następny krok to analiza definicji tych funkcji i migracji źródłowych, a potem przygotowanie minimalnych poprawek w migracjach repo oraz testów uprawnień anon/authenticated/admin.

### Weryfikacja ostrzeżeń SECURITY DEFINER — kontrola grantów i definicji

Wykonano dodatkowy odczyt definicji 13 RPC wskazanych przez linter oraz rzeczywistych grantów. Wyniki istotnie doprecyzowują wcześniejsze ostrzeżenia:
- schemat `public` nie daje uprawnień CREATE rolom `anon`, `authenticated` ani `service_role`;
- wszystkie sprawdzone funkcje mają jawne `search_path=public`;
- funkcje dostępne dla gości mają jawnie przyznane EXECUTE rolom `anon` i/lub `authenticated`, a nie pozostawiony domyślny grant dla roli `PUBLIC`;
- `article_poll_open`, `community_post_visible`, `ensure_my_identity`, `has_role` i `set_my_display_mode` nie są wykonywalne przez `anon`;
- `has_role(_user_id, _role)` wymaga, aby przekazany identyfikator był równy `auth.uid()`, więc użytkownik nie może sprawdzić roli innego konta przez zmianę argumentu;
- `community_feed` ogranicza feed gościa do opublikowanych wpisów publicznych, a dla zalogowanego użytkownika stosuje osobne warunki;
- `library_can_read` zwraca jedynie decyzję dostępu do konkretnej pozycji, a nie jej treść lub plik.

Źródłowe migracje repo potwierdzają, że jest to zamierzone zachowanie: `0060_security_definer_execution_hardening` odbiera PUBLIC wykonanie funkcji serwerowych i ogranicza wybrane RPC, a `harden_public_rpc_execute_grants` jawnie przywraca wybrane publiczne RPC dla `anon/authenticated`, jednocześnie sprawdzając brak grantów PUBLIC. W efekcie ostrzeżenie lintera o funkcjach SECURITY DEFINER dostępnych dla anon/authenticated nie jest samo w sobie dowodem błędu ani powodem do odbierania dostępu. Masowe REVOKE mogłoby zepsuć publiczny feed, statystyki i odczyt biblioteki.

Pozostaje jednak osobny przegląd: testy negatywne RPC dla anonimowego użytkownika, zwykłego użytkownika i administratora; weryfikacja bezpiecznego search_path także względem `pg_temp`; przegląd funkcji i triggerów spoza tej listy. Nie wykonano zmian w bazie.


### Potwierdzony test shadowingu przez pg_temp i poprawka PR #102

Dnia 2026-12-01 wykonano kontrolowany test w transakcji z rolą `anon`. Przy istniejącym `search_path=public` utworzono tymczasowe tabele o nazwach używanych przez `community_feed()`, w tym `community_posts`, i wstawiono marker `TEMP_SHADOW_PROBE`. RPC zwróciło ten marker z tabeli tymczasowej. Transakcję zakończono `ROLLBACK`; nie pozostały żadne zmiany danych.

Powtórzono test po tymczasowym ustawieniu `search_path=public, pg_temp` dla funkcji. Wynik `shadow_rows_visible=0` potwierdził, że tabela tymczasowa nie przejęła odczytu. Role `anon` i `authenticated` mają uprawnienie TEMP na bazie, mimo że nie mają CREATE w schemacie `public`. To potwierdza możliwość shadowingu w funkcjach SECURITY DEFINER, które używają niekwalifikowanych nazw relacji i nie umieszczają `pg_temp` jawnie na końcu ścieżki.

Przygotowano osobny PR #102: https://github.com/sebastiansnopek87-boop/TnB-tatanabacznosci/pull/102. Migracja ustawia `pg_temp` na końcu ścieżki 19 publicznych funkcji SECURITY DEFINER; dla `admin_media_objects()` zachowuje schemat `storage`. Cztery funkcje z celowo pustym `search_path` pozostają bez zmian. Migracja zawiera asercję kontrolującą, że jawny `pg_temp` występuje na końcu ścieżki tam, gdzie jest ona ustawiona.

Dla commita PR #102 `1b3030880b12d3428b065c8cb7896e83bcf34606` GitHub Actions potwierdził sukces obu workflow: Build (run 46575120282) oraz Supabase migration replay (run 46575120287). Testy regresyjne wykonane ręcznie w transakcji również potwierdziły brak widoczności markera po poprawce. PR pozostaje niescalony; migracji nie wdrażano na produkcję.

### Dalsze porównanie wdrożonych funkcji Edge

Ponownie pobrano pełne listy plików wdrożonych funkcji i porównano je z plikami na `main`. Dla ośmiu pozostałych funkcji potwierdzono, że konfiguracje `deno.json` i pliki wspólne w większości są zgodne, natomiast entrypointy nadal różnią się od repozytorium:

| Funkcja | Wdrożona wersja | verify_jwt | Wynik plików |
|---|---:|---:|---|
| `tnb-pages` | 4 | false | `index.ts` i `_shared/legal-approval.ts` różne; pozostałe 4 pliki zgodne |
| `tnb-library-admin` | 2 | false | `index.ts` różny; watermark i deno.json zgodne |
| `tnb-library-delivery` | 1 | false | `index.ts` różny; registry, render i deno.json zgodne |
| `tnb-contact` | 7 | false | `index.ts` różny; deno.json zgodny |
| `tnb-notifications` | 1 | true | `index.ts` różny; registry, render i deno.json zgodne |
| `tnb-consult` | 5 | false | `index.ts` różny; registry, render i deno.json zgodne |
| `tnb-article-newsletter` | 1 | false | `index.ts` różny; registry, render i deno.json zgodne |
| `tnb-admin` | 3 | true | entrypoint różni się rozmiarem i importami; wymaga dalszego mapowania ścieżek plików wdrożonych |

Dla tych funkcji odczytane flagi `verify_jwt` odpowiadają wartościom w `supabase/config.toml` na `main`. Nie wykonano deployu. Różnice entrypointów pozostają blokadą dla bezpiecznego wdrożenia nowych wersji; wymagają diffu semantycznego, mapowania zależności oraz ustalenia, czy zawierają produkcyjne hotfixy.


### Audyt semantyczny kolejnych funkcji Edge — 2026-12-05

Ponownie pobrano wdrożone pliki dla `tnb-admin`, `tnb-contact`, `tnb-notifications`, `tnb-consult` i `tnb-article-newsletter`, a następnie porównano je z `main`. We wszystkich pięciu funkcjach zestaw rozpoznanych akcji API jest taki sam jak w repozytorium. Odczytane flagi `verify_jwt` pozostają zgodne z `supabase/config.toml`.

| Funkcja | Wersja wdrożona | verify_jwt | Dodatkowe ustalenie |
|---|---:|---|---|
| `tnb-admin` | 3 | true | Wdrożony entrypoint ma 39 097 znaków, repo 22 661. Wdrożona wersja zawiera logikę wyszukiwania i historii centrum kontroli inline; repo wydziela ją do `_shared/control-center-read.ts`. Import SMTP i kontrole ról admin/superadmin występują w obu wersjach. Nie wykazano różnicy zestawu akcji. |
| `tnb-contact` | 7 | false | Wdrożona wersja zapisuje powiadomienie w trybie testowym (komentarz w kodzie opisuje zachowanie jako przechwycenie/renderowanie do logu). Repo dodaje ścieżkę SMTP zależną od `delivery_mode` i poprawnej konfiguracji. |
| `tnb-notifications` | 1 | true | Zestaw 11 akcji i kontrole ról są zgodne. Repo importuje `sendSmtpMail` i `verifySmtp`; wdrożony entrypoint nie ma bezpośredniego importu/wysyłki SMTP. Repo zawiera dodatkową walidację połączenia przed przejściem na LIVE. |
| `tnb-consult` | 5 | false | Zestaw 12 akcji i podział uprawnień użytkownik/admin są zgodne. Wdrożona wersja rejestruje wysyłkę powiadomień w trybie testowym; repo dodaje warunkową wysyłkę SMTP. |
| `tnb-article-newsletter` | 1 | false | Zestaw 6 akcji oraz kontrola superadministratora dla wysyłki są zgodne. Repo dodaje bezpośrednią wysyłkę SMTP; wdrożony entrypoint nie importuje transportu SMTP. |

Dodatkowo odczytano repozytoryjny `supabase/functions/_shared/smtp.ts`. Moduł wymaga poprawnych sekretów, zgodnego nadawcy i obsługuje ograniczenie portów SMTP na Supabase Edge. Nie wykonano testu połączenia ani wysyłki, nie zmieniono sekretów i nie przełączono żadnej konfiguracji LIVE.

Wnioski:
- Zgodność zestawu akcji API nie oznacza zgodności zachowania operacyjnego.
- Dla kontaktu, powiadomień, konsultacji i newslettera artykułów repo zawiera ścieżki rzeczywistej wysyłki, których nie potwierdzono w wersjach wdrożonych. To zmiana wymagająca testów integracyjnych i jawnej konfiguracji po cutover.
- `tnb-admin` wygląda na refaktoryzację logiki centrum kontroli z inline do modułu współdzielonego, ale pełna równoważność wyników wyszukiwania/historii wymaga testów kontraktowych na kopii danych.
- Nie wykonano deployu, zmian w bazie, testów transakcyjnych ani rzeczywistych wysyłek. Żadna z tych różnic nie została uznana za zgodę na automatyczne wdrożenie.


### Audyt kontraktu zamówień i płatności — 2026-12-05

Porównano zestawy akcji API wdrożonych funkcji `tnb-orders` i `tnb-payments` z kodem `main`.

| Funkcja | Wersja wdrożona | verify_jwt | Różnica kontraktu |
|---|---:|---|---|
| `tnb-orders` | 1 | false | Repo dodaje akcję `processDeliveryOutbox`; wdrożona wersja jej nie zawiera. |
| `tnb-payments` | 1 | false | Zestaw 4 akcji administracyjnych jest taki sam; logika webhooków i warunków operacyjnych różni się. |

Repozytoryjny `tnb-orders` dodaje:
- fingerprint żądania checkoutu i kontrolę ponownego użycia klucza idempotencji z innymi danymi;
- obsługę trwałej kolejki dostarczania materiałów przez `claim_library_delivery_outbox` i `finish_library_delivery_outbox`;
- osobną akcję `processDeliveryOutbox`, chronioną kontrolą sekretu cron z Vault / zmiennych środowiskowych;
- rozdzielenie potwierdzenia płatności od asynchronicznego dostarczania.

Wdrożony `tnb-orders` nie udostępnia akcji `processDeliveryOutbox` i nie zawiera wskazanych mechanizmów. Jest to brak funkcjonalności operacyjnej, nie tylko refaktoryzacja. Przed cutover trzeba ustalić harmonogram wywołania outboxa, zweryfikować sekrety cron bez ujawniania ich wartości, potwierdzić istnienie i stan rekordów kolejki oraz przeprowadzić testy powtórzeń, awarii i ręcznego retry.

Repozytoryjny `tnb-payments` korzysta z `payment-webhook.ts` i `TNB_PAYMENTS_OPERATIONS_ENABLED`. W kodzie są m.in. odrzucanie nieprawidłowego podpisu (HTTP 401), deduplikacja zdarzeń webhooka przez `payment_webhook_events`, kontrola środowiska płatności względem zamówienia oraz obsługa powiadomień oczekujących na zapis referencji transakcji. Wdrożony entrypoint nie zawiera jawnego fail-closed przełącznika `TNB_PAYMENTS_OPERATIONS_ENABLED` ani tych samych zabezpieczeń w aktualnej postaci. Nie wykonano testów z operatorami i nie można zakładać, że różnice są bezpieczne.

### CI i artefakt PR #101 — 2026-12-05

Dla aktualnego commita PR #101 `b283ea9a1b1c0813693f9c7f7cf02358dad4d4f1` workflow Build nr `47510591576` zakończył się sukcesem. Oba zadania (`build` oraz `edge-payment-helper-tests`) mają status `success`; wszystkie kroki builda, testów kontraktowych i type-check zakończyły się powodzeniem.

Artefakt statycznej aplikacji:
- nazwa: `tnb-react-spa-dist-e3f97791e43477bbf8a9deaaeb9810a72ff8f255`;
- rozmiar: 1 183 591 bajtów;
- SHA-256: `25dbfa109d8a171cb224113550d898b12d6e096413632269c0cf34dde16f902e`;
- identyfikator artefaktu: `15928687223`;
- termin wygaśnięcia: 2026-12-19 10:41 UTC.

To potwierdza odtwarzalny build statyczny dla tego commita, nie wdrożenie na CyberFolks ani testy E2E działającej aplikacji. PR #101 zmienia wyłącznie dokumentację i pozostaje draft/open.


### Kontrola harmonogramów i kolejki dostarczania — 2026-12-05

Wykonano wyłącznie odczyt `cron.job` w podłączonym projekcie Supabase. Aktywne są dwa zadania:
- `tnb-consult-reminders` co 15 minut;
- `tnb-instagram-sync` co 30 minut.

Nie ma aktywnego zadania `tnb-orders` / `processDeliveryOutbox`. Sprawdzono również migrację `20261129100000_library_delivery_outbox.sql`: jej komentarz jawnie przewiduje, że worker outboxa zostanie zaplanowany ręcznie dopiero po wdrożeniu i zweryfikowaniu Edge Function. Brak harmonogramu na obecnym etapie jest więc zgodny z intencją migracji, a nie samodzielnym dowodem awarii.

Read-only liczniki w bazie:
- `library_delivery_outbox`: 0 rekordów;
- `library_orders`: 0 rekordów;
- `payment_webhook_events`: 0 rekordów.

Nie ujawniano ani nie odczytywano wartości sekretu Vault. Nie dodano harmonogramu i nie wywoływano Edge Function. Po wdrożeniu właściwej wersji `tnb-orders` trzeba utworzyć i przetestować harmonogram worker'a, dopiero po potwierdzeniu sekretu cron i monitoringu błędów. Ponieważ obecna kolejka i tabela zamówień są puste, nie ma dziś zaległych rekordów dostawy do przetworzenia w tym projekcie.

### Audyt kontraktów CMS i Biblioteki oraz Storage — 2026-12-05

Porównano wdrożone entrypointy `tnb-pages`, `tnb-library-admin` i `tnb-library-delivery` z `main` oraz adapterami React SPA.

| Funkcja | Rozpoznane akcje wdrożone / repo | Wynik |
|---|---:|---|
| `tnb-pages` | 13 / 13 | Zestaw akcji zgodny |
| `tnb-library-admin` | 11 / 11 | Zestaw akcji zgodny |
| `tnb-library-delivery` | 4 / 4 | Zestaw akcji zgodny |

Frontendowe adaptery `src/lib/api/pages.ts`, `src/lib/api/library.ts` i `src/lib/api/library-delivery.ts` kierują wywołania do tych samych nazw akcji i przekazują oczekiwane obiekty `data`. Repo zawiera testy kontraktów SPA dla stron i biblioteki oraz testy jednostkowe modułów polityki uploadu, watermarkingu, tokenów i dostawy.

Różnice semantyczne pozostają:
- `tnb-pages` w repo wydziela historię wersji, bezpieczną publikację dokumentów prawnych i publiczny odczyt do osobnych modułów. Wdrożony entrypoint ma starszą, bardziej zwartą implementację. Obie wersje rozpoznają te same akcje, ale nie wykonano testów równoważności na kopii treści.
- `tnb-library-admin` w repo wydziela reguły MIME, rozmiarów i ścieżek uploadu oraz przetwarzanie PDF. Wdrożona wersja ma starszą implementację inline. Wymaga to testów uploadu i pobierania na plikach testowych.
- `tnb-library-delivery` w repo dodaje politykę kwalifikacji bezpłatnych materiałów, honeypot/minimalny czas formularza, losowe tokeny i ich haszowanie oraz obsługę SMTP. Wdrożony entrypoint nie zawiera tych modułów. Nie wykonano testu rzeczywistej wysyłki.

### Kontrola bucketów Storage — 2026-12-05

Odczyt konfiguracji potwierdził, że buckety `library-files` i `page-images` są prywatne. Ich `file_size_limit` i `allowed_mime_types` są obecnie `NULL`, więc same ustawienia bucketów nie wymuszają ograniczeń MIME i rozmiaru. Migracja `20261115144703_0059_storage_private_buckets.sql` jawnie zakłada dostęp przez autoryzowane Edge Functions i krótkotrwałe podpisane adresy; nie tworzy polityk bezpośredniego dostępu do `storage.objects`. Odczyt `pg_policies` potwierdził brak takich polityk, a RLS tabeli `storage.objects` jest włączony. To odpowiada modelowi dostępu opartemu o signed URLs, pod warunkiem że wszystkie operacje przechodzą przez kontrolowane funkcje Edge.

Liczniki:
- `library-files`: 0 obiektów;
- `page-images`: 0 obiektów;
- `media`: 4 obiekty;
- łącznie `storage.objects`: 4 obiekty.

Wniosek: przed cutover trzeba potwierdzić, że funkcje Edge walidują typ i rozmiar przed wydaniem signed upload URL oraz ponownie sprawdzają ścieżkę i typ przy finalizacji. Repo ma testy tych reguł, ale obecna konfiguracja bucketów sama ich nie egzekwuje. Nie zmieniano bucketów, polityk ani obiektów.

### Kontrola ról i zakresu testów React SPA — 2026-12-05

Odczyt `src/routes/_authenticated/route.tsx` potwierdza, że trasy chronione wymagają prawidłowej sesji Supabase (`auth.getUser()`). Layout administratora dodatkowo wywołuje `getAdminStatus()` i nie renderuje panelu, gdy rola admin nie jest potwierdzona. Testy `admin-api.test.ts` i `users-api.test.ts` sprawdzają bearer token, odrzucanie braku sesji, odpowiedzi 403 i ograniczenie zmian ról do superadministratora. Zmiana ról ma również sprawdzane niezmienniki ostatniego superadministratora.

Drzewo repo zawiera 61 tras React i testy kontraktowe wielu modułów (m.in. admin, użytkownicy, artykuły, spotkania, podcast, biblioteka, zamówienia i płatności). Nie znaleziono jednak skonfigurowanego Playwright/Cypress ani odrębnego zestawu testów przeglądarkowych E2E. Obecne testy kontraktowe i jednostkowe nie dowodzą działania pełnych przepływów w przeglądarce ani parytetu desktop/mobile. Macierz E2E pozostaje bramką przed cutover.

### Kontrola funkcji SECURITY DEFINER outbox — 2026-12-05

Ponownie odczytano cztery funkcje z pustym `search_path`: `get_tnb_cron_secret()`, `enqueue_paid_order_delivery()`, `claim_library_delivery_outbox(text, integer)` i `finish_library_delivery_outbox(uuid, text, text, boolean)`. Wszystkie mają `SECURITY DEFINER`, `search_path=""` i nie mają EXECUTE dla `anon` ani `authenticated`; EXECUTE przyznano `service_role` oraz właścicielowi `postgres`. Definicje używają kwalifikowanych nazw obiektów `public.*`, a funkcja sekretu odwołuje się jawnie do `vault.decrypted_secrets`. Funkcja triggerowa `enqueue_paid_order_delivery()` jest podpięta do `public.library_orders` jako `AFTER UPDATE OF status, paid_at`, z warunkiem przejścia `paid_at` z NULL do wartości. Funkcje claim/finish używają blokad wierszy i kontrolują stan lease oraz retry.

Pusty `search_path` jest w tym przypadku zamierzonym hardeningiem: funkcje nie polegają na niekwalifikowanych tabelach z `public`, więc nie wymagają dopisania `pg_temp`. Nie zmieniono ich definicji ani grantów. Odczytane liczniki `library_orders`, `library_delivery_outbox` i `payment_webhook_events` nadal wynoszą 0.

### Status PR i CI — 2026-12-05

Dla najnowszego commita PR #101 `1e3d55cb2db90babe703c2a1f5cceff20b849d65` oba check-runs zakończyły się sukcesem: `build` i `edge-payment-helper-tests`. PR #101 pozostaje otwarty, draft, mergeable. PR #102 pozostaje otwarty, draft, mergeable; jego Build i Supabase migration replay wcześniej zakończyły się sukcesem. Żaden z PR nie został scalony ani wdrożony.

### Uzupełniający audyt semantyczny CMS, biblioteki i kontaktu — 2026-12-07

Ponownie pobrano aktualne wersje wdrożone `tnb-pages`, `tnb-library-admin`, `tnb-library-delivery` i `tnb-contact` oraz porównano je z `main`. To analiza źródeł; nie wykonano deployu ani wywołań produkcyjnych.

**`tnb-pages`**
- Wdrożony `index.ts` ma logikę publikacji dokumentów prawnych inline; repo wydziela ją do `legal-publish.ts` i `legal-approval.ts`.
- Repozytoryjny `legal-approval.ts` jest dłuższy (2 603 znaki) od wdrożonego (1 226 znaków) i dodaje `isLegalApprovalVerified`, które wiąże zatwierdzenie z niezmienną wersją, digestem treści, stroną, administratorem i zdarzeniem audytowym.
- Wdrożony `index.ts` również wykonuje kontrolę digestu, zapis wersji i zdarzenia zatwierdzenia, ale nie ma wydzielonej weryfikacji pełnego łańcucha w tym samym module. Wymagane są testy publikacji, zmiany treści między zatwierdzeniem a publikacją, odtworzenia wersji i weryfikacji zdarzeń.

**`tnb-library-admin`**
- Zestaw 11 rozpoznanych akcji API jest zgodny z repo.
- Wdrożony entrypoint ma 22 801 znaków, repo 20 843. Wdrożony kod zawiera starszą implementację inline; repo wydziela politykę uploadu i watermarkingu PDF do modułów z testami.
- Obie wersje zawierają kontrolę roli administratora, podpisane URL uploadu, walidację MIME/ścieżek i pipeline watermarkingu. Samo występowanie tych mechanizmów nie dowodzi identyczności limitów ani walidacji przy finalizacji. Wymagane są testy na kopii plików: typy dozwolone/zabronione, limity 5 MB okładki i 25 MB pliku, zgodność rozszerzenia z MIME, path traversal, watermark PDF i ponowienie przetwarzania.

**`tnb-library-delivery`**
- Zestaw 4 rozpoznanych akcji API jest zgodny.
- Wdrożony entrypoint ma 16 692 znaki, repo 17 514. W obu wersjach występują mechanizmy antybotowe i haszowanie tokenów (w repo wydzielone do `delivery-policy.ts` i `token.ts`). Nie należy więc opisywać tych zabezpieczeń jako zupełnie nieobecnych w wersji wdrożonej.
- Repo dodaje ścieżkę SMTP i jawny zapis trybu dostawy (`live`/`test`) oraz logowanie idempotentne. Wdrożony entrypoint nie importuje `sendSmtpMail` ani `smtpConfig`. Przed aktualizacją trzeba przetestować kwalifikację materiału, TTL 24/72 godziny, zużycie tokenu, powtórne żądanie, nieprawidłowy token i zachowanie bez konfiguracji SMTP.

**`tnb-contact`**
- Repo dodaje import wspólnego transportu SMTP. Ścieżka repo zapisuje wiadomość i obsługuje tryb `test`, gdy ustawienie nie zezwala na LIVE lub SMTP nie jest skonfigurowane; wysyłka LIVE zależy od `delivery_mode` i poprawnej konfiguracji.
- Wdrożona wersja ma starszą ścieżkę przechwytywania/testowego logowania i nie importuje wspólnego SMTP. To zmienia operacyjne dostarczanie wiadomości, więc aktualizacja wymaga sprawdzenia tabel logów, idempotencji, odbiorcy, szablonów i zachowania UI przy trybie testowym.
- Nie wykonano testowej ani rzeczywistej wysyłki. Sekrety SMTP pozostają nietknięte.

**Wniosek wdrożeniowy**
Różnice tych funkcji nie uzasadniają bezpośredniego deployu na produkcję. Repo zawiera wartościowe zabezpieczenia i modułowe testy, ale część zachowań jest obecna w obu wersjach w innej strukturze, a część (SMTP/logowanie) zmienia zachowanie operacyjne. Następny bezpieczny krok to przygotowanie kopii/stagingu z odtworzonymi danymi testowymi i testów kontraktowych dla tych konkretnych różnic. Dopiero po ich zaliczeniu można przygotować oddzielne wdrożenia funkcji z planem rollbacku.

### Ponowna kontrola CI PR #101 — 2026-12-07

Dla commita `368d3e7b16866e8a3143e5365251520ed0dd67be` workflow Build nr `47558831062` zakończył się sukcesem. Oba zadania są `success`: `build` (Vite build, fallback tras SPA, pokrycie tras, TypeScript, granica SPA, izolacja legacy runtime, konfiguracja Edge, testy checkout fingerprint, testy jednostkowe, skan builda i upload artefaktu) oraz `edge-payment-helper-tests` (webhooki, idempotencja checkoutu, cron/outbox, kontrakty CMS/admina, upload, watermarking i dostawa biblioteki).

To potwierdza zielone CI dla dokumentacyjnego PR #101 i testowanych źródeł. Nie zastępuje testów E2E, testów integracyjnych ze stagingiem ani weryfikacji wdrożenia. PR #101 nadal jest draft/open, a zmiany nie zostały scalone.


### Audyt semantyczny powiadomień, konsultacji, newslettera i centrum kontroli — 2026-12-07

Ponownie pobrano wdrożone entrypointy `tnb-notifications`, `tnb-consult`, `tnb-article-newsletter` i `tnb-admin` oraz porównano je z `main`. Nie wykonywano wysyłek, wywołań produkcyjnych ani deployu.

**Powiadomienia, konsultacje i newsletter artykułów**

| Funkcja | Akcje API zgodne | Wdrożony / repo `index.ts` | Ustalenie |
|---|---:|---:|---|
| `tnb-notifications` | 11 / 11 | 19 510 / 22 128 znaków | Zgodne akcje, role i główne ścieżki zapisu/logowania. Repo dodaje import transportu SMTP. |
| `tnb-consult` | 12 / 12 | 29 728 / 31 022 znaki | Zgodne akcje, role i obsługa rezerwacji. Repo dodaje import transportu SMTP. |
| `tnb-article-newsletter` | 6 / 6 | 22 674 / 24 420 znaków | Zgodne akcje i kontrole administracyjne/superadmin. Repo dodaje import transportu SMTP. |

W każdej z tych trzech funkcji rozpoznany zestaw akcji jest identyczny z `main`. Wdrożone i repozytoryjne wersje zawierają obsługę zapisu do bazy, logowania, obsługi błędów oraz trybów dostawy; różnica wykryta na poziomie entrypointu dotyczy przede wszystkim bezpośredniego transportu SMTP. Wdrożone entrypointy nie importują `sendSmtpMail`/`smtpConfig`, repozytoryjne importują wspólny moduł `supabase/functions/_shared/smtp.ts`.

To nie jest zgoda na automatyczną aktualizację. Przed wdrożeniem trzeba sprawdzić konfigurację `delivery_mode`, zachowanie trybu testowego, odbiorców, szablony, retry, deduplikację i logi dla każdej akcji wysyłkowej. W szczególności nie wykonano połączenia SMTP ani rzeczywistej wysyłki, a sekrety i ustawienia LIVE pozostają niezmienione.

**`tnb-admin` i Control Center**

- Zestaw 16 rozpoznanych akcji API jest zgodny między wdrożonym entrypointem i `main`.
- Wdrożony `index.ts` ma 39 097 znaków; repozytoryjny 22 661. Wdrożona wersja zawiera logikę wyszukiwania i historii Control Center inline, repo wydziela ją do `_shared/control-center-read.ts`.
- Repo ma trzy zestawy testów: 10 testów modułu odczytu, 12 testów kontraktów/query buildera oraz 8 testów adaptera frontendowego. Pokrywają m.in. odmowę przed odczytem dla nieautoryzowanego żądania, escapowanie filtrów PostgREST, wyszukiwanie materiałów, ograniczenia wyników, paginację historii, stałą granicę czasu, brak duplikatów, scope obiektu oraz nieujawnianie odbiorców i payloadów maili.
- W testach adaptera są również niezmienniki dostępu do materiału: dostęp wymaga potwierdzenia płatności po stronie serwera, nie wynika z `is_test`, a cofnięcie dostępu i zwrot pozostają respektowane.

Testy repozytorium dają sensowną ochronę nowej implementacji, ale nie są porównawczym testem wdrożonej wersji na tych samych danych. Przed zastąpieniem inline kodu należy uruchomić testy kontraktowe na kopii danych i porównać wyniki wyszukiwania oraz historii dla tych samych przypadków.

**Wniosek**

Kontrakty API dla tych czterech funkcji są zgodne z frontendem SPA. Największa różnica operacyjna w trzech modułach komunikacyjnych to dodany w repo transport SMTP; w `tnb-admin` jest to refaktoryzacja Control Center z dodatkowymi testami, której równoważność wyników wymaga porównania na stagingu. Nie zmieniono produkcyjnych funkcji, danych, sekretów ani harmonogramów.

### CI po aktualizacji audytu — 2026-12-07

Commit `a559f96a792d802fd76fe0cc6a5b2ff32c5d1374` uruchomił workflow Build nr `47921180811`. Oba zadania zakończyły się `success`: `build` oraz `edge-payment-helper-tests`. Nie wystąpiły kroki zakończone błędem. To potwierdza testy źródeł i budowanie SPA dla aktualnego commita PR #101, ale nie zastępuje testów E2E i integracyjnych na stagingu.


### Etap odbioru SPA: testy przeglądarkowe i gotowość przełączenia — 2026-12-07

**Kontrola testów repozytorium**
- Przeskanowano pełne drzewo `main` pod kątem Playwright, Cypress, plików E2E i specyfikacji przeglądarkowych. Nie znaleziono konfiguracji ani testów Playwright/Cypress/E2E.
- `package.json` definiuje `build`, `preview`, `lint`, `typecheck` i zestawy Vitest (Control Center, CMS pages, podcast i unit). Workflow CI ma dodatkowe smoke testy fallbacku SPA, pokrycia tras, granicy SPA, izolacji legacy runtime oraz skan builda.
- To daje kontrolę kompilacji, typów i logiki jednostkowej, ale nie sprawdza realnych interakcji w przeglądarce: logowania, odświeżenia deep linków, uploadu, sesji, ról, płatności, formularzy i zachowania mobile. Brak E2E jest blockerem odbioru produkcyjnego.

**Minimalny zakres wymaganych testów E2E przed cutover**
1. Gość: strona główna, CMS/public pages, biblioteka publiczna, newsletter i formularz kontaktowy.
2. Użytkownik: rejestracja/logowanie/wylogowanie, odświeżenie chronionej trasy, profil, społeczność, podcast, spotkania i własne zamówienia.
3. Administrator: panel, CMS (draft → legal approval → publish → history/restore), biblioteka (upload, walidacja, watermark, delivery), konsultacje, wiadomości i powiadomienia.
4. Superadmin: role, ustawienia i operacje zastrzeżone; próby dostępu bez uprawnień muszą kończyć się odmową.
5. Zakupy: checkout w trybie testowym, powtórzenie tego samego żądania, odrzucony webhook, poprawny podpis w sandboxie, duplikat webhooka, zwrot/cofnięcie dostępu i ponowienie dostarczenia. Żadnych płatności LIVE.
6. Routing: bezpośrednie wejście i odświeżenie każdej grupy tras, linki zewnętrzne, 404 i powrót po logowaniu.
7. Urządzenia: desktop i viewport mobilny; kluczowe przepływy bez poziomego overflow i utraty funkcji.

**Gotowość hostingu**
- W historii projektu odczytano, że hosting jest skonfigurowany dla builda `dist`, ale autodeploy pozostaje wyłączony. W tym etapie nie zmieniono ustawień ani nie wywołano deployu.
- Odczyt konfiguracji deploy dla alternatywnego identyfikatora projektu zwrócił `mcp_project_restricted`; nie traktuję tego jako dowodu stanu konfiguracji. Przed przełączeniem trzeba ponownie potwierdzić właściwy projekt/target przez uprawniony odczyt.
- Brak E2E, brak odzyskanych oryginalnych grafik strony głównej i nierozstrzygnięte źródło danych starej aplikacji oznaczają, że obecnie nie ma podstaw do bezpiecznego przełączenia produkcji.

**CI i migracja bezpieczeństwa**
- Dla aktualnego commita audytu `d71f4eb96b08eea9cb23c9ce4ea3fa945d52672b` workflow `47927760130` zakończył się sukcesem w obu zadaniach: `build` i `edge-payment-helper-tests`.
- PR #102: build `46575120282` zakończył się sukcesem w obu zadaniach, a replay migracji na izolowanym lokalnym Supabase (`46575120287`) również zakończył się sukcesem. Migracja nadal nie została zastosowana do produkcyjnej bazy.
- PR #101 i #102 pozostają otwarte/draft. Nie scalono ich w tym etapie.

**Decyzja**
Następnym technicznym zadaniem jest uruchomienie przeglądarkowego harnessu E2E na izolowanym stagingu oraz odtworzenie minimalnych, zanonimizowanych danych testowych. Dopiero po uzyskaniu stabilnego środowiska należy dodać testy i przeprowadzić odbiór całych przepływów. Nie wolno używać produkcyjnych kont klientów ani wykonywać transakcji LIVE w testach.


### Dalszy audyt semantyczny Edge Functions — 2026-12-07

Ponownie pobrano aktywne wersje funkcji z podłączonego projektu Supabase i porównano entrypointy z `main`. To porównanie źródeł, nie dowód równoważności działania na danych produkcyjnych.

| Funkcja | Wersja wdrożona | Długość deployed / repo | Wynik |
|---|---:|---:|---|
| `tnb-pages` | 4 | 30 209 / 29 672 znaków | 12 nazw akcji zgodnych |
| `tnb-library-admin` | 2 | 22 801 / 20 843 znaków | entrypoint różny; nazwy akcji nie są zapisane w prostych `case` i wymagają porównania routera żądań |
| `tnb-library-delivery` | 1 | 16 692 / 17 514 znaków | entrypoint różny; wymagane porównanie handlerów i kontraktów |
| `tnb-contact` | 7 | 12 257 / 13 294 znaków | entrypoint różny; wymagane testy transportu |

**Szczegóły różnic**
- `tnb-pages`: zestaw 12 akcji zgodny. Repozytorium zawiera dodatkową obsługę historii/wersjonowania w wydzielonym module. Wdrożony kod ma starszą implementację inline. Nie uznaję tego za potwierdzenie zgodności danych wersji ani publikacji prawnej; potrzebny jest test kontraktowy na kopii treści.
- `tnb-library-admin`: wdrożony entrypoint jest większy. Obie wersje zawierają obsługę watermarkingu, ale repozytorium ma wydzielone polityki uploadu i watermarkingu oraz testy walidacji. Wdrożony entrypoint nie jest równoważny bajtowo; należy porównać walidację MIME/rozmiaru/ścieżki, finalizację uploadu i generowanie PDF na kopii plików.
- `tnb-library-delivery`: deployed zawiera bezpośrednio `crypto.subtle`, a repozytorium przenosi część obsługi tokenów do osobnego modułu. Repozytorium dodaje obsługę SMTP i jawny `delivery_mode`; nie stwierdzam na podstawie samego wyszukiwania tokenów, że deployed nie ma ochrony antybotowej lub haszowania tokenów. Konieczne są testy równoważności tokenów, TTL, rate limiting, podpisanych URL i ścieżek darmowego/zakupionego dostępu.
- `tnb-contact`: repozytorium dodaje ścieżkę SMTP zależną od `delivery_mode` i konfiguracji. Wdrożony kod ma odmienną implementację. Przed aktywacją SMTP trzeba przetestować tryb testowy, brak konfiguracji, błędne dane, błąd dostawcy i brak ujawnienia treści formularza w logach.

**Wniosek operacyjny**
Wszystkie cztery funkcje pozostają w grupie driftu. Nazwy akcji `tnb-pages` są zgodne, ale nie wystarcza to do deployu. Nie wdrażano żadnej z nich, nie zmieniano sekretów ani ustawień SMTP. Przed aktualizacją trzeba wykonać testy kontraktowe na odizolowanej kopii danych, przejrzeć komplet plików zależnych i potwierdzić kompatybilność z aktualnym frontendem.
