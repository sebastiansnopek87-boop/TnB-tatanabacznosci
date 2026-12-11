# Raport gotowości React SPA

Stan na 2026-12-11. Raport opisuje stan repozytorium i dowody z PR/CI. Nie oznacza zgody na wdrożenie produkcyjne.

## Status obszarów

| Obszar | Stan | Dowód | Kto ma wykonać działanie |
|---|---|---|---|
| Usunięcie pozostałości TanStack Start z głównego runtime | Wstępnie potwierdzone w roadmapie; wymaga utrzymania kontroli regresji | PR #112, commit `38708903f95bfe0e87f4fad8f1f233a470f316f0`, merge `9e812d020ab3a964d609784e5527d0c05654257f`; roadmapa wskazuje 61 tras React i brak plików runtime Start w `src/` | Zespół utrzymujący repo |
| Konfiguracja builda SPA i testy ścieżek chronionych | Zmiany scalone; pełny E2E uwierzytelnionego użytkownika/admina wymaga kont testowych | PR #113, head `c2298bfe8e325b657a72fe6f324d199f1d170cf4`, merge `cb2119b95268b411e23d0a83e976f543803fd84b`; run #1081 wymaga ostrożnej interpretacji — wcześniejszy zapis wskazywał początkowy fail walidacji zmiennej | Właściciel: skonfigurować konta testowe i sekrety; następnie potwierdzić run E2E |
| Porządek bun.lock | Scalone | PR #114, run #1084, head `152d2048c31f0cb2bb80be94ca200785b7b757ca`, merge `a469878523e602b9171f5eaeaccb46b2ef0d4040` | Brak |
| Publiczne trasy, treść i zasoby w przeglądarce | **NIEZALICZONE — PR otwarty** | PR #115, head `40d37f19f750295ef6a46d81f5f50b386df6a551`, run #1094 / ID `48866884616`: job `edge-payment-helper-tests` success, job `build` failure w kroku `Browser smoke test for React SPA deep links` | Zespół: rozdzielić błędy testowego originu CORS od rzeczywistych błędów zasobów; poprawić aplikację/środowisko testowe i ponowić CI. Nie scalać PR przed zielonym CI |
| Plan zgodności Edge Functions | Dokumentacja scalona; brak wdrożenia | PR #116, run #1087, head `7aafcf17e83d054397109cb4fd3e5cae261e4ac4`, merge `df3dc121bcd9fe2fb9ce36f3c8f734097493f34f`; `docs/edge-functions-deploy-plan.md` | Właściciel: przejrzeć tabelę różnic i zatwierdzić zakres/termin wdrożenia |
| Migracje bazy produkcyjnej | Nie wykonano dry-run dla aktualnego main | Brak dowodu z workflow produkcyjnego | Właściciel: uruchomić ręczny dry-run workflow „Supabase production migration deploy” dla aktualnego main |
| Edge Functions na produkcji | Nie wdrażano; rozbieżności opisane w planie | `docs/edge-functions-deploy-plan.md`, PR #116 | Właściciel: zatwierdzić każdą funkcję do wdrożenia; nie wdrażać automatycznie |
| Hosting CyberFolks | Niezweryfikowany w rzeczywistym hostingu | Brak testu wdrożeniowego na hostingu | Właściciel/administrator hostingu: ustawić wymagane `VITE_*` i fallback SPA do `index.html`, następnie wykonać test deep-linków |
| Płatności i poczta | Niepotwierdzone w docelowym środowisku | CI obejmuje testy kontraktów/webhooków, ale nie jest dowodem konfiguracji produkcyjnych dostawców | Właściciel: potwierdzić konfigurację dostawcy płatności, webhooków, SMTP i scenariusze sandbox |
| Dynamiczne treści publiczne bez fixture | Częściowo poza zakresem audytu przeglądarkowego | PR #115 raportuje dynamiczne trasy bez rzeczywistych linków/fixture; nie generuje sztucznych slugów ani tokenów | Właściciel: wskazać reprezentatywne publiczne rekordy/test fixtures lub uzupełnić brakujące treści |

## Wynik audytu PR #115

CI potwierdziło build SPA, kontrolę konfiguracji Supabase, statyczny fallback tras i weryfikację pokrycia route tree. Test przeglądarkowy zakończył się błędem.

W logu run #1094 widać między innymi:
- CORS dla wywołań `tnb-pages` z originu `http://127.0.0.1:4173`; kod `tnb-pages` dopuszcza `localhost:5173` i `127.0.0.1:5173`, a `tnb-brand` ma węższą listę originów;
- niezaładowane zasoby pod ścieżkami `/__l5e/assets-v1/...`;
- obrazy dostarczane przez funkcję `tnb-brand`, które nie załadowały się w środowisku testowym.

To są obserwacje z testowego podglądu CI. Nie wolno na tej podstawie automatycznie zmieniać konfiguracji produkcyjnej ani uznać, że problem występuje identycznie na domenie produkcyjnej. PR #115 pozostaje otwarty do czasu diagnozy i zielonego CI.

## Do zrobienia przez właściciela

- [ ] Uruchomić ręczny dry-run workflow „Supabase production migration deploy” dla aktualnego `main`; bez zatwierdzenia nie wykonywać migracji produkcyjnej.
- [ ] Dodać sekrety Actions `TNB_E2E_USER_EMAIL`, `TNB_E2E_USER_PASSWORD`, `TNB_E2E_ADMIN_EMAIL`, `TNB_E2E_ADMIN_PASSWORD` dla dedykowanych kont testowych. Nie używać prawdziwego konta administratora produkcyjnego.
- [ ] Podjąć i zapisać decyzję dotyczącą PR #103 (`prelaunch_signups`).
- [ ] Zatwierdzić lub odrzucić plan wdrożenia Edge Functions po przeglądzie `docs/edge-functions-deploy-plan.md`. Do tego czasu nie wdrażać funkcji.
- [ ] Skonfigurować hosting CyberFolks: zmienne `VITE_*`, fallback SPA do `index.html`, routing deep-linków.
- [ ] Potwierdzić produkcyjną konfigurację płatności, webhooków oraz poczty SMTP i przeprowadzić testy sandbox.
- [ ] Dostarczyć rzeczywiste fixture/testowe rekordy dla dynamicznych tras publicznych, których nie da się zweryfikować z linków listingów.
- [ ] Uzupełnić treści wskazane przez audyt PR #115, jeśli po naprawieniu środowiska nadal będą puste lub niekompletne.

## Granice wykonanych działań

Nie wykonano deployu Edge Functions, migracji produkcyjnej, zmian danych Supabase, zmian sekretów ani ustawień repozytorium. PR #115 nie został scalony, ponieważ CI jest czerwone.

## Kryterium zakończenia migracji

Migrację można uznać za gotową do wdrożenia dopiero po zielonym CI dla aktualnego `main`, zaliczeniu audytu treści/zasobów, potwierdzeniu E2E z kontami testowymi, ręcznym dry-run migracji, decyzjach właściciela dotyczących PR #103 i Edge Functions oraz weryfikacji hostingu, płatności i poczty.
