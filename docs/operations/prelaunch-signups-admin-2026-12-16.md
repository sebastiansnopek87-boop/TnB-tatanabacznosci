# Zapisy przedpremierowe — obsługa w panelu (2026-12-16)

## Gdzie administrator znajdzie zapisy

Panel → grupa „Komunikacja i sprzedaż” → **Zapisy na otwarcie / Newsletter** (`/admin/subskrybenci`).
Widok pokazuje imię, adres e-mail, status, źródło, datę zapisu i potwierdzenia, ma filtry (status, źródło, adres, zakres dat), licznik wyświetlonych zapisów i szczegóły zgody.

## Stan zastany (analiza tylko do odczytu)

- Formularz `src/components/tnb/PrelaunchPage.tsx` wywoływał `subscribeNewsletter`; nie ma atrapy ani osobnej tabeli.
- Edge Function `tnb-newsletter` zapisuje zgłoszenia do `public.newsletter_subscribers` połączeniem serwisowym.
- Panel miał już trasę `/admin/subskrybenci` i akcję `listSubscribers` w `tnb-admin`, ale pod nazwą „Newsletter” i bez rozróżnienia źródła.
- Backend zapisywał każde zgłoszenie ze źródłem `homepage`, także z przedpremiery.
- Dostęp do tabeli: RLS włączone, jedna polityka `Admins read subscribers` (SELECT dla `authenticated` z rolą admin), brak uprawnień dla gości, brak polityk zapisu. Sprawdzone w migracjach i odczytem bazy podglądu.

### Dlaczego administrator nie widzi zapisów

Potwierdzone w kodzie, **niepotwierdzone na produkcji** (brak dostępu do produkcyjnej bazy i logów):

1. **Najbardziej prawdopodobne:** lista jest czytana przez `tnb-admin`, która na produkcji odmawia każdemu kontu („Brak uprawnień administratora.”, zrzut z 2026-12-16). Przyczyna i poprawka: `docs/operations/admin-panel-superadmin-403-2026-12-16.md` (commit `1c45cc5`, niewdrożony). Zapisy są wtedy w bazie, ale panel ich nie pokaże.
2. Pozycja menu nazywała się „Newsletter”, więc zapisy na otwarcie nie były tam szukane.
3. Do sprawdzenia: baza podglądu nie ma kolumny `first_name` (migracja `20261122175213_newsletter_subscriber_first_name.sql`). Jeśli brakuje jej także na produkcji, nie działa ani zapis (formularz pokazuje błąd), ani lista.

Baza podglądu (Lovable Cloud) ma 0 zapisów i nie ma funkcji `tnb-*`, więc nie jest dowodem na stan produkcji.

### Usterki znalezione w zapisie

- Wyszukanie istniejącego adresu używało `ILIKE` bez zabezpieczenia znaku `_`. Adres `jan_kowalski@…` pasował do zapisanego `jan.kowalski@…`: formularz odpowiadał „Ten adres jest już na liście”, a **zapis nie powstawał**. Ten sam błąd przy wypisie po adresie wypisywał cudzy adres.
- Równoległy zapis tego samego adresu kończył się błędem zamiast spójną odpowiedzią.
- Aktualizacja, która nie zmieniła żadnego wiersza, była zgłaszana jako sukces.

## Zmiany w repozytorium

- Formularz wysyła przez `joinWaitlist` (`src/lib/api/newsletter.ts`) ze źródłem `prelaunch`; sukces tylko po potwierdzonej odpowiedzi backendu, pola czyszczone dopiero wtedy.
- `tnb-newsletter`: źródło z listy `homepage` / `prelaunch` (domyślnie `homepage`), zapisywane przy pierwszym zapisie; dokładne dopasowanie adresu przy zapisie i wypisie; obsługa konfliktu unikalności; błąd, gdy baza niczego nie zapisała.
- `tnb-admin.listSubscribers`: filtr źródła, dosłowne wyszukiwanie adresu, błąd zamiast pustej listy przy nieudanym odczycie. Tokeny i skrót IP nie opuszczają backendu.
- Panel: nazwa menu i widoku, kolumna i filtr źródła, licznik, błąd z ponowieniem; adapter odrzuca odpowiedź, która nie jest listą zapisów (`src/lib/subscribers.ts`).
- Bez migracji: kolumna `source` jest tekstowa i już istnieje.

### Przegląd pozostałych miejsc tej samej reguły

- Formularz newslettera na stronie głównej: ta sama funkcja i ta sama lista w panelu, objęty poprawkami.
- `tnb-article-newsletter` i liczniki pulpitu czytają tabelę po `status`/`id`, bez dopasowania adresu: bez zmian.
- `tnb-meetings`: godzinowy limit zgłoszeń liczył adresy przez `ILIKE` bez zabezpieczenia, więc podobny adres mógł zostać niesłusznie odrzucony. Poprawione (jedna linia; 13 wcześniejszych błędów typów tej funkcji bez zmian, brak testu obsługi żądań dla tej linii).
- `tnb-library-delivery`, historia w panelu: wyszukiwanie fragmentu adresu, `_` tylko poszerza wynik dla admina. Bez zmian.

## Ograniczenie danych historycznych

Starsze zgłoszenia z przedpremiery mają `homepage`. Są widoczne w „Wszystkie źródła”, ale nie da się ich wiarygodnie przypisać do przedpremiery. Istniejących rekordów nie zmieniano ani nie usuwano.

## Weryfikacja

| Kontrola | Rodzaj | Wynik |
| --- | --- | --- |
| `tnb-newsletter/handler.test.ts` (11): zapis, normalizacja, źródło, duplikaty, wyścig, błędy, antyspam, limit, wypis | prawdziwy kod funkcji, atrapa bazy | PASS |
| `tnb-admin/handler.test.ts` (15, w tym 4 nowe): lista dla admina i superadmina, 401/403, filtry, błąd odczytu | prawdziwy kod funkcji, atrapa bazy | PASS |
| `src/lib/waitlist.test.tsx` (30): formularz, adapter listy, widok, źródła uprawnień | mock | PASS |
| Kontrola mutacji (powrót niezabezpieczonego `ILIKE`, stałe źródło) | — | testy FAIL, czyli wykrywają błąd |
| Przeglądarka, 9 kontroli (formularz i lista, 1280 i 390 px) | podstawione funkcje, logowanie i rola | PASS |
| Zapis i odczyt na produkcji | prawdziwy backend | NIE WYKONANO |
| E2E z kontem admina | — | SKIP/BLOCKED (brak kont testowych) |
| GitHub Actions | — | nie uruchomiono |

Pozostałe wyniki (testy jednostkowe, typy, build, kontrole SPA) są w `roadmap.md` i w opisie commita.

## Wymaga osobnej zgody

1. Wdrożenie `tnb-admin` (odblokowuje listę) i `tnb-newsletter` (źródło i poprawki zapisu) zgodnie z procedurą release.
2. Odczyt kontrolny na produkcji: czy istnieje kolumna `first_name` i ile jest wierszy w `newsletter_subscribers`.
3. Po wdrożeniu: jeden kontrolny zapis z przedpremiery i odczyt listy na koncie admina oraz superadmina; zwykłe konto ma dostać odmowę.
4. Wybór między tą zmianą a gałęzią `fix/prelaunch-signups-admin`, która zawiera równoległą wersję.

Nie wykonano migracji, zapisów do bazy, wysyłek e-mail, eksportu danych ani wdrożeń. Produkcja pozostaje bez zmian.
