# Audyt zgodności React SPA ↔ Supabase — mapa kontrolna

Data odczytu: 2026-12-17  
Repozytorium: `sebastiansnopek87-boop/TnB-tatanabacznosci`  
Audytowany ref: `main` / `339a3447180a84237a1f5ddf61fd11795136b66c`  
Projekt Supabase: `pmdfiipontreuclfumdh` (eu-west-3)

> Ten dokument jest kontrolnym zapisem pierwszej fazy audytu. Nie jest deklaracją pełnej zgodności 1:1 ani zgodą na wdrożenia. Każdy status opisuje wyłącznie dowody zebrane i oznaczone poniżej.

## 1. Zasady statusów

- **POTWIERDZONE** — bezpośrednio odczytano stan lub artefakt.
- **CZĘŚCIOWE** — potwierdzono część łańcucha, ale nie wszystkie kontrakty lub zachowania.
- **ROZJAZD POTWIERDZONY** — wykryto różnicę między kodem repo a środowiskiem live.
- **DO WERYFIKACJI** — brak wystarczającego dowodu; nie wolno traktować jako PASS.
- **BLOKER** — wymaga rozwiązania przed uznaniem obszaru za gotowy.

## 2. Stan architektury React SPA

| Element | Stan odczytany | Status |
|---|---:|---|
| Trasy React w `src/routes/` | 61 | POTWIERDZONE |
| Adaptery API w `src/lib/api/` | 28 | POTWIERDZONE |
| Katalogi Edge Functions w repo | 29 | POTWIERDZONE |
| Pliki `*.functions.ts` / `*.server.ts` w `src/` | 0 | POTWIERDZONE |
| TanStack Start w manifestach/lockfile | brak | POTWIERDZONE |
| Runtime startowy | `index.html → src/main.tsx → createRoot → RouterProvider` | POTWIERDZONE |
| Artefakt builda | statyczny `dist/` | POTWIERDZONE |
| Automatyczny deploy CyberFolks z CI | brak dowodu; CI publikuje artefakt | DO WERYFIKACJI |
| Pełna zgodność zachowania każdej trasy ze starym produktem | niezweryfikowana | DO WERYFIKACJI |

## 3. Mapa moduł → trasa → adapter → Edge → tabela/RPC → migracja → test → live

Poniższa tabela jest mapą roboczą na poziomie domen/modułów. Nazwy adapterów i funkcji wynikają z inwentarza repo. Powiązania konkretnej trasy z konkretną metodą adaptera, tabelą/RPC i migracją muszą zostać potwierdzone przez analizę importów, wywołań i SQL. Nie dopisujemy niezweryfikowanych relacji jako faktów.

| Moduł / obszar tras | Adapter SPA | Edge Function (kandydat wg domeny) | Tabela/RPC | Migracja | Test | Status live |
|---|---|---|---|---|---|---|
| Admin, centrum kontroli, dziennik, role | `admin`, `control-center` | `tnb-admin` | DO WERYFIKACJI: tabele administracyjne, role, RPC | migracje admin/roles + `20261201043000...` do uzgodnienia | testy Deno admin, autoryzacja ról, zakres dat Warsaw/DST | **ROZJAZD POTWIERDZONY**: live `tnb-admin` v3 nie zawiera importu `roleCheck` obecnego w repo; PR #143 i nowszy kod nie wdrożone |
| Artykuły, listing, szczegóły, interakcje | `articles` | `tnb-articles` | DO WERYFIKACJI | migracje articles/interactions/polls | kontrakty CRUD, publikacja, anon/user/admin | funkcja ACTIVE; zgodność źródeł nieporównana |
| Newsletter i kampanie artykułowe | `newsletter`, `article-newsletter` | `tnb-newsletter`, `tnb-article-newsletter` | DO WERYFIKACJI | newsletter, subscriber first name, grants | zapis, potwierdzenie, wypis, wysyłka | funkcje ACTIVE; zgodność źródeł nieporównana |
| CMS, strony, builder | `pages`, `templates` | `tnb-pages`, `tnb-templates` | DO WERYFIKACJI | site pages, drafts, templates | public/private, draft/publish, preview | funkcje ACTIVE; zgodność źródeł nieporównana |
| Biblioteka, pliki, dostawa | `library`, `library-delivery`, `editor-materials` | `tnb-library-admin`, `tnb-library-delivery`, `tnb-editor-materials` | DO WERYFIKACJI; outbox i checkout wymagają mapowania | `checkout_idempotency`, `library_delivery_outbox`, migracje biblioteki; dwie migracje z 2026-12-16 nieobecne w historii live | zakup testowy, entitlement, signed URL, retry/outbox, RLS/Storage | funkcje ACTIVE; **migracje biblioteczne oczekują uzgodnienia** |
| Zamówienia | `orders` | `tnb-orders` | DO WERYFIKACJI | orders, checkout idempotency, outbox | idempotencja, statusy, retry, delivery | ACTIVE v2; zgodność źródeł nieporównana |
| Płatności (pozostawić na końcu) | `payments` | `tnb-payments` | DO WERYFIKACJI | operators, order payments, idempotency | webhook replay, sandbox, idempotencja, reconciliation | ACTIVE v2; nie aktywować/nie wdrażać bez osobnej zgody |
| Użytkownicy, logowanie, profil, avatar | `users`, `sign-in`, `avatar` | `tnb-users`, `tnb-avatar` | DO WERYFIKACJI | identity, roles, avatars | guest/user/admin/superadmin, reset, avatar upload | funkcje ACTIVE; zgodność źródeł nieporównana |
| Marka i ustawienia platformy | `brand`, `platform` | `tnb-brand`, `tnb-platform` | `platform_settings` i Storage — szczegóły DO WERYFIKACJI | brand settings, platform settings, visibility | obrazki, ustawienia public/private, CORS | funkcje ACTIVE; historyczny readiness report opisywał 404 obrazów `tnb-brand` — ponowny test live wymagany |
| Media i multimedia admina | `media` | `tnb-media`, `tnb-media-admin`, `tnb-assets` | DO WERYFIKACJI | media index, unified media, Storage | upload/list/delete/permissions | funkcje ACTIVE; zgodność źródeł nieporównana |
| Spotkania i konsultacje | `meetings`, `consult` | `tnb-meetings`, `tnb-consult` | DO WERYFIKACJI | meetings, consult bookings, cron | rezerwacja, tokeny, przypomnienia, cron | funkcje ACTIVE; cron skonfigurowany, skuteczność do sprawdzenia |
| Podcast, audio, YouTube, Instagram/voice | `podcast`, `youtube`, `voice` | `tnb-podcast`, `tnb-youtube`, `tnb-voice` | DO WERYFIKACJI | podcast, YouTube/Instagram secrets, media | sync, callback OAuth, webhook/cron, media access | funkcje ACTIVE; zgodność źródeł i callbacków do weryfikacji |
| Społeczność i komentarze gości | `guest-comments` oraz odpowiednie moduły społeczności | `tnb-guest-comments` i funkcje domenowe | DO WERYFIKACJI | community, visibility, reports, stats | anon/auth, moderacja, raportowanie, RLS | funkcja ACTIVE; pełna mapa tabel/RPC niegotowa |
| Kontakt i powiadomienia | `contact`, `notifications` | `tnb-contact`, `tnb-notifications` | DO WERYFIKACJI | contact, notification engine/log | formularz, e-mail, retry, statusy | funkcje ACTIVE; SMTP/dostarczenie do weryfikacji |
| AI editor i materiały | `editor-ai`, `editor-materials` | `tnb-editor-ai`, `tnb-editor-materials` | DO WERYFIKACJI | editorial AI, AI materials | uprawnienia, limity, błędy providera | funkcje ACTIVE; zgodność źródeł nieporównana |
| Rekomendacje | `recommend` | `tnb-recommend` | DO WERYFIKACJI | DO WERYFIKACJI | kontrakt i autoryzacja | funkcja ACTIVE; zgodność źródeł nieporównana |
| Zdrowie/diagnostyka backendu | brak pewnego adaptera w zestawieniu 28 | `tnb-health` | DO WERYFIKACJI | DO WERYFIKACJI | health checks i dostęp | funkcja ACTIVE; konsument SPA do ustalenia |

## 4. Edge Functions — stan live

Bezpośredni odczyt Supabase wykazał **29/29 nazw funkcji zgodnych z katalogami w repo** i status ACTIVE. Sama zgodność nazw/statusu nie potwierdza zgodności kodu.

| Funkcja | Wersja live | Status |
|---|---:|---|
| tnb-admin | 3 | ACTIVE — ROZJAZD POTWIERDZONY |
| tnb-article-newsletter | 1 | ACTIVE — źródła nieporównane |
| tnb-articles | 1 | ACTIVE — źródła nieporównane |
| tnb-assets | 4 | ACTIVE — źródła nieporównane |
| tnb-avatar | 2 | ACTIVE — źródła nieporównane |
| tnb-brand | 4 | ACTIVE — źródła nieporównane |
| tnb-consult | 5 | ACTIVE — źródła nieporównane |
| tnb-contact | 7 | ACTIVE — źródła nieporównane |
| tnb-editor-ai | 1 | ACTIVE — źródła nieporównane |
| tnb-editor-materials | 2 | ACTIVE — źródła nieporównane |
| tnb-guest-comments | 1 | ACTIVE — źródła nieporównane |
| tnb-health | 3 | ACTIVE — konsument SPA do ustalenia |
| tnb-library-admin | 2 | ACTIVE — źródła nieporównane |
| tnb-library-delivery | 1 | ACTIVE — źródła nieporównane |
| tnb-media | 3 | ACTIVE — źródła nieporównane |
| tnb-media-admin | 1 | ACTIVE — źródła nieporównane |
| tnb-meetings | 2 | ACTIVE — źródła nieporównane |
| tnb-newsletter | 2 | ACTIVE — źródła nieporównane |
| tnb-notifications | 1 | ACTIVE — źródła nieporównane |
| tnb-orders | 2 | ACTIVE — źródła nieporównane |
| tnb-pages | 4 | ACTIVE — źródła nieporównane |
| tnb-payments | 2 | ACTIVE — pozostawić do końca |
| tnb-platform | 5 | ACTIVE — źródła nieporównane |
| tnb-podcast | 1 | ACTIVE — źródła nieporównane |
| tnb-recommend | 1 | ACTIVE — źródła nieporównane |
| tnb-templates | 4 | ACTIVE — źródła nieporównane |
| tnb-users | 4 | ACTIVE — źródła nieporównane |
| tnb-voice | 4 | ACTIVE — źródła nieporównane |
| tnb-youtube | 2 | ACTIVE — źródła nieporównane |

**Wniosek:** nie wolno uznać pozostałych 28 funkcji za zgodne tylko dlatego, że są ACTIVE. Potrzebny jest pełny diff plików entrypointów i importowanych modułów, konfiguracji, sekretów (bez odczytywania wartości), uprawnień i kontraktów.

## 5. Migracje — repo kontra live

Repo zawiera 74 pliki w `supabase/migrations/`. Historia live została odczytana bezpośrednio z projektu. W poprzednim zestawieniu audytowym wskazano trzy wersje z repo nieobecne w historii live; wymagają one osobnego uzgodnienia przed deployem:

1. `20261201043000_harden_security_definer_temp_search_path.sql`
2. `20261216173000_library_browser_column_privileges.sql`
3. `20261216190000_library_form_body_access.sql`

Nie wykonywano migracji. Przed podjęciem decyzji trzeba ponownie policzyć wersje z obu źródeł na jednym snapshotcie, porównać zawartość i zależności, wykonać dry-run na kopii/stagingu oraz sprawdzić, czy zmiany nie są już wdrożone ręcznie pod inną wersją.

Osobny katalog `drizzle/migrations/` zawiera 65 historycznych plików. Nie usuwać go, `drizzle.config.ts` ani zależności, dopóki analiza skryptów, CI, importów i historii wdrożeń nie potwierdzi, że Drizzle nie jest już wymagany.

## 6. Schemat, RLS, Storage, Cron — stan odczytany

- 59 tabel w schemacie `public`; RLS włączony na wszystkich 59.
- 6 prywatnych bucketów: `article-images`, `library-files`, `media`, `meeting-images`, `page-images`, `podcast-files`.
- 3 aktywne zadania Cron: przypomnienia konsultacji (co 15 min), synchronizacja Instagram (co 30 min), outbox dostaw zamówień (co 1 min).
- Aktywny Cron potwierdza konfigurację, nie poprawność wykonania. Należy odczytać historię uruchomień i odpowiedzi HTTP bez ujawniania sekretów.
- Advisor wskazał 28 security findings, 132 performance findings, 10 tabel z wieloma permissive policies, 5 tabel z RLS bez policies oraz 28 nieużywanych indeksów. Są to wyniki do triage, nie automatyczna lista zmian.
- Tabele bez policies wskazane w audycie: `instagram_secret`, `library_checkout_sessions`, `library_delivery_outbox`, `payment_webhook_events`, `youtube_secret`. Weryfikacja dostępu service-role i rzeczywistych ścieżek dostępu jest wymagana przed jakąkolwiek zmianą.
- Funkcje SECURITY DEFINER wymagają przeglądu `search_path`, EXECUTE grants i wywołań z RLS; nie zmieniać ich masowo na podstawie samego advisora.

## 7. Pozostałości legacy

| Element | Stan | Decyzja |
|---|---|---|
| `.lovable/` — 23 wpisy | pozostałości historyczne | audyt referencji; nie używać narzędzi ani usług Lovable |
| `src/lib/lovable-error-reporting.ts` | kandydat legacy | sprawdzić importy i konsumentów przed usunięciem |
| `drizzle/migrations/` — 65 SQL | legacy/alternatywna historia migracji | zachować do potwierdzenia, że nie jest używana |
| `*.functions.ts` / `*.server.ts` w `src/` | 0 | brak takiego runtime legacy w aktualnym drzewie |
| `supabase/functions/tnb-editor-materials/ai/editor.server.ts` | backendowy plik wewnątrz Edge Function | nie klasyfikować jako frontendowy runtime legacy |

## 8. Blokery i kolejność prac

### P0 — ustalić backend, zanim rozbudujemy funkcjonalności
1. Porównać źródła wszystkich 29 Edge Functions: entrypoint + pełne drzewo importów, konfiguracja, wersja live, hash/treść, różnice.
2. Dla każdej funkcji spisać kontrakt request/response, auth, role, CORS, limity, retry, side effects i powiązane tabele/RPC/Storage.
3. Uzgodnić trzy migracje nieobecne w historii live; wykonać dry-run na kopii, bez zmian produkcyjnych.
4. Zakończyć dokładne porównanie schematu: kolumny, typy, constraints, indeksy, triggery, policies, RPC, grants.
5. Sprawdzić stan produkcyjny `tnb-brand` i obrazy Storage — historyczny readiness report zgłaszał 404, ale wymaga to świeżego potwierdzenia.

### P1 — kontrakty i integracje
6. Wygenerować macierz trasa → akcja → adapter → Edge → tabela/RPC → migracja → test.
7. Zweryfikować Storage policies, signed URLs, bucket access i wszystkie upload/download paths.
8. Odczytać wykonania Cron i statusy dostaw outbox; potwierdzić realny wynik działania.
9. Zweryfikować Auth/role oraz testy guest/user/admin/superadmin. Brak sekretów E2E oznacza BLOCKED/SKIP, nie PASS.
10. Zweryfikować hosting staging (CyberFolks/LiteSpeed), zmienne VITE, fallback i deep links.

### P2 — porządkowanie i release
11. Usunąć legacy wyłącznie po potwierdzeniu braku importów i zależności.
12. Przeprowadzić pełną regresję funkcjonalną i wizualną na stagingu.
13. Płatności pozostają ostatnim etapem: sandbox, webhook replay, idempotencja, outbox i dopiero osobna decyzja o aktywacji.

## 9. Kryteria akceptacji audytu 1:1

- [ ] Wszystkie 29 funkcji mają porównany kompletny zestaw plików repo/live i zapisany wynik diff.
- [ ] Wszystkie endpointy mają kontrakty request/response i macierz auth/role.
- [ ] Wszystkie 61 tras i ich akcje są powiązane z adapterami; brak nieopisanych wywołań.
- [ ] Każdy adapter ma wskazaną funkcję/funkcje, tabele/RPC, Storage i migracje.
- [ ] Każda migracja repo ma status live: zastosowana, oczekująca, zastąpiona lub nieużywana — z dowodem.
- [ ] Schema, RLS, grants, RPC, triggery i Storage są porównane.
- [ ] Cron/outbox/webhooki mają potwierdzoną skuteczność, nie tylko konfigurację.
- [ ] E2E przechodzą dla gościa, użytkownika, admina i superadmina na dedykowanych test sessions.
- [ ] Build, TypeScript, lint, testy jednostkowe, Deno, deep-link smoke i E2E są zielone na tym samym SHA.
- [ ] Staging hostingu i Supabase działa, rollback jest przećwiczony.
- [ ] Nie ma utraty danych, plików, uprawnień ani ustawień względem starej aplikacji.
- [ ] Płatności przeszły odrębny sandbox i zostały aktywowane dopiero po osobnej zgodzie.

## 10. Granice audytu

W tym etapie wykonano wyłącznie odczyty GitHub i Supabase. Nie wykonano DDL/DML, deployu Edge Functions, migracji produkcyjnych, zmian RLS/Storage, sekretów, SMTP, Cron ani konfiguracji płatności. Nie tworzono kont testowych. Nie używano Lovable.

**Najważniejszy wniosek:** React SPA ma rozbudowaną i uruchamialną strukturę, ale gotowość produkcyjna zależy teraz od uzgodnienia kodu backendu z wersją live. Dalsze funkcjonalności należy wstrzymać tam, gdzie kontrakt backendowy nie jest potwierdzony.


## 10. Porównanie plików Edge live ↔ repo — snapshot 2026-12-17

W tej rundzie porównano bezpośrednio pliki funkcji pobrane z Supabase oraz entrypointy i adaptery z main. To porównanie obejmuje cztery krytyczne funkcje biblioteki, zamówień i administracji; nie jest jeszcze pełnym diffem wszystkich 29 funkcji.

| Funkcja | Live | Repo | Wynik |
|---|---:|---|---|
| tnb-library-admin | v2; index.ts 22 801 B, watermark-logo.ts 300 474 B, deno.json | index.ts 21 705 B + moduły polityk uploadu/watermarku, pipeline PDF, wspólny dostęp do plików i role | ROZJAZD POTWIERDZONY — live entrypoint importuje wyłącznie SDK, CORS, Zod, pdf-lib i logo. Repo importuje dodatkowo upload-policy.ts, watermark-policy.ts, watermark-pdf.ts, library-file-access.ts, pdf-processing-pipeline.ts, role-check.ts. Akcje adaptera SPA odpowiadają nazwom akcji entrypointu, ale nie oznacza to zgodności implementacji i ochrony zasobów. |
| tnb-library-delivery | v1; index.ts 16 692 B, registry.ts, render.ts, deno.json | index.ts 17 739 B + delivery-policy.ts, token.ts, wspólne SMTP, dostęp do plików i role | ROZJAZD POTWIERDZONY — live nie importuje polityki dostawy, tokenów, wspólnego dostępu do plików ani kontroli ról. Adapter SPA wywołuje requestFreeMaterial, redeemFreeMaterial, adminListLibraryRequests, adminEraseLibraryRequest; nazwy akcji istnieją w obu entrypointach, lecz implementacje nie są równoważne. |
| tnb-admin | v3; entrypoint 39 097 B + SMTP | repo entrypoint 24 416 B + SMTP, control-center-read.ts, role-check.ts, warsaw-date-range.ts | ROZJAZD POTWIERDZONY — live nie importuje trzech modułów obecnych w repo. Wersje live i repo różnią się rozmiarem oraz zestawem implementacji. Adapter SPA akcji admina jest zgodny nazwami z głównymi akcjami entrypointu; nie potwierdza to parytetu autoryzacji i zakresów dat. |
| tnb-orders | v2; entrypoint 44 467 B oraz providers, registry/render, idempotency, outbox, cron-auth, SMTP | repo entrypoint 44 525 B + providers, registry/render, idempotency, outbox, cron-auth, SMTP, library-order-access.ts, library-file-access.ts, refund-access-policy.ts, role-check.ts | ROZJAZD POTWIERDZONY — live ma podstawowe moduły checkout/outbox, ale nie importuje czterech dodatkowych modułów bezpieczeństwa i dostępu obecnych w repo. Nie wolno uznać live za równoważne repo. |

### 10.1 Kontrakty adapterów

Odczytane adaptery React SPA wywołują następujące akcje:

- library.ts → tnb-library-admin: adminListLibrary, adminGetLibraryItem, adminSaveLibraryItem, adminSetLibraryStatus, adminCreateLibraryUpload, adminFinalizeLibraryUpload, adminRetryWatermark, adminLibraryFileUrl, adminRemoveLibraryFile, getLibraryFileUrl, adminLibraryCoverUrl.
- library-delivery.ts → tnb-library-delivery: requestFreeMaterial, redeemFreeMaterial, adminListLibraryRequests, adminEraseLibraryRequest.
- orders.ts → tnb-orders: getCheckoutOptions, createLibraryOrder, getPurchasedMaterial, recoverAccess, listMyPurchases, adminListOrders, adminSalesSummary, adminGetOrder, adminResendDelivery, adminSetOrderStatus.
- admin.ts → tnb-admin: getDashboard, listMessages, setMessageStatus, listSubscribers, getEmailSettings, updateEmailSettings, listNotificationLog, listCommunity, moderateCommunity, listReports, resolveReport, listAdminEvents, controlCenterSearch, controlCenterHistory.

Nazwy akcji w adapterach i entrypointach zostały sprawdzone. Nie jest to jeszcze test runtime ani pełna walidacja payloadów, tabel, RPC, RLS i zachowania side-effectów.

### 10.2 Wnioski i następny pakiet prac

1. Nie wykonywać deployu żadnej z czterech funkcji na podstawie samego porównania importów. Najpierw porównać całe drzewa zależności i testy, zwłaszcza ścieżki dostępu do materiałów, signed URL, upload, watermark, role i refund.
2. Priorytetem jest biblioteka: tnb-library-admin i tnb-library-delivery, bo rozjazd obejmuje dostęp do plików i logikę dostarczania materiałów.
3. Następnie uzgodnić tnb-admin (role, centrum kontroli, zakresy dat) oraz tnb-orders (dostęp do zakupionych materiałów i polityka zwrotów).
4. tnb-orders live zawiera idempotency/outbox/cron-auth, więc te elementy są obecne w live; rozjazd dotyczy dodatkowych modułów polityk i kontroli dostępu. Nie należy opisywać całej funkcji jako starej.
5. W tej rundzie nie zmieniano danych, schematu, RLS, Storage, sekretów, harmonogramów, Edge Functions live ani płatności.
6. Nadal obowiązuje blokada pełnego potwierdzenia React SPA 1:1: pozostałe 25 Edge Functions, pełne zależności, schematy, policies, Storage objects i ścieżki E2E wymagają kolejnych porównań.