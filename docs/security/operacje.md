# Procedury operacyjne bezpieczeństwa — Tata na Baczności

Data: 2026-12-31
Powiązane: `docs/security/audyt.md`, migracja `0065_security_center.sql`

## 1. Kopie i odtworzenie

### 1.1 Automatyczne kopie bazy danych

**Mechanizm:** automatyczne kopie bazy PostgreSQL dostarczane przez Supabase (daily backups + Point-in-Time Recovery).

**Konfiguracja (do wykonania w panelu Supabase Dashboard):**
- Włączyć automatic daily backups w sekcji Database → Backups
- Włączyć Point-in-Time Recovery (PITR) dla możliwości odzyskania do konkretnej chwili
- Ustawić retencję zgodnie z planem (zalecane: 7 dni daily + 4 tygodnie weekly)

**Zakres danych:**
- Wszystkie tabele schematu `public` (user_roles, admin_events, platform_settings, security_policy, security_health, tnb_cart_orders, payment_providers, email_settings, community_*, meetings_*, etc.)
- Schemat `auth` (użytkownicy, sesje, czynniki MFA, kody zapasowe)
- Schemat `storage` (metadane obiektów)
- Migracje (historia schema_migrations)

**Ograniczenia:**
- Supabase free/pro plan ma ograniczoną retencję — potwierdzić w planie
- PITR może wymagać planu Pro lub wyższego

### 1.2 Kopie obiektów Storage

**Mechanizm:** akcja `runStorageBackup` w funkcji brzegowej `tnb-platform` kopiuje obiekty między bucketami Supabase. Wymaga zmiennej środowiskowej `TNB_BACKUP_BUCKET` (nazwa bucketu zapasowego). Po wykonaniu zapisuje wynik (`ok`/`warn`) do `security_health(source='storage_backup')` przez `record_security_health()`.

**Uruchamianie:**
- Ręcznie: przycisk „Kopiuj pliki Storage teraz” w Centrum Bezpieczeństwa (wymaga roli superadmina) — akcja `runStorageBackup`
- Automatycznie: zadanie pg_cron `tnb-storage-backup` (codziennie 02:00) wywołujące akcję `scheduledStorageBackup` w funkcji brzegowej przez `pg_net`. Zadanie uwierzytelnia się sekretem `TNB_CRON_SECRET` z Vault, bez sesji użytkownika. Wynik zapisuje `record_security_health('storage_backup', ...)`.

**Wymagana konfiguracja (Supabase Dashboard → Configuration → Vault):**
- `tnb_cron_secret` — wartość musi zgadzać się ze zmienną środowiskową `TNB_CRON_SECRET` w funkcji brzegowej
- `tnb_platform_url` — pełny adres URL funkcji `tnb-platform`, np. `https://PROJECT_REF.supabase.co/functions/v1/tnb-platform`
- `TNB_BACKUP_BUCKET` w zmiennych środowiskowych funkcji — nazwa prywatnego bucketu kopii

**Wersjonowanie kopii:** każdy przebieg tworzy unikalny `runId` (UUID). Wszystkie pliki są zapisywane pod ścieżką `runId/bucket-name/object-path` z `upsert: false`, więc kolejny przebieg nie nadpisuje poprzedniej wersji. Procedura odtworzenia wybiera kompletny zbiór plików z konkretnego dnia po identyfikatorze przebiegu.

**Zakres:** wszystkie obiekty ze wszystkich bucketów (poza backupowym), zachowanie struktury ścieżek `bucket-name/object-path` pod prefiksem `runId`.

**Bez `TNB_BACKUP_BUCKET`:** funkcja zapisuje `warn` do `security_health` i zwraca komunikat ostrzegawczy — nie blokuje innych funkcji.

**BLOKER:** rozszerzenia `pg_net` i `vault` muszą być dostępne w planie Supabase. Jeśli plan ich nie udostępnia, automatyczne kopie Storage wymagają decyzji o narzędziu (np. zewnętrzny scheduler).

### 1.3 Odtworzenie konfiguracji i sekretów

Po odtworzeniu bazy i Storage należy przywrócić:
- Zmienne środowiskowe Edge Functions (klucze operatorów płatności, InPost, SMTP, YouTube API)
- Konfigurację Auth (providers OAuth, szablony e-mail, ustawienia MFA)
- Konfigurację Storage (polityki bucketów)
- Wdrożone wersje Edge Functions

**Magazyn sekretów:** zatwierdzony magazyn poza kodem projektu (np. 1Password, Vault, zmiennych środowiskowych w panelu Supabase). Dostęp ograniczony do osób uprawnionych.

### 1.4 Procedura odtworzenia (restore drill)

**Częstotliwość:** co 30 dni (proponowana, do zatwierdzenia).

**Kroki:**
1. Utworzyć izolowane środowisko (osobny projekt Supabase lub lokalny)
2. Odtworzyć bazę z kopii do izolowanego środowiska
3. Wyłączyć wysyłkę e-mail i integracje finansowe (płatności, InPost)
4. Odtworzyć obiekty Storage
5. Porównać stan: liczba zamówień, zwrotów, użytkowników, obiektów Storage
6. Nie ponawiać automatycznie operacji finansowych po odtworzeniu
7. Zanotować czas odtworzenia i problemy
8. Zapisać wynik do `security_health(source='restore_drill')`

### 1.5 Szyfrowanie i dostęp do kopii

- Kopie mają być trzymane zaszyfrowane
- Dostęp do kopii ograniczony do osób uprawnionych, poza kontem wykonującym zwykłe operacje aplikacji
- Osobna tożsamość operatorska z prawem odczytu i zapisu wyłącznie tabeli `security_health`

## 2. Monitoring

### 2.1 Źródła logów

- **Auth:** logi logowania, odmów, zmian ról (Supabase Auth logs + `admin_events`)
- **Backend:** logi Edge Functions (Supabase Dashboard → Functions → Logs)
- **Zdarzenia administracyjne:** `admin_events` (wszystkie operacje admin, odmowy, błędy)
- **Health:** `security_health` (wynik kopii, monitoringu, odtworzenia)

### 2.2 Alarmy

**Wyzwalacze (proponowane):**
- Wzrost odmów dostępu (`access_denied`) powyżej progu w oknie czasowym
- Wzrost błędów logowania powyżej progu
- Zmiana roli użytkownika (`role_granted`, `role_revoked`)
- Nieudana kopia bazy lub Storage
- Brak telemetrii (brak wpisu `security_health` dla `security_monitor` w ciągu 30 min)
- Nieudana próba MFA (`mfa_challenge_failed`) powyżej progu

**Mechanizm wbudowany:** `check_security_monitor()` (cron co 15 min) zlicza zdarzenia z `admin_events`:
- 10 odmów dostępu (`access_denied`, `mfa_required`, `mfa_unavailable`) w 15 min → `warn`
- 5 nieudanych weryfikacji MFA (`mfa_challenge_failed`, zapisywanych przez `log_mfa_challenge_failed(p_user_id uuid)` — funkcja dostępna tylko dla `service_role`, nie dla klientów) w 15 min → `warn`

Licznik MFA używa przesuwnego okna 15-minutowego: dla każdego zdarzenia od poprzedniej kontroli liczy ile zdarzeń tego samego typu mieści się w oknie 15 min kończącym się w chwili tego zdarzenia, i bierze maksimum. Dzięki temu seria 3+2 zdarzeń na granicy dwóch okien crona zostaje wykryta.

**Zaufane źródło zdarzeń `mfa_challenge_failed`:** funkcja SQL `hook_mfa_verification_attempt(event jsonb)` jest skonfigurowana jako MFA Verification Hook w Supabase Auth (`config.toml` → `[auth.hook.mfa_verification_attempt]`). Supabase Auth wywołuje ją przy każdej próbie weryfikacji TOTP, przekazując `user_id` i `valid` w payloadu. Gdy kod jest nieprawidłowy (`valid = false`), hook wywołuje `log_mfa_challenge_failed(user_id)` z identyfikatorem pochodzącym z zaufanego payloadu Auth, nie z danych klienta. Hook jest funkcją SECURITY DEFINER dostępną wyłącznie dla roli `supabase_auth_admin` (Supabase Auth) — klienci (`authenticated`, `anon`) ani `service_role` nie mogą go wywołać. Monitor `check_security_monitor()` liczy te zdarzenia w przesuwnym oknie 15-minutowym (próg 5).

**Uwaga — plan Supabase:** MFA Verification Hook jest dostępny na planie Teams i Enterprise. Na planie Pro hook nie jest dostępny na środowisku hostowanym i nieudane weryfikacje TOTP nie będą zapisywane do `admin_events` — wtedy monitor liczy tylko serwerowe odmowy dostępu (`access_denied`, `mfa_required`, `mfa_unavailable`). Przed wdrożeniem potwierdzić plan Supabase w Dashboard.

Przy przekroczeniu progu alarm jest zapisywany do tabeli `security_alerts` — jest trwały i **nie jest usuwany** przez kolejny stan `ok`. Centrum Bezpieczeństwa pokazuje oczekujące alarmy z ich stanem dostarczenia (`delivered_at`, `delivery_attempts`).

Świeżość kopii (`database_backup`, `storage_backup`) jest oceniana w `getSecurityStatus()` (funkcja brzegowa) na podstawie wieku `last_success_at` (próg 26 h). Cron **nie** zapisuje `warn` do `security_health` — unika to nadpisania prawdziwego wyniku kopii, który dotarł po kontroli. Rzeczywisty wynik kopii zapisuje tylko integracja zewnętrzna przez `record_security_health()`.

**Odbiorca alarmów:** kanał poza aplikacją (e-mail, Slack, Discord webhook). Akcja `deliverAlerts` w funkcji brzegowej `tnb-platform` odczytuje niedostarczone alarmy z `security_alerts` (`delivered_at IS NULL`), wysyła przez webhook (`TNB_ALERT_WEBHOOK` — Slack/Discord), jeśli jest skonfigurowany, i zapisuje `delivered_at` (przy sukcesie) lub zwiększa `delivery_attempts` (przy błędzie). Uruchamiana ręcznie przyciskiem „Dostarcz alarmy” w Centrum Bezpieczeństwa lub automatycznie przez harmonogram. Należy skonfigurować odbiorcę (`TNB_ALERT_WEBHOOK`) i test dostarczenia alarmu.

**BLOKER:** konfiguracja kanału alarmowego wymaga decyzji o narzędziu i odbiorcy. Do czasu wdrożenia alarmy są zapisane w `security_alerts` i widoczne w Centrum Bezpieczeństwa, ale nie są wysyłane automatycznie.

### 2.3 Integracja z `security_health`

Integracja operatorska zapisuje do `security_health` wyłącznie wyniki po weryfikacji wykonania:

| Źródło | Częstotliwość (proponowana) | Warunek sukcesu |
|---|---|---|
| `database_backup` | dobowa (co 24 h) | Kopia zakończona sukcesem, znacznik ≤ 26 h |
| `security_monitor` | co 15 min | Kontrola przepływu monitoringu, znacznik ≤ 30 min |
| `restore_drill` | co 30 dni | Próba odtworzenia zakończona sukcesem, znacznik ≤ 31 dni |
| `storage_backup` | dobowa (co 24 h) | Kopia Storage zakończona sukcesem, znacznik ≤ 26 h |

**Zasady zapisu:**
- Zapisuj wyłącznie wynik (`ok`/`warn`) i znaczniki czasu (`checked_at`, `last_success_at`)
- Nie zapisuj URL kopii, danych klientów ani treści logów
- Przy zapisie opóźnionego wyniku aktualizuj rekord tylko przy `EXCLUDED.checked_at > security_health.checked_at`
- Przy błędzie zachowuj ostatnią potwierdzoną datę sukcesu

## 3. Incydent i odzyskanie administracji

### 3.1 Reagowanie na incydent

**Kroki:**
1. **Identyfikacja:** potwierdzić zakres incydentu (wyciek danych, nieautoryzowany dostęp, awaria)
2. **Blokada:** włączyć tryb konserwacji (`platform_settings.maintenance_enabled = true`) — blokuje dostęp dla nie-adminów
3. **Ocena:** sprawdzić `admin_events` dla podejrzanych operacji (zmiany ról, odmowy, logowania)
4. **Izolacja:** odwołać sesje podejrzanych kont (`supabase.auth.admin.signOut(userId)`), zablokować konta
5. **Dowody:** zachować logi, nie modyfikować danych
6. **Komunikacja:** powiadomić użytkowników jeśli dotyczy ich danych
7. **Odtworzenie:** jeśli dane zostały zmienione, odtworzyć z kopii (sekcja 1.4)
8. **Raport:** udokumentować incydent, przyczynę i podjęte działania

### 3.2 Odzyskanie administracji

Jeśli wszystkie konta superadmin/admin stracą dostęp (np. utrata MFA):
1. Użyć konta serwisowego Supabase (service_role) do bezpośredniego nadania roli `admin` wybranemu kontu w tabeli `user_roles`
2. Ustawić `security_policy.admin_mfa_required = false` (wyłączyć wymóg MFA tymczasowo)
3. Po potwierdzeniu tożsamości właściciela usunąć utracony czynnik dla tego konta przez Supabase Auth Admin (`auth.admin.mfa.deleteFactor({ userId, id: factorId })`)
4. Zalogować się jako admin, zarejestrować i zweryfikować nowy czynnik MFA
5. Sprawdzić logowanie z nowym TOTP po przywróceniu wymogu MFA
6. Włączyć wymóg MFA ponownie (`admin_mfa_required = true`)
7. Zanotować incydent w `admin_events`

### 3.3 Rotacja sekretów

**Częstotliwość:** co 90 dni lub po incydencie.

**Sekrety do rotacji:**
- Klucze API operatorów płatności (PayU, Przelewy24)
- Token i ID organizacji InPost
- Hasło SMTP / klucz API dostawcy poczty
- Klucz YouTube API
- Klucz serwisowy Supabase (service_role)

**Procedura:**
1. Wygenerować nowy klucz u dostawcy
2. Zaktualizować zmienną środowiskową w panelu Supabase
3. Przetestować połączenie
4. Wycofać stary klucz
5. Zanotować w `admin_events`

### 3.4 Ograniczenie dostępu

- Dostęp do panelu Supabase Dashboard ograniczony do osób uprawnionych
- Dostęp do panelu operatorów płatności ograniczony
- Dostęp do InPost API ograniczony
- Osobna tożsamość operatorska dla zapisu `security_health` (bez dostępu do danych klientów)

### 3.5 Uzgodnienie finansów z operatorem

Po incydencie wpływającym na płatności:
1. Pobrać listę zamówień i zwrotów z okresu incydentu
2. Porównać z wyciągami operatora płatności
3. Uzgodnić różnice z operatorem
4. Nie ponawiać automatycznie operacji finansowych
5. Zanotować uzgodnienie w `admin_events`

## 4. Decyzje wymagane przed wdrożeniem produkcyjnym

1. **Włączenie wymogu MFA** — po rejestracji czynnika przez wszystkich adminów, ustawić `admin_mfa_required = true`
2. **Konfiguracja kopii bazy** — włączyć automatic backups + PITR w Supabase Dashboard
3. **Konfiguracja kopii Storage** — wybrać narzędzie i magazyn zewnętrzny
4. **Konfiguracja alarmów** — wybrać kanał (e-mail/Slack) i odbiorcę
5. **Integracja operatorska `security_health`** — wdrożyć skrypt/Native Action zapisujący wyniki
6. **Częstotliwości** — zatwierdzić proponowane (kopia 24 h, monitoring 15 min, restore drill 30 dni)
7. **Rotacja sekretów** — ustalić harmonogram i osoby odpowiedzialne
8. **Plan Supabase Teams/Enterprise** — MFA Verification Hook (`hook_mfa_verification_attempt`) wymaga planu Teams lub Enterprise. Na planie Pro nieudane weryfikacje TOTP nie są zapisywane do `admin_events` i monitor nie wykryje serii nieudanych prób MFA.

## 5. Odpowiedzialni

| Obszar | Odpowiedzialny | Uwagi |
|---|---|---|
| Panel Supabase | Superadmin | Pełny dostęp |
| Kopie bazy | Supabase (automatyczne) | Konfiguracja w Dashboard |
| Kopie Storage | Do wyznaczenia | Wymaga narzędzia zewnętrznego |
| Monitoring alarmów | Do wyznaczenia | Wymaga kanału alarmowego |
| Rotacja sekretów | Superadmin | Co 90 dni lub po incydencie |
| Procedura odtworzenia | Superadmin + operator | Co 30 dni |
