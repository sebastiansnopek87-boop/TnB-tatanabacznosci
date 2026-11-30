# Raport analizy: odzyskanie oryginalnych grafik TNB

## Wynik

**Można odzyskać wszystkie osiem plików z R2 przez oficjalne narzędzie `lovable-assets get`. Publikacja aplikacji nie jest potrzebna.**

Sprawdzono rzeczywiste pliki wskaźników i pomoc zainstalowanego narzędzia. Dla każdego z ośmiu wskaźników wykonano odczyt z R2 do `/dev/null` — wszystkie polecenia zakończyły się kodem 0. Dane zostały odrzucone, nie utworzono eksportu na dysku.

To potwierdza dostęp do obiektów przez narzędzie projektu. Nie jest to jeszcze kontrola zgodności rozmiarów, sum kontrolnych i poprawności JPEG po zapisaniu eksportu. Pole `size: 0` w wynikach tej próby dotyczy `/dev/null`, nie wielkości obrazu.

## Dokładne ścieżki

Każdy plik wskaźnika zawiera adres serwowania i klucz obiektu R2. Nie zawiera samego obrazu.

| Plik wskaźnika w repozytorium | Plik binarny | Rozmiar zapisany we wskaźniku | Identyfikator zasobu |
|---|---|---:|---|
| `src/assets/hero-opt.jpg.asset.json` | `hero-opt.jpg` | 96 980 B | `7e06b728-3d5a-42d1-b89a-068eb2bb2d40` |
| `src/assets/banner-opt.jpg.asset.json` | `banner-opt.jpg` | 26 256 B | `3093e3a5-9fd6-436f-bbaf-2b21b794ca76` |
| `src/assets/card-historia.jpg.asset.json` | `card-historia.jpg` | 59 511 B | `b8277b0c-2cba-4fe9-9026-e918a6c4856d` |
| `src/assets/card-biblioteka.jpg.asset.json` | `card-biblioteka.jpg` | 67 681 B | `13d7c4a1-875c-44b9-ac78-28298f76b7a6` |
| `src/assets/card-podcast.jpg.asset.json` | `card-podcast.jpg` | 75 414 B | `bff9c1de-39c9-44db-b630-5e2016294273` |
| `src/assets/tile-spolecznosc.jpg.asset.json` | `tile-spolecznosc.jpg` | 30 164 B | `87b88d0a-fd54-460d-a2fd-955554f323d1` |
| `src/assets/tile-spotkania.jpg.asset.json` | `tile-spotkania.jpg` | 30 898 B | `c9e3d5b1-cc20-48e1-9434-819408d9e1ed` |
| `src/assets/tile-tworczosc.jpg.asset.json` | `tile-tworczosc.jpg` | 37 556 B | `0bc6f19a-6279-43bb-a91a-392c1d424f0f` |

Wszystkie wskaźniki deklarują `image/jpeg`. Łączny deklarowany rozmiar: **424 460 B**.

Dokładne klucze R2:

```text
a/v1/182d8df3-9e8b-4c28-9f51-3ca8313666e7/7e06b728-3d5a-42d1-b89a-068eb2bb2d40/hero-opt.jpg
a/v1/182d8df3-9e8b-4c28-9f51-3ca8313666e7/3093e3a5-9fd6-436f-bbaf-2b21b794ca76/banner-opt.jpg
a/v1/182d8df3-9e8b-4c28-9f51-3ca8313666e7/b8277b0c-2cba-4fe9-9026-e918a6c4856d/card-historia.jpg
a/v1/182d8df3-9e8b-4c28-9f51-3ca8313666e7/13d7c4a1-875c-44b9-ac78-28298f76b7a6/card-biblioteka.jpg
a/v1/182d8df3-9e8b-4c28-9f51-3ca8313666e7/bff9c1de-39c9-44db-b630-5e2016294273/card-podcast.jpg
a/v1/182d8df3-9e8b-4c28-9f51-3ca8313666e7/87b88d0a-fd54-460d-a2fd-955554f323d1/tile-spolecznosc.jpg
a/v1/182d8df3-9e8b-4c28-9f51-3ca8313666e7/c9e3d5b1-cc20-48e1-9434-819408d9e1ed/tile-spotkania.jpg
a/v1/182d8df3-9e8b-4c28-9f51-3ca8313666e7/0bc6f19a-6279-43bb-a91a-392c1d424f0f/tile-tworczosc.jpg
```

## Sprawdzenie adresów preview

Oficjalne narzędzie adresów projektu potwierdziło poniższy host preview oraz brak opublikowanego adresu.

Każdy z tych ośmiu adresów sprawdzono zwykłym żądaniem HTTP GET z narzędzi projektu:

```text
https://id-preview--182d8df3-9e8b-4c28-9f51-3ca8313666e7.lovable.app/__l5e/assets-v1/7e06b728-3d5a-42d1-b89a-068eb2bb2d40/hero-opt.jpg
https://id-preview--182d8df3-9e8b-4c28-9f51-3ca8313666e7.lovable.app/__l5e/assets-v1/3093e3a5-9fd6-436f-bbaf-2b21b794ca76/banner-opt.jpg
https://id-preview--182d8df3-9e8b-4c28-9f51-3ca8313666e7.lovable.app/__l5e/assets-v1/b8277b0c-2cba-4fe9-9026-e918a6c4856d/card-historia.jpg
https://id-preview--182d8df3-9e8b-4c28-9f51-3ca8313666e7.lovable.app/__l5e/assets-v1/13d7c4a1-875c-44b9-ac78-28298f76b7a6/card-biblioteka.jpg
https://id-preview--182d8df3-9e8b-4c28-9f51-3ca8313666e7.lovable.app/__l5e/assets-v1/bff9c1de-39c9-44db-b630-5e2016294273/card-podcast.jpg
https://id-preview--182d8df3-9e8b-4c28-9f51-3ca8313666e7.lovable.app/__l5e/assets-v1/87b88d0a-fd54-460d-a2fd-955554f323d1/tile-spolecznosc.jpg
https://id-preview--182d8df3-9e8b-4c28-9f51-3ca8313666e7.lovable.app/__l5e/assets-v1/c9e3d5b1-cc20-48e1-9434-819408d9e1ed/tile-spotkania.jpg
https://id-preview--182d8df3-9e8b-4c28-9f51-3ca8313666e7.lovable.app/__l5e/assets-v1/0bc6f19a-6279-43bb-a91a-392c1d424f0f/tile-tworczosc.jpg
```

**Wynik: 8/8 odpowiedzi HTTP 403.** Dodatkowy odczyt odpowiedzi dla `hero-opt.jpg` pokazał `text/plain` i `error code: 1010`. Nie otrzymano JPEG. Nie należy przedstawiać tych adresów jako potwierdzonych publicznych linków do pobrania w tej sesji.

To ograniczenie żądań HTTP z obecnego środowiska nie dowodzi usunięcia zasobów ani niedostępności w przeglądarce właściciela. Dostępu w zalogowanym interfejsie preview nie sprawdzono. Odczyt R2 przez CLI działa niezależnie od tej odpowiedzi.

Dodatkowo `http://localhost:8080/__l5e/assets-v1/7e06b728-3d5a-42d1-b89a-068eb2bb2d40/hero-opt.jpg` zwrócił **HTTP 200, ale `text/html` i dokument aplikacji**, nie grafikę. Sam status 200 z lokalnego Vite nie potwierdza dostępności zasobu.

## Oficjalny sposób eksportu — szczegóły techniczne

Zainstalowane narzędzie `/bin/lovable-assets` oferuje polecenie **`get`**, z aliasem **`download`**. Sprawdzone przez `lovable-assets --help` i `lovable-assets get --help`.

Polecenie pobiera bajty obiektu z przypisanego bucketu R2, korzystając z konfiguracji i ograniczonych uprawnień wstrzykniętych do środowiska projektu. Nie trzeba pozyskiwać ani ujawniać kluczy R2.

Przykład przyszłego eksportu jednego pliku, **niewykonany w tej analizie**:

```bash
lovable-assets get \
  --file src/assets/hero-opt.jpg.asset.json \
  --output /tmp/tnb-original-assets/hero-opt.jpg
```

Przykład przyszłego eksportu wszystkich ośmiu, **niewykonany w tej analizie**:

```bash
mkdir -p /tmp/tnb-original-assets
for name in hero-opt.jpg banner-opt.jpg card-historia.jpg card-biblioteka.jpg card-podcast.jpg tile-spolecznosc.jpg tile-spotkania.jpg tile-tworczosc.jpg; do
  lovable-assets get \
    --file "src/assets/$name.asset.json" \
    --output "/tmp/tnb-original-assets/$name" || exit 1
done
```

Dokładne docelowe ścieżki takiego eksportu:

```text
/tmp/tnb-original-assets/hero-opt.jpg
/tmp/tnb-original-assets/banner-opt.jpg
/tmp/tnb-original-assets/card-historia.jpg
/tmp/tnb-original-assets/card-biblioteka.jpg
/tmp/tnb-original-assets/card-podcast.jpg
/tmp/tnb-original-assets/tile-spolecznosc.jpg
/tmp/tnb-original-assets/tile-spotkania.jpg
/tmp/tnb-original-assets/tile-tworczosc.jpg
```

Po osobnym zleceniu eksportu należy porównać rozmiary ze wskaźnikami, sprawdzić odczyt JPEG i obliczyć SHA-256, a następnie udostępnić pliki lub ZIP poza katalogiem tymczasowym. `/tmp` nie jest trwałym miejscem dostarczenia plików użytkownikowi.

## Ograniczenia i ważne rozróżnienia

- Odzyskany zostanie dokładnie obiekt wskazany przez dany JSON, nie obraz wygenerowany ponownie.
- `hero-opt.jpg` i `banner-opt.jpg` oznaczają zapisane warianty zoptymalizowane. Nie jest to obietnica odzyskania wcześniejszego, większego pliku źródłowego. W repozytorium istnieją także osobne `hero.jpg.asset.json` i `banner.jpg.asset.json`, ale ich obiekty nie były objęte tym sprawdzeniem.
- Klucz `r2_key` nie jest publicznym URL-em. Nie ustalono publicznego adresu bucketu ani sposobu logowania właściciela bezpośrednio do panelu R2; nie są one potrzebne do działającego odczytu CLI.
- Lokalny komputer po sklonowaniu repozytorium nie otrzymuje automatycznie uprawnień R2 z tego środowiska. Zalecany eksport należy wykonać narzędziem w środowisku projektu Lovable.
- Przeniesienie względnych adresów `/__l5e/assets-v1/...` na dowolny hosting Apache nie uruchamia tam infrastruktury Lovable. Eksport samych JSON-ów nie jest eksportem grafik.
- Próba pobrania na `/dev/stdout` zakończyła się błędem narzędzia; nie należy używać jej jako procedury eksportu. Potwierdzone odczyty używały `/dev/null`; właściwy eksport powinien używać zwykłych ścieżek plikowych.

## Granice wykonanej analizy

Nie edytowano kodu ani wskaźników zasobów, nie tworzono commitów, nie publikowano projektu, nie zmieniano ustawień, bazy ani obiektów R2 i nie generowano grafik. Nie zapisano eksportu binarnego.

Jedynym zapisanym dokumentem jest ten raport w karcie planu, wymagany przez tryb PLAN MODE. **Nie stanowi zgody na BUILD ani zmianę aplikacji.** Ewentualny kolejny krok obejmuje wyłącznie eksport istniejących plików i ich kontrolę, po osobnym poleceniu właściciela.