# Uwierzytelnione E2E — konta testowe i raportowanie

Stan na 2026-12-15. Dotyczy `scripts/spa-auth-e2e.mjs` i ostatniego kroku joba `build` w `.github/workflows/ci.yml`.

## Co faktycznie potwierdza CI

Krok raportuje trzy zestawy osobno: `guest`, `user`, `admin`. Każdy kończy się jednym z wyników:

| Wynik | Znaczenie |
| --- | --- |
| PASS | zestaw został wykonany i nie zgłosił błędów |
| FAIL | zestaw zgłosił błąd albo konfiguracja kont jest nieprawidłowa |
| SKIP | zestaw NIE został wykonany, bo oba jego sekrety są puste |

Wynik jest w ostatniej linii logu (`WYNIK E2E: guest=… user=… admin=…`) i w podsumowaniu joba. SKIP dodatkowo tworzy adnotację ostrzegawczą.

W CI #1142 wszystkie cztery sekrety były puste: `user=SKIP`, `admin=SKIP`. Zielony wynik tego przebiegu potwierdza tylko zestaw gościa. Logowanie, sesja, role i trasy chronione pozostają niepotwierdzone.

## Wymagane sekrety (GitHub → Settings → Secrets and variables → Actions → Secrets)

| Nazwa | Zawartość |
| --- | --- |
| `TNB_E2E_USER_EMAIL` | adres dedykowanego konta testowego bez żadnej roli |
| `TNB_E2E_USER_PASSWORD` | hasło tego konta |
| `TNB_E2E_ADMIN_EMAIL` | adres dedykowanego konta testowego z rolą `admin` (bez `superadmin`) |
| `TNB_E2E_ADMIN_PASSWORD` | hasło tego konta |

Opcjonalne zmienne (zakładka Variables, nie Secrets):

| Nazwa | Działanie |
| --- | --- |
| `TNB_E2E_REQUIRE_AUTH` | `1` zamienia każdy SKIP w FAIL; włączyć po dodaniu sekretów |
| `TNB_E2E_FORBIDDEN_EMAILS` | lista adresów po przecinku, których testy nie mogą użyć (konta właściciela, superadmina, moderatora); użycie takiego adresu to FAIL przed logowaniem |

Wartości nie trafiają do repozytorium. Skrypt nie wypisuje adresów ani haseł.

## Zasady kont

- Dwa osobne konta utworzone wyłącznie do testów, z potwierdzonym adresem e-mail. Nie używać kont właściciela ani kont prawdziwych użytkowników.
- Konto administratora otrzymuje rolę ręcznie, tak jak każde inne (`user_roles`); skrypt niczego nie nadaje.
- Konta muszą istnieć w tym samym backendzie, na który wskazuje `VITE_SUPABASE_URL` builda CI.
- Utworzenie kont i nadanie roli to zmiana danych w bazie: wymaga osobnej zgody właściciela i nie zostało wykonane.

## Błędy konfiguracji (zawsze FAIL)

- ustawiony tylko adres albo tylko hasło z pary,
- nieprawidłowy adres e-mail,
- adres z listy `TNB_E2E_FORBIDDEN_EMAILS`,
- to samo konto podane jako użytkownik i administrator.

## Zakres zestawów (tylko odczyt)

- `guest`: 7 tras publicznych z odświeżeniem, przekierowanie `/moje-tnb` i `/admin` do `/auth`, brak przepełnienia 1280/390 px.
- `user`: logowanie → `/moje-tnb`, ustawienia konta, sesja po odświeżeniu chronionej trasy, `/admin` pokazuje „Brak dostępu” bez menu panelu, wylogowanie, ponowne przekierowanie do `/auth`.
- `admin`: logowanie przez `/auth?admin=1`, 24 trasy panelu w 1280/390 px, wylogowanie, `/admin` ponownie przekierowuje do `/auth`.

Żaden zestaw nie zapisuje danych, nie zmienia hasła i nie wysyła poczty.

## Uruchomienie lokalne

```bash
bun run build && bun run preview -- --host 127.0.0.1 &
PLAYWRIGHT_MODULE=<ścieżka>/playwright/index.mjs node scripts/spa-auth-e2e.mjs
```

Logika decyzji i raportu: `scripts/lib/e2e-auth-config.mjs`, testy: `scripts/lib/e2e-auth-config.test.mjs` (w `bun run test`).

## Status w CI (od 2026-12-16)

Testy z logowaniem działają w osobnym zadaniu `auth-e2e` („Guest and authenticated E2E”), po zadaniu `build`. Status tego zadania jest niezależny od budowania i testów jednostkowych, a podsumowanie zadania pokazuje osobno gościa, użytkownika i admina jako PASS, FAIL albo SKIP. Dopóki cztery sekrety są puste, użytkownik i admin mają SKIP — to stan BLOCKED, nie zaliczenie.
