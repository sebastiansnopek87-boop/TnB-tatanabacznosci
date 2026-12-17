# Raport gotowości React SPA

Stan na 2026-12-12. Raport opisuje stan repozytorium i dowody z PR/CI. Nie oznacza zgody na wdrożenie produkcyjne.

## Status obszarów

| Obszar | Stan | Dowód | Kto ma wykonać działanie |
|---|---|---|---|
| Usunięcie pozostałości TanStack Start z głównego runtime | Wstępnie potwierdzone w roadmapie; wymaga utrzymania kontroli regresji | PR #112 i aktualna roadmapa na `main`; 61 tras React, brak plików runtime Start w `src/` | Zespół utrzymujący repo |
| Konfiguracja builda SPA i testy ścieżek chronionych | Zmiany scalone; pełny E2E uwierzytelnionego użytkownika/admina wymaga kont testowych | PR #113 scalony; pełny read-only authenticated React SPA E2E użytkownika/admina potwierdzony w CI run #48912706585 po PR #120 | Właściciel: skonfigurować konta testowe i sekrety; następnie potwierdzić run E2E |
| Porządek bun.lock | Scalone | PR #114, run #1084, head `152d2048c31f0cb2bb80be94ca200785b7b757ca`, merge `a469878523e602b9171f5eaeaccb46b2ef0d4040` | Brak |
| Publiczne trasy, treść i zasoby w przeglądarce | **BLOKER PRODUKCYJNY — PR #115 otwarty** | Run #1101 / ID `48875396892`, head `70cba29022aa727ffeafe0c25f302fca59f748b6`: `edge-payment-helper-tests` success; `build` failure w kroku `Browser smoke test for React SPA deep links`. Potwierdzony poza CI błąd: **tnb-brand 404 dla obrazów marki — czeka na poprawkę i deploy**. | Zespół/Lovable: poprawić przyczynę 404 i wdrożyć zatwierdzoną poprawkę; następnie ponowić pełny CI. Nie scalać PR przed zielonym CI i potwierdzeniem obrazów. |
| Plan zgodności Edge Functions | Dokumentacja scalona; brak wdrożenia | PR #116, run #1087, head `7aafcf17e83d054397109cb4fd3e5cae261e4ac4`, merge `df3dc121bcd9fe2fb9ce36f3c8f734097493f34f`; `docs/edge-functions-deploy-plan.md` | Właściciel: przejrzeć tabelę różnic i zatwierdzić zakres/termin wdrożenia |
| Migracje bazy produkcyjnej | Nie wykonano dry-run dla aktualnego main | Brak dowodu z workflow produkcyjnego | Właściciel: uruchomić ręczny dry-run workflow „Supabase production migration deploy” dla aktualnego main |
| Edge Functions na produkcji | Nie wdrażano; rozbieżności opisane w planie | `docs/edge-functions-deploy-plan.md`, PR #116 | Właściciel: zatwierdzić każdą funkcję do wdrożenia; nie wdrażać automatycznie |
| Hosting CyberFolks | Niezweryfikowany w rzeczywistym hostingu | Brak testu wdrożeniowego na hostingu | Właściciel/administrator hostingu: ustawić wymagane `VITE_*` i fallback SPA do `index.html`, następnie wykonać test deep-linków |
| Płatności i poczta | Niepotwierdzone w docelowym środowisku | CI obejmuje testy kontraktów/webhooków, ale nie jest dowodem konfiguracji produkcyjnych dostawców | Właściciel: potwierdzić konfigurację dostawcy płatności, webhooków, SMTP i scenariusze sandbox |
| Dynamiczne treści publiczne bez fixture | Częściowo poza zakresem audytu przeglądarkowego | PR #115 raportuje dynamiczne trasy bez rzeczywistych linków/fixture; nie generuje sztucznych slugów ani tokenów | Właściciel: wskazać reprezentatywne publiczne rekordy/test fixtures lub uzupełnić brakujące treści |

## Wynik audytu PR #115

CI run #1101 potwierdziło build SPA, kontrolę konfiguracji Supabase, statyczny fallback tras i weryfikację pokrycia route tree. Smoke test tras przeszedł: 14 tras publicznych/deep-link wyrenderowało się w Chromium bez nieobsłużonych błędów przeglądarki. Job `edge-payment-helper-tests` zakończył się sukcesem. Audyt treści/zasobów przerwał dalsze kroki joba `build`.

**Blokujący błąd produkcyjny:** tnb-brand 404 dla obrazów marki — czeka na poprawkę i deploy. Według diagnozy zewnętrznej potwierdzonej curl-em na produkcyjnej funkcji endpoint zwraca 404 dla wszystkich czterech obrazów wskazanych w `platform_settings.brand_settings`, mimo że pliki istnieją w Storage. CORS dla `http://localhost:5173` działa poprawnie. Przyczyna jest diagnozowana przez Lovable; PR #115 nie zmienia funkcji `tnb-brand` ani konfiguracji CORS.

**Pozostałe wyniki z run #1100:** w logu kroku przeglądarkowego nie odnotowano innych kategorii błędów aplikacji/zasobów poza niezaładowanymi obrazami `tnb-brand`. Wypisano też dynamiczne trasy bez publicznych fixture: `/artykuly/$slug`, `/biblioteka/$slug`, `/podcast/$slug`, `/spolecznosc/$postId`, `/strony/$slug`, `/zakup/$token`, `/spotkania/rezerwacja/$token`, `/spotkania/zgloszenie/$token` — to informacja o braku danych testowych, nie błąd wykonania.

Nie stwierdzono w tym runie błędu CORS. PR #115 pozostaje otwarty do czasu poprawki i deployu `tnb-brand`, ponownego zielonego CI oraz potwierdzenia wyświetlania obrazów.

## Do zrobienia przez właściciela

- [ ] Uruchomić ręczny dry-run workflow „Supabase production migration deploy” dla aktualnego `main`; bez zatwierdzenia nie wykonywać migracji produkcyjnej.
- [x] Skonfigurowano wymagane zmienne/sekrety testowe; read-only authenticated E2E użytkownika i administratora zaliczone w run #48912706585. Konta produkcyjne nie były używane.
- [ ] Podjąć i zapisać decyzję dotyczącą PR #103 (`prelaunch_signups`).
- [ ] Zatwierdzić lub odrzucić plan wdrożenia Edge Functions po przeglądzie `docs/edge-functions-deploy-plan.md`. Do tego czasu nie wdrażać funkcji.
- [ ] Skonfigurować hosting CyberFolks: zmienne `VITE_*`, fallback SPA do `index.html`, routing deep-linków.
- [ ] Potwierdzić produkcyjną konfigurację płatności, webhooków oraz poczty SMTP i przeprowadzić testy sandbox.
- [ ] Dostarczyć rzeczywiste fixture/testowe rekordy dla dynamicznych tras publicznych, których nie da się zweryfikować z linków listingów.
- [ ] **Bloker:** doprowadzić do poprawki i deployu `tnb-brand`; obecnie endpoint zwraca 404 dla czterech obrazów marki mimo istnienia plików w Storage. Następnie ponowić CI i potwierdzić status HTTP oraz renderowanie obrazów.
- [ ] Uzupełnić rzeczywiste fixture dla dynamicznych tras wymienionych w wyniku audytu PR #115.

## Granice wykonanych działań

Nie wykonano deployu Edge Functions, migracji produkcyjnej, zmian danych Supabase, zmian sekretów ani ustawień repozytorium. PR #115 nie został scalony: audyt wykrywa nadal produkcyjny błąd obrazów `tnb-brand`.

## Aktualizacja stanu na 2026-12-12

- PR #118 został scalony po pełnym zielonym CI run #1103 (ID `48912073688`); naprawiono jawne `any` w `src/lib/home-content.ts` bez osłabiania lint.
- PR #120 został scalony po pełnym zielonym CI run #48912706585; zsynchronizowano roadmapę z aktualnym stanem. Build, fallback SPA, 61 tras, Chromium smoke, TypeScript, lint, testy jednostkowe, skan artefaktu i read-only authenticated E2E zakończyły się sukcesem; `edge-payment-helper-tests` również success.
- PR #119 zamknięto jako zastąpiony przez #120.
- PR #117 pozostaje historycznym raportem z przestarzałej gałęzi; niniejsza aktualizacja powinna być oceniana względem świeżego `main`.
- PR #115 nadal blokuje finalny audyt obrazów: `tnb-brand` zwraca 404. Nie ma zgody na deploy ani zmiany produkcyjne.

## Kryterium zakończenia migracji

Migrację można uznać za gotową do wdrożenia dopiero po zielonym CI dla aktualnego `main`, zaliczeniu audytu treści/zasobów, potwierdzeniu E2E z kontami testowymi, ręcznym dry-run migracji, decyzjach właściciela dotyczących PR #103 i Edge Functions oraz weryfikacji hostingu, płatności i poczty.


## Aktualizacja po PR #122 — 2026-12-12

- PR #122 został scalony: `2f5f8dae16da5ac910ad23bd0277cedb4f39d458`.
- CI run #1112 (`48942231372`) zakończył się sukcesem. Oba joby — `build` i `edge-payment-helper-tests` — mają `success`.
- Job `build` potwierdził build SPA, fallback tras, 61 tras React, Chromium deep-link smoke, TypeScript, granice SPA, izolację legacy runtime, testy jednostkowe, skan artefaktu, lint oraz read-only authenticated React SPA E2E.
- PR #122 stabilizuje test audytu publicznych treści i zasobów przez oczekiwanie na zamontowanie React i widoczność przycisku Menu; asercje audytu pozostały aktywne.
- PR #115 zamknięto jako zastąpiony. Wcześniejsza diagnoza 404 `tnb-brand` jest nieaktualna: kontrola read-only potwierdziła cztery obiekty Storage i HTTP 200 w logach funkcji.
- Nadal niepotwierdzone: rzeczywisty hosting CyberFolks, dynamiczne trasy bez fixture oraz docelowe przepływy płatności i SMTP. Produkcyjny dry-run migracji i decyzje o wdrożeniu Edge Functions nadal wymagają osobnej akceptacji.
- Nie wykonano zmian produkcyjnych, migracji bazy ani deployu Edge Functions.

## Aktualizacja audytu — 2026-12-12, źródło Lovable TataNaBacznosci

Ta sekcja jest nadrzędna wobec wcześniejszych, historycznych opisów PR #115 i #117 w tym raporcie. Nie wolno traktować ich starych statusów jako bieżących.

- PR #124 został scalony do `main`: merge commit `926dfc2978214a4fbddc7c5aa191f86ccb3b9557`.
- Workflow push dla tego commita, run #1118 (ID `49016859058`), zakończył się sukcesem. Joby `build` oraz `edge-payment-helper-tests` mają status `success`. Build przeszedł m.in. fallback SPA, kontrolę 61 tras, Chromium deep-link smoke, TypeScript, granice SPA, izolację legacy runtime, testy jednostkowe, skan artefaktu, lint i read-only authenticated E2E.
- PR #115 i #117 są zamknięte jako zastąpione; PR #115 przez #122, PR #117 przez #121. Dawny opis blokera `tnb-brand` 404 jest nieaktualny — późniejszy audyt zapisany w roadmapie potwierdził cztery obiekty Storage i HTTP 200 w logach Edge.
- Odczytano aktywny projekt Lovable `TataNaBacznosci` (ID `182d8df3-9e8b-4c28-9f51-3ca8313666e7`) w trybie read-only. Baza zawiera m.in. 11 rekordów artykułów (6 opublikowanych), 7 stron CMS (6 opublikowanych), 3 opublikowane odcinki podcastu, 3 rekordy wideo (2 opublikowane) i 7 materiałów biblioteki (w tym 2 opublikowane). Liczniki dotyczą tego projektu i nie powinny być mieszane ze starszymi projektami.
- Kontrola struktury potwierdziła, że artykuły i strony CMS przechowują sekcje JSON; w opublikowanych treściach występują typy sekcji tekst, cytat, obraz, hero, columns, values, CTA oraz bloki strony głównej. Adaptery SPA mają wspólną normalizację sekcji. Wymaga dalszej regresji renderowania rzeczywistych rekordów w preview/środowisku docelowym.
- Podcast ma trzy opublikowane rekordy z plikami audio i okładkami wskazanymi ścieżkami Storage. Biblioteka ma dwa opublikowane materiały: poradnik z treścią i PDF z wygenerowanym plikiem po watermarkingu. Odczyt rekordów nie stanowi jeszcze dowodu, że wszystkie pliki są dostępne przez docelowe endpointy i poprawnie renderowane w przeglądarce.
- Kod SPA odczytuje artykuły i strony bezpośrednio przez Supabase/RLS, podcast przez `tnb-podcast`, a administrację biblioteki przez `tnb-library-admin`; pliki chronione są udostępniane osobnymi operacjami. Nie wykryto podstaw do kopiowania danych ani do zmian schematu.
- Nadal niepotwierdzone pozostają: test rzeczywistego hostingu CyberFolks, pełna regresja dynamicznych tras na rekordach źródłowych, przepływy płatności i SMTP w sandbox/docelowym środowisku, produkcyjny dry-run migracji oraz decyzje właściciela dotyczące PR #103 i wdrożeń Edge Functions.
- Granice bezpieczeństwa: wykonano wyłącznie odczyty repozytorium i bazy. Nie zmieniano danych, Storage, sekretów, CORS, schematu bazy, Edge Functions ani hostingu. Nie kopiowano treści pomiędzy projektami.


## Aktualizacja po PR #126 — 2026-12-12

- PR #126 scalony do `main`: `03e944443618f24eba8d65d57397d488fda6f9ff`.
- CI run #1121 (ID `49026062013`) zakończył się sukcesem: job `build` oraz `edge-payment-helper-tests` mają status `success`.
- Nowy test sprawdza istniejącą regułę uprawnienia do zamówionego materiału: statusy `paid`, `refund_pending`, `refunded` wymagają `paid_at` i braku `access_revoked_at`; pozostałe statusy, brak potwierdzonej płatności i cofnięte uprawnienie odmawiają dostępu.
- Regułę `hasAccess` wydzielono do `supabase/functions/tnb-orders/library-order-access.ts`; funkcja zamówień używa tego samego helpera. Nie zmieniono semantyki reguły.
- CI uruchamia test przed type-checkiem `tnb-orders`. Test, type-check Edge Functions, build SPA, deep-link smoke, TypeScript, testy jednostkowe, lint i read-only authenticated E2E przeszły.
- Zakres dowodu jest ograniczony: testuje logikę decyzji o uprawnieniu, nie rzeczywiste wydawanie signed URL, TTL, zawartość Storage, dostęp obcego użytkownika ani transakcję sandbox. Te scenariusze pozostają do weryfikacji integracyjnej.
- Nie wykonano zmian produkcyjnych, migracji, deployu Edge Functions, zmian danych, Storage, sekretów ani CORS.


## Aktualizacja po PR #128 — 2026-12-12

- PR #128 scalony: `38b13172ebaaa349572169d17fe1ab636fc1bf3f`; CI run #1126 (`49026972161`) zakończył się sukcesem dla obu jobów: `build` i `edge-payment-helper-tests`.
- Nowe testy wektorów podpisów P24, Tpay i PayU oraz przypadków odrzucenia nieprawidłowych podpisów są wykonywane w CI. Nie zmieniono logiki obsługi webhooków ani ustawień operatorów.
- Nadal brak dowodu integracyjnego dla rzeczywistych plików premium, granic dostępu między użytkownikami, signed URL/TTL, oryginału i finalnego PDF oraz awarii watermarkingu.
- Audyt kodu potwierdza, że endpoint publicznego pliku najpierw sprawdza publikację materiału i RPC `library_can_read`, a następnie wydaje signed URL na 300 sekund. Endpoint admina wymaga roli admin i wydaje signed URL dla final/original na 300 sekund. To przegląd kodu, nie test wykonania na rzeczywistym koncie ani Storage.
- Reguła entitlement w `tnb-orders` dopuszcza `paid`, `refund_pending` i `refunded` przy `paid_at` i bez `access_revoked_at`. Nie zmieniono jej: przed korektą trzeba prześledzić pełną procedurę zwrotu i potwierdzić zamierzoną politykę biznesową.
- Nie wykonano migracji, zmian danych/Storage, deployu Edge Functions, zmian sekretów, CORS ani hostingu.


## Aktualizacja po PR #131 — 2026-12-15

- PR #131 scalony do `main`: merge commit `32a854ea9885c8b51031770295d8c3ab65b0a993`; CI PR run #1134 (ID `49065840683`) zakończony sukcesem dla `build` i `edge-payment-helper-tests`.
- Push workflow dla merge commita, run ID `49478732678`, również zakończył się sukcesem dla obu jobów.
- Zabezpieczenie dostępu do plików biblioteki: publiczny odbiorca otrzymuje wyłącznie finalny `file_path`; oryginalny plik pozostaje dostępny przez ścieżkę administracyjną. Zmiana ma testy jednostkowe/kontraktowe; nie była testem na rzeczywistym Storage ani kontach użytkowników.
- **Autodeploy:** sprawdzono aktualny `.github/workflows/ci.yml`. Workflow reaguje na push do `main`, buduje SPA, wykonuje testy i zapisuje artefakt `dist/` w GitHub Actions na 14 dni. Nie zawiera kroku publikacji na CyberFolks ani inny hosting. Nie potwierdzono osobnego webhooka/pipeline po stronie CyberFolks — status autodeployu pozostaje niezweryfikowany.
- Następny bezpieczny etap: ustalić dostępny mechanizm wdrażania CyberFolks i przygotować projekt konfiguracji/pipeline z dry-run lub staging. Nie dodawać sekretów ani uruchamiać produkcyjnego deployu bez potwierdzenia docelowego katalogu, sposobu uwierzytelnienia i zgody właściciela.
- Nadal otwarte: rzeczywisty hosting/deep-linki, dynamiczne trasy z fixture, płatności i SMTP w sandbox, dry-run migracji produkcyjnej, decyzja PR #103 oraz plan Edge Functions.
- Nie wykonano zmian produkcyjnych, migracji, deployu Edge Functions, zmian sekretów, danych ani Storage.


## Aktualizacja po PR #133 — 2026-12-15

PR #133 został scalony do `main` (merge commit `0c2670c35fa61ccc74eb9a916491b0f7b179841a`) po zielonym CI run #1139 / `49481130485`. Oba joby zakończyły się sukcesem: `build` i `edge-payment-helper-tests`.

Przetwarzanie PDF biblioteki korzysta teraz z wydzielonego, testowalnego pipeline'u. Obsłużono błędy zapisu stanów, sprzątanie osieroconego pliku po nieudanym przypisaniu oraz raportowanie wtórnych błędów sprzątania/statusu. Test kontraktowy SPA sprawdza aktualny podział odpowiedzialności oraz zachowanie oryginalnego i finalnego pliku.

To potwierdza testy helpera i kontrakt kodu, nie rzeczywiste wydawanie plików w Storage. Nadal wymagają weryfikacji signed URL/TTL, separacja użytkowników, publiczny dostęp wyłącznie do finalnego PDF i administracyjny dostęp do oryginału — w izolowanym środowisku z dedykowanymi kontami. Push CI po merge był w toku w chwili sporządzenia aktualizacji.

Nie zmieniono produkcyjnej bazy, danych, Storage, sekretów, CORS ani hostingu; nie wdrażano migracji ani Edge Functions. Autodeploy na CyberFolks nadal nie jest potwierdzony.


## Korekta stanu na 2026-12-16 — nadrzędna wobec wcześniejszych wpisów

- Aktualne `main` zawiera statyczne React SPA: `createRoot`, TanStack Router, Vite i `dist/`.
- W `src/` nie ma plików `*.functions.ts` / `*.server.ts` ani middleware TanStack Start. Jedyny `editor.server.ts` leży w kodzie Edge Function.
- `@tanstack/react-start` nie występuje w `package.json` ani `bun.lock`.
- CI run `49864307378` dla commita `4b924b7da99c42742c1ab8fc211899d6845350af` zakończył się sukcesem: build, testy pomocnicze i 29/29 kontroli typów Edge Functions.
- CI run `49879899842` dla aktualizacji dokumentacji był w trakcie wykonywania w chwili audytu; job build nie miał jeszcze wyniku końcowego.
- Weryfikacja tree: 61 plików tras; `public/.htaccess` jest kopiowany do `dist/.htaccess` i sprawdzany przez CI.
- Nadal niepotwierdzone: staging/produkcja na CyberFolks (LiteSpeed), uwierzytelnione E2E user/admin na dedykowanych kontach oraz zgodność produkcyjnego Supabase z kodem `main`.
- Starsze opisy blokera `tnb-brand` 404 i wcześniejszych liczników migracji są historyczne; przed działaniem operacyjnym należy korzystać z najnowszej roadmapy i aktualnego CI.
- CI publikuje artefakt `dist/`, ale nie ma w repo kroku deployu na CyberFolks. Produkcja nie została zmieniona.


## Korekta stanu na 2026-12-17 — nadrzędna wobec wpisów historycznych

Źródło: aktualny stan repozytorium `main` po PR #141, commit `69582c827bfdb478b36824b38771647f2952dbd2`.

- CI run `49905876482` dla scalonego stanu `main` zakończył się sukcesem: wszystkie 30 zadań, w tym build SPA, testy, kontrola typów i wszystkie 29 zadań typów Edge Functions.
- React SPA jest uruchamiane przez `src/main.tsx` (`createRoot`) i `src/router.tsx`; build jest statycznym `dist/`. W `src/` nie ma już plików `*.functions.ts` / `*.server.ts` ani middleware auth TanStack Start. `@tanstack/react-start` nie występuje w manifeście ani lockfile.
- Drzewo zawiera 61 tras React, 28 adapterów w `src/lib/api/` i 29 katalogów Edge Functions. Adaptery i trasy wymagają dalszego porównania zachowania 1:1; sama liczba plików nie potwierdza pełnej paryteczności.
- Testy E2E gościa nie zastępują testów zalogowanego użytkownika i administratora. Brak kompletu dedykowanych sekretów `TNB_E2E_*` oznacza SKIP/BLOCKED dla chronionych przepływów, a nie PASS.
- Poprawka wspólnego sprawdzania ról dla 16 Edge Functions znajduje się w repozytorium, ale nie została wdrożona. Produkcyjne działanie panelu administratora i pozostałych chronionych akcji pozostaje niepotwierdzone do czasu kontrolowanego testu wdrożonej wersji.
- CI publikuje artefakt statyczny, ale nie wykonuje deployu na CyberFolks. Brak potwierdzonego stagingu i testów LiteSpeed/.htaccess oznacza, że hosting nadal jest bramą przed przełączeniem ruchu.
- Migracje, RLS, Storage, dane, sekrety, SMTP, Edge Functions i hosting produkcyjny nie były zmieniane w ramach tej aktualizacji.
- Płatności pozostają odroczone do końca migracji i osobnej decyzji właściciela.

### Następny zakres prac w repozytorium

1. Dokończyć porównanie tras i adapterów: walidacje wejścia/wyjścia, błędy, role, retry oraz skutki uboczne względem Edge Functions i pozostałych historycznych kontraktów.
2. Uzupełniać brakujące testy kontraktowe tam, gdzie obecne testy nie sprawdzają rzeczywistego zachowania adaptera.
3. Naprawiać potwierdzone różnice w większych, spójnych pakietach; nie tworzyć zmian wyłącznie dla zwiększenia liczby commitów.
4. Zachować rozdział: zmiany repozytorium i CI można realizować w PR; wdrożenia, dane i konfiguracja środowisk wymagają odrębnej zgody.
