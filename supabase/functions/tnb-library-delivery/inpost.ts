// Nadawanie paczek InPost (ShipX). Jedna ścieżka dla automatu po wpłacie i dla przycisku w panelu.
// Każde wywołanie idzie od zapisanego stanu dalej, więc ponowienie dokańcza pracę, a nie powtarza płatne zlecenie:
//   null → reserved (przed wysłaniem) → created (InPost ma przesyłkę) → numbered (jest numer).
// Dokumentacja: https://dokumentacja-inpost.atlassian.net/wiki/x/dQCz (tworzenie), /wiki/x/KAAVAQ (wyszukiwanie).

export type Shipment =
  | { state: "reserved"; at: string }
  | { state: "created"; at: string; id: string }
  | { state: "numbered"; at: string; id: string; number: string };
export type InpostOrder = {
  stage: string; receipt_no: number; buyer: string; email: string; shipment: Shipment | null;
  delivery: { pickup?: boolean; method: string; street?: string; city?: string; code?: string; point?: string; phone?: string } | null;
};
export type InpostConfig = { token: string; organization: string; size: InpostSize; weight: number };
export type InpostSize = keyof typeof SIZES;
export type InpostAnswer = { state: "numbered"; number: string } | { state: "waiting" | "blocked"; message: string };
export interface ShipmentStore {
  read(): Promise<InpostOrder | null>;
  /** Zapisuje nowy stan tylko wtedy, gdy w bazie jest nadal `from`. Fałsz = ktoś był szybszy albo zapis się nie udał. */
  swap(from: Shipment | null, to: Shipment | null): Promise<boolean>;
}

const SIZES = {
  A: { template: "small", height: "80" },
  B: { template: "medium", height: "190" },
  C: { template: "large", height: "410" },
} as const;
const API = "https://api-shipx-pl.easypack24.net";
const CALL_MS = 8_000, NUMBER_PAUSE_MS = 2_000, RESERVATION_MS = 10 * 60_000;

type ShipxData = { id?: string | number; reference?: string; status?: string | number; tracking_number?: string | null; items?: ShipxData[]; details?: unknown; message?: string; error?: string };
type Reply = { kind: "ok"; data: ShipxData } | { kind: "refused"; message: string } | { kind: "unknown" };
/** „unknown” = nie wiadomo, czy InPost wykonał zlecenie; tylko „refused” pozwala zlecić je jeszcze raz. */
async function call(config: { token: string }, path: string, body?: unknown): Promise<Reply> {
  try {
    const response = await fetch(API + path, {
      method: body ? "POST" : "GET", signal: AbortSignal.timeout(CALL_MS),
      headers: { Authorization: "Bearer " + config.token, "Content-Type": "application/json" },
      ...(body ? { body: JSON.stringify(body) } : {}),
    });
    const data = await response.json().catch(() => null) as ShipxData | null;
    if (response.ok) return data ? { kind: "ok", data } : { kind: "unknown" };
    if (response.status < 400 || response.status >= 500 || response.status === 408) return { kind: "unknown" };
    return { kind: "refused", message: refusal(response.status, data) };
  } catch {
    return { kind: "unknown" };
  }
}
function refusal(status: number, data: ShipxData | null) {
  if (status === 401 || status === 403) return "token lub ID organizacji są nieprawidłowe";
  const fields: string[] = [];
  const collect = (value: unknown, path: string) => {
    if (typeof value === "string") fields.push(path ? path + ": " + value : value);
    else if (Array.isArray(value)) value.forEach((v) => collect(v, path));
    else if (value && typeof value === "object") for (const [k, v] of Object.entries(value)) collect(v, path ? path + "." + k : k);
  };
  collect(data?.details, "");
  return (fields.join(", ") || String(data?.message ?? data?.error ?? "kod " + status)).slice(0, 300);
}

/** Dane przesyłki albo powód, dla którego nie da się jej zlecić. Niczego nie wysyła. */
export function shipmentRequest(order: InpostOrder, config: Pick<InpostConfig, "size" | "weight">): { body: Record<string, unknown> } | { problem: string } {
  const d = order.delivery;
  if (!d) return { problem: "Zamówienie nie ma dostawy." };
  if (d.pickup ?? /^odbiór osobisty/i.test(d.method)) return { problem: "Odbiór osobisty nie wymaga nadania." };
  const phone = (d.phone ?? "").replace(/\D/g, "").replace(/^(?:00)?48(?=\d{9}$)/, "");
  if (phone.length !== 9) return { problem: "W zamówieniu nie ma poprawnego telefonu odbiorcy. Nadaj paczkę ręcznie." };
  const names = order.buyer.trim().split(/\s+/), size = SIZES[config.size];
  const receiver = { first_name: names[0], last_name: names.slice(1).join(" ") || names[0], email: order.email, phone };
  const reference = referenceOf(order), point = (d.point ?? "").trim().toUpperCase();
  if (point) return { body: { receiver, reference, service: "inpost_locker_standard", parcels: [{ template: size.template }], custom_attributes: { target_point: point } } };
  const street = /^(.*?\S)[\s,]+(\d+\s?[a-z]?(?:\s*(?:\/|-|m\.?|lok\.?)\s*\d+\s?[a-z]?)?)$/i.exec((d.street ?? "").trim());
  if (!street || !d.city || !/^\d{2}-\d{3}$/.test(d.code ?? "")) return { problem: "Nie odczytano ulicy z numerem budynku, kodu lub miejscowości. Nadaj paczkę ręcznie." };
  return { body: {
    receiver: { ...receiver, address: { street: street[1], building_number: street[2], city: d.city, post_code: d.code, country_code: "PL" } },
    reference, service: "inpost_courier_standard",
    parcels: [{ dimensions: { length: "640", width: "380", height: size.height, unit: "mm" }, weight: { amount: String(config.weight), unit: "kg" } }],
  } };
}
const referenceOf = (order: InpostOrder) => "TNB-" + order.receipt_no;

/** Przesyłka, którą InPost już ma dla tego zamówienia; "unknown", gdy nie da się tego sprawdzić. */
async function findShipment(config: InpostConfig, order: InpostOrder): Promise<string | null | "unknown"> {
  const reply = await call(config, `/v1/organizations/${encodeURIComponent(config.organization)}/shipments?receiver_email=${encodeURIComponent(order.email)}&sort_by=created_at&sort_order=desc`);
  if (reply.kind !== "ok" || !Array.isArray(reply.data.items)) return "unknown";
  const own = reply.data.items.find((i) => i.reference === referenceOf(order) && !/^cancel/i.test(String(i.status)));
  return own?.id ? String(own.id) : null;
}

export async function inpostStep(
  store: ShipmentStore, config: InpostConfig | null,
  { tries, now = Date.now, wait = (ms: number) => new Promise<void>((done) => setTimeout(done, ms)) }: { tries: number; now?: () => number; wait?: (ms: number) => Promise<void> },
): Promise<InpostAnswer> {
  const blocked = (message: string): InpostAnswer => ({ state: "blocked", message });
  const waiting = (message: string): InpostAnswer => ({ state: "waiting", message });
  const at = () => new Date(now()).toISOString();
  const order = await store.read();
  if (!order) return blocked("Nie odczytano zamówienia. Spróbuj ponownie.");
  if (order.shipment?.state === "numbered") return { state: "numbered", number: order.shipment.number };
  if (!config) return blocked("InPost nie jest skonfigurowany. Ustaw token w panelu.");

  let shipment = order.shipment;
  if (shipment?.state === "reserved") {
    // Poprzednie zlecenie nie dostało odpowiedzi. Najpierw sprawdzamy, czy paczka jednak powstała.
    const id = await findShipment(config, order);
    if (id === "unknown") return waiting("InPost nie odpowiada. Sprawdź numer za kilka minut i nie nadawaj drugiej paczki.");
    if (id) {
      const found: Shipment = { state: "created", at: at(), id };
      if (!(await store.swap(shipment, found))) return waiting("Stan przesyłki właśnie się zmienił. Sprawdź numer ponownie.");
      shipment = found;
    } else if (now() - Date.parse(shipment.at) < RESERVATION_MS) return waiting("Zlecenie jest w toku. Sprawdź numer za kilka minut.");
  }
  if (!shipment || shipment.state === "reserved") {
    if (order.stage !== "paid") return blocked("Zamówienie nie jest opłacone.");
    const request = shipmentRequest(order, config);
    if ("problem" in request) return blocked(request.problem);
    const reserved: Shipment = { state: "reserved", at: at() };
    if (!(await store.swap(shipment, reserved))) return waiting("Zlecenie jest już w toku. Sprawdź numer za chwilę.");
    const sent = await call(config, `/v1/organizations/${encodeURIComponent(config.organization)}/shipments`, request.body);
    if (sent.kind === "refused") {
      const freed = await store.swap(reserved, null);
      return blocked(`InPost odrzucił zlecenie: ${sent.message}. ${freed ? "Popraw dane i zleć ponownie." : "Ponów za 10 minut."}`);
    }
    if (sent.kind === "unknown" || !sent.data.id) return waiting("InPost nie potwierdził zlecenia. Sprawdź numer za kilka minut i nie nadawaj drugiej paczki.");
    const created: Shipment = { state: "created", at: at(), id: String(sent.data.id) };
    // Bez zapisu identyfikatora paczka i tak jest w InPost: następne wywołanie znajdzie ją po numerze zamówienia.
    if (!(await store.swap(reserved, created))) return waiting("Paczka jest zlecona, ale nie zapisano jej w sklepie. Sprawdź numer za chwilę.");
    shipment = created;
  }
  for (let i = 0; i < tries; i++) {
    if (i) await wait(NUMBER_PAUSE_MS);
    const reply = await call(config, `/v1/shipments/${encodeURIComponent(shipment.id)}`);
    const number = reply.kind === "ok" && reply.data.tracking_number ? String(reply.data.tracking_number) : "";
    if (!number) continue;
    if (await store.swap(shipment, { state: "numbered", at: at(), id: shipment.id, number })) return { state: "numbered", number };
    const saved = (await store.read())?.shipment;
    return saved?.state === "numbered" ? { state: "numbered", number: saved.number } : waiting("InPost nadał numer, ale nie zapisano go w sklepie. Sprawdź ponownie.");
  }
  return waiting("Paczka jest zlecona, a InPost nie nadał jeszcze numeru. Sprawdź ponownie za chwilę.");
}

export async function testInpost(config: { token: string; organization: string }): Promise<string | null> {
  const reply = await call(config, `/v1/organizations/${encodeURIComponent(config.organization)}`);
  return reply.kind === "ok" ? null : reply.kind === "refused" ? reply.message : "brak odpowiedzi, spróbuj za chwilę";
}
