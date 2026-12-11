# Audyt zgodności produkcyjnych Edge Functions z main — 2026-12-09

Projekt Supabase: `pmdfiipontreuclfumdh`  
Repozytorium: `sebastiansnopek87-boop/TnB-tatanabacznosci`  
Punkt odniesienia repo: `main` odczytany 2026-12-09.

## Zakres i metoda

Pobrano wdrożone paczki Edge Functions bezpośrednio z projektu Supabase i porównano je z plikami na `main`. Sprawdzono wersje wdrożone, listy plików, entrypointy, importy i nazwy akcji wynikające ze schematów Zod. To audyt statyczny źródeł. Nie wykonywano żądań mutujących, wysyłek SMTP, transakcji ani wdrożeń.

## Zgodność kontraktów akcji

Dla pięciu funkcji poniżej zestaw akcji widocznych w schematach wejściowych jest taki sam w produkcji i w `main`:

- `tnb-pages` (produkcja v4): 13 akcji.
- `tnb-library-admin` (produkcja v2): 11 akcji.
- `tnb-library-delivery` (produkcja v1): 4 akcje.
- `tnb-admin` (produkcja v3): 16 akcji.
- `tnb-notifications` (produkcja v1): 11 akcji.

Brak różnic w nazwach akcji nie dowodzi równoważności zachowania, autoryzacji, skutków ubocznych ani formatu odpowiedzi.

## Różnice wymagające rozstrzygnięcia

### `tnb-pages`

- Produkcyjny entrypoint ma 30 209 znaków, `main` 29 672.
- Produkcja realizuje część logiki stron i zatwierdzania dokumentów prawnych bezpośrednio w `index.ts`; korzysta z `_shared/legal-approval.ts` z funkcjami `approvalDetail`, `legalDigest`, `legalSnapshot`.
- `main` rozdziela odpowiedzialności na moduły `_shared/public-page.ts`, `legal-publish.ts`, `page-history.ts` i `page-form.ts`.
- W obu wersjach pozostaje ten sam zestaw 13 akcji, ale inna jest implementacja pobierania publicznej strony, publikacji dokumentów prawnych, historii i obsługi formularza.
- Nie wykonywać deployu żadnej wersji przed testem migracji schematu `site_pages`, `site_page_versions`, `admin_events` i testem odtworzenia zatwierdzenia dokumentu prawnego.

### `tnb-library-admin`

- Produkcyjny entrypoint ma 22 801 znaków, `main` 20 843.
- Produkcja zawiera bezpośrednio zależność `pdf-lib`, `watermark-logo.ts` i implementację znaku wodnego.
- `main` używa `upload-policy.ts` do walidacji typów, rozmiarów i ścieżek uploadu oraz wydzielonych modułów `watermark-policy.ts` i `watermark-pdf.ts`.
- Zestaw 11 akcji jest taki sam. Nie ma jednak podstaw do uznania obu implementacji za równoważne.
- Przed deployem trzeba potwierdzić, że wersja repo zachowuje znak wodny i ponawianie watermarku, a jednocześnie odrzuca niedozwolone typy, rozmiary i ścieżki uploadu. Potrzebne testy PDF i storage na danych testowych.

### `tnb-library-delivery`

- Produkcyjny entrypoint ma 16 692 znaki, `main` 17 514.
- Produkcja zawiera cztery te same akcje, ale nie importuje helperów dostępnych w `main`: `delivery-policy.ts`, `token.ts` ani wspólnego modułu SMTP.
- `main` jawnie korzysta z polityki trybu dostarczenia, TTL tokenów, sprawdzania wygaśnięcia, filtra antybotowego, tworzenia i haszowania tokenu oraz konfiguracji SMTP.
- To istotny drift funkcjonalny. Nie można uznać produkcyjnej obsługi bezpłatnych materiałów za równoważną z aktualnym `main` na podstawie samych nazw akcji.
- Przed wdrożeniem wymagany jest test całego cyklu: zgłoszenie, tryb pobrania, wydanie tokenu, wykorzystanie, wygaśnięcie, ponowienie i usunięcie danych. Testy SMTP wykonywać wyłącznie na atrapach lub sandboxie; nie wysyłać prawdziwych wiadomości.

### `tnb-admin`

- Produkcyjny entrypoint ma 39 097 znaków i jest dostarczony w paczce pod ścieżką zawierającą katalog wersji; `main` ma 22 661 znaków.
- Zestaw 16 akcji jest taki sam.
- Produkcyjna paczka zawiera osobny `_shared/smtp.ts`; `main` importuje moduły centrum kontroli administracyjnej.
- Różnica rozmiaru i organizacji kodu wymaga porównania uprawnień, audytu zdarzeń, obsługi poczty i wyników każdej akcji. Nie deployować na podstawie samego dopasowania nazw akcji.

### `tnb-notifications`

- Produkcyjny entrypoint ma 19 510 znaków, `main` 22 128.
- Zestaw 11 akcji jest taki sam.
- Różnica implementacji wymaga testów autoryzacji, konfiguracji dostawy, ponawiania i logów. Nie uruchamiać `sendTestMessage` na produkcyjnej poczcie podczas audytu.

## Decyzja operacyjna

1. Nie wykonywać masowego redeployu Edge Functions.
2. Nie zmieniać sekretów, `verify_jwt`, RLS ani uprawnień produkcyjnych w ramach tego audytu.
3. Najwyższy priorytet testów integracyjnych: `tnb-library-delivery`, następnie `tnb-library-admin` i `tnb-pages`.
4. Po uzyskaniu testów porównawczych przygotować osobne, małe wdrożenia funkcji. Każde wdrożenie musi mieć plan rollbacku i kontrolę wersji.
5. Utrzymać płatności poza zakresem zmian produkcyjnych; `tnb-orders` i `tnb-payments` nie były modyfikowane.

## Ograniczenia

Ten raport nie potwierdza pełnego parytetu funkcjonalnego ani gotowości produkcyjnej. Nie wykonano testów end-to-end na kopii danych produkcyjnych, nie potwierdzono hostingu SPA i nie sprawdzono wszystkich funkcji Edge. Wyniki opisują porównane źródła i wskazują konkretne obszary do dalszej walidacji.


## Addendum — kontynuacja audytu źródeł (2026-12-10)

Kontynuowano porównanie pełnych plików paczek wdrożonych z plikami na `main`. Porównanie normalizuje wyłącznie różnice ścieżek importów `../_shared/` i `./_shared/` oraz końce linii. Nie zmienia kodu produkcyjnego.

### Funkcje zgodne na poziomie plików

- `tnb-editor-materials` v2: 9/9 plików zgodnych, w tym `ai/editor.server.ts`. Ten plik pozostaje backendowym modułem Edge Function, a nie frontendowym runtime.
- `tnb-platform` v5: 2/2 pliki zgodne.
- `tnb-templates` v4: 4/4 pliki zgodne.
- `tnb-media` v3: 2/2 pliki zgodne.
- `tnb-voice` v4: 4/4 pliki zgodne.
- `tnb-assets` v4: 2/2 pliki zgodne.

W tych sześciu funkcjach porównane pliki odpowiadają `main`; sam wynik nie zastępuje testów runtime ani weryfikacji konfiguracji sekretów i danych.

### Różnice wymagające zachowania obecnego ograniczenia wysyłki

#### `tnb-contact` v7

- `deno.json` jest zgodny.
- Produkcyjny `index.ts` ma 12 257 znaków, a `main` 13 294.
- Produkcja zapisuje powiadomienia wyłącznie w trybie testowym: `mode: "test"`, status `simulated`, z zachowaniem wyrenderowanej treści w dzienniku.
- `main` dodaje adapter SMTP i wybiera tryb `live`, gdy `email_settings.delivery_mode === "live"` oraz konfiguracja SMTP jest kompletna. Wtedy wykonuje wysyłkę i zapisuje status `sent` albo `failed`.
- Produkcyjna wersja jest w tym obszarze bardziej zachowawcza. Nie wdrażać automatycznie `main` do produkcji, ponieważ może to aktywować rzeczywistą wysyłkę po zmianie ustawień dostawy. Przed ewentualnym wdrożeniem wymagane są: jawna decyzja o uruchomieniu poczty, weryfikacja konfiguracji nadawcy i odbiorców, test sandbox oraz kontrola uprawnień do zmiany `delivery_mode`.

#### `tnb-consult` v5

- `registry.ts`, `render.ts` i `deno.json` są zgodne.
- Produkcyjny `index.ts` ma 29 728 znaków, a `main` 31 022.
- Produkcja wymusza `mode: "test"`, zapisuje status `simulated` i maskuje wrażliwe zmienne przed renderowaniem wiadomości.
- `main` dodaje SMTP i wybór trybu `live` zależny od `delivery_mode` oraz kompletności konfiguracji SMTP, wraz z zapisem wyników wysyłki.
- Tak jak w `tnb-contact`, nie wdrażać automatycznie nowego kodu. Wymaga to osobnej decyzji o uruchomieniu maili i testów sandbox; do tego czasu utrzymać zachowanie testowe.

### Stan PR i CI

- PR #105: Build oraz oba joby zakończyły się sukcesem. Job `edge-payment-helper-tests` przeszedł testy kontraktów i typowanie; job `build` przeszedł build, testy tras SPA, TypeScript, granice SPA, testy jednostkowe, skan artefaktu i lint.
- PR #101, #103, #104 i #105 pozostają otwarte; żaden nie został scalony w ramach tej kontynuacji.
- Status mergeable z GitHuba nie jest równoznaczny z zatwierdzeniem przez review ani zgodą na wdrożenie.

### Zaktualizowana decyzja

1. Nie wykonywać deployu `tnb-contact` ani `tnb-consult` bez jawnego zatwierdzenia przejścia poczty z trybu testowego na live.
2. Zachować produkcyjny tryb symulacji SMTP, dopóki konfiguracja prawna, operacyjna i testy dostarczania nie będą zatwierdzone.
3. Kontynuować audyt pozostałych funkcji i oddzielić zgodność kodu od zgodności zachowania oraz bezpieczeństwa runtime.


## Addendum — kontynuacja audytu (2026-12-10, kolejna partia)

### Potwierdzona zgodność plików produkcyjnych

Porównano pełne pliki z `main`, normalizując wyłącznie końce linii i ścieżki importów wspólnych modułów.

- `tnb-guest-comments` v1: 4/4 pliki zgodne.
- `tnb-recommend` v1: 2/2 pliki zgodne.
- `tnb-youtube` v2: 2/2 pliki zgodne.
- `tnb-avatar` v2: 2/2 pliki zgodne.
- `tnb-brand` v4: 2/2 pliki zgodne.
- `tnb-health` v3: 1/1 plik zgodny.

### `tnb-article-newsletter` v1 — produkcja nadal w trybie symulacji

- `registry.ts`, `render.ts` i `deno.json` są zgodne.
- Produkcyjny `index.ts` ma 22 674 znaki, `main` 24 420.
- Produkcja zawsze zapisuje wysyłkę w trybie `test`, ze statusem `simulated`, i nie dostarcza wiadomości.
- `main` dodaje wybór trybu live na podstawie `email_settings.delivery_mode` i kompletności SMTP, a następnie może wykonać wysyłkę newslettera, oznaczyć wysłane wiadomości i zapisać status `sent`.
- Nie wdrażać automatycznie `main` do produkcji. Zmiana może uruchomić rzeczywistą wysyłkę newslettera, jeśli ustawienia dostawy są live. Wymaga osobnej decyzji, potwierdzenia zgód odbiorców, konfiguracji nadawcy, limitów, testów sandbox i kontrolowanego testu odbiorczego.

### Ochrona produkcyjnej poczty — decyzja wspólna

W `tnb-contact`, `tnb-consult` i `tnb-article-newsletter` produkcyjne paczki wymuszają tryb symulacji, podczas gdy `main` zawiera możliwość SMTP live. Ta rozbieżność jest świadomą barierą bezpieczeństwa do czasu formalnego uruchomienia poczty. Nie należy jej usuwać przez masowy deploy. Analogicznie należy sprawdzić `tnb-newsletter` i `tnb-notifications` przed zmianą trybu dostawy.

### Kontrola PR #105

Commit rozszerzający audyt ma przebieg Build zakończony sukcesem (run `48590559194`). PR pozostaje otwarty i draft; brak podstaw do samodzielnego scalenia bez review.


## Addendum — aktualny stan wdrożeń Edge Functions (2026-12-11)

Wykonano ponowny, wyłącznie odczytowy odczyt listy Edge Functions z produkcyjnego
projektu Supabase `pmdfiipontreuclfumdh`. API zwróciło 29 funkcji; poniższa
tabela zawiera wszystkie 29 pozycji, ich aktualną wersję wdrożoną i
`updated_at` z metadanych wdrożenia (UTC).

| Funkcja | Wersja | updated_at |
| --- | ---: | --- |
| `tnb-recommend` | 1 | 2026-11-15 22:29:02.449 UTC |
| `tnb-articles` | 1 | 2026-11-15 20:08:47.421 UTC |
| `tnb-avatar` | 2 | 2026-11-15 20:19:53.000 UTC |
| `tnb-media` | 3 | 2026-11-15 20:16:46.927 UTC |
| `tnb-notifications` | 1 | 2026-11-15 20:35:41.313 UTC |
| `tnb-brand` | 4 | 2026-11-15 19:59:54.142 UTC |
| `tnb-editor-materials` | 2 | 2026-11-15 22:48:18.091 UTC |
| `tnb-guest-comments` | 1 | 2026-11-15 22:09:00.286 UTC |
| `tnb-voice` | 4 | 2026-11-16 14:20:59.866 UTC |
| `tnb-editor-ai` | 1 | 2026-11-15 22:36:13.247 UTC |
| `tnb-admin` | 3 | 2026-11-22 17:52:41.027 UTC |
| `tnb-consult` | 5 | 2026-11-16 14:20:54.755 UTC |
| `tnb-youtube` | 2 | 2026-11-15 20:35:59.326 UTC |
| `tnb-payments` | 2 | 2026-12-09 08:07:52.687 UTC |
| `tnb-users` | 4 | 2026-11-15 19:45:28.101 UTC |
| `tnb-podcast` | 1 | 2026-11-15 20:27:34.279 UTC |
| `tnb-health` | 3 | 2026-11-15 20:01:06.877 UTC |
| `tnb-orders` | 2 | 2026-12-09 08:07:49.155 UTC |
| `tnb-assets` | 4 | 2026-11-15 20:15:34.993 UTC |
| `tnb-platform` | 5 | 2026-11-22 17:52:47.613 UTC |
| `tnb-library-admin` | 2 | 2026-11-15 22:34:17.348 UTC |
| `tnb-media-admin` | 1 | 2026-11-15 20:22:39.099 UTC |
| `tnb-article-newsletter` | 1 | 2026-11-15 22:27:23.581 UTC |
| `tnb-pages` | 4 | 2026-11-15 19:59:13.729 UTC |
| `tnb-meetings` | 2 | 2026-11-15 22:07:04.057 UTC |
| `tnb-newsletter` | 2 | 2026-11-22 17:52:44.529 UTC |
| `tnb-contact` | 7 | 2026-11-16 15:41:30.081 UTC |
| `tnb-library-delivery` | 1 | 2026-11-15 22:29:59.631 UTC |
| `tnb-templates` | 4 | 2026-11-15 19:59:02.954 UTC |

### Korekta zakresu wniosków dotyczących `tnb-orders`

`tnb-orders` ma obecnie wersję produkcyjną v2 z `updated_at =
2026-12-09 08:07:49.155 UTC`. Wersja ta została wdrożona 9 grudnia 2026.
Wdrożony kod zawiera obsługę akcji `processDeliveryOutbox` i worker kolejki
dostaw. Z tego powodu wcześniejsze wnioski o rozbieżności `tnb-orders`
z audytów z 2026-12-01 i 2026-12-05 wymagają ponownej weryfikacji na
aktualnych paczkach produkcyjnych.

To addendum jest wyłącznie inwentaryzacją metadanych produkcyjnych. Zgodnie z
zakresem etapu nie porównywano żadnej z 29 funkcji z `main`, nie oceniano
parytetu źródeł i nie wykonywano wdrożeń ani zmian konfiguracji.
