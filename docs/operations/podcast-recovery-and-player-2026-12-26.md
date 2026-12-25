# Głos TnB — odzyskanie plików i odtwarzacz SPA (26.12.2026)

## Potwierdzony stan (odczyt, bez zapisów bazy)
W aktualnym projekcie Supabase są trzy opublikowane publiczne rekordy podcastu. Wszystkie mają ścieżki audio i okładki, a katalog podcast-files jest pusty. Nie ma adresów zewnętrznych. Pliki nie są częścią archiwalnej gałęzi backup/pre-spa-migration-2026-11-15; dostęp do starego projektu Supabase nadal jest odrzucony. Nie odtworzono, nie podmieniono ani nie skasowano żadnych nagrań.

| Odcinek | Oczekiwany plik | Oczekiwana okładka |
| --- | --- | --- |
| TATA NA BACZNOŚCI. Nie kolejny portal, ale miejsce spotkania. | audio-ep1.mp3 | cover-ep1.jpg |
| Pomysł, który wyrósł z życia. | audio-ep2.mp3 | cover-ep2.jpg |
| Kim jest ten cały Tata na Baczności? | audio-ep3.mp3 | cover-ep3.jpg |

## Odzyskanie
Uzyskać autoryzowany eksport plików z poprzedniego Storage albo oryginalne MP3/JPG od właściciela, zweryfikować zgodność nagrania z tytułem i długością, przypisać pliki przez istniejący panel admina (bez tworzenia duplikatów rekordów), zweryfikować odczyt i przewijanie. Zachować UUID, treść, kategorie, kolejność i dostęp. Brak pliku jest sygnalizowany; nie stosujemy nagrań demonstracyjnych w katalogu.

## Kod przygotowany do testów
- Jedna instancja audio ponad Outlet, niezależna od podstrony, reset przy zmianie użytkownika i przejściu do admina/wyłączeniu modułu; podgląd admina odrębny.
- Globalny pasek (zwiń/rozwiń/zakończ), kolejka pozostałych publicznych odcinków, tempo, przewijanie, lokalny postęp dla każdego konta i odcinka. Media Session API jest warunkowe.
- Dedykowany katalog podcastów, wyszukiwanie i kontynuacja, dotychczasowe sekcje wideo/Instagram/historie bez usunięcia. Okładka awaryjna z istniejącego zasobu TnB.
- Dostęp do plików przez tnb-podcast; sprawdzanie rzeczywistych obiektów przez Storage przed zwracaniem has_audio/has_cover i przypisaniem. Podpisane URL nie trafiają do katalogu ani do lokalnego zapisu postępu.
- Test jednostkowy i izolowany test Chromium z syntetycznym plikiem ciszy, bez ingerencji w produkcyjne dane.

## Bramki wydania
1. CI: build, TypeScript, lint, testy jednostkowe, izolowany scenariusz nawigacji z audio.
2. Osobna zgoda na wdrożenie zmienionej Edge Function i aplikacji w środowisku testowym.
3. Odzyskanie i przesłanie oryginałów, kontrola audio/okładek oraz dostępu public/member/premium.
4. Safari iOS i Chrome Android: ekran blokady, zmiana zakładek w SPA, przejście do tła, wygaśnięty URL, słuchawki i przerwanie systemowe.
5. Dopiero wtedy wydanie publiczne. Historia między urządzeniami, ulubione zapisywane na koncie, transkrypcje, tryb offline i statystyki pozostają dalszym etapem.
