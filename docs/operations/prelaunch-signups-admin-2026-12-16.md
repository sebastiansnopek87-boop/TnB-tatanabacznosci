# Zapisy przedpremierowe — obsługa w panelu (2026-12-16)

## Stan zastany w repozytorium

- Formularz `src/components/tnb/PrelaunchPage.tsx` wywoływał `subscribeNewsletter`.
- Edge Function `tnb-newsletter` zapisywała zgłoszenia do `public.newsletter_subscribers`.
- Panel administratora miał już trasę `/admin/subskrybenci`, funkcję `listSubscribers` oraz pozycję menu „Newsletter”. Widok pobierał listę wszystkich statusów, ale nie rozróżniał źródła zapisu.
- Backend zapisywał wszystkie nowe zgłoszenia ze źródłem `homepage`, także te z formularza przedpremierowego. W efekcie nie dało się odróżnić zapisów z przedpremiery.
- Odczyt listy jest wykonywany przez chronioną Edge Function `tnb-admin`; wymaga poprawnie rozpoznanej roli administratora. Zrzut z produkcji z 2026-12-16 pokazuje osobny problem autoryzacji („Brak uprawnień administratora”), który może blokować dostęp do tego widoku.

## Zmiany w repozytorium

- Formularz przedpremierowy przekazuje jawne źródło `prelaunch`.
- `tnb-newsletter` przyjmuje wyłącznie dozwolone źródła `homepage` i `prelaunch`; domyślnie zachowuje zgodność dla pozostałych formularzy.
- `tnb-admin.listSubscribers` przyjmuje filtr źródła i ogranicza zapytanie po stronie serwera.
- Widok administratora pokazuje źródło, ma filtr „Strona przedpremierowa” i został nazwany „Zapisy na otwarcie i newsletter”.
- Pozycja menu została nazwana „Zapisy na otwarcie / Newsletter”.

## Ważne ograniczenie danych historycznych

Starsze zgłoszenia z przedpremiery były zapisywane z wartością `homepage`, ponieważ backend nie rozróżniał źródeł. Nadal są widoczne w widoku „Wszystkie źródła”, ale nie można ich wiarygodnie przypisać do przedpremiery bez niezależnego źródła danych. Nie zmieniano istniejących rekordów.

## Weryfikacja i wdrożenie

- Zmiany są przygotowane w branchu `fix/prelaunch-signups-admin`.
- Test kontraktu klienta rozszerzono o przekazanie źródła `prelaunch`.
- CI i build wymagają uruchomienia na PR; nie deklaruje się PASS przed otrzymaniem wyników.
- Nie wykonano migracji, zapytań zapisujących ani wdrożenia Edge Functions. Produkcja pozostaje bez zmian.
- Po scaleniu kodu trzeba wdrożyć `tnb-newsletter` i `tnb-admin` zgodnie z procedurą release, a następnie wykonać kontrolny zapis i odczyt na produkcji.
- Dotychczasowy problem dostępu superadmin do panelu pozostaje osobną blokadą; bez jego rozwiązania użytkownik może nadal nie widzieć listy mimo poprawnego zapisu.
