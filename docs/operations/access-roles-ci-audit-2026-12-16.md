# Autoryzacja, role, panel administracyjny i wiarygodność CI — audyt 2026-12-16

Zakres: kod klienta, testy, CI i dokumentacja. Bez zmian bazy, RLS, Storage, Edge Functions, danych, ról, sekretów, SMTP, płatności i wdrożeń.
Oznaczenia: **PASS** — sprawdzone i zaliczone, **FAIL** — sprawdzone i niezaliczone, **SKIP** — nie uruchomiono, **BLOCKED** — nie da się sprawdzić bez decyzji lub danych właściciela.

## 1. Model ról (z kodu, bez zmian)

- Role: tabela `user_roles`, enum `superadmin, admin, moderator, editor, support, premium`.
- Wejście do panelu = rola `admin`. Superadmin to **admin + superadmin**: każda kontrola superadmina w backendzie zaczyna się od kontroli admina. W bazie podglądu nie ma konta z `superadmin` bez `admin` (odczyt 2026-12-16).
- Role `moderator`, `editor`, `support` nie otwierają dziś żadnej trasy ani akcji; `premium` dotyczy wyłącznie odcinków podcastu.

## 2. Macierz tras

| Obszar | Gość | Zalogowany | Admin | Superadmin |
|---|---|---|---|---|
| Strony publiczne | otwarte | otwarte | otwarte | otwarte |
| `/moje-tnb`, `/ustawienia-konta` | logowanie (z powrotem na stronę) | otwarte | otwarte | otwarte |
| `/admin` i 26 podstron | logowanie (z powrotem na stronę) | „Brak dostępu” | panel | panel |

Każdy plik trasy panelu leży pod strażnikiem sesji (`/_authenticated`) i pod układem `/_authenticated/admin`; test wylicza pliki z katalogu, więc nowa trasa poza strażnikiem = FAIL.

## 3. Macierz akcji backendu (odczyt źródeł w repozytorium)

| Funkcja | Admin | Tylko superadmin | Bez roli |
|---|---|---|---|
| `tnb-admin` | 13 akcji | `updateEmailSettings` | — |
| `tnb-users` | `listUsers`, `getUserDetail` | `setUserRole` | — |
| `tnb-platform` | odczyt, prelaunch, układ podcastu, stan bezpieczeństwa | `updatePlatformSettings`, `setVisualEffects`, `setModuleVisibility` | — |
| `tnb-brand` | `getBrandSettings` | upload, finalizacja, zapis | publiczny GET obrazu |
| `tnb-notifications` | podglądy i odczyty | zapis/reset szablonu, włączanie zdarzeń, konfiguracja dostawy, test, kontrola duplikatów, ponowienie | — |
| `tnb-payments` | lista, test | `updatePaymentProvider`, `setPaymentEnvironment` | webhooki z podpisem |
| `tnb-article-newsletter` | przygotowanie, edycja, test | `sendArticleNewsletter` | — |
| `tnb-editor-ai`, `tnb-editor-materials` | — | wszystkie akcje | — |
| `tnb-articles`, `tnb-pages`, `tnb-templates`, `tnb-media-admin`, `tnb-library-admin`, `tnb-library-delivery`, `tnb-orders`, `tnb-meetings`, `tnb-consult`, `tnb-podcast`, `tnb-voice`, `tnb-youtube` | wszystkie akcje `admin*` | — | akcje publiczne / własne konto / cron |
| `tnb-assets`, `tnb-avatar`, `tnb-contact`, `tnb-guest-comments`, `tnb-health`, `tnb-media`, `tnb-newsletter`, `tnb-recommend` | brak akcji admina | — | publiczne lub własne konto |

Wynik: **nie znaleziono akcji admina, którą ukrywa tylko frontend** — każda ma kontrolę roli po stronie funkcji. Dotyczy kodu w repozytorium, nie wdrożonych wersji (patrz A2).

## 4. Co zmieniono w kliencie

- `src/lib/access.ts`: jedna logika decyzji — `adminGate`, `roleGranted`, `safeReturn`, `returnSearch`, `afterSignIn`, `mayOpen`.
- Panel (`/_authenticated/admin`): otwiera się wyłącznie dla zalogowanej sesji i poprawnej odpowiedzi o roli **dla tego samego konta**. Odpowiedź jest trzymana per konto; odpowiedź poprzedniego konta w tej samej karcie nie jest używana. Rola liczy się tylko jako dokładne `true`.
- Trzy osobne widoki: sprawdzanie, „Brak dostępu” (403, z przejściem do Moje TNB), „Nie udało się sprawdzić uprawnień” (z ponowieniem). Wcześniej błąd sieci wyglądał jak brak uprawnień.
- Koniec sesji (wygaśnięcie, wylogowanie w innej karcie) zamyka panel, czyści dane panelu z pamięci i prowadzi do logowania.
- Strażnik sesji przekazuje do `/auth` stronę, o którą proszono; po zalogowaniu następuje powrót. Cel powrotu musi być na liście dozwolonych ścieżek (bez adresów zewnętrznych, parametrów i `/auth`), więc pętla i otwarte przekierowanie są wykluczone.
- Świadome ograniczenie: nieudane ponowne sprawdzenie roli w tle (np. chwilowy brak sieci) nie zamyka panelu potwierdzonemu adminowi, żeby nie tracił niezapisanej pracy; backend i tak odmawia każdej akcji po odebraniu roli.

## 5. Wyniki

| Kontrola | Wynik |
|---|---|
| Testy jednostkowe (`bun run test`) | PASS — 397/397 (48 plików; 88 nowych w `access.test.tsx`, 4 z dopiętego pliku) |
| Testy Deno funkcji z CI (21 poleceń, 22 pliki; lokalnie, Deno 2.8.3) | PASS |
| Typecheck aplikacji, build, ESLint zmienionych plików (0 błędów), hosting, 61 tras, granice SPA, izolacja legacy, 29 funkcji w konfiguracji, skan sekretów | PASS |
| Macierz ról, bramka panelu, strażnik sesji, powrót po logowaniu (`src/lib/access.test.tsx`, MOCK) | PASS |
| Kontrakty ról w źródłach funkcji (ten sam plik) | PASS |
| Przeglądarka, 9 kontroli z **podstawioną** sesją i odpowiedzią o roli (bez prawdziwego konta) | PASS |
| E2E gość | PASS (lokalnie) |
| E2E użytkownik, E2E admin | **SKIP / BLOCKED** — brak czterech sekretów `TNB_E2E_*`; nie wykonano |
| Typy Edge Functions (`scripts/check-edge-function-types.sh`, Deno 2.8.3) | **21 PASS, 8 FAIL** (niżej; przed naprawą `tnb-library-delivery` 20/9) |
| Każdy plik testów uruchamiany w CI (`scripts/check-test-wiring.mjs`) | PASS po dopięciu `src/lib/payments/provider-contract.test.ts` (wcześniej nieuruchamiany) i usunięciu dwóch wpisów wskazujących usunięte pliki |
| GitHub Actions po zmianach workflow | **SKIP** — nie uruchomiono z tego środowiska |

### Typy Edge Functions — FAIL (bez naprawy w tym etapie)

| Funkcja | Błąd | Skutek |
|---|---|---|
| `tnb-templates` | `ALLOWED_ORIGINS` zadeklarowane dwa razy (linie 55 i 212) | plik w tej postaci nie powinien się w ogóle uruchomić |
| `tnb-article-newsletter` | brak zmiennej `mode` (linie 165, 190) | zapis do historii wysyłek i wysyłka testowa kończą się błędem |
| `tnb-consult`, `tnb-editor-ai`, `tnb-editor-materials`, `tnb-media-admin`, `tnb-meetings`, `tnb-platform` | niezgodności typów (wartości możliwie puste, wynik zapytania traktowany jak rekord) | bez dowodu błędu w działaniu; wymagają przeglądu |

Naprawione w repozytorium decyzją właściciela (niewdrożone): `tnb-library-delivery` — szczegóły w sekcji 8.

PASS: `tnb-library-delivery`, `tnb-admin`, `tnb-articles`, `tnb-assets`, `tnb-avatar`, `tnb-brand`, `tnb-contact`, `tnb-guest-comments`, `tnb-health`, `tnb-library-admin`, `tnb-media`, `tnb-newsletter`, `tnb-notifications`, `tnb-orders`, `tnb-pages`, `tnb-payments`, `tnb-podcast`, `tnb-recommend`, `tnb-users`, `tnb-voice`, `tnb-youtube`.

## 6. CI po zmianach

- `edge-function-types`: osobny status dla każdej z 29 funkcji (`fail-fast: false`). Osiem pozostanie czerwonych do czasu naprawy funkcji — to celowy, jawny FAIL.
- `auth-e2e`: osobne zadanie po `build` (pobiera zbudowany `dist`), z własnym statusem i podsumowaniem PASS/FAIL/SKIP dla gościa, użytkownika i admina. Zielone zadanie ze SKIP **nie** potwierdza logowania ani ról; `TNB_E2E_REQUIRE_AUTH=1` zamienia SKIP w FAIL.
- `build`: nowy krok sprawdza, że żaden plik testów nie jest pomijany.
- Artefakt `dist` zawiera teraz `.htaccess` (`include-hidden-files: true`); wcześniej pliki ukryte były pomijane przy wysyłce artefaktu, więc paczka do hostingu nie miała reguł tras.

## 7. Blokery i decyzje

- **A1 — naprawione w repozytorium, niewdrożone** (zob. `admin-panel-superadmin-403-2026-12-16.md`; objaw potwierdzony zrzutem z produkcji). Opis sprzed naprawy: Migracja `0060` wiąże `has_role` z `auth.uid()`. Piętnaście funkcji pyta o rolę połączeniem serwisowym, w którym `auth.uid()` jest puste: `tnb-admin`, `tnb-article-newsletter`, `tnb-consult`, `tnb-editor-ai`, `tnb-editor-materials`, `tnb-library-admin`, `tnb-library-delivery`, `tnb-meetings`, `tnb-notifications`, `tnb-orders`, `tnb-payments`, `tnb-podcast`, `tnb-youtube`, `tnb-media`, `tnb-assets`. Przy takiej definicji odpowiedź brzmi zawsze „nie”, czyli **odmowa także dla prawdziwego admina** (zamknięte, ale niedziałające). `tnb-users`, `tnb-platform`, `tnb-brand`, `tnb-media-admin` pytają w imieniu użytkownika, a `tnb-articles`, `tnb-pages`, `tnb-templates` czytają `user_roles` wprost — te nie są dotknięte. Baza podglądu Lovable ma starszą definicję bez wiązania, więc tam problem się nie ujawnia. Potwierdzenie wymaga konta testowego admina (E2E). Proponowana zmiana do osobnej zgody: w tych funkcjach czytać `user_roles` połączeniem serwisowym po zweryfikowaniu tokenu (wzorzec z `tnb-articles`).
- **A2.** Wdrożonych wersji funkcji nie da się porównać ze źródłami z tego środowiska.
- **A3.** Osiem funkcji nie przechodzi kontroli typów (tabela wyżej); naprawa i wdrożenie wymagają osobnej zgody. `tnb-library-delivery` jest naprawiona w repozytorium, ale **niewdrożona** — działająca wersja pozostaje bez zmian do osobnej decyzji o wdrożeniu.
- **A4.** Konta testowe i sekrety `TNB_E2E_USER_EMAIL`, `TNB_E2E_USER_PASSWORD`, `TNB_E2E_ADMIN_EMAIL`, `TNB_E2E_ADMIN_PASSWORD` — tworzy właściciel; bez nich E2E użytkownika i admina pozostaje SKIP.
- **A5 (decyzja).** Role `moderator`, `editor`, `support` istnieją, ale niczego nie otwierają.
- **A6.** Kontrola `eslint .` dla całego repozytorium nadal zgłasza błędy w nietkniętych plikach; CI sprawdza tylko zmienione pliki.

## 8. Naprawa `tnb-library-delivery` (repozytorium, bez wdrożenia)

Decyzja właściciela z 2026-12-16 dopuściła zmianę kodu tej jednej funkcji. Nic nie wdrożono; baza, dane, Storage, sekrety i SMTP bez zmian.

- `sha256(...)` → istniejący `hashFreeMaterialToken` z `token.ts` (SHA-256, zapis szesnastkowy, 64 znaki). To ten sam helper, którego funkcja już używała przy odświeżaniu linku, więc format skrótu w bazie się nie zmienia.
- `TTL_H.email` → `FREE_MATERIAL_TTL_HOURS.email` (72 godziny) z `delivery-policy.ts`.
- Typy: jawna odmowa, gdy materiału nie ma (ten sam komunikat i kod 400 co dotąd); nazwa pliku czytana bezpiecznie; `resolveLibraryFilePath` dla czytelnika przyjmuje wyłącznie `file_path`, więc ścieżka oryginału nie może tam trafić nawet przez pomyłkę.
- Kontrakt API, format tokenu (32 losowe bajty, 43 znaki), czasy ważności (24 h / 72 h) i adres podpisany na 300 s — bez zmian.

Testy (`handler.test.ts`, 10 testów, **backend podstawiony** — prawdziwy kod obsługi żądań, ale każde zapytanie do bazy, Storage i logowania odbiera atrapa; żadnej sieci, wysyłki ani zapisu):
- zgłoszenie z pobraniem: token zwrócony raz, w bazie tylko jego skrót, ważność 24 h;
- zgłoszenie e-mail: token nigdy nie wraca do przeglądarki, ważność 72 h, bez SMTP tylko symulacja, treść podaje „72 godziny”;
- odmowy: materiał niedostępny, bot, brak pliku, limit zgłoszeń, błędne dane, nieudany zapis;
- odebranie: wyszukanie po skrócie tokenu, plik końcowy, podpis na 300 s, licznik pobrań;
- token nieznany, anulowany, wygasły, bez daty, o złej długości; materiał wycofany, brak pliku, nieudany podpis;
- akcje admina bez sesji = 401.

CI: w zadaniu `edge-payment-helper-tests` dwa wymagane kroki (test obsługi żądań i `deno check` tej funkcji), bez `continue-on-error` i bez warunków pomijania; dodatkowo osobny status w `edge-function-types`.

Nadal niezweryfikowane: działanie wdrożonej funkcji z prawdziwą bazą i Storage (brak wdrożenia i kont testowych). Uwaga A1 dotyczy także akcji admina tej funkcji.
