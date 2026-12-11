# Plan uzgodnienia różnic produkcja ↔ main — Supabase Edge Functions

Data: 2026-12-11  
Źródło: audyt `docs/migration/production-edge-parity-audit-2026-12-09.md` (PR #105, addenda 2026-12-10).  
Zakres: plan i decyzje wdrożeniowe. **Nie wykonano deployu, zmian sekretów, bazy ani konfiguracji projektu.**

## Zasady oceny

- Zgodność nazw akcji API nie oznacza równoważności logiki, uprawnień, skutków ubocznych ani odpowiedzi.
- „Poprawna wersja” oznacza wersję rekomendowaną do utrzymania jako źródło prawdy po wskazanych testach; nie jest to zgoda na deploy.
- Tam, gdzie audyt nie daje dowodu równoważności, wybór pozostaje nierozstrzygnięty. Nie kopiujemy produkcji do `main` na podstawie samego rozmiaru pliku.
- Poczta produkcyjna ma pozostać w trybie symulacji do czasu jawnej decyzji właściciela.

## Różnice wymagające decyzji lub walidacji

| Funkcja | Różnica produkcja ↔ main | Rekomendowana poprawna wersja i uzasadnienie | Ryzyko wdrożenia | Wymagane sekrety (nazwy) |
|---|---|---|---|---|
| `tnb-pages` (prod v4) | Produkcja ma część logiki stron i zatwierdzania prawnego w entrypoincie oraz helper `legal-approval.ts`; main rozdziela public-page, legal-publish, page-history i page-form. 13 nazw akcji zgodnych. | **main warunkowo**, ponieważ wydzielone operacje mają osobne testy kontraktów/persistencji i walidacji. Zatwierdzenie dopiero po porównaniu snapshotu prawnego i odtworzeniu publikacji oraz migracji schematu. | Utrata/zmiana statusu publikacji, historii wersji lub dowodu akceptacji; niezgodność `site_pages`, `site_page_versions`, `admin_events`. | `SUPABASE_URL`; `SUPABASE_SECRET_KEYS` lub `SUPABASE_SECRET_KEY` lub `SUPABASE_SERVICE_ROLE_KEY`. |
| `tnb-library-admin` (prod v2) | Produkcja ma bezpośrednią implementację PDF watermark i `watermark-logo.ts`; main ma polityki uploadu, watermark-policy i watermark-pdf z testami. 11 akcji zgodnych. | **main warunkowo** po testach plików PDF i Storage: znak wodny, ponawianie, dozwolone typy/rozmiary/ścieżki. Testy muszą wykazać zachowanie funkcji produkcyjnej i dodatkowe walidacje. | Błędne lub brakujące znaki wodne, odrzucenie poprawnych plików, dopuszczenie niebezpiecznego uploadu, uszkodzenie obiektów Storage. | `SUPABASE_URL`; `SUPABASE_SECRET_KEYS` lub `SUPABASE_SECRET_KEY` lub `SUPABASE_SERVICE_ROLE_KEY`. |
| `tnb-library-delivery` (prod v1) | Produkcja nie korzysta z helperów obecnych w main: tryb dostawy, TTL, filtr antybotowy, tworzenie i haszowanie tokenu oraz wspólny SMTP. 4 akcje zgodne. | **main** jako docelowa logika, ponieważ jawnie rozróżnia tryby `form_download`/ `email`, ustala TTL 24/72 h, odrzuca boty i używa losowego tokenu przechowywanego jako hash. Przed deployem obowiązkowy test pełnego cyklu. | Niewłaściwe wydanie lub wygaśnięcie tokenu, dostęp do materiału po terminie, niedostarczenie materiału lub przypadkowa wysyłka e-mail. | `SUPABASE_URL`; `SUPABASE_SECRET_KEYS` lub `SUPABASE_SECRET_KEY` lub `SUPABASE_SERVICE_ROLE_KEY`; `SMTP_HOST` lub `SMTP_HOSTNAME`; `SMTP_PORT`; `SMTP_USERNAME` lub `SMTP_USER`; `SMTP_PASSWORD` lub `SMTP_PASS`; `SMTP_FROM`; opcjonalnie `SMTP_SECURE`. |
| `tnb-admin` (prod v3) | Produkcyjna paczka ma osobny moduł SMTP i większy entrypoint; main używa modułów odczytu Centrum Kontroli. 16 akcji zgodnych, lecz inna organizacja i implementacja. | **Nierozstrzygnięte**. Potrzebne porównanie autoryzacji każdej akcji, audytu zdarzeń, wyników i zachowania poczty. Nie ma podstaw, by uznać samą produkcję lub main za w pełni poprawne. | Zmiana uprawnień administratorów, niekompletna historia audytowa, błędna obsługa poczty lub danych panelu. | `SUPABASE_URL`; `SUPABASE_SECRET_KEYS` lub `SUPABASE_SECRET_KEY` lub `SUPABASE_SERVICE_ROLE_KEY`; zmienne SMTP jak wyżej, jeśli włączana jest poczta. |
| `tnb-notifications` (prod v1) | 11 akcji zgodnych; entrypointy różnią się implementacją i rozmiarem. Audyt wymaga sprawdzenia autoryzacji, konfiguracji dostawy, ponawiania i logów. | **Nierozstrzygnięte** do zakończenia testów autoryzacji, trybu dostawy, retry i logowania. | Duplikaty lub utrata powiadomień, nieuprawniona wysyłka, nieprawidłowy status dostarczenia. | `SUPABASE_URL`; `SUPABASE_SECRET_KEYS` lub `SUPABASE_SECRET_KEY` lub `SUPABASE_SERVICE_ROLE_KEY`; zmienne SMTP jak wyżej, jeśli wysyłka jest aktywna. |
| `tnb-contact` (prod v7) | Produkcja wymusza `mode: test` i status `simulated`; main może użyć SMTP live przy `delivery_mode=live` i kompletnej konfiguracji. | **Produkcja** do czasu jawnej decyzji właściciela o uruchomieniu poczty. Tryb symulacji chroni przed niezamierzoną wysyłką. | Wdrożenie main może wysłać realne wiadomości do użytkowników/obsługi. | `SUPABASE_URL`; `SUPABASE_SECRET_KEYS` lub `SUPABASE_SECRET_KEY` lub `SUPABASE_SERVICE_ROLE_KEY`; zmienne SMTP jak wyżej — nie aktywować przed decyzją. |
| `tnb-consult` (prod v5) | Produkcja wymusza test/simulated; main dodaje SMTP live zależne od `delivery_mode` i konfiguracji SMTP. | **Produkcja** do czasu decyzji o uruchomieniu poczty i testów sandbox. | Nieplanowane wiadomości dotyczące konsultacji, ujawnienie danych w korespondencji, błędny status dostarczenia. | `SUPABASE_URL`; `SUPABASE_SECRET_KEYS` lub `SUPABASE_SECRET_KEY` lub `SUPABASE_SERVICE_ROLE_KEY`; zmienne SMTP jak wyżej — nie aktywować przed decyzją. |
| `tnb-article-newsletter` (prod v1) | Produkcja zawsze symuluje wysyłkę; main umożliwia wysyłkę live i oznaczanie wiadomości jako wysłanych. | **Produkcja** do czasu jawnej decyzji właściciela, potwierdzenia zgód odbiorców i testów sandbox. | Masowa, rzeczywista wysyłka newslettera po wdrożeniu main. | `SUPABASE_URL`; `SUPABASE_SECRET_KEYS` lub `SUPABASE_SECRET_KEY` lub `SUPABASE_SERVICE_ROLE_KEY`; zmienne SMTP jak wyżej — nie aktywować przed decyzją. |

## Funkcje bez różnic plików w zakresie porównanym w audycie

Audyt potwierdził zgodność porównanych plików (co nie zastępuje testów runtime) dla: `tnb-editor-materials`, `tnb-platform`, `tnb-templates`, `tnb-media`, `tnb-voice`, `tnb-assets`, `tnb-guest-comments`, `tnb-recommend`, `tnb-youtube`, `tnb-avatar`, `tnb-brand`, `tnb-health`.

## Plan walidacji przed jakimkolwiek wdrożeniem

1. `tnb-library-delivery`: test end-to-end zgłoszenia, trybu dostawy, tokenu, użycia, wygaśnięcia, ponowienia i usunięcia danych; SMTP wyłącznie mock/sandbox.
2. `tnb-library-admin`: test PDF watermark, ponownego watermarku oraz upload policy na plikach testowych i Storage sandbox.
3. `tnb-pages`: test migracji schematu, publikacji/odtworzenia dokumentu prawnego, historii wersji i widoczności publicznej.
4. `tnb-admin` i `tnb-notifications`: porównanie wszystkich akcji, uprawnień, logów, retry i odpowiedzi.
5. `tnb-contact`, `tnb-consult`, `tnb-article-newsletter`: utrzymać symulację do osobnej decyzji o przejściu na live; testy wyłącznie z atrapą SMTP.
6. Każda późniejsza synchronizacja źródeł: osobny PR, testy, zielone CI, plan rollbacku. Żadnego deployu z tego planu.

## Decyzja wymagana od właściciela — STOP

Czy zatwierdzasz przejście poczty TNB z obecnego trybu symulacji na rzeczywistą wysyłkę dla `tnb-contact`, `tnb-consult` i `tnb-article-newsletter`? Bez tej decyzji produkcyjna wersja symulacyjna pozostaje poprawną wersją operacyjną, a różnic SMTP nie synchronizujemy do produkcji.

Niezależnie od odpowiedzi, ten PR nie wdraża żadnych Edge Functions i nie zmienia sekretów.
