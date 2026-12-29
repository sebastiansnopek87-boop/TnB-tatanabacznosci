// Adapter InPost ShipX API dla automatycznej wysyłki fizycznej.
// Dokumentacja: https://dokumentacja-inpost.atlassian.net/wiki/spaces/PL/pages/622754/API+ShipX
// Autoryzacja: OAuth 2.0 Bearer token. Endpoint: POST /v1/organizations/{id}/shipments.
// Sekrety (token, organization_id) pochodzą z Vault przez tnb_inpost_get.

export type InPostConfig = {
  token: string;
  organization: string;
};

export type ShipmentInput = {
  orderId: string;
  orderNumber: string;
  email: string;
  phone: string;
  firstName: string;
  lastName: string;
  street: string;
  city: string;
  code: string; // kod pocztowy bez myślnika, np. 12345
  point?: string | null; // kod paczkomatu, np. KRA010M
  pickup?: boolean; // odbiór osobisty — wtedy nie tworzymy przesyłki
};

export type ShipmentResult = {
  ok: true;
  trackingNumber: string;
  shipmentId: string;
  labelUrl: string | null;
  trackingUrl: string;
} | { ok: false; reason: string };

const SANDBOX_BASE = "https://sandbox-api-shipx-pl.easypack24.net";
const LIVE_BASE = "https://api-shipx.pl.easypack24.net";
const TRACKING_URL = "https://inpost.pl/sledzenie-przesylek?number=";

function baseUrl(): string {
  return Deno.env.get("INPOST_SANDBOX") === "true" ? SANDBOX_BASE : LIVE_BASE;
}

async function timed(url: string, init: RequestInit): Promise<Response> {
  return fetch(url, { ...init, signal: AbortSignal.timeout(20000) });
}

// Tworzy przesyłkę InPost (Paczkomat lub kurier) i zwraca numer śledzenia.
// Usługa in_locker = dostawa do paczkomatu, in_post_courier = kurier do drzwi.
export async function createShipment(config: InPostConfig, input: ShipmentInput): Promise<ShipmentResult> {
  if (input.pickup) return { ok: false, reason: "pickup_order" };
  if (!config.token || !config.organization) return { ok: false, reason: "not_configured" };

  const service = input.point ? "in_locker" : "in_post_courier";
  const phoneDigits = input.phone.replace(/\D/g, "");
  if (phoneDigits.length < 9) return { ok: false, reason: "invalid_phone" };

  const receiver = input.point
    ? {
        phone: phoneDigits,
        email: input.email,
        first_name: input.firstName,
        last_name: input.lastName,
        target_point: input.point,
      }
    : {
        phone: phoneDigits,
        email: input.email,
        first_name: input.firstName,
        last_name: input.lastName,
        address: {
          street: input.street,
          city: input.city,
          post_code: input.code.replace(/(\d{2})(\d{3})/, "$1-$2"),
          country_code: "PL",
        },
      };

  const body = {
    receiver,
    parcels: [{ dimensions: { length: "200", width: "200", height: "100", unit: "mm" } }],
    custom_attributes: {
      sending_method: "parcel_locker",
    },
    service,
    reference: input.orderNumber,
    comments: "TnB · " + input.orderNumber,
  };

  let resp: Response;
  try {
    resp = await timed(`${baseUrl()}/v1/organizations/${config.organization}/shipments`, {
      method: "POST",
      headers: {
        Authorization: `Bearer ${config.token}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify(body),
    });
  } catch {
    return { ok: false, reason: "network_error" };
  }

  const j = await resp.json().catch(() => null) as {
    id?: string;
    tracking_number?: string;
    status?: { status?: string };
    details?: { error?: { key?: string; message?: string } };
    error?: string;
  } | null;

  if (!resp.ok || !j?.id || !j?.tracking_number) {
    const reason = j?.details?.error?.key ?? j?.error ?? `inpost_create_${resp.status}`;
    return { ok: false, reason: typeof reason === "string" ? reason.slice(0, 120) : "inpost_create_failed" };
  }

  // Pobieranie etykiety PDF (opcjonalne — nieblokujące).
  let labelUrl: string | null = null;
  try {
    const labelResp = await timed(`${baseUrl()}/v1/shipments/${j.id}/label?format=pdf&type=normal`, {
      headers: { Authorization: `Bearer ${config.token}` },
    });
    if (labelResp.ok) {
      const buf = new Uint8Array(await labelResp.arrayBuffer());
      const b64 = btoa(String.fromCharCode(...buf));
      labelUrl = `data:application/pdf;base64,${b64}`;
    }
  } catch {
    // Etykieta jest dostępna później w panelu InPost — nie blokujemy.
  }

  return {
    ok: true,
    trackingNumber: j.tracking_number,
    shipmentId: j.id,
    labelUrl,
    trackingUrl: TRACKING_URL + j.tracking_number,
  };
}

// Test połączenia z API InPost — pobiera listę usług organizacji.
export async function testConnection(config: InPostConfig): Promise<{ ok: boolean; detail: string }> {
  if (!config.token || !config.organization) {
    return { ok: false, detail: "Brak tokenu lub ID organizacji." };
  }
  try {
    const resp = await timed(`${baseUrl()}/v1/organizations/${config.organization}/services`, {
      headers: { Authorization: `Bearer ${config.token}` },
    });
    if (!resp.ok) return { ok: false, detail: `InPost odrzucił połączenie (HTTP ${resp.status}).` };
    return { ok: true, detail: "Połączenie i token poprawne." };
  } catch {
    return { ok: false, detail: "Brak odpowiedzi od InPost." };
  }
}
