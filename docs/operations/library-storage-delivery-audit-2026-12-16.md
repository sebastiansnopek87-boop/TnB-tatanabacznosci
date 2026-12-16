# Biblioteka, Storage i dostarczanie materiałów — audyt i poprawki klienta (2026-12-16)

Zakres: kod React SPA, adaptery i testy. **Bez zmian** bazy, danych, sekretów, bucketów, polityk,
funkcji backendu, SMTP, płatności i wdrożeń. Punkt wyjścia: commit `9d1fd2a` (Lovable); synchronizacji
z GitHub `main` nie potwierdzano.

## 1. Przepływ ustalony z kodu i migracji

| Element | Stan faktyczny |
| --- | --- |
| Bucket | `library-files`, prywatny (migracja `0059_storage_private_buckets`), limit 25 MB; okładki, oryginały i pliki finalne w jednym buckecie |
| Tabele | `library_items` (metadane), `library_item_content` (`body`, `file_path` = plik finalny, `original_path` = oryginał, `watermark_*`), `library_orders`, `library_requests`, `library_order_events` |
| Funkcje | `tnb-library-admin` (11 akcji, w tym czytelnicze `getLibraryFileUrl`), `tnb-library-delivery` (4 akcje), `tnb-orders` (`getPurchasedMaterial`, `listMyPurchases`), `tnb-assets` (okładki opublikowanych materiałów) |
| Upload admina | `adminCreateLibraryUpload` → podpisany adres uploadu → `adminFinalizeLibraryUpload` (walidacja ścieżki, typu, rozmiaru) → dla PDF pipeline: oryginał zostaje w `original_path`, kopia ze znakiem trafia do `files/<id>/<uuid>-tnb.pdf` i dopiero ona staje się `file_path`; błąd = `file_path: null` |
| Pobranie bezpośrednie | `getLibraryFileUrl`: `library_can_read` sprawdzane **jako wywołujący**, potem podpis `file_path` kluczem serwisowym, TTL 300 s |
| Pobranie po formularzu | `requestFreeMaterial` → token (w bazie tylko SHA-256, ważność 24 h / 72 h) → `redeemFreeMaterial` → podpis `file_path`, TTL 300 s |
| Zakup | `getPurchasedMaterial` po `access_token` zamówienia; `hasAccess` przed podpisem; TTL 300 s |
| Admin | `adminLibraryFileUrl` z `which: "final" \| "original"` — po `requireAdmin` (`has_role(..., 'admin')`), TTL 300 s; okładka szkicu 600 s |
| RLS | `library_item_content`: SELECT tylko gdy `library_can_read(item_id)`; zapis tylko admin. `library_orders`: własne lub admin. `library_requests`: tylko admin. `storage.objects`: **brak polityk** — plik czyta wyłącznie klucz serwisowy |

## 2. Co zweryfikowano i jak

**Na prawdziwym backendzie podglądu (Lovable Cloud, tylko odczyt, jako gość):**
- gość widzi wiersz treści wyłącznie materiału publicznego; wiersz materiału premium jest niewidoczny;
- bucket `library-files`: pobranie obiektu → 400, lista obiektów → pusta, adres publiczny → 400;
- `library_requests` i `library_orders` → puste dla gościa;
- polityki i uprawnienia odczytane z `pg_policies` / `has_*_privilege`.

**Testami z mockami (odpowiedzi backendu podstawione):** odmowy 401/403/404, wygasły token, brak pliku,
błąd sieci, błąd serwera, odpowiedź o złym kształcie, ponowienie.

**Odczytem kodu (source contract):** TTL 300 s we wszystkich trzech ścieżkach czytelnika, wyłącznie
`file_path` dla czytelnika, `original_path` dopiero po kontroli roli, brak polityk na `storage.objects`.

**Nie zweryfikowano:** rzeczywistego wydania pliku, podpisanego adresu i jego wygaśnięcia, odmowy dla
innego zalogowanego użytkownika ani ścieżki admina — backend podglądu nie ma funkcji `tnb-*` (404),
a kont testowych nadal brak. Backend produkcyjny (osobny projekt) nie był dotykany ani odczytywany.

## 3. Zmiany w kodzie klienta

- `src/lib/library-files.ts` (nowy): reguły wspólne — co jest podpisanym adresem pliku (tylko `https`,
  ścieżka `/storage/v1/object/sign/`, parametr `token`), jak długo strona go oferuje (4 min z 5),
  kształt tokenu, `LibraryApiError` ze statusem HTTP.
- Adaptery `api/library.ts`, `api/library-delivery.ts`, `api/orders.ts`: każda odpowiedź jest sprawdzana;
  ścieżka Storage, adres `http`, `{ ok: true }` zamiast listy/adresu itp. = błąd, nie plik i nie sukces.
- Komunikaty: brak połączenia opisany po polsku (wcześniej angielski tekst transportu); przy błędzie 5xx
  wewnętrzny tekst serwera (np. `sha256 is not defined`) nie trafia do czytelnika.
- `getLibraryItem`: nieudany odczyt treści jest błędem z ponowieniem — wcześniej wyglądał jak „brak dostępu”
  i pokazywał kupującemu panel zakupu. Ścieżka pliku nie trafia do stanu strony (`has_file`).
- `/biblioteka/pobierz`: błąd API to osobny widok z „Spróbuj ponownie” (wcześniej „Ten link jest
  nieprawidłowy”); token o złym kształcie nie jest wysyłany.
- `SignedDownloadLink` (nowy): po 4 minutach odnośnik znika i pojawia się „Przygotuj plik ponownie” —
  kliknięcie nie prowadzi do martwego adresu. Użyty na stronie odbioru i w panelu formularza.
- `FreeMaterialPanel`: gdy zgłoszenie przyjęto, ale adresu pliku nie udało się pobrać — komunikat
  i ponowienie samego pobrania (bez drugiego zgłoszenia), bez „Gotowe”.
- `/zakup/$token`: nieudany odczyt zamówienia pokazuje błąd z ponowieniem (wcześniej wieczne „Ładowanie…”).
- Panel admina: przyciski nazwane wprost — „Podgląd PDF (wersja dla czytelników)”,
  „Oryginał bez znaku (tylko administrator)”; zachowanie bez zmian.

## 4. Blokery — wymagają osobnej decyzji (nic z tego nie wdrożono)

### B1. `tnb-library-delivery` w repozytorium odwołuje się do nieistniejących nazw
`deno check` (kopia poza projektem) zgłasza m.in. `Cannot find name 'sha256'` (linie 176 i 194)
oraz `Cannot find name 'TTL_H'` (linia 94). Skutek dla tej wersji kodu: nowe zgłoszenie po formularzu
i **każde** `redeemFreeMaterial` kończą się błędem 500; wysyłka e-mail z linkiem również.
CI tego nie wykrywa — sprawdza typy `tnb-library-admin`, ale nie `tnb-library-delivery`.
Nie wiadomo, czy wersja wdrożona na produkcji ma ten sam kod.

Proponowana zmiana (3 miejsca + CI):
```ts
// index.ts:176 i :194
await hashFreeMaterialToken(token)            // zamiast: await sha256(token)
await hashFreeMaterialToken(input.data.token) // zamiast: await sha256(input.data.token)
// index.ts:94
waznosc_linku: FREE_MATERIAL_TTL_HOURS.email + " godziny"   // zamiast: TTL_H.email
```
oraz krok `deno check --config supabase/functions/tnb-library-delivery/deno.json supabase/functions/tnb-library-delivery/index.ts`
w CI (wymaga też poprawy 9 ostrzeżeń o możliwym `null`). Istniejący test kontraktu w `library-api.test.ts`
oczekuje dziś napisu `sha256(` — do zmiany razem z funkcją.

### B2. Gość może odczytać `original_path` i pola `watermark_*` materiałów publicznych
`anon` i `authenticated` mają SELECT na całą tabelę `library_item_content`; RLS filtruje wiersze, nie kolumny.
Potwierdzone na backendzie podglądu. Pliku nie da się tym pobrać (brak polityk Storage, funkcje podpisują
tylko `file_path`), ale ścieżka oryginału i szczegóły przetwarzania są widoczne. Podobnie
`library_items.payment_product_id`.

Proponowana migracja:
```sql
REVOKE SELECT ON public.library_item_content FROM anon, authenticated;
GRANT SELECT (item_id, body, file_name, external_url, updated_at) ON public.library_item_content TO anon, authenticated;
-- + kolumna generowana lub widok z has_file, aby klient nie potrzebował file_path
```
Wymaga równoczesnej zmiany klienta (`has_file` zamiast `file_path`) — przygotowane po stronie typu.

### B3. Treść (`body`) materiału „po formularzu” jest czytelna bez formularza
Materiał publiczny z `free_delivery` = `form_download`/`email` ma `library_can_read = true` dla każdego,
więc `body` da się odczytać z bazy z pominięciem formularza; strona go tylko nie wyświetla.
Plik PDF pozostaje chroniony. Decyzja: czy `body` takich materiałów ma być chronione.

### B4. Token bezpłatnego materiału działa wielokrotnie do końca ważności
24 h (formularz) / 72 h (e-mail), bez limitu pobrań; zostaje w adresie strony `/biblioteka/pobierz?t=…`.
Decyzja: jednorazowość albo limit pobrań.

### B5. Pozostałe obserwacje
- Błąd nieobsłużony w funkcjach zwraca klientowi surowy tekst wyjątku (`message`); klient go teraz ukrywa
  przy 5xx, ale źródło jest w funkcjach.
- `adminRemoveLibraryFile` czyści wskazania w bazie, nie usuwa obiektów ze Storage (osierocone pliki).
- `getPurchasedMaterial`/`adminLibraryCoverUrl` nie sprawdzają błędu `createSignedUrl` jednolicie.
- Dopisek `?podglad=1` pokazuje każdemu baner „Podgląd administratora” (bez dostępu do szkiców — RLS).
- Dostęp przy statusie `refunded` — reguła biznesowa nadal do decyzji (roadmapa, PR #128).

## 5. Wyniki
Zob. wpis „Etap 2026-12-16 — biblioteka, Storage i dostarczanie” w `roadmap.md`.

## Aktualizacja 2026-12-16 — B1

B1 naprawiony w repozytorium (funkcja **niewdrożona**): opis zmian, testów i kroków CI w `docs/operations/access-roles-ci-audit-2026-12-16.md`, sekcja 8. Do czasu wdrożenia działająca wersja funkcji pozostaje taka jak przed naprawą. B2–B5 bez zmian.
