# Logowanie: „Unsupported provider: missing OAuth secret” i brak logowania hasłem — 2026-12-16

Zakres: kod repozytorium (React SPA), testy, dokumentacja. Niczego nie wdrożono. Bez zmian w ustawieniach
logowania, dostawcach, adresach powrotu, sekretach, bazie, RLS, kontach, SMTP, Storage i Edge Functions.

## Co zgłoszono

Właściciel nie może się zalogować żadną metodą; podgląd `/auth` pokazuje surową odpowiedź
`{"code":400,"error_code":"validation_failed","msg":"Unsupported provider: missing OAuth secret"}`.

## Ustalenia (dowody)

Źródła: dziennik logowania backendu podglądu, publiczne ustawienia logowania backendu podglądu, odczyt
`auth.users`/`auth.identities`/`user_roles` (tylko odczyt), historia repozytorium, kontrola w przeglądarce.

1. **Podgląd łączy się z właściwym backendem.** `.env` podglądu wskazuje backend Lovable Cloud tego projektu;
   klient (`src/integrations/supabase/client.ts`) czyta wyłącznie `VITE_SUPABASE_URL` i
   `VITE_SUPABASE_PUBLISHABLE_KEY`, bez drugiego adresu ani klucza. Żądania logowania z podglądu są widoczne
   w dzienniku tego backendu, więc nie trafiają do innego projektu.
2. **Google/Apple — przyczyna w kodzie.** Na backendzie Lovable Cloud Google i Apple są włączone jako logowanie
   zarządzane, które działa tylko przez pośrednika Lovable. Commit `8d76e13` („use Supabase OAuth after
   disconnecting Lovable”, 2026-11-25) zamienił to wywołanie na bezpośrednie `supabase.auth.signInWithOAuth`,
   a `37b2c09` usunął moduł pośrednika. Bezpośrednie pytanie serwera logowania kończy się `400 missing OAuth
   secret` (3 wpisy w dzienniku, 09:02–09:06 UTC), a przeglądarka była już wtedy na adresie serwera — stąd
   surowy JSON zamiast strony.
3. **Hasło — to nie ta sama przyczyna.** W backendzie podglądu konto `sebastiansnopek87@gmail.com` istnieje,
   jest potwierdzone, ale ma wyłącznie tożsamość Google i **nie ma ustawionego hasła** (ostatnie logowanie
   2026-10-06, przez Google). Dziennik: dwie próby hasłem → `invalid_credentials`; próba rejestracji →
   `user_repeated_signup` (adres już zajęty; serwer celowo odpowiada tak samo jak przy nowym koncie i nie
   wysyła nic), wcześniej jedna odrzucona jako hasło z listy wycieków. Logowanie hasłem działa na backendzie —
   to konto po prostu hasła nie ma. Konto `tatanabacznosci@gmail.com` ma hasło i Google oraz role
   `admin, superadmin`.
4. **Złożenie obu:** jedyna metoda tego konta (Google) była zepsuta przez pkt 2, a hasła konto nie ma —
   dlatego „żadna metoda”.
5. **Usterki strony logowania znalezione przy okazji:**
   - każdy błąd logowania hasłem, także brak połączenia z serwerem, był pokazywany jako „Nieprawidłowy e-mail
     lub hasło”;
   - powrót z Google/Apple z błędem był opisywany jako „Link jest nieprawidłowy”;
   - komunikat po powrocie z linku/dostawcy był odczytywany w efekcie po wyczyszczeniu adresu — w trybie
     deweloperskim znikał.
6. **Nie stwierdzono:** automatycznego wywołania Google/Apple przy wejściu na stronę, błędnej nazwy dostawcy,
   pętli przekierowań, usterki strażnika tras.

## Produkcja — czego nie potwierdzono

Strona `tatanabacznosci.pl` i jej backend nie są osiągalne z tego środowiska (odpowiedź „Not Found”; klucz z
`.env.example` jest przykładowy i nie działa). Nie wiadomo więc, którego backendu używa wdrożona strona ani
jak skonfigurowane są tam Google/Apple. Jeśli produkcja pokazuje ten sam błąd, to po stronie konfiguracji:
dostawca jest włączony bez identyfikatora i sekretu klienta — to decyzja i czynność właściciela (patrz
„Do zrobienia przez właściciela”).

## Zmiany w kodzie

- `src/lib/api/sign-in.ts` (nowy) — jedyne miejsce, które uruchamia Google/Apple:
  - `oauthChannel(hostname)`: adresy hostowane przez Lovable (podgląd, `*.lovable.app`) → pośrednik Lovable
    (`@lovable.dev/cloud-auth-js`, ładowany dopiero po kliknięciu); każdy inny adres (statyczna produkcja) →
    serwer logowania skonfigurowanego projektu. Zawsze ten sam klient i ten sam backend.
  - kanał bezpośredni: adres autoryzacji jest pobierany bez opuszczania strony (`skipBrowserRedirect`),
    sprawdzany (`isOwnAuthorizeUrl` — tylko `https`, tylko `/auth/v1/authorize` skonfigurowanego backendu) i
    odpytywany; odpowiedź 4xx = „Logowanie przez … jest teraz niedostępne”, 5xx = błąd, przekierowanie =
    przejście do dostawcy. Odwiedzający nie trafia już na surowy JSON.
  - `passwordLoginText`, `returnNotice`, `socialNotice` — komunikaty; błąd połączenia nie jest już „złym hasłem”;
    komunikat o złym haśle jest jeden dla każdego adresu (nie zdradza, czy konto istnieje) i wskazuje obie
    drogi: przycisk Google/Apple albo „Nie pamiętasz hasła?”.
- `src/routes/auth.tsx` — korzysta z powyższego; komunikat po powrocie czytany raz przy starcie. Bez zmian:
  tryb „tylko administrator”, kontrola roli `has_role` (2 miejsca), brak przycisków Google/Apple w tym trybie,
  reguły ścieżki powrotu, rejestracja, odzyskiwanie hasła.
- `src/components/account/AccountForms.tsx` (zmiana hasła w Moje TNB) i `src/routes/reset-password.tsx` — ta
  sama reguła: brak połączenia z serwerem nie jest już zgłaszany jako „obecne hasło nieprawidłowe” ani
  „link mógł wygasnąć”; formularz zmiany hasła mówi kontu założonemu przez Google/Apple, gdzie ustawić hasło.
  Sprawdzanie obecnego hasła bez zmian.
- `package.json`/`bun.lock` — `@lovable.dev/cloud-auth-js` 1.3.0 (ta sama biblioteka, której projekt używał
  do 2026-11-25).
- Nie odtwarzano katalogu `src/integrations/lovable` (plik generowany przez platformę).

## Testy i wyniki

| Kontrola | Rodzaj | Wynik |
| --- | --- | --- |
| `src/lib/sign-in.test.tsx` — 72 testy: wybór kanału, adres autoryzacji, kanał bezpośredni (przekierowanie / 400 / 5xx / sonda nieudana / cudzy adres / wyjątek), kanał pośrednika (przekierowanie / tokeny → sesja / odmowa sesji / brak tokenów / anulowanie / błąd ładowania), komunikaty hasła i powrotu, strażnik `/_authenticated`, kontrakty źródeł | MOCK | PASS |
| Przeglądarka, `localhost`, backend podglądu: Google i Apple → odpowiedź 400 z serwera → komunikat na formularzu, strona nieopuszczona | REAL (backend podglądu) | PASS |
| Przeglądarka: złe dane logowania (adres zmyślony) → komunikat z obiema drogami | REAL (backend podglądu) | PASS |
| Przeglądarka: serwer logowania nieosiągalny → „Nie udało się połączyć…” | MOCK | PASS |
| Przeglądarka: dostawca odpowiada przekierowaniem → przejście do dostawcy | MOCK | PASS |
| Przeglądarka: powrót z błędem dostawcy → komunikat, adres wyczyszczony; gość na `/moje-tnb` → `/auth?powrot=…`; 390 px bez przepełnienia | REAL (backend podglądu) | PASS |
| Google/Apple przez pośrednika na adresie podglądu (`*.lovable.app`) | REAL | **NIE SPRAWDZONO** — adres podglądu wymaga zalogowania do Lovable, niedostępnego dla automatu; do potwierdzenia przez właściciela |
| Logowanie prawdziwym kontem (hasło) | REAL | **NIE WYKONANO** — bez danych logowania; E2E user/admin nadal SKIP/BLOCKED |
| Produkcja | REAL | **NIE WYKONANO** |

Pozostałe wyniki tego etapu (zestaw testów, typecheck, lint, build, kontrole SPA) — w `roadmap.md`.

## Do zrobienia przez właściciela

1. **Podgląd:** odświeżyć `/auth`, kliknąć „Kontynuuj z Google”. Oczekiwane: okno/strona Google i powrót
   zalogowanym. Jeśli pojawi się komunikat „Nie udało się zalogować przez Google” — zgłosić; wtedy logowanie
   zarządzane wymaga ponownego włączenia w ustawieniach logowania Lovable Cloud (osobna zgoda).
2. **Hasło do konta `sebastiansnopek87@gmail.com` w podglądzie:** konto nie ma hasła. Po zalogowaniu przez
   Google **nie** da się go ustawić w ustawieniach konta — formularz zmiany hasła wymaga obecnego hasła i tak
   zostaje (zmiana tej reguły to osobna decyzja). Jedyna droga to „Nie pamiętasz hasła?” (wymaga dostarczenia
   poczty z backendu podglądu — nie sprawdzano, poczta pozostaje w trybie testowym).
3. **Produkcja (zewnętrzny projekt Supabase):** w Authentication → Providers sprawdzić Google i Apple. Dostawca
   włączony bez Client ID i Client Secret daje dokładnie ten błąd. Albo uzupełnić dane z konsoli Google/Apple
   (adres zwrotny: `https://<ref projektu>.supabase.co/auth/v1/callback`) i dodać
   `https://tatanabacznosci.pl/auth` do Redirect URLs, albo wyłączyć dostawcę. Po wdrożeniu tej wersji strony
   niedziałający dostawca pokaże komunikat na formularzu zamiast surowego błędu.
4. **Tryb przedpremierowy:** gdy jest włączony, `/auth` celowo nie pokazuje Google/Apple. Administrator, którego
   konto ma tylko Google, nie zaloguje się wtedy wcale. Do decyzji: ustawić hasło takiemu kontu albo dopuścić
   Google/Apple w tym trybie (kontrola roli po powrocie już istnieje).
