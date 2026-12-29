// Handler tests for tnb-library-delivery. FAKE BACKEND: every database, storage
// and auth request made by the function is answered by the stub below; nothing
// is sent to a real project, no e-mail leaves the process and no row is stored.
import { assert, assertEquals, assertMatch, assertNotEquals } from "jsr:@std/assert@1";
import { hashFreeMaterialToken } from "./token.ts";
import { FREE_MATERIAL_TTL_HOURS } from "./delivery-policy.ts";

type Call = { method: string; table: string; query: URLSearchParams; body: Record<string, unknown> | null };
type Answer = { status?: number; body?: unknown; headers?: Record<string, string> };
const BASE = "https://backend.invalid";
const state: { calls: Call[]; answer: (call: Call) => Answer; inpost: ((method: string, path: string, body: string) => Response) | null } = { calls: [], answer: () => ({ body: [] }), inpost: null };

for (const name of ["SMTP_HOST", "SMTP_USER", "SMTP_PASSWORD", "SMTP_PASS", "SMTP_PORT", "PUBLIC_SITE_URL"]) Deno.env.delete(name);
Deno.env.set("SUPABASE_URL", BASE);
Deno.env.set("SUPABASE_SERVICE_ROLE_KEY", "test-only-not-a-real-key");

globalThis.fetch = (input: string | URL | Request, init?: RequestInit) => {
  const url = new URL(input instanceof Request ? input.url : String(input));
  if (url.origin === "https://api-shipx-pl.easypack24.net" && state.inpost) return Promise.resolve(state.inpost(init?.method ?? "GET", url.pathname, String(init?.body ?? "")));
  if (url.origin !== BASE) return Promise.reject(new Error("unexpected outside request: " + url.origin));
  const headers = new Headers(input instanceof Request ? input.headers : init?.headers);
  const method = (init?.method ?? (input instanceof Request ? input.method : "GET")).toUpperCase();
  const table = url.pathname.replace(/^\/(rest|storage|auth)\/v1\//, (_m, kind) => kind === "rest" ? "" : kind + ":");
  const raw = typeof init?.body === "string" ? init.body : null;
  const call: Call = { method, table, query: url.searchParams, body: raw ? JSON.parse(raw) : null };
  state.calls.push(call);
  const answer = state.answer(call);
  const single = (headers.get("accept") ?? "").includes("vnd.pgrst.object");
  let body = answer.body, status = answer.status ?? 200;
  if (single && status < 300 && Array.isArray(body)) {
    if (body.length === 1) body = body[0];
    else { status = 406; body = { code: "PGRST116", message: "no rows", details: "0 rows", hint: null }; }
  }
  return Promise.resolve(new Response(method === "HEAD" ? null : JSON.stringify(body ?? null), { status, headers: { "content-type": "application/json", ...(answer.headers ?? {}) } }));
};

let handler: ((req: Request) => Response | Promise<Response>) | null = null;
const serve = Deno.serve;
(Deno as unknown as { serve: unknown }).serve = (h: typeof handler) => { handler = h; return {} as never; };
await import("./index.ts");
(Deno as unknown as { serve: unknown }).serve = serve;

async function call(action: string, data: unknown, headers: Record<string, string> = {}) {
  assert(handler, "the function did not register its request handler");
  state.calls = [];
  const response = await handler(new Request("https://fn.invalid/tnb-library-delivery", { method: "POST", headers: { "content-type": "application/json", ...headers }, body: JSON.stringify({ action, data }) }));
  return { status: response.status, body: await response.json() as Record<string, unknown> };
}
const calls = (table: string, method?: string) => state.calls.filter((c) => c.table === table && (!method || c.method === method));
const ITEM = { id: "11111111-1111-4111-8111-111111111111", title: "Poradnik testowy", summary: "Opis", access: "public", status: "published", free_delivery: "form_download" };
const FILE = { file_path: "files/item/final-tnb.pdf", file_name: "poradnik.pdf" };
const FORM = { slug: "poradnik", firstName: "Jan", lastName: "Testowy", email: "jan@example.test", consent: true, website: "", elapsedMs: 5000 };
const REQUEST = { id: "22222222-2222-4222-8222-222222222222", item_id: ITEM.id, token_expires_at: new Date(Date.now() + 3600_000).toISOString(), download_count: 0, status: "download_ready" };
const TOKEN = "A".repeat(43);

// Answers of the fake backend for one scenario; unlisted requests get an empty list.
function backend(rows: Record<string, (call: Call) => Answer>) {
  state.answer = (c) => (rows[c.method + " " + c.table] ?? rows[c.table] ?? (() => ({ body: [] })))(c);
}
const withinHours = (iso: unknown, hours: number) => Math.abs(Date.parse(String(iso)) - (Date.now() + hours * 3600_000)) < 60_000;

Deno.test("request (form download): returns a fresh token and stores only its SHA-256 with a 24-hour lifetime", async () => {
  backend({
    "GET email_settings": () => ({ body: [{ delivery_mode: "test", notification_recipient: "admin@example.test" }] }),
    "POST email_notification_log": () => ({ status: 201, body: [{ id: crypto.randomUUID() }] }),
    "GET library_items": () => ({ body: [ITEM] }), "GET library_item_content": () => ({ body: [FILE] }),
    "HEAD library_requests": () => ({ headers: { "content-range": "*/0" } }),
    "POST library_requests": () => ({ status: 201, body: [{ id: REQUEST.id }] }),
  });
  const res = await call("requestFreeMaterial", FORM, { "x-forwarded-for": "203.0.113.7" });
  assertEquals(res.status, 200);
  assertEquals(res.body.mode, "form_download");
  const token = String(res.body.token);
  assertMatch(token, /^[A-Za-z0-9_-]{43}$/);
  const [insert] = calls("library_requests", "POST");
  assert(insert?.body);
  assertEquals(insert.body.browser_token_hash, await hashFreeMaterialToken(token));
  assertNotEquals(insert.body.browser_token_hash, insert.body.token_hash);
  assertMatch(String(insert.body.token_hash), /^[0-9a-f]{64}$/);
  assert(!JSON.stringify(insert.body).includes(token), "the raw token must not be stored");
  assert(withinHours(insert.body.token_expires_at, FREE_MATERIAL_TTL_HOURS.form_download));
  assertEquals(insert.body.status, "download_ready");
  assertEquals(insert.body.ip_hash, await hashFreeMaterialToken("tnb:203.0.113.7"));
  const logs = calls("email_notification_log","POST");
  assertEquals(logs.length, 2);
  assertEquals(logs.find(c => c.body?.kind === "library_free_material")?.body?.recipient, FORM.email);
  assertEquals(logs.find(c => c.body?.kind === "library_free_admin")?.body?.recipient, "admin@example.test");
  assert(!JSON.stringify(logs).includes(token));
});

Deno.test("request (e-mail): never returns the token, uses the 72-hour lifetime and only simulates delivery without SMTP", async () => {
  backend({
    "GET library_items": () => ({ body: [{ ...ITEM, free_delivery: "email" }] }), "GET library_item_content": () => ({ body: [FILE] }),
    "HEAD library_requests": () => ({ headers: { "content-range": "*/0" } }),
    "POST library_requests": () => ({ status: 201, body: [{ id: REQUEST.id }] }),
    "GET email_settings": () => ({ body: [{ delivery_mode: "live" }] }), "GET platform_settings": () => ({ body: [{ platform_name: "TNB" }] }),
    "POST email_notification_log": () => ({ status: 201, body: [{ id: "33333333-3333-4333-8333-333333333333" }] }),
  });
  const res = await call("requestFreeMaterial", FORM);
  assertEquals(res.status, 200);
  assertEquals(res.body, { mode: "email" });
  const [insert] = calls("library_requests", "POST");
  assert(insert?.body && withinHours(insert.body.token_expires_at, FREE_MATERIAL_TTL_HOURS.email));
  assertEquals(insert.body.status, "pending_send");
  const log = calls("email_notification_log", "POST").find(c => c.body?.kind === "library_free_material");
  assert(log?.body);
  assertEquals(log.body.mode, "test");
  assertEquals(log.body.related_id, REQUEST.id);
  assertEquals((log.body.payload as Record<string, unknown>).waznosc_linku, FREE_MATERIAL_TTL_HOURS.email + " godziny");
  assert(!JSON.stringify(log.body).includes("/biblioteka/pobierz?t="), "the download link with the token is not kept in the log payload");
  const simulated = calls("email_notification_log", "PATCH").at(-1);
  assertEquals(simulated?.body?.status, "simulated");
  assert(String(simulated?.body?.rendered_text ?? "").includes(FREE_MATERIAL_TTL_HOURS.email + " godziny"), "the message states the 72-hour validity");
  assertEquals(calls("library_requests", "PATCH").at(-1)?.body?.notification_status, "simulated");
  assertEquals(calls("library_requests", "PATCH").at(-1)?.body?.status, "simulated");
});

Deno.test("request: refuses unavailable materials, bots, missing files, too many requests and invalid input", async () => {
  backend({ "GET library_items": () => ({ body: [{ ...ITEM, access: "premium" }] }) });
  assertEquals((await call("requestFreeMaterial", FORM)).status, 400);
  backend({ "GET library_items": () => ({ body: [] }) });
  assertEquals((await call("requestFreeMaterial", FORM)).status, 400);
  backend({ "GET library_items": () => ({ body: [ITEM] }) });
  assertEquals((await call("requestFreeMaterial", { ...FORM, elapsedMs: 100 })).status, 400);
  assertEquals(calls("library_requests").length, 0);
  assertEquals((await call("requestFreeMaterial", FORM)).status, 409);
  backend({ "GET library_items": () => ({ body: [ITEM] }), "GET library_item_content": () => ({ body: [FILE] }), "HEAD library_requests": () => ({ headers: { "content-range": "*/10" } }) });
  assertEquals((await call("requestFreeMaterial", FORM, { "x-forwarded-for": "203.0.113.7" })).status, 429);
  assertEquals(calls("library_requests", "POST").length, 0);
  for (const bad of [{ ...FORM, consent: false }, { ...FORM, email: "nie-adres" }, { ...FORM, website: "spam" }, { ...FORM, firstName: "<b>" }]) {
    assertEquals((await call("requestFreeMaterial", bad)).status, 400);
    assertEquals(state.calls.length, 0);
  }
});

Deno.test("request: a failed save is an error, never a token", async () => {
  backend({
    "GET library_items": () => ({ body: [ITEM] }), "GET library_item_content": () => ({ body: [FILE] }),
    "POST library_requests": () => ({ status: 500, body: { message: "insert failed" } }),
  });
  const res = await call("requestFreeMaterial", FORM);
  assertEquals(res.status, 500);
  assertEquals(res.body.token, undefined);
});

Deno.test("redeem: looks the request up by the token's SHA-256 and returns a 5-minute signed address of the final file", async () => {
  backend({
    "GET library_requests": () => ({ body: [REQUEST] }), "GET library_items": () => ({ body: [ITEM] }), "GET library_item_content": () => ({ body: [FILE] }),
    ["POST storage:object/sign/library-files/" + FILE.file_path]: () => ({ body: { signedURL: "/object/sign/library-files/" + FILE.file_path + "?token=signed" } }),
  });
  const res = await call("redeemFreeMaterial", { token: TOKEN });
  assertEquals(res.status, 200);
  assertEquals(res.body.status, "ok");
  assertEquals(res.body.title, ITEM.title);
  assertMatch(String(res.body.url), /^https:\/\/backend\.invalid\/storage\/v1\/object\/sign\/library-files\/files\/item\/final-tnb\.pdf\?token=signed/);
  const lookup = calls("library_requests", "GET")[0]!;
  const hash = await hashFreeMaterialToken(TOKEN);
  assertEquals(lookup.query.get("or"), "(token_hash.eq." + hash + ",browser_token_hash.eq." + hash + ")");
  assert(!lookup.query.toString().includes(TOKEN));
  assertEquals(calls("library_items", "GET")[0]!.query.get("id"), "eq." + REQUEST.item_id);
  assert(!(calls("library_item_content", "GET")[0]!.query.get("select") ?? "").includes("original_path"));
  const sign = state.calls.find((c) => c.table.startsWith("storage:object/sign/"))!;
  assertEquals(sign.body?.expiresIn, 300);
  const update = calls("library_requests", "PATCH")[0]!;
  assertEquals(update.body?.status, "downloaded");
  assertEquals(update.body?.download_count, 1);
});

Deno.test("redeem: unknown and cancelled tokens are invalid and sign nothing", async () => {
  backend({});
  assertEquals((await call("redeemFreeMaterial", { token: TOKEN })).body, { status: "invalid" });
  assertEquals(state.calls.filter((c) => c.table.startsWith("storage:")).length, 0);
  backend({ "GET library_requests": () => ({ body: [{ ...REQUEST, status: "cancelled" }] }) });
  assertEquals((await call("redeemFreeMaterial", { token: TOKEN })).body, { status: "invalid" });
  assertEquals(state.calls.filter((c) => c.table.startsWith("storage:")).length, 0);
});

Deno.test("redeem: an expired, missing or malformed expiry is refused and marked expired", async () => {
  for (const token_expires_at of [new Date(Date.now() - 1000).toISOString(), null, "not-a-date"]) {
    backend({ "GET library_requests": () => ({ body: [{ ...REQUEST, token_expires_at }] }) });
    assertEquals((await call("redeemFreeMaterial", { token: TOKEN })).body, { status: "expired" });
    assertEquals(calls("library_requests", "PATCH")[0]?.body?.status, "expired");
    assertEquals(state.calls.filter((c) => c.table.startsWith("storage:")).length, 0);
  }
  backend({ "GET library_requests": () => ({ body: [{ ...REQUEST, token_expires_at: null, status: "downloaded" }] }) });
  assertEquals((await call("redeemFreeMaterial", { token: TOKEN })).body, { status: "expired" });
  assertEquals(calls("library_requests", "PATCH").length, 0);
});

Deno.test("redeem: withdrawn material, missing file and a failed signature are unavailable, without a download record", async () => {
  const scenarios: Array<Record<string, (c: Call) => Answer>> = [
    { "GET library_items": () => ({ body: [{ ...ITEM, status: "draft" }] }), "GET library_item_content": () => ({ body: [FILE] }) },
    { "GET library_items": () => ({ body: [{ ...ITEM, access: "premium" }] }), "GET library_item_content": () => ({ body: [FILE] }) },
    { "GET library_items": () => ({ body: [ITEM] }), "GET library_item_content": () => ({ body: [{ ...FILE, file_path: null }] }) },
    { "GET library_items": () => ({ body: [ITEM] }), "GET library_item_content": () => ({ body: [] }) },
    { "GET library_items": () => ({ body: [] }), "GET library_item_content": () => ({ body: [FILE] }) },
    { "GET library_items": () => ({ body: [ITEM] }), "GET library_item_content": () => ({ body: [FILE] }), ["POST storage:object/sign/library-files/" + FILE.file_path]: () => ({ status: 400, body: { statusCode: "404", error: "not_found", message: "Object not found" } }) },
  ];
  for (const rows of scenarios) {
    backend({ "GET library_requests": () => ({ body: [REQUEST] }), ...rows });
    assertEquals((await call("redeemFreeMaterial", { token: TOKEN })).body, { status: "unavailable" });
    assertEquals(calls("library_requests", "PATCH").length, 0);
  }
});

Deno.test("redeem: a token of the wrong length is rejected before any lookup", async () => {
  backend({});
  for (const token of ["short", "x".repeat(101), 42, null]) {
    assertEquals((await call("redeemFreeMaterial", { token })).status, 400);
    assertEquals(state.calls.length, 0);
  }
});

Deno.test("admin actions and unknown actions are refused without a session", async () => {
  backend({});
  assertEquals((await call("adminListLibraryRequests", {})).status, 401);
  assertEquals((await call("adminEraseLibraryRequest", { id: REQUEST.id })).status, 401);
  assertEquals(calls("library_requests").length, 0);
  assertEquals((await call("somethingElse", {})).status, 400);
});


Deno.test("redeem: the same valid token can prepare another short-lived signed URL until its expiry", async () => {
  let downloadCount = 0;
  let signedUrlCount = 0;
  backend({
    "GET library_requests": () => ({ body: [{ ...REQUEST, download_count: downloadCount }] }),
    "GET library_items": () => ({ body: [ITEM] }),
    "GET library_item_content": () => ({ body: [FILE] }),
    ["POST storage:object/sign/library-files/" + FILE.file_path]: () => {
      signedUrlCount += 1;
      return { body: { signedURL: "/object/sign/library-files/" + FILE.file_path + "?token=signed" } };
    },
    "PATCH library_requests": (call) => {
      downloadCount = Number(call.body?.download_count ?? downloadCount);
      return { body: [] };
    },
  });

  const first = await call("redeemFreeMaterial", { token: TOKEN });
  const second = await call("redeemFreeMaterial", { token: TOKEN });

  assertEquals(first.body.status, "ok");
  assertEquals(second.body.status, "ok");
  assertEquals(calls("library_requests", "GET").length, 1);
  assertEquals(calls("library_requests", "PATCH").length, 1);
  assertEquals(downloadCount, 2);
  assertEquals(signedUrlCount, 2);
});

Deno.test("collection requires a session and scopes lookups to the authenticated user", async () => {
  backend({ "auth:user": () => ({ body: { id: REQUEST.id } }) });
  assertEquals((await call("myFreeMaterials", {})).status, 401);
  assertEquals((await call("myFreeFile", { id: ITEM.id }, { authorization: "Bearer mock" })).status, 403);
  assertEquals(calls("library_requests","GET")[0]?.query.get("user_id"), "eq." + REQUEST.id);
  assertEquals(calls("library_item_content").length, 0);
});

// Sklep: opłacone zamówienie z dostawą w fałszywej bazie, InPost odpowiada z pamięci testu.
const KEY = "33333333-3333-4333-8333-333333333333", ORDER = "44444444-4444-4444-8444-444444444444", ADMIN = { authorization: "Bearer mock" };
function shop(order: Record<string, unknown>, more: Record<string, (call: Call) => Answer> = {}) {
  const row: Record<string, unknown> = { id: ORDER, stage: "paid", receipt_no: 12, buyer: "Jan Kowalski", email: "jan@example.test", payment: "bank", total: 5000, lines: [{ id: "a", name: "Książka", qty: 1, price: 5000, physical: true }], parcel: [], documents: [], shipment: null, seller: { name: "TnB", address: "Polna 1", email: "a@b.pl", account: "1" }, delivery: { method: "Paczkomat", fee: 0, point: "KRA010M", phone: "500600700" }, ...order };
  const settings = { id: true, inpost: { key: KEY, organization: "7", size: "A", weight: 1 }, revision: 3, methods: [], goods: [], gateways: {}, merchant: null, sales_open: false, blik: "", placement: {}, billing_config: {} };
  const stateFits = (c: Call) => {
    const saved = row.shipment as Record<string, string> | null, wanted = c.query.get("shipment->>state"), at = c.query.get("shipment->>at");
    return c.query.get("shipment") === "is.null" ? !saved : !wanted || (wanted === "eq." + saved?.state && at === "eq." + saved?.at);
  };
  const posts: string[] = [];
  state.inpost = (method, path, body) => {
    if (method === "POST") { posts.push(body); return Response.json({ id: 901, status: "created", tracking_number: null }, { status: 201 }); }
    return Response.json(path.endsWith("/shipments/901") ? { id: 901, tracking_number: "6300901" } : { id: 7 });
  };
  backend({
    "auth:user": () => ({ body: { id: REQUEST.id } }), user_roles: (c) => ({ body: [{ user_id: REQUEST.id, role: String(c.query.get("role")).slice(3) }] }),
    "GET tnb_cart_orders": () => ({ body: [structuredClone(row)] }),
    "PATCH tnb_cart_orders": (c) => {
      if (("shipment" in (c.body ?? {})) && !stateFits(c)) return { body: [] };
      Object.assign(row, c.body);
      if (c.body?.stage === "paid") { const answer = structuredClone(row); row.documents = [{ type: "Faktura", number: "TNB/K/2026/5" }]; return { body: [answer] }; }
      return { body: [structuredClone(row)] };
    },
    "GET tnb_cart_settings": () => ({ body: [settings] }), "POST rpc/tnb_inpost_get": () => ({ body: { token: "sekret" } }), "POST rpc/tnb_transfer_totals": () => ({ body: {} }),
    "POST email_notification_log": () => ({ body: [{ id: "log" }] }), ...more,
  });
  return { row, posts };
}
const kinds = () => calls("email_notification_log", "POST").map((c) => String(c.body?.idempotency_key));

Deno.test("shop: a confirmed payment sends the invoice number read after the save and orders one InPost parcel", async () => {
  const { row, posts } = shop({ stage: "pending" });
  const answer = await call("basket", { op: "settle", id: ORDER, expected: "pending", action: "paid", bank: "PRZELEW-1", total: 5000 }, ADMIN);
  assertEquals(answer.status, 200);
  assertEquals(posts.length, 1);
  assertMatch(posts[0]!, /"reference":"TNB-12"/);
  assertEquals((row.shipment as Record<string, string>).number, "6300901");
  assertEquals(row.parcel, []);
  assert(kinds().includes("cart-order_paid-" + ORDER + "-invoice"));
  assertMatch(JSON.stringify(calls("email_notification_log", "POST").map((c) => c.body)), /TNB\/K\/2026\/5/);
});

Deno.test("shop: the InPost button continues the saved state, refuses clearly and is closed to customers", async () => {
  const { row, posts } = shop({ shipment: { state: "created", at: "2026-12-30T10:00:00.000Z", id: "901" } });
  const found = await call("basket", { op: "inpost", id: ORDER }, ADMIN);
  assertEquals(found.body.note, "Numer przesyłki InPost: 6300901");
  assertEquals([posts.length, (row.shipment as Record<string, string>).state], [0, "numbered"]);
  assertEquals(calls("email_notification_log", "POST").length, 0);
  shop({ delivery: { method: "Paczkomat", fee: 0, point: "KRA010M" } });
  const refused = await call("basket", { op: "inpost", id: ORDER }, ADMIN);
  assertEquals(refused.status, 409);
  assertMatch(String(refused.body.message), /telefonu/);
  shop({}, { user_roles: () => ({ body: [] }) });
  assertEquals((await call("basket", { op: "inpost", id: ORDER }, ADMIN)).status, 403);
});

Deno.test("shop: the panel reads InPost settings without the key, a customer never sees the shipment", async () => {
  shop({ shipment: { state: "created", at: "2026-12-30T10:00:00.000Z", id: "901" } });
  const panel = await call("basket", { op: "manage" }, ADMIN);
  assertEquals(panel.body.inpost, { organization: "7", size: "A", weight: 1 });
  assert(!JSON.stringify(panel.body).includes(KEY));
  await call("basket", { op: "receipt", token: TOKEN });
  assert(!String(calls("tnb_cart_orders", "GET")[0]?.query.get("select")).includes("shipment"));
  const saved: Call[] = [];
  shop({}, { "POST rpc/tnb_inpost_save": (c) => { saved.push(c); return { body: null }; } });
  assertEquals((await call("basket", { op: "inpostConfig", token: "", organization: "7", size: "B", weight: 2.5, revision: 3 }, ADMIN)).status, 200);
  assertEquals(saved[0]?.body, { p_token: "", p_organization: "7", p_size: "B", p_weight: 2.5, p_rev: 3 });
});
