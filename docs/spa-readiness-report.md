# Raport gotowości React SPA

Stan na 2026-12-11. Raport opisuje stan repozytorium i dowody z PR/CI. Nie oznacza zgody na wdrożenie produkcyjne.

## Status obszarów

| Obszar | Stan | Dowód | Kto ma wykonać działanie |
|---|---|---|---|
| Usunięcie pozostałości TanStack Start z głównego runtime | Wstępnie potwierdzone w roadmapie; wymaga utrzymania kontroli regresji | PR #112, commit `38708903f95bfe0e87f4fad8f1f233a470f316f0`, merge `9e812d020ab3a964d609784e5527d0c05654257f`; roadmapa wskazuje 61 tras React i brak plików runtime Start w `src/` | Zespół utrzymujący repo |
| Konfiguracja builda SPA i testy ścieżek chronionych | Zmiany scalone; pełny E2E uwierzytelnionego użytkownika/admina wymaga kont testowych | PR #113, head `c2298bfe8e325b657a72fe6f324d199f1d170cf4`, merge `cb2119b95268b411e23d0a83e976f543803fd84b`; run #1081 wymaga ostrożnej interpretacji — wcześniejszy zapis wskazywał początkowy fail walidacji zmiennej | Właściciel: skonfigurować konta testowe i sekrety; następnie potwierdzić run E2E |
| Porządek bun.lock | Scalone | PR #114, run #1084, head `152d2048c31f0cb2bb80be94ca200785b7b757ca`, merge `a469878523e602b9171f5eaeaccb46b2ef0d4040` | Brak |
| Publiczne trasy, treść i zasoby w przeglądarce | **BLOKER PRODUKCYJNY — PR #115 otwarty** | Run #1100 / ID `48873718532`, head `78c608d8c98bbc278bc50982486933818c380d72`: `edge-payment-helper-tests` success; `build` failure w kroku `Browser smoke test for React SPA deep links`. Potwierdzony poza CI błąd: **tnb-brand 404 dla obrazów marki — czeka na poprawkę i deploy**. | Zespół/Lovable: poprawić przyczynę 404 i wdrożyć zatwierdzoną poprawkę; następnie ponowić pełny CI. Nie scalać PR przed zielonym CI i potwierdzeniem obrazów. |
| Plan zgodności Edge Functions | Dokumentacja scalona; brak wdrożenia | PR #116, run #1087, head `7aafcf17e83d054397109cb4fd3e5cae261e4ac4`, merge `df3dc121bcd9fe2fb9ce36f3c8f734097493f34f`; `docs/edge-functions-deploy-plan.md` | Właściciel: przejrzeć tabelę różnic i zatwierdzić zakres/termin wdrożenia |
| Migracje bazy produkcyjnej | Nie wykonano dry-run dla aktualnego main | Brak dowodu z workflow produkcyjnego | Właściciel: uruchomić ręczny dry-run workflow „Supabase production migration deploy” dla aktualnego main |
| Edge Functions na produkcji | Nie wdrażano; rozbieżności opisane w planie | `docs/edge-functions-deploy-plan.md`, PR #116 | Właściciel: zatwierdzić każdą funkcję do wdrożenia; nie wdrażać automatycznie |
| Hosting CyberFolks | Niezweryfikowany w rzeczywistym hostingu | Brak testu wdrożeniowego na hostingu | Właściciel/administrator hostingu: ustawić wymagane `VITE_*` i fallback SPA do `index.html`, następnie wykonać test deep-linków |
| Płatności i poczta | Niepotwierdzone w docelowym środowisku | CI obejmuje testy kontraktów/webhooków, ale nie jest dowodem konfiguracji produkcyjnych dostawców | Właściciel: potwierdzić konfigurację dostawcy płatności, webhooków, SMTP i scenariusze sandbox |
| Dynamiczne treści publiczne bez fixture | Częściowo poza zakresem audytu przeglądarkowego | PR #115 raportuje dynamiczne trasy bez rzeczywistych linków/fixture; nie generuje sztucznych slugów ani tokenów | Właściciel: wskazać reprezentatywne publiczne rekordy/test fixtures lub uzupełnić brakujące treści |

## Wynik audytu PR #115

CI run #1100 potwierdziło build SPA, kontrolę konfiguracji Supabase, statyczny fallback tras i weryfikację pokrycia route tree. Smoke test tras przeszedł: 14 tras publicznych/deep-link wyrenderowało się w Chromium bez nieobsłużonych błędów przeglądarki. Job `edge-payment-helper-tests` zakończył się sukcesem. Audyt treści/zasobów przerwał dalsze kroki joba `build`.

**Blokujący błąd produkcyjny:** tnb-brand 404 dla obrazów marki — czeka na poprawkę i deploy. Według diagnozy zewnętrznej potwierdzonej curl-em na produkcyjnej funkcji endpoint zwraca 404 dla wszystkich czterech obrazów wskazanych w `platform_settings.brand_settings`, mimo że pliki istnieją w Storage. CORS dla `http://localhost:5173` działa poprawnie. Przyczyna jest diagnozowana przez Lovable; PR #115 nie zmienia funkcji `tnb-brand` ani konfiguracji CORS.

**Pozostałe wyniki z run #1100:** w logu kroku przeglądarkowego nie odnotowano innych kategorii błędów aplikacji/zasobów poza niezaładowanymi obrazami `tnb-brand`. Wypisano też dynamiczne trasy bez publicznych fixture: `/artykuly/$slug`, `/biblioteka/$slug`, `/podcast/$slug`, `/spolecznosc/$postId`, `/strony/$slug`, `/zakup/$token`, `/spotkania/rezerwacja/$token`, `/spotkania/zgloszenie/$token` — to informacja o braku danych testowych, nie błąd wykonania.

Nie stwierdzono w tym runie błędu CORS. PR #115 pozostaje otwarty do czasu poprawki i deployu `tnb-brand`, ponownego zielonego CI oraz potwierdzenia wyświetlania obrazów.

## Do zrobienia przez właściciela

- [ ] Uruchomić ręczny dry-run workflow „Supabase production migration deploy” dla aktualnego `main`; bez zatwierdzenia nie wykonywać migracji produkcyjnej.
- [ ] Dodać sekrety Actions `TNB_E2E_USER_EMAIL`, `TNB_E2E_USER_PASSWORD`, `TNB_E2E_ADMIN_EMAIL`, `TNB_E2E_ADMIN_PASSWORD` dla dedykowanych kont testowych. Nie używać prawdziwego konta administratora produkcyjnego.
- [ ] Podjąć i zapisać decyzję dotyczącą PR #103 (`prelaunch_signups`).
- [ ] Zatwierdzić lub odrzucić plan wdrożenia Edge Functions po przeglądzie `docs/edge-functions-deploy-plan.md`. Do tego czasu nie wdrażać funkcji.
- [ ] Skonfigurować hosting CyberFolks: zmienne `VITE_*`, fallback SPA do `index.html`, routing deep-linków.
- [ ] Potwierdzić produkcyjną konfigurację płatności, webhooków oraz poczty SMTP i przeprowadzić testy sandbox.
- [ ] Dostarczyć rzeczywiste fixture/testowe rekordy dla dynamicznych tras publicznych, których nie da się zweryfikować z linków listingów.
- [ ] **Bloker:** doprowadzić do poprawki i deployu `tnb-brand`; obecnie endpoint zwraca 404 dla czterech obrazów marki mimo istnienia plików w Storage. Następnie ponowić CI i potwierdzić status HTTP oraz renderowanie obrazów.
- [ ] Uzupełnić rzeczywiste fixture dla dynamicznych tras wymienionych w wyniku audytu PR #115.

## Granice wykonanych działań

Nie wykonano deployu Edge Functions, migracji produkcyjnej, zmian danych Supabase, zmian sekretów ani ustawień repozytorium. PR #115 nie został scalony, ponieważ CI jest czerwone.

## Kryterium zakończenia migracji

Migrację można uznać za gotową do wdrożenia dopiero po zielonym CI dla aktualnego `main`, zaliczeniu audytu treści/zasobów, potwierdzeniu E2E z kontami testowymi, ręcznym dry-run migracji, decyzjach właściciela dotyczących PR #103 i Edge Functions oraz weryfikacji hostingu, płatności i poczty.
