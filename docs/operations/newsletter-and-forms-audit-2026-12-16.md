# Newsletter i formularze — przegląd z 2026-12-16

Zakres: kod klienta (React SPA), adaptery `src/lib/api/*`, testy. Edge Functions przeczytano, ale ich nie zmieniano.
Nie wysłano żadnej wiadomości i nie wykonano żadnego zapisu: testy jednostkowe używają atrap, a kontrola w przeglądarce
podstawiała odpowiedzi funkcji `tnb-*` (backend podglądu Lovable tych funkcji nie ma).

## Co sprawdzono i w jakim stanie

| Obszar | Stan w kodzie klienta | Uwagi |
| --- | --- | --- |
| Zgoda na newsletter | jedno pole, niezaznaczone, wymagane, z treścią `NEWSLETTER_CONSENT_TEXT` i odnośnikiem do Polityki prywatności | wersja i treść zgody zapisywane przez backend (`consent_version`, `consent_text`, czas) |
| Niezależność zgód | kontakt, bezpłatny materiał i spotkania nie zapisują na newsletter; panel materiału mówi to wprost | — |
| Zapis | sukces tylko dla `subscribed`, `already`, `resubscribed`, `pending`; inna odpowiedź = błąd, formularz zachowuje dane | poprawione w tym etapie |
| Potwierdzenie (double opt-in) | brak/uszkodzony token: bez żądania; błąd: ponowienie; sukces tylko po `ok: true` | poprawione w tym etapie |
| Wypis | po tokenie z wiadomości albo po adresie; sukces tylko po `ok: true`; błąd mówi, że zgoda nie została wycofana | poprawione; odnośnik do wypisu jest na stronie głównej i przedpremierowej |
| Walidacja | adres e-mail (255), imię (100), zgoda `true`; ta sama treść reguł w backendzie | — |
| Antyspam | pole-pułapka i minimalny czas wypełniania (newsletter 1,5 s; spotkania 2,5 s) — egzekwowane w backendzie | komunikat dla odwiedzającego: „Formularz został wysłany zbyt szybko…” |
| Limit prób | newsletter: 5 na godzinę na skrót adresu IP; bezpłatny materiał: 10 — w backendzie | klient pokazuje czytelny komunikat; własnego licznika nie prowadzi |
| Podwójne wysłanie | przycisk nieaktywny w trakcie żądania we wszystkich formularzach | — |

## Zmiany w tym etapie

- `src/lib/api/newsletter.ts` — sprawdzanie odpowiedzi zapisu, potwierdzenia i wypisu; `subscribeErrorText`.
- `src/components/tnb/QuoteNewsletter.tsx`, `src/components/tnb/PrelaunchPage.tsx` — wspólne komunikaty błędów; odnośnik do wypisu na stronie przedpremierowej.
- `src/routes/newsletter.potwierdz.tsx`, `src/routes/newsletter.wypisz.tsx` — uszkodzony token nie wywraca strony; rozróżnienie „zły link” / „nieudane żądanie”; ponowienie.
- `src/lib/api/meetings.ts`, `src/lib/api/library-delivery.ts` — zgłoszenie uznane tylko z tokenem / znanym trybem dostawy.

## Blokady i decyzje poza zakresem

1. **Brak funkcji `tnb-newsletter` w backendzie podglądu.** Rzeczywistego zapisu, potwierdzenia i wypisu nie dało się sprawdzić od początku do końca; kontrakt wzięto z `supabase/functions/tnb-newsletter/index.ts`.
2. **Poczta pozostaje symulowana.** Przy włączonym double opt-in i wyłączonej wysyłce backend odrzuca zapis — formularz pokazuje wtedy „Zapis nie został przyjęty…”. Panel bezpłatnego materiału w trybie e-mail zapowiada wiadomość, której w trybie testowym nikt nie dostanie.
3. **Double opt-in** jest ustawieniem (`email_settings.newsletter_double_opt_in`). Bez niego dowolna osoba może zapisać cudzy adres — do decyzji właściciela przed startem.
4. **Wypis po samym adresie e-mail** nie wymaga potwierdzenia (każdy może wypisać dowolny adres), a odpowiedź `already` przy zapisie ujawnia, że adres jest na liście. Zmiana wymaga zgody na modyfikację Edge Function.
5. **Limit prób** opiera się wyłącznie na adresie IP i liczbie zmienionych wierszy; nie obejmuje wypisu ani potwierdzenia.
6. **Rejestracja konta** (`/auth`) nie ma akceptacji Regulaminu ani Polityki prywatności — decyzja prawna właściciela.
7. **Zgłoszenie na spotkanie** łączy w jednym polu zgodę na przetwarzanie danych z akceptacją Regulaminu i Polityki; rozdzielenie wymaga zmiany kontraktu `tnb-meetings` (`consent: true`) i treści zgody.

## Testy

- `src/lib/newsletter-api-contract.test.ts` — odpowiedzi zapisu/wypisu/potwierdzenia, wymagana zgoda, komunikaty błędów.
- `src/lib/public-forms.test.tsx` — zgoda niezaznaczona na obu formularzach, odnośniki do polityki i wypisu, odpowiedzi zgłoszeń.
- `src/lib/content-detail-routes.test.tsx` — trzy trasy szczegółów: błąd, zła odpowiedź, brak rekordu, ponowienie.
