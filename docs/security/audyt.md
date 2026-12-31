# Audyt bezpieczeństwa — Tata na Baczności

Data: 2026-12-31
Zakres: cała aplikacja (użytkownicy, administracja, sprzedaż, finanse, infrastruktura)

## Podsumowanie

Aplikacja Tata na Baczności to React SPA (Vite + TanStack Router) połączona z Supabase (Auth, PostgreSQL, Storage, Edge Functions). Po audycie i wdrożeniu zabezpieczeń w tej pracy platforma posiada:

- **Uwierzytelnianie wieloskładnikowe (MFA TOTP)** dla kont administracyjnych, z wymogiem kontrolowanym przez `security_policy.admin_mfa_required`
- **Wzmocnioną kontrolę uprawnień** — RLS, role-check fail-closed na serwerze, bramka panelu z obsługą MFA
- **Monitoring zdarzeń** — `admin_events` z etykietami MFA, `getSecurityStatus` rozszerzony o liczniki ról, stan MFA i health kopii
- **Tryb awaryjny** — `MaintenanceGate` + `platform_settings.maintenance_enabled`
- **Centrum Bezpieczeństwa** w panelu administratora z rejestracją MFA, podglądem health i zdarzeń

## Inwentarz zabezpieczeń

### Uwierzytelnianie

| Element | Stan | Uwagi |
|---|---|---|
| Logowanie e-mail + hasło | OK | Supabase Auth, potwierdzenie adresu, walidacja siły hasła (min. 8 znaków) |
| OAuth Google/Apple | OK | Bezpośrednio przez Supabase Auth lub przez Lovable broker w podglądzie |
| MFA TOTP | Wdrożone | `auth.mfa.totp` włączony w config.toml, enrollment w Centrum Bezpieczeństwa i flow weryfikacji w /auth |
| Wymóg MFA dla adminów | Wdrożone | `admin_mfa_state()` SECURITY DEFINER czyta `auth.jwt()->>aal`; `off` = etap wdrożenia |
| Sesje | OK | `persistSession: true`, `autoRefreshToken: true`, JWT weryfikowane przez Edge Functions |

### Kontrola uprawnień (RBAC)

| Element | Stan | Uwagi |
|---|---|---|
| Role | superadmin, admin, moderator, editor, support, premium | `user_roles` z RLS |
| Sprawdzenie roli po stronie klienta | Wzmocnione | `adminGate` z obsługą `mfa-required`, unieważnianie cache przy zmianie sesji |
| Sprawdzenie roli po stronie serwera | Wzmocnione | `role-check.ts` fail-closed, `requireAdmin` sprawdza rolę + MFA, `requireSuperadmin` woła `requireAdmin` najpierw |
| RLS na tabelach administracyjnych | Wzmocnione | `admin_events`, `email_settings` wymagają `admin_mfa_state() IN ('off','verified')`; `user_identities` chronione warunkiem MFA |
| Ochrona ostatniego superadmina | OK | `tnb-users` zabrania odebrania roli ostatniemu superadminowi |
| Bramka panelu | Wzmocnione | `adminGate` zwraca `mfa-required` gdy stan = `required`, `error` gdy `unavailable` |

### Edge Functions

| Funkcja | verify_jwt | Uwagi |
|---|---|---|
| tnb-admin | true | Panel administratora, autoryzacja przez role-check + MFA w gałęziach admin |
| tnb-platform | true | Ustawienia platformy, `requireAdmin`/`requireSuperadmin` z MFA |
| tnb-users | true | Zarządzanie użytkownikami, `requireAdmin`/`requireSuperadmin` z MFA |
| tnb-health | true | Sprawdzanie zdrowia |
| tnb-avatar | true | Avatary użytkowników |
| tnb-media-admin | true | Zarządzanie mediami |
| tnb-notifications | true | Powiadomienia |
| tnb-shop-trials | true | Testy sklepów |
| tnb-payments | false | Webhooki operatorów płatności, autoryzacja przez podpis |
| tnb-orders | false | Publiczne ścieżki zamówień |
| tnb-library-delivery | false | Koszyk i dostawa, autoryzacja przez token sesji w treści |
| Inne publiczne | false | Publiczne odczyty, formularze, newsletter |

### Baza danych

| Element | Stan | Uwagi |
|---|---|---|
| RLS na wszystkich tabelach | OK | Wszystkie tabele public mają RLS włączone |
| `security_policy` | Nowa | `admin_mfa_required` flag, RLS, brak ścieżki zapisu z przeglądarki |
| `admin_mfa_state()` | Nowa | SECURITY DEFINER, czyta `auth.jwt()->>aal`, nie przyjmuje parametrów |
| `security_health` | Nowa | 4 źródła: database_backup, storage_backup, restore_drill, security_monitor; RLS, zapis tylko przez integrację operatorską |
| Granty | Przejrzane | EXECUTE `admin_mfa_state()` tylko dla `authenticated`; `PUBLIC`/`anon` odebrane |

### Sprzedaż i finanse

| Element | Stan | Uwagi |
|---|---|---|
| Koszyk | OK | `tnb-library-delivery`, tabela `tnb_cart_orders` — nie ruszać |
| Płatności | OK | Webhooki weryfikowane przez podpis, kwoty liczone po stronie serwera |
| Zwroty | OK | Operacje wymagają roli admin + MFA |
| Faktury | OK | Drukowane z przeglądarki, bez biblioteki pdf-lib |
| InPost | OK | Moduł `inpost.ts`, ponowienie od zapisanego stanu |

### Storage

| Element | Stan | Uwagi |
|---|---|---|
| Bucket prywatny | OK | Pliki wydawane po sprawdzeniu uprawnień |
| Bucket publiczny | Ostrzeżenie | Publiczne miejsca na pliki widoczne w Centrum Bezpieczeństwa |
| RLS na Storage | OK | Polityki Storage sprawdzają uprawnienia |

### Infrastruktura

| Element | Stan | Uwagi |
|---|---|---|
| Hosting | Cyberfolks | Statyczny hosting SPA, [zobacz docs/operations/cyberfolks-static-hosting.md] |
| CORS | OK | Ograniczony do `tatanabacznosci.pl` + `www` + `localhost:5173` |
| Sekrety | OK | W zmiennych środowiskowych, nie w kodzie; `scan-dist-secrets.sh` w CI |
| Kopie zapasowe | Procedura | Zobacz `docs/security/operacje.md` — wymaga konfiguracji dostawcy |
| Monitoring | Procedura | `admin_events` + `security_health`; alarmy wymagają konfiguracji odbiorcy |

## Zidentyfikowane zagrożenia i zalecenia

### Naprawione w tej pracy

1. **Brak wymogu MFA dla adminów** — wdrożono `admin_mfa_state()` + enforcement w `requireAdmin`
2. **Brak interfejsu MFA** — dodano enrollment w Centrum Bezpieczeństwa i flow weryfikacji w /auth
3. **Brak podglądu health kopii** — dodano `security_health` i odczyt w `getSecurityStatus`
4. **Brak liczników ról** — dodano dokładne zliczanie w `getSecurityStatus`
5. **Brak etykiet MFA w dzienniku** — dodano `mfa_enroll`, `mfa_verify`, `mfa_challenge_failed`, `mfa_required`, `mfa_unavailable`, `security_policy_update`

### Pozostałe zagrożenia (wymagają decyzji)

1. **Wymóg MFA jest wyłączony (`off`)** — `admin_mfa_required = false` celowo, aby nie zablokować adminów przed rejestracją czynnika. Włączenie wymaga: (a) rejestracji MFA przez wszystkich adminów, (b) ustawienia `admin_mfa_required = true` przez superadmina.
2. **Kopie zapasowe nie skonfigurowane** — tabela `security_health` istnieje, ale integracja operatorska musi zapisywać wyniki. Procedura w `docs/security/operacje.md`.
3. **Alarmy monitoringu bez odbiorcy** — `admin_events` loguje zdarzenia, ale nie ma skonfigurowanego kanału alarmowego (e-mail/Slack) poza aplikacją.
4. **Publiczne buckety Storage** — jeśli istnieją publiczne miejsca na pliki, należy je zweryfikować czy nie zawierają danych chronionych.
5. **Rotacja sekretów** — brak zautomatyzowanej procedury rotacji kluczy operatorów płatności i InPost.

### Zalecenia na przyszłość

- Rozważyć logowanie sesji i urządzeń (device fingerprinting)
- Rozważyć rate limiting na poziomie Edge Function dla prób logowania
- Rozważyć IP allowlisting dla panelu administratora
- Dodać automatyczne powiadomienie e-mail przy zmianie roli użytkownika
- Rozważyć CSRF protection dla formularzy publicznych

## Testy

- `role-check.test.ts` — testy sprawdzania roli (fail-closed)
- `checkout-idempotency.test.ts` — testy idempotentności zamówień
- `access.test.tsx` — testy bramki dostępu
- Testy kontraktu API dla wszystkich modułów
- Brak dedykowanych testów MFA — zaleca się dodanie testów dla `admin_mfa_state()` i `readAdminMfaState()`
