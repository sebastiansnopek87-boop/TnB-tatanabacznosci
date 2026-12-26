# Głos TnB — odzyskanie plików i odtwarzacz SPA (26.12.2026)

## Stan przed przywróceniem (odczyt, bez zapisów bazy)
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

Po zgodzie właściciela przesłano wszystkie sześć obiektów pod dotychczasowe ścieżki w prywatnym katalogu `podcast-files`. Potwierdzono zgodność rozmiarów i MIME w Storage. Nie zmieniano rekordów. W przebiegu GitHub Actions 51918726687 mobilny Chromium odtworzył każdy oryginalny MP3 przez publiczne API w lokalnej kompilacji SPA, wczytał każdą okładkę 1000 × 1000 i przewinął każdy odcinek. Dla trzeciego sprawdzono dalszy postęp po przejściu do Biblioteki. Test używa ustawień lokalnej powłoki bez trybu konserwacji. Nie zmienia ustawień serwera. Brak pliku jest sygnalizowany; nie stosujemy nagrań demonstracyjnych w katalogu.

## Kod przygotowany do testów
- Jedna instancja audio ponad Outlet, niezależna od podstrony, reset przy zmianie użytkownika i przejściu do admina/wyłączeniu modułu; podgląd admina odrębny.
- Globalny pasek (zwiń/rozwiń/zakończ), kolejka pozostałych publicznych odcinków, tempo, przewijanie, lokalny postęp dla każdego konta i odcinka. Media Session API jest warunkowe.
- Dedykowany katalog podcastów, wyszukiwanie i kontynuacja, dotychczasowe sekcje wideo/Instagram/historie bez usunięcia. Okładka awaryjna z istniejącego zasobu TnB.
- Dostęp do plików przez tnb-podcast; sprawdzanie rzeczywistych obiektów przez Storage przed zwracaniem has_audio/has_cover i przypisaniem. Podpisane URL nie trafiają do katalogu ani do lokalnego zapisu postępu.
- Test jednostkowy i izolowany test Chromium z syntetycznym plikiem ciszy, bez ingerencji w produkcyjne dane.

## Uruchomienie funkcji konta

Ulubione i postęp gości działają lokalnie. Aby włączyć synchronizację na kontach, zastosować migrację 20261226093000_podcast_listener_state.sql w środowisku testowym i wdrożyć tnb-podcast przed frontendem. Dane są przypisane do użytkownika z tokenu. Tabela ma włączone RLS, bez bezpośredniego dostępu klienta. Przy niedostępnym API klient pozostaje w trybie lokalnym. Zmiany lokalne podczas awarii nie są scalane między urządzeniami.

Weryfikacja przed wydaniem obejmuje odczyt na dwóch urządzeniach tego samego konta, izolację od drugiego konta, próbę bez sesji, premium i wylogowanie. W Safari iOS oraz Chrome Android sprawdzić ekran blokady, tło, słuchawki i przerwania systemowe. Test oryginałów można powtórzyć przez TNB_CHECK_ORIGINALS=1 z lokalnym serwerem preview i Chromium. Nie dodawać multimediów ani adresów podpisanych do repozytorium.

## Widok słuchacza i okno odtwarzania

Podcasty są pierwszym widokiem. Kategoria muzyka w panelu audio tworzy oddzielny katalog i kolejkę. Wideo zawiera materiały ręczne, a YouTube materiały z podłączonego kanału. Puste źródła nie zajmują miejsca w nawigacji. Wyróżniona pozycja nie powtarza się na liście. Otwieranie osadzonego filmu wstrzymuje podcast.

Na pasku dotknięcie okładki lub tytułu otwiera pełny widok. Minimalizacja pozostawia uchwyt z pauzą na krawędzi strony. Zakończenie zwalnia źródło audio. Wyłącznik można ustawić do końca odcinka lub na określony czas. Media Session przekazuje metadane, pozycję i akcje do systemu. Jeśli przeglądarka udostępnia Document Picture-in-Picture, dodatkowe okno steruje istniejącym audio przez portal React. Zamknięcie tego okna nie kończy odsłuchu. Zamknięcie karty źródłowej kończy sesję.

W teście Chromium otwarto natywne okno PiP, wstrzymano w nim oryginalny element audio i zamknięto okno. Przetestowano osobne katalogi na danych testowych, ukrycie pustej sekcji i ustawianie minutnika. Testy widoku mobilnego nie potwierdzają działania panelu systemowego na fizycznym iPhonie ani Androidzie.
