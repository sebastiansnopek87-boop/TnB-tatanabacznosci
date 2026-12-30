# Analiza konsolidacji systemów zamówień — 2026-12-30

## Kontekst

W projekcie działają dwa równoległe systemy składania zamówień. Ta analiza mapuje ich punkty wejścia i kontrakty, **bez zmiany ścieżek zakupu ani danych**.

## System 1: Koszyk (Basket)

- **Frontend:** `src/components/tnb/Basket.tsx`
- **API:** `src/lib/api/basket.ts` → funkcja Edge `tnb-library-delivery`
- **Tabela:** `tnb_cart_orders` (z pozycjami, dostawą i fakturami zapisanymi w jednym wierszu)
- **Funkcje:** koszyk zbiorczy, dostawa fizyczna, InPost, faktury, kody rabatowe, reklamacje, historia zamówień, odzyskiwanie dostępu przez token
- **Decyzja projektu:** koszyk ma działać przez `tnb-library-delivery`, nie przez `tnb-orders`

### Punkty wejścia koszyka

| Plik | Funkcja |
|---|---|
| `src/components/tnb/Basket.tsx` | Komponent koszyka, checkout, historia |
| `src/lib/api/basket.ts` | `catalog()`, `checkout()`, `settings()`, `historyFor()`, `openBook()`, `promoCheck()` |
| `src/lib/api/library-delivery.ts` | `requestFreeMaterial()`, `redeemFreeMaterial()`, `pickUpFreeMaterial()`, `listMyFreeMaterials()`, `myFreeFile()` |

### Kontrakt koszyka (basket.ts)

- `checkout(input)` → `{ ref: string; name: string; account: string; mailed: boolean; total: number; payment: string; redirect?: string }`
- Walidacja: `ref` musi pasować do `/^TNB-[0-9]+$/`, `total` musi równać się `input.total`, `mailed` musi być boolean
- `openBook(order, item, token)` → signed URL lub tekst do pobrania
- `historyFor(token)` → `{ orders: Order[]; full?: boolean }`

## System 2: Panel zakupu pojedynczego materiału (BuyPanel)

- **Frontend:** `src/components/library/BuyPanel.tsx`
- **API:** `src/lib/api/orders.ts` → funkcja Edge `tnb-orders`
- **Tabela:** `library_orders` (z `library_checkout_sessions`, `library_delivery_outbox`)
- **Funkcje:** zakup pojedynczego materiału, odzyskiwanie dostępu, historia zakupów, panel admina

### Punkty wejścia starego systemu

| Plik | Funkcja |
|---|---|
| `src/components/library/BuyPanel.tsx` | Panel zakupu pojedynczego materiału |
| `src/lib/api/orders.ts` | `createLibraryOrder()`, `getPurchasedMaterial()`, `recoverAccess()`, `listMyPurchases()` |
| `src/routes/zakup.$token.tsx` | Strona zakupu z tokenem |
| `src/components/account/MyCollections.tsx` | Historia zakupów użytkownika |
| `src/routes/biblioteka.$slug.tsx` | Strona materiału z panelem zakupu |
| `src/components/admin/SalesAdmin.tsx` | Panel admina (obsługuje oba źródła) |

### Kontrakt starego systemu (orders.ts)

- `createLibraryOrder({ data })` → `{ token: string; redirectUrl?: string } | { error: string }`
- `getPurchasedMaterial({ data })` → `{ error } | { order } | { item, body, hasFile, ... } | { url }`
- `recoverAccess({ data })` → `{ ok: true }`
- `listMyPurchases()` → `MyPurchase[]`
- Autoryzacja: `AUTHENTICATED_ORDER_ACTIONS` wymaga sesji dla `listMyPurchases`, `adminListOrders`, `adminSalesSummary`, `adminGetOrder`, `adminResendDelivery`, `adminSetOrderStatus`

## Różnice kontraktów

| Aspekt | Koszyk (tnb-library-delivery) | Stary system (tnb-orders) |
|---|---|---|
| Tabela zamówień | `tnb_cart_orders` | `library_orders` |
| Numer zamówienia | `TNB-NNNNN` | numer z `order_number` |
| Pozycje | wiele w jednym zamówieniu | jedna pozycja na zamówienie |
| Dostawa | fizyczna + InPost + odbiór | tylko plik (download) |
| Faktury | zapisane w wierszu zamówienia | brak faktur |
| Kody rabatowe | tak | nie |
| Reklamacje | tak | nie |
| Płatności | PayU, Blik, przelew | operatorzy z `library_checkout_sessions` |
| Token dostępu | `historyFor(token)` | `getPurchasedMaterial({ token })` |
| Koszt dostawy | liczony serwerowo | brak (tylko plik) |

## Decyzja

**Na tym etapie nie zmieniamy ścieżek zakupu ani danych.** Obie ścieżki działają równolegle.

Konsolidacja wymagałaby:
1. Potwierdzenia kontraktów obu backendów (akcje, typy odpowiedzi, walidacje).
2. Decyzji o kierunku: czy stary system pojedynczych zamówień zostaje zastąpiony koszykiem, czy pozostaje jako osobna ścieżka dla materiałów biblioteki.
3. Zachowania historii zakupów, dotychczasowych linków z tokenem, uprawnień do pobrań i odzyskiwania dostępu.
4. Migracji danych z `library_orders` do `tnb_cart_orders` (jeśli wybrano konsolidację).
5. Przebudowy panelu admina (`SalesAdmin.tsx`) tak, aby obsługiwał jedno źródło.

## Zagrożenia

- Dwa systemy zamówień to źródło niespójności w numeracji, historii i obsłudze klienta.
- Panel admina musi obsługiwać oba źródła, co podwaja logikę.
- Odzyskiwanie dostępu działa inaczej w obu systemach (token vs email+numer).
- Klient kupujący przez koszyk i klient kupujący przez panel materiału trafiają do różnych tabel.
