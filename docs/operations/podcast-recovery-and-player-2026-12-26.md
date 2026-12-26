# Głos TnB — odzyskanie plików i odtwarzacz SPA (26.12.2026)

## Potwierdzony stan (odczyt, bez zapisów bazy)
W aktualnym projekcie Supabase są trzy opublikowane publiczne rekordy podcastu. Wszystkie mają ścieżki audio i okładki, a katalog podcast-files jest pusty. Nie ma adresów zewnętrznych. Pliki nie są częścią archiwalnej gałęzi backup/pre-spa-migration-2026-11-15; dostęp do starego projektu Supabase nadal jest odrzucony. Nie podmieniono ani nie skasowano żadnych nagrań; brak plików został potwierdzony również w panelu Storage.

| Odcinek | Oczekiwany plik | Oczekiwana okładka |
| --- | --- | --- |
| TATA NA BACZNOŚCI. Nie kolejny portal, ale miejsce spotkania. | audio-ep1.mp3 | cover-ep1.jpg |
| Pomysł, który wyrósł z życia. | audio-ep2.mp3 | cover-ep2.jpg |
| Kim jest ten cały Tata na Baczności? | audio-ep3.mp3 | cover-ep3.jpg |

## Odzyskanie
Oryginały znaleziono w archiwum właściciela `TNB-multimedia-2026-12-19.zip` z Biblioteki. Wszystkie sześć plików ma sumy SHA-256 zgodne z manifestem; nazwy i katalogi UUID odpowiadają istniejącym rekordom. Okładki JPG mają 1000 × 1000 px. Długości MP3 zweryfikowano przez ffprobe:

| UUID odcinka | Audio (sekundy) | Audio (bajty) | Okładka (bajty) |
| --- | ---: | ---: | ---: |
| d12dd4e1-f422-47e4-ae59-204075f44177 | 1470.249796 | 17643355 | 160232 |
| 2d90a316-eae4-4d27-b27f-62cc6d5b4e22 | 1610.031020 | 19320729 | 160653 |
| 53b55c28-2e85-43c9-becd-1bacad7a2b43 | 1659.872653 | 19918829 | 160715 |

Pliki są gotowe do przywrócenia pod istniejące ścieżki w prywatnym bucketcie `podcast-files`, bez edycji rekordów i bez nadpisywania. Upload do aktualnej instancji Storage wymaga odrębnej zgody zgodnie z zasadami operacyjnymi projektu. Po przesłaniu należy potwierdzić kompletność, rozmiary, dostęp i przewijanie. Brak pliku jest sygnalizowany; nie stosujemy nagrań demonstracyjnych w katalogu.

## Kod przygotowany do testów
- Jedna instancja audio ponad Outlet, niezależna od podstrony, reset przy zmianie użytkownika i przejściu do admina/wyłączeniu modułu; podgląd admina odrębny.
- Globalny pasek (zwiń/rozwiń/zakończ), kolejka pozostałych publicznych odcinków, tempo, przewijanie, lokalny postęp dla każdego konta i odcinka. Media Session API jest warunkowe.
- Dedykowany katalog podcastów, wyszukiwanie i kontynuacja, dotychczasowe sekcje wideo/Instagram/historie bez usunięcia. Okładka awaryjna z istniejącego zasobu TnB.
- Dostęp do plików przez tnb-podcast; sprawdzanie rzeczywistych obiektów przez Storage przed zwracaniem has_audio/has_cover i przypisaniem. Podpisane URL nie trafiają do katalogu ani do lokalnego zapisu postępu.
- Test jednostkowy i izolowany test Chromium z syntetycznym plikiem ciszy, bez ingerencji w produkcyjne dane.

## Bramki wydania
1. CI: build, TypeScript, lint, testy jednostkowe, izolowany scenariusz nawigacji z audio. W przebiegu 51868011645 kompilacja, test jednostkowy, testy Chromium (w tym kontynuacja audio po przejściu do Biblioteki) i sprawdzenie typów Edge Function zakończyły się poprawnie; lint zgłosił dwa błędy typów any, które poprawiono przed kolejnym przebiegiem.
2. Osobna zgoda na wdrożenie zmienionej Edge Function i aplikacji w środowisku testowym.
3. Odzyskanie i przesłanie oryginałów, kontrola audio/okładek oraz dostępu public/member/premium.
4. Safari iOS i Chrome Android: ekran blokady, zmiana zakładek w SPA, przejście do tła, wygaśnięty URL, słuchawki i przerwanie systemowe.
5. Dopiero wtedy wydanie publiczne. Historia między urządzeniami, ulubione zapisywane na koncie, transkrypcje, tryb offline i statystyki pozostają dalszym etapem.
