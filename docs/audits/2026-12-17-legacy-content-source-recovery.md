# Odzyskanie źródła oryginalnej zawartości — 2026-12-17

## Ustalenia potwierdzone

- Archiwalna gałąź `backup/pre-spa-migration-2026-11-15` wskazuje w starym `.env` adres Supabase `https://dgyeadkyuguuuruzkbmu.supabase.co`. To inny projekt niż obecny `pmdfiipontreuclfumdh`.
- Stare manifesty zasobów w `src/assets/*.asset.json` wskazują identyfikator projektu zasobów `182d8df3-9e8b-4c28-9f51-3ca8313666e7`, identyfikatory assetów, oryginalne nazwy, rozmiary, typy MIME i klucze R2 w ścieżce `a/v1/...`.
- Przykładowe oryginalne zasoby: `hero-opt.jpg`, `banner-opt.jpg`, `card-historia.jpg`, `logo-tnb-final.png`. Manifesty są metadanymi; nie zawierają bajtów plików.
- Kod źródłowy poprzedniej aplikacji zawierał modele i odczyty Supabase dla artykułów, biblioteki, podcastu, spotkań i społeczności. Treść tych modułów była pobierana z bazy, a nie przechowywana w plikach kodu jako kompletne rekordy.
- W dostępnej integracji Supabase widoczny jest obecnie tylko projekt `pmdfiipontreuclfumdh`. Odczyt projektu `dgyeadkyuguuuruzkbmu` został odrzucony z powodu braku uprawnień. Nie wykonano żadnego zapisu do żadnej bazy ani Storage.
- Aktualny projekt ma puste tabele domenowe dla wielu modułów; nie wolno traktować tego jako dowodu, że oryginalne treści nie istnieją w poprzednim projekcie.
- Archiwalna gałąź zawiera 547 pozycji. Porównanie z aktualnym `main` wykazało, że wiele starych plików serwerowych i tras TanStack Start celowo nie występuje już w SPA. Nie należy kopiować ich mechanicznie do React.

## Wniosek migracyjny

Źródło danych treści modułów zostało zidentyfikowane jako odrębny projekt Supabase. Przeniesienie rekordów wymaga najpierw uzyskania uprawnień do projektu `dgyeadkyuguuuruzkbmu` lub dostarczenia kompletnego eksportu jego bazy. Oryginalne pliki multimedialne wymagają dostępu do starego magazynu R2/asset gateway albo eksportu obiektów z zachowaniem nazw i metadanych.

## Kolejność odzyskiwania

1. Uzyskać dostęp tylko do odczytu do starego projektu Supabase i wykonać inwentaryzację tabel, rekordów, relacji, Storage oraz polityk.
2. Wykonać spójny eksport danych i obiektów źródłowych; zachować identyfikatory, relacje, kolejność, statusy publikacji i metadane.
3. Przygotować mapowanie starego schematu na aktualny schemat React SPA/Supabase. Najpierw test na odizolowanym środowisku; bez bezpośredniego zapisu do produkcji.
4. Przenieść oryginalne assety i zaktualizować odwołania w React do docelowego magazynu.
5. Zweryfikować kompletność rekordów i plików per moduł, a następnie wykonać testy funkcjonalne i E2E.

## Ograniczenia bezpieczeństwa

- Nie odczytywać ani nie publikować kluczy z archiwalnych plików środowiskowych.
- Nie wykonywać migracji, DDL/DML, uploadu Storage, zmian RLS ani wdrożeń Edge Functions bez osobnej zgody.
- Nie zastępować brakujących treści danymi demonstracyjnymi ani nowo tworzonymi tekstami.
- Nie uznawać migracji zawartości za zakończoną, dopóki eksport i kontrola parytetu nie potwierdzą zgodności.
