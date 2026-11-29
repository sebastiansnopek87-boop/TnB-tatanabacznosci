# Architektura rozszerzalnych płatności TNB

## Cel

Moduł płatności ma być częścią React SPA na poziomie interfejsu i przepływu użytkownika. Przeglądarka komunikuje się wyłącznie z Supabase Edge Functions. Wszystkie operacje zaufane — tworzenie transakcji, weryfikacja webhooków, zmiana statusu zamówienia, zwroty i dostęp do sekretów — pozostają po stronie serwera.

## Operator a metoda płatności

To dwa różne pojęcia i nie mogą być kodowane jako jedna lista identyfikatorów.

- Operator / bramka: PayU, Przelewy24, Tpay, PayPal, Stripe.
- Metoda udostępniana przez operatora: BLIK, karta, szybki przelew, portfel, płatność odroczona, Stripe Link.
- Jeden operator może udostępniać wiele metod. Ta sama metoda może być dostępna przez więcej niż jednego operatora.
- BLIK należy traktować jako metodę płatności udostępnianą przez operatora z odpowiednią umową i konfiguracją, a nie zakładać z góry osobną integrację BLIK.
- „Link” w zakresie produktu oznacza Stripe Link. Jeśli chodzi o inny produkt o nazwie Link, wymaga osobnego potwierdzenia dostawcy.

## Kontrakt adaptera po stronie Edge

Każdy adapter operatora powinien implementować ten sam znormalizowany kontrakt:

1. `validateConfiguration` — sprawdza kompletność identyfikatorów i sekretów, bez zwracania sekretów.
2. `createCheckout` — przyjmuje niezmienny snapshot zamówienia i klucz idempotencji; zwraca bezpieczny redirect / tryb checkout oraz referencję operatora.
3. `parseAndVerifyWebhook` — weryfikuje podpis, konto odbiorcy, kwotę, walutę, środowisko i identyfikator transakcji; zwraca znormalizowane zdarzenie.
4. `getTransactionStatus` — pozwala uzgodnić wynik niejednoznacznego timeoutu bez tworzenia drugiej transakcji.
5. `refund` — opcjonalna funkcja z jawnie raportowanym wsparciem i kontrolą uprawnień.

Brak obsługi funkcji musi być jawny. Nie wolno udawać, że każdy operator obsługuje zwroty, płatności cykliczne albo embedded checkout.

## Model konfiguracji

Docelowo konfiguracja nie może wymagać dodania nowej wartości do CHECK ograniczającego tabelę do `p24/tpay/payu`.

- Katalog operatorów opisuje identyfikator, nazwę, aktywność implementacji, dostępne metody i capabilities.
- Konfiguracja konta operatora przechowuje środowisko, publiczne identyfikatory i nie-sekretne ustawienia.
- Sekrety API / webhook są zapisane wyłącznie w Supabase Secrets / Vault; baza może przechowywać wyłącznie referencję do nazwy sekretu.
- Status gotowości jest wyliczany po stronie Edge: brak konfiguracji, gotowy do testu, testowany, aktywny lub wymagający interwencji.
- Klient dostaje wyłącznie bezpieczny opis metod aktywnych dla checkoutu. Nigdy nie dostaje sekretów, prywatnych adresów API ani surowych konfiguracji konta.

## Kontrakt SPA

SPA pobiera katalog aktywnych metod z Edge Function i renderuje je na podstawie danych zwróconych przez serwer. Nie utrzymuje własnej allowlisty operatorów. Identyfikator operatora pozostaje stringiem kontrolowanym przez backend, a metoda płatności jest osobnym typem domenowym.

SPA odpowiada za:
- wybór metody, walidację formularza i ekran potwierdzenia zamówienia;
- zachowanie klucza idempotencji dla jednej próby checkout;
- przekierowanie lub uruchomienie wspieranego trybu checkout;
- prezentację statusu pending / paid / failed / needs_review;
- historię zamówień i administracyjne widoki konfiguracji.

## Niezmienniki bezpieczeństwa

- Cena i waluta pochodzą z bazy, nie z przeglądarki.
- Jeden klucz idempotencji oznacza jedną intencję zakupu i jeden snapshot danych.
- Nieznany wynik utworzenia transakcji przechodzi do uzgodnienia / ręcznego review. Nie wolno automatycznie tworzyć kolejnej transakcji.
- Webhook jest deduplikowany i weryfikowany kryptograficznie; samo przekierowanie klienta nie potwierdza płatności.
- Status paid wymaga potwierdzenia operatora lub uprawnionej, audytowanej operacji dla przelewu tradycyjnego.
- Kwota, waluta, operator, środowisko i referencja muszą zgadzać się z zamówieniem.
- Dostęp do materiału jest przyznawany dopiero po wiarygodnym potwierdzeniu płatności.
- Płatności live pozostają wyłączone do ukończenia migracji, wdrożenia i testów sandbox.

## Kolejność wdrożenia

1. Ujednolicić otwarty kontrakt SPA i Edge oraz testy kontraktowe.
2. Zastąpić sztywny katalog `p24/tpay/payu` tabelą katalogową i konfiguracją kont operatorów; zachować zgodność wsteczną dla istniejących zamówień.
3. Dokończyć migrację administracji płatności i checkout z TanStack Start do React SPA + Edge Functions.
4. Ukończyć idempotencję checkout i trwały outbox dostarczenia po płatności.
5. Dodać adaptery i testy sandbox kolejno dla Stripe (karta / Link), PayPal i operatorów udostępniających BLIK.
6. Wykonać testy webhook replay, timeout, podwójnego kliknięcia, powrotu z operatora, niezgodności kwoty/waluty, zwrotu i awarii poczty.
7. Wdrożyć kompatybilną kolejnością: schemat → Edge Functions → statyczny build React SPA. Dopiero po testach świadomie aktywować live.

## Aktualny zakres PR #77

PR #77 wprowadza otwarty kontrakt typów po stronie React SPA i rozdziela identyfikator operatora od rodzaju metody płatności. Nie dodaje jeszcze adapterów Stripe / PayPal, obsługi BLIK ani nowego modelu bazy. Te elementy pozostają kolejnymi etapami i nie są przedstawiane jako już działające.
