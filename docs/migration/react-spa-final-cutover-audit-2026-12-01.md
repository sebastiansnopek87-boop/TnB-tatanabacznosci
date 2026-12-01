# TnB React SPA — audyt przed zamknięciem migracji

Data odczytu: 2026-12-01  
Repozytorium: `sebastiansnopek87-boop/TnB-tatanabacznosci`  
Punkt odniesienia: `6eac27d03f67666950553ba176212c8dfe7839e7`  
Projekt Supabase: `pmdfiipontreuclfumdh`

## Potwierdzony stan SPA

Odczyt drzewa Git dla wskazanego SHA potwierdził:

- 61 plików tras React w `src/routes`;
- 0 plików `*.functions.ts` i `*.server.ts` w `src/`;
- 29 katalogów funkcji Edge z entrypointami w repo;
- 29 sekcji funkcji w `supabase/config.toml`;
- 71 plików SQL w `supabase/migrations`;
- 71 pozycji w historii migracji odczytanej z projektu Supabase.

Wszystkie katalogi Edge w repo mają odpowiadające sekcje w konfiguracji i istniejące funkcje w projekcie. Kontrole CI dla commita bazowego były zielone (build, TypeScript, testy i kontrole SPA). Nie zastępuje to testów E2E i porównania wizualnego.

## Weryfikacja zgodności kodu Edge

Porównano treść wdrożonych plików `index.ts` z wersją w repo dla wybranych funkcji, bez wykonywania deployu:

| Funkcja | Wynik |
|---|---|
| `tnb-meetings` | zgodna treść `index.ts` |
| `tnb-pages` | różna treść |
| `tnb-library-admin` | różna treść |
| `tnb-library-delivery` | różna treść |
| `tnb-orders` | różna treść |
| `tnb-admin` | odpowiedź odczytu wdrożonej funkcji nie zawierała pliku `index.ts`, porównanie nierozstrzygnięte |

To jest lista kontrolna do pełnego porównania wszystkich 29 funkcji. Nie należy nadpisywać funkcji w podłączonym projekcie tylko po to, by wyrównać wersje: deploy natychmiast zmienia działający backend. Najpierw należy przeprowadzić porównanie całych katalogów, zależności i sekretów wymaganych przez każdą funkcję, następnie testy na stagingu i kontrolowany rollout.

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

Odczyt wykazał sześć prywatnych bucketów Storage: `article-images`, `library-files`, `media`, `meeting-images`, `page-images`, `podcast-files`.

Zera w tabelach treści oznaczają, że w tym projekcie nie ma obecnie rekordów CMS, artykułów, pozycji biblioteki, odcinków podcastu, spotkań ani wpisów społeczności. Nie wolno uznać migracji treści za zakończoną ani wypełniać tych tabel treścią demonstracyjną. Przed przełączeniem trzeba ustalić właściwe źródło danych poprzedniej aplikacji, wykonać kopię, zaimportować rekordy i pliki oraz porównać liczbę rekordów i sumy kontrolne. Nie wykonano żadnych zapisów ani kasowania danych.

## Płatności — zakres zaakceptowany dla etapu SPA

Płatności mają być przygotowane architektonicznie, a dane sprzedawcy, sekrety i konfiguracja operatorów będą uzupełniane po przeniesieniu aplikacji na produkcję.

Przed cutover wymagane jest:
- kompletne UI administracyjne i checkout w React SPA;
- komunikacja wyłącznie przez adaptery SPA i Supabase Edge Functions;
- brak sekretów operatorów w przeglądarce;
- wspólny kontrakt providerów, obsługa statusów, błędów i bezpiecznego powrotu z checkoutu;
- utrzymanie idempotencji zamówień i webhooków oraz kontroli podpisów;
- czytelny status „oczekuje na konfigurację” dla niepodłączonych operatorów;
- brak transakcji rzeczywistych, aktywacji LIVE i prób obciążenia przed konfiguracją po wdrożeniu.

Migracje `checkout_idempotency` i `library_delivery_outbox` są obecne w historii Supabase. Nie oznacza to jeszcze zgodności wdrożonego kodu Edge z repo ani gotowości do transakcji.

## Pozostałe bramki przed uznaniem migracji za ukończoną

1. Dokończyć porównanie wszystkich 29 Edge Functions (entrypointy, importy, pliki współdzielone, konfiguracja JWT i zależności); przygotować bezpieczny plan synchronizacji na stagingu.
2. Odtworzyć oryginalne grafiki z oficjalnych zasobów projektu, sprawdzić format, rozmiar i SHA-256; nie zastępować ich grafikami generowanymi.
3. Odzyskać i przenieść oryginalną zawartość oraz pliki z poprzedniego źródła danych; obecny odczyt tabel treści zwrócił zera.
4. Przeprowadzić macierz testów funkcjonalnych dla gościa, użytkownika, admina i superadmina, w tym deep links, odświeżanie, back/forward, formularze, uploady, bibliotekę, CMS, artykuły, podcast, spotkania, społeczność i zamówienia.
5. Wykonać porównanie wizualne desktop/mobile z poprzednią aplikacją na tych samych widokach.
6. Zbudować i sprawdzić paczkę statyczną na docelowym hostingu oraz przetestować routing SPA, nagłówki, cache, MIME, fallback i ścieżki assetów.
7. Wykonać backup, próbę odtworzenia i plan rollbacku przed przełączeniem ruchu.
8. Po cutover sprawdzić produkcyjne ścieżki i dopiero wtedy skonfigurować operatorów płatności zgodnie z osobnym planem.

## Zasady bezpieczeństwa

- Nie resetować podłączonego projektu Supabase.
- Nie wykonywać importu danych bez ustalenia źródła i kopii zapasowej.
- Nie wdrażać funkcji Edge bez porównania całego katalogu i testów.
- Nie włączać płatności LIVE i nie zmieniać sekretów na etapie migracji SPA.
- Nie scalać starych PR-ów ani draftów bez aktualizacji do bieżącego main i audytu diff.
- Sam zielony build nie jest potwierdzeniem parytetu funkcjonalnego ani gotowości produkcyjnej.
