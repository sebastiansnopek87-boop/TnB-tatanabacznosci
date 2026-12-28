// Intentionally test-only. Never inherit live credentials or accept an endpoint from a client.
const env = (k: string) => Deno.env.get("TNB_TRIAL_" + k)?.trim() || "";
const stripe = env("STRIPE_KEY"), paypal = env("PAYPAL_ID"), payu = env("PAYU_POS");
export const ready: Record<string, boolean> = {
  Stripe: stripe.startsWith("sk_test_"),
  PayPal: !!(paypal && env("PAYPAL_SECRET")),
  PayU: !!(payu && env("PAYU_SECRET")),
};
const back = "https://tatanabacznosci.pl/admin/platnosci#proby";
const pp = "https://api-m.sandbox.paypal.com", pu = "https://secure.snd.payu.com";
type Trial = { method: string; total: number; id: string; ref: string };
async function request(url: string, auth: string, body?: string | URLSearchParams, id?: string) {
  const headers = new Headers({ Authorization: auth, Accept: "application/json" });
  if (typeof body === "string") headers.set("Content-Type", "application/json");
  if (id) headers.set(url.startsWith(pp) ? "PayPal-Request-Id" : "Idempotency-Key", id);
  const response = await fetch(url, {
    headers,
    method: body ? "POST" : "GET",
    body: body ?? null,
    redirect: "manual",
    signal: AbortSignal.timeout(10000),
  });
  if (!response.ok && !(response.status === 302 && url.startsWith(pu))) throw new Error("gateway");
  return await response.json();
}
export async function gateway(t: Trial) {
  if (!ready[t.method] || !t.total) throw new Error("disabled");
  const ref = encodeURIComponent(t.ref);
  if (t.method === "Stripe") {
    const url = "https://api.stripe.com/v1/checkout/sessions", auth = "Bearer " + stripe;
    if (ref) {
      const s = await request(url + "/" + ref, auth);
      return {
        paid: s.id === t.ref && s.livemode === false && s.client_reference_id === t.id &&
          s.payment_status === "paid" && s.amount_total === t.total && s.currency === "pln",
      };
    }
    const s = await request(
      url,
      auth,
      new URLSearchParams({
        mode: "payment",
        success_url: back,
        cancel_url: back,
        client_reference_id: t.id,
        "line_items[0][price_data][currency]": "pln",
        "line_items[0][price_data][unit_amount]": String(t.total),
        "line_items[0][price_data][product_data][name]": "TnB TEST",
        "line_items[0][quantity]": "1",
      }),
      t.id,
    );
    if (s.livemode !== false) throw new Error("mode");
    return { ref: s.id, url: s.url };
  }
  if (t.method === "PayPal") {
    const auth = "Bearer " +
      (await request(
        pp + "/v1/oauth2/token",
        "Basic " + btoa(paypal + ":" + env("PAYPAL_SECRET")),
        new URLSearchParams({ grant_type: "client_credentials" }),
      )).access_token;
    const url = pp + "/v2/checkout/orders", value = (t.total / 100).toFixed(2);
    if (!ref) {
      const o = await request(
        url,
        auth,
        JSON.stringify({
          intent: "CAPTURE",
          purchase_units: [{ reference_id: t.id, amount: { currency_code: "PLN", value } }],
          payment_source: {
            paypal: {
              experience_context: { return_url: back, cancel_url: back, shipping_preference: "NO_SHIPPING" },
            },
          },
        }),
        t.id,
      );
      return {
        ref: o.id,
        url: o.links.find((l: { rel: string }) => ["payer-action", "approve"].includes(l.rel))?.href,
      };
    }
    const read = () => request(url + "/" + ref, auth);
    let o = await read();
    const matches = () =>
      o.id === t.ref && o.purchase_units.length === 1 && o.purchase_units[0].reference_id === t.id &&
      o.purchase_units[0].amount.value === value && o.purchase_units[0].amount.currency_code === "PLN";
    if (matches() && o.status === "APPROVED") {
      await request(url + "/" + ref + "/capture", auth, "{}", t.id + "-capture");
      o = await read();
    }
    const c = o.purchase_units?.[0]?.payments?.captures?.[0];
    return {
      paid: matches() && o.status === "COMPLETED" && c?.status === "COMPLETED" && c.amount.value === value &&
        c.amount.currency_code === "PLN",
    };
  }
  const auth = "Bearer " +
    (await request(
      pu + "/pl/standard/user/oauth/authorize",
      "",
      new URLSearchParams({
        grant_type: "client_credentials",
        client_id: payu,
        client_secret: env("PAYU_SECRET"),
      }),
    )).access_token;
  const url = pu + "/api/v2_1/orders";
  if (ref) {
    const o = (await request(url + "/" + ref, auth)).orders[0];
    return {
      paid: o.orderId === t.ref && o.extOrderId === t.id && o.status === "COMPLETED" && o.currencyCode === "PLN" &&
        o.totalAmount === String(t.total),
    };
  }
  const o = await request(
    url,
    auth,
    JSON.stringify({
      continueUrl: back,
      merchantPosId: payu,
      customerIp: "127.0.0.1",
      description: "TnB TEST",
      extOrderId: t.id,
      currencyCode: "PLN",
      totalAmount: String(t.total),
      products: [{ name: "TnB TEST", unitPrice: String(t.total), quantity: "1" }],
    }),
  );
  return { ref: o.orderId, url: o.redirectUri };
}
