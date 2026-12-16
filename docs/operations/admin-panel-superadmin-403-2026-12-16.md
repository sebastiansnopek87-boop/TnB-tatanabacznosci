# Panel administratora: „Brak uprawnień administratora.” dla superadmina — 2026-12-16

Zakres: diagnoza i poprawka w repozytorium. **Niczego nie wdrożono** — produkcja zachowuje się jak przed zmianą, dopóki funkcje nie zostaną wdrożone i sprawdzone na prawdziwym koncie.

## 1. Objaw

Zalogowane konto z rolą superadmin widzi układ panelu („Pulpit administratora”), a w treści czerwony komunikat „Brak uprawnień administratora.”.

## 2. Przyczyna

Komunikat nie pochodzi z bramki w przeglądarce, tylko z funkcji `tnb-admin` (akcja `getDashboard`, odpowiedź 403). Strona pulpitu wypisuje tekst błędu funkcji.

1. Przeglądarka pyta `has_role(<konto>, 'admin')` **własnym tokenem** konta → `auth.uid()` = to konto → odpowiedź `true` → układ panelu się otwiera (poprawnie).
2. Funkcja `tnb-admin` weryfikuje token (`auth.getUser`), a potem pyta `has_role` **połączeniem serwisowym**. Od migracji `0060_security_definer_execution_hardening` definicja brzmi `auth.uid() IS NOT NULL AND _user_id = auth.uid() AND EXISTS (…)`. Połączenie serwisowe nie niesie tokenu użytkownika, więc `auth.uid()` jest puste i odpowiedź brzmi `false` dla każdego, także dla prawdziwego admina i superadmina.
3. `if (adminError || !isAdmin)` → 403 „Brak uprawnień administratora.”.

To nie jest błąd nazw ról, enumów, identyfikatora konta ani pamięci podręcznej po zmianie roli, i UI nie myli błędu odczytu z brakiem uprawnień (to rozdzielono w commicie `605293a`). To wcześniej opisany bloker A1.

Ten sam wzorzec miało 16 funkcji: `tnb-admin`, `tnb-article-newsletter`, `tnb-assets`, `tnb-consult`, `tnb-editor-ai`, `tnb-editor-materials`, `tnb-library-admin`, `tnb-library-delivery`, `tnb-media`, `tnb-meetings`, `tnb-notifications`, `tnb-orders`, `tnb-payments`, `tnb-podcast`, `tnb-voice`, `tnb-youtube`. Nie dotyczy: `tnb-brand`, `tnb-media-admin`, `tnb-platform`, `tnb-users` (pytają `has_role` klientem z tokenem użytkownika) oraz `tnb-articles`, `tnb-pages`, `tnb-templates` (czytają `user_roles`).

### Pewność diagnozy

| Element | Stan |
| --- | --- |
| Komunikat pochodzi z funkcji, nie z bramki | potwierdzone w kodzie |
| `has_role` z `0060` odmawia na połączeniu serwisowym | potwierdzone w migracji i odtworzone na atrapie backendu |
| Produkcyjna baza ma definicję z `0060` | **niepotwierdzone** — strona produkcyjna odpowiada z tego środowiska 404, bazy produkcyjnej nie da się odczytać |
| Baza podglądu Lovable Cloud | ma starszą definicję (bez `auth.uid()`), więc tam błąd nie występuje |
| Polityki (odczyt, baza podglądu) | `user_roles`: użytkownik czyta tylko własne wiersze; `admin_events`: odczyt dla admina; bez zmian |

Jeśli po wdrożeniu komunikat pozostanie, następny do sprawdzenia jest brak wiersza `admin` obok `superadmin` w `user_roles` dla tego konta (model wymaga obu) — to zmiana danych, wyłącznie decyzją właściciela.

## 3. Poprawka (repozytorium)

- Nowy `supabase/functions/_shared/role-check.ts`: `roleCheck(db, userId, role)` czyta wiersz `user_roles` konta **zweryfikowanego z tokenu** (ten sam sposób co w `tnb-articles`, `tnb-pages`, `tnb-templates`). Zwraca `{ data, error }` jak dawne wywołanie, więc obsługa w miejscach użycia się nie zmienia.
- Odmowa przy: błędzie odczytu, wyjątku, odpowiedzi o złym kształcie, wierszu wskazującym inne konto lub inną rolę, błędnym identyfikatorze, nieznanej roli.
- `tnb-admin`: zmiana statusu wpisu społeczności tokenem zweryfikowanego admina (wymaga klucza publicznego w środowisku funkcji, jak w `tnb-library-admin`; bez niego odmowa 503, nigdy cichy sukces).
- 16 funkcji: 27 wywołań `…rpc("has_role", …)` na połączeniu serwisowym zastąpione `roleCheck(…)`.
- Bez zmian: model ról (superadmin nadal wymaga także roli admin), komunikaty, kody 401/403, kolejność kontroli, definicja `has_role`, polityki, klient przeglądarki. Klucz serwisowy nie trafia do przeglądarki.

### Przegląd pozostałych miejsc tej samej reguły (odczyt kodu)

Reguła: konto, którego rolę potwierdzono, ma być rozpoznane wszędzie tam, gdzie decyduje serwer — także gdy pyta połączeniem bez tokenu użytkownika.

| Miejsce | Stan |
| --- | --- |
| 16 funkcji z `rpc("has_role")` na połączeniu serwisowym | naprawione (`roleCheck`) |
| `tnb-brand`, `tnb-media-admin`, `tnb-platform`, `tnb-users` | zgodne: pytają tokenem użytkownika, zawsze o konto wykonującego |
| `tnb-articles`, `tnb-pages`, `tnb-templates` | zgodne: czytają `user_roles` |
| Wyzwalacz `article_comment_guard` | zgodny: rozpoznaje połączenie serwisowe |
| Wyzwalacz `community_set_author` + `tnb-admin` „ukryj/przywróć wpis” | **naruszało regułę**: zmiana statusu szła połączeniem serwisowym, wyzwalacz bez `auth.uid()` po cichu przywracał stary status, a funkcja i dziennik zgłaszały sukces. Naprawione w funkcji: zmiana statusu idzie tokenem zweryfikowanego admina (polityka „Admins moderate posts” + wyzwalacz ją przyjmują), a zwrócony status jest sprawdzany; brak zmiany = błąd, nie sukces. Wyzwalacza i bazy nie zmieniano. |
| `library_can_read` w `tnb-library-admin` | zgodne: wywoływane tokenem czytelnika |
| Polityki RLS z `has_role(auth.uid(), …)` | nie dotyczą połączenia serwisowego; dla przeglądarki działają z tokenem konta |
| Stare moduły `src/lib/*.server.ts` | poza ścieżką produkcyjną, nie zmieniano |

## 4. Testy

| Test | Rodzaj | Wynik |
| --- | --- | --- |
| `_shared/role-check.test.ts` (7) | jednostkowy, atrapa czytnika | PASS |
| `tnb-admin/handler.test.ts` (11): pulpit — superadmin, admin, zwykłe konto, konto bez wierszy ról, sam superadmin bez admin, błąd odczytu ról, brak/odrzucona sesja; moderacja — zmiana statusu tokenem admina, status niezmieniony przez bazę = błąd, odmowa dla zwykłego konta i bez sesji, brak klucza publicznego = odmowa | prawdziwy kod obsługi żądań, **atrapa backendu**, w której `has_role` zawsze odpowiada `false` | PASS |
| Kontrola mutacji: przywrócenie starego wywołania w `tnb-admin` | — | 2 testy FAIL (superadmin, admin), czyli test wykrywa powrót błędu |
| Kontrola mutacji: zmiana statusu wpisu z powrotem połączeniem serwisowym | — | testy moderacji FAIL |
| `src/lib/access.test.tsx` (+4 kontrakty źródeł) | odczyt źródeł, nie wdrożona funkcja | PASS |
| Stan ładowania, brak roli, błąd sprawdzania w układzie panelu | istniejące testy z `605293a`, MOCK | PASS |
| Vitest razem | MOCK | 401/401 PASS |
| Polecenia Deno z CI (29) | atrapy | PASS |
| Typecheck, ESLint zmienionych plików, build, hosting, 61 tras, granice SPA, izolacja legacy, sync funkcji, skan sekretów, podpięcie testów (48 Vitest + 24 Deno) | — | PASS |
| Typy funkcji | `deno check` | 20 PASS, 9 FAIL: 8 znanych (liczba błędów bez zmian) + `tnb-health` tylko w tym środowisku (rozwiązywanie pakietu `openai` przez `node_modules`; czysta kopia repo: PASS, plik nietknięty) |
| Prawdziwy backend: baza podglądu | odczyt definicji `has_role` i polityk | wykonano |
| Prawdziwy backend: produkcja, konto superadmina | — | **NIE WYKONANO** |
| E2E user/admin | — | SKIP/BLOCKED (brak kont testowych) |
| GitHub Actions | — | SKIP (nie uruchomiono) |

## 5. CI

Dwa wymagane kroki w `edge-payment-helper-tests`, bez `continue-on-error` i bez warunków: test `role-check` oraz test dostępu do pulpitu według roli.

## 6. Co zostaje

- **Wdrożenie 16 funkcji** — osobna decyzja właściciela; bez niego produkcja się nie zmieni. Minimum dla samego pulpitu: `tnb-admin`; pozostałe sekcje panelu potrzebują swoich funkcji.
- Po wdrożeniu: test na koncie superadmina, admina i zwykłym (pulpit otwarty / otwarty / 403).
- Alternatywa bez wdrażania funkcji (niezalecana): zmiana `has_role` migracją tak, by dopuszczała połączenie serwisowe — to zmiana bazy i osłabienie utwardzenia z `0060`.
