# Audyt gotowości React SPA do przełączenia produkcji — 2026-12-18

## Zakres i metoda

Audyt read-only repozytorium GitHub `main`, projektu Supabase `pmdfiipontreuclfumdh`, listy Edge Functions, tabel publicznych, historii migracji, Storage i dokumentacji operacyjnej. Punkt odniesienia kodu: commit `752fc8d04be0d4eaabaf45635496f449acfa0f79` (PR #145). CI dla tego commita: run `49994383535`, Build = success.

Nie wykonano migracji schematu ani danych, zmian RLS, zmian sekretów, testowych płatności, wysyłek e-mail ani przełączenia hostingu. Jedyna zmiana backendowa bezpośrednio przed tym audytem: wdrożenie `tnb-admin` v4 z kodem z repo; wymaga potwierdzenia działania w sesji administratora.

## Werdykt

**React SPA jest zbudowane i ma zielone CI, ale platforma nie jest gotowa do przełączenia ruchu produkcyjnego.** Najważniejsze blokery to brakujące obiekty Storage, rozjazd części Edge Functions między repo i produkcją, niepotwierdzony hosting/autodeploy, brak pełnych testów użytkownika i administratora na odrębnych kontach, aktywny maintenance/prelaunch oraz niepotwierdzone płatności i poczta.

## 1. Frontend i architektura SPA

| Element | Stan | Dowód / pozostała praca |
|---|---|---|
| React SPA / Vite / statyczny dist | Zasadniczo gotowe w repo | `src/main.tsx` używa `createRoot`, routing w `src/router.tsx`, build statyczny. |
| Pozostałości TanStack Start | Izolowane, nie blokują aktualnego builda według audytu repo | W `src/` brak runtime `*.functions.ts` / `*.server.ts` i middleware Start; zależność Start usunięta z manifestu/lockfile według raportu 17.12. Backendowe moduły Edge pozostają prawidłowo serwerowe. |
| Trasy React | 61 tras | Liczba tras nie jest dowodem równoważności każdej starej operacji. Potrzebne końcowe mapowanie zachowania i E2E wszystkich tras dynamicznych. |
| Adaptery API | 28 adapterów | Każdy adapter trzeba potwierdzić względem implementacji live: payload, walidacja, auth, błędy, efekty uboczne. |
| Build i CI | PASS | Commit `752fc8d`, run `49994383535`. CI nie dowodzi deployu ani działania produkcyjnych usług. |
| Publiczne zasoby / treści | Częściowo | Wcześniejszy audyt wykrył brak fixture dla tras dynamicznych i konieczność weryfikacji rzeczywistych rekordów oraz obrazów. |

## 2. Dane i zawartość produkcyjna

W docelowym Supabase odczytano 61 tabel w schemacie public. W bazie są m.in. artykuły, CMS, biblioteka, podcast, spotkania, społeczność, konsultacje, zamówienia, newsletter, powiadomienia, AI, tożsamości i ustawienia platformy.

| Zasób | Rekordy | Opublikowane |
|---|---:|---:|
| Artykuły | 11 | 6 |
| Strony CMS | 7 | 6 |
| Biblioteka | 7 | 2 |
| Podcast | 3 | 3 |
| Spotkania | 4 | 3 |

Dane i metadane tych modułów są obecne. Nie oznacza to kompletności binarnych plików ani testu wszystkich ekranów i operacji zapisu.

Historia produkcyjna Supabase zawiera 68 wersji migracji. Repozytorium ma źródła migracji, ale przed przełączeniem trzeba wykonać kontrolowany dry-run na środowisku testowym i sprawdzić, czy workflow produkcyjny nie ma nieprzetestowanych migracji oczekujących. Nie wykonywać resetu ani odtwarzania migracji na produkcji.

## 3. Storage i pliki — BLOKER KRYTYCZNY

Aktualny odczyt `storage.buckets` + `storage.objects`:

| Bucket | Publiczny | Obiekty |
|---|---|---:|
| article-images | nie | 0 |
| library-files | nie | 0 |
| media | nie | 4 |
| meeting-images | nie | 0 |
| page-images | nie | 0 |
| podcast-files | nie | 0 |

Buckety istnieją i pozostają prywatne. Wcześniejszy inwentarz starego Storage wykazał 72 obiekty w pięciu bucketach (18 article-images, 13 library-files, 11 media, 24 page-images, 6 podcast-files). W docelowym Storage brakuje m.in. okładek e-booków, grafik artykułów, stron i podcastów. Zachowane ścieżki w rekordach nie zastępują plików.

**Do wykonania:** odzyskać binaria ze starego Storage, przenieść je z zachowaniem bucketu, ścieżki i MIME, następnie porównać liczbę obiektów, rozmiary, typy i działanie podpisanych URL. Nie upubliczniać bucketów. Potrzebny jest eksport starego Storage albo bezpieczny kanał transferu plików.

## 4. Edge Functions — BLOKER KRYTYCZNY

Supabase zgłasza 29 aktywnych funkcji Edge. Repo zawiera 29 katalogów funkcji i jawne sekcje konfiguracji (wg inwentarza repo). Sama liczba i status ACTIVE nie dowodzą zgodności kodu.

Audyt z 17.12 wykazał bezpośredni drift w czterech krytycznych funkcjach:

- `tnb-library-admin`: live v2 nie zawiera modułów polityk uploadu, watermarkingu, pipeline PDF, dostępu do plików i wspólnego sprawdzania ról z repo.
- `tnb-library-delivery`: live v1 nie zawiera polityki dostawy, tokenów/TTL, wspólnego SMTP i kontroli ról z repo. W audycie z 16.12 wykryto też błędy typów w kodzie repo tej funkcji; trzeba potwierdzić ich usunięcie w aktualnym main i dodać `deno check` do CI.
- `tnb-orders`: live v2 ma checkout/idempotency/outbox/cron-auth, ale nie zawiera dodatkowych modułów dostępu do plików, polityki zwrotów i kontroli ról z repo.
- `tnb-admin`: live różnił się od repo; w dniu 18.12 wdrożono v4 z kodem repo. Wymaga testu rzeczywistej sesji administratora i wszystkich chronionych akcji.

Dodatkowo wcześniejszy audyt wykazał różnice w `tnb-pages` i `tnb-notifications`. Funkcje `tnb-contact`, `tnb-consult` i `tnb-article-newsletter` mają celowo zachowany tryb symulacji w produkcji; nie przełączać ich na live bez osobnej decyzji, konfiguracji i testów sandbox. Pozostałe funkcje trzeba przejść pełnym porównaniem plików, importów, ustawień `verify_jwt`, sekretów i kontraktów.

**Zasada:** żadnego masowego redeployu. Każda funkcja osobno: pełny diff, test kontraktów/integracyjny, potwierdzenie sekretów i JWT, plan rollbacku, kontrolowany deploy.

## 5. Uwierzytelnianie i role

Aktualny odczyt docelowego Auth: 1 użytkownik w `auth.users`, 2 wpisy ról, role przypisane jednemu użytkownikowi. Nie potwierdzono kompletności migracji pozostałych kont i tożsamości ze starego środowiska. Nie tworzyć duplikatów użytkowników.

Kod ma testy read-only E2E, ale pełne testy ról wymagają osobnych kont testowych i sesji: gość, zwykły użytkownik, moderator, admin i superadmin. Wcześniejszy incydent logowania i komunikat 403 w panelu wymagają ponownego potwierdzenia na produkcyjnej przeglądarce po wdrożeniu `tnb-admin` v4.

## 6. Płatności, zamówienia i poczta

- Kod płatności i webhooków ma testy kontraktów/podpisów, ale nie ma dowodu pełnego przepływu sandbox na docelowych konfiguracjach operatorów.
- Przed przełączeniem trzeba sprawdzić utworzenie zamówienia, callback/webhook, weryfikację podpisu, idempotencję, outbox, ponowienie dostawy, dostęp do zakupionego pliku i zwrot.
- Poczta produkcyjna pozostaje w trybie symulacji w kilku funkcjach. Nie zmieniać na live w ramach migracji technicznej.
- SMTP wymaga kontrolowanego testu na sandbox/testowym odbiorcy oraz potwierdzenia nadawcy, logów i retry.
- Nie wykonywać prawdziwych transakcji ani masowej wysyłki podczas audytu.

## 7. Hosting, DNS i autodeploy — BLOKER KRYTYCZNY

Repo buduje `dist/` i zapisuje artefakt GitHub Actions. Workflow CI nie publikuje na CyberFolks. Brak potwierdzonego pipeline FTP/SFTP/SSH/webhook i brak dowodu, że produkcyjny katalog domeny zawiera aktualny build React SPA.

Reguły `.htaccess` mają testy na Apache, ale CyberFolks działa na LiteSpeed — wymagany staging i potwierdzenie:
- fallback deep-linków do `index.html`;
- 404 dla brakujących plików `/assets/*`;
- poprawnych nagłówków cache;
- HTTPS i adresu kanonicznego;
- poprawnych `VITE_SUPABASE_URL` i klucza publishable;
- odświeżenia i logowania na rzeczywistej domenie.

## 8. Tryb przedpremierowy i publikacja

Odczyt docelowego `platform_settings` z 18.12:
- `maintenance_enabled = true`
- `notice_enabled = true`
- widoczność modułu Voice w menu i na stronie = true.

Maintenance jest aktywny. Nie wyłączać go automatycznie. Przed przełączeniem właściciel musi zdecydować o dacie otwarcia, wyłączeniu maintenance/notice, widoczności modułów i komunikacji do listy oczekujących. Status `is_published=false` w metadanych projektu Lovable nie jest dowodem statusu domeny produkcyjnej.

## 9. Plan zamknięcia — kolejność

1. **Storage i zasoby:** uzyskać eksport starego Storage, wykonać transfer, walidację obiektów i testy renderowania wszystkich modułów.
2. **Edge Functions:** pełny audyt 29/29 funkcji; priorytet biblioteka/dostawa/zamówienia/strony/admin; poprawić testy typów i kontraktów; wdrażać pojedynczo po testach.
3. **Auth i role:** odtworzyć mapę kont/identity bez duplikatów; przygotować odrębne konta testowe i wykonać E2E wszystkich ról.
4. **Dane i migracje:** dry-run na kopii/testowej bazie, porównanie schematu, liczników i FK; bez resetu produkcji.
5. **Płatności i poczta:** sandbox end-to-end, potwierdzenie webhooków, idempotencji/outbox i symulacji SMTP; decyzja o przejściu poczty na live.
6. **Hosting:** uruchomić staging na CyberFolks/LiteSpeed, sprawdzić dist, routing, cache, HTTPS i logowanie; następnie przygotować autodeploy z ręczną bramką.
7. **Regresja platformy:** testy wszystkich modułów publicznych, zalogowanych i admina, uploadów, edycji, publikacji, moderacji, formularzy i mobile/desktop.
8. **Cutover:** backup, plan rollbacku, okno wdrożenia, przełączenie domeny/builda i dopiero po weryfikacji decyzja o wyłączeniu maintenance.

## 10. Kryteria GO / NO-GO

Przełączenie produkcji jest **NO-GO**, dopóki:
- pliki Storage nie zostaną odtworzone i zweryfikowane;
- krytyczne Edge Functions nie będą zgodne/testowane;
- logowanie i role nie przejdą E2E;
- hosting LiteSpeed nie przejdzie stagingu;
- płatności nie przejdą sandbox;
- migracje nie przejdą dry-run;
- maintenance/prelaunch nie będzie świadomie przełączony przez właściciela;
- nie będzie gotowego rollbacku.

## Granice audytu

To audyt aktualnego stanu źródeł i odczytów usług, a nie pełny test penetracyjny ani pełny E2E każdej funkcji. Statusy oznaczone jako niepotwierdzone wymagają wykonania testów. Nie zmieniono danych, schematu, Storage, sekretów, ustawień płatności, SMTP, hostingu ani trybu maintenance w ramach audytu.
