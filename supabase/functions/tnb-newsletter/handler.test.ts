// Handler tests for the public sign-up (pre-launch waiting list and newsletter).
// FAKE BACKEND: the real request handler of tnb-newsletter runs against the
// in-memory table below. Nothing reaches a real project, no address is stored
// anywhere and no e-mail is sent. These tests prove the code path, not that
// the deployed function or the production database behave the same.
import { assert, assertEquals } from "jsr:@std/assert@1";

type Row = Record<string, unknown> & { id: string; email: string; status: string; source: string; subscribe_count: number };
type Call = { method: string; table: string; query: URLSearchParams; body: Record<string, unknown> | null };
const BASE = "https://backend.invalid";
const SAVE_FAILED = "Nie udało się zapisać adresu.";
const state = {
  rows: [] as Row[], calls: [] as Call[], recent: 0,
  failInsert: null as null | "error" | "conflict", failLookup: false, updateTouchesNothing: false,
  // What a parallel request stores between our lookup and our insert.
  racing: null as Row | null,
  prelaunchResult: "pending" as "pending" | "send" | "closed" | "rate_limit",
};

Deno.env.set("SUPABASE_URL", BASE);
Deno.env.set("SUPABASE_SERVICE_ROLE_KEY", "test-only-not-a-real-key");
for (const name of ["SUPABASE_SECRET_KEYS", "SUPABASE_SECRET_KEY", "SMTP_HOST", "SMTP_USER", "SMTP_PASSWORD"]) Deno.env.delete(name);

// PostgreSQL ILIKE: "%" any text, "_" any one character, "\" escapes the next character.
function ilike(value: string, pattern: string): boolean {
  let re = "";
  for (let i = 0; i < pattern.length; i++) {
    const c = pattern[i];
    if (c === "\\" && i + 1 < pattern.length) re += pattern[++i].replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
    else if (c === "%") re += ".*";
    else if (c === "_") re += ".";
    else re += c.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  }
  return new RegExp("^" + re + "$", "i").test(value);
}
function matching(query: URLSearchParams): Row[] {
  return state.rows.filter((r) => {
    for (const [key, raw] of query) {
      if (["select", "limit", "order"].includes(key)) continue;
      const [op, ...rest] = raw.split("."), v = rest.join(".");
      const cell = String(r[key] ?? "");
      if (op === "eq" && cell !== v) return false;
      if (op === "neq" && cell === v) return false;
      if (op === "ilike" && !ilike(cell, v)) return false;
    }
    return true;
  });
}
const pgError = (status: number, code: string, message: string) => ({ status, body: { code, message, details: null, hint: null } });

function answer(call: Call, wantsObject: boolean): { status?: number; body?: unknown; headers?: Record<string, string> } {
  if (call.table === "rpc/tnb_prelaunch_subscribe") return { body: { result: state.prelaunchResult, id: crypto.randomUUID(), confirm_token: crypto.randomUUID(), unsubscribe_token: crypto.randomUUID() } };
  if (call.table === "email_settings") return { body: [{ newsletter_double_opt_in: false, delivery_mode: "test", newsletter_notifications_enabled: false }] };
  if (call.table === "platform_settings") return { body: [{ platform_name: "TNB" }] };
  if (call.table !== "newsletter_subscribers") return { body: [] };
  if (call.method === "HEAD") return { headers: { "content-range": `*/${state.recent}` } };
  if (call.method === "GET") {
    if (state.failLookup) return pgError(500, "XX000", "database unavailable");
    return { body: matching(call.query).slice(0, 1) };
  }
  if (call.method === "POST") {
    if (state.failInsert === "error") return pgError(500, "XX000", "disk full");
    if (state.racing) { state.rows.push(state.racing); state.racing = null; }
    const body = call.body as Row;
    if (state.failInsert === "conflict" || state.rows.some((r) => r.email.toLowerCase() === String(body.email).toLowerCase())) {
      return pgError(409, "23505", "duplicate key value violates unique constraint");
    }
    const row: Row = { ...body, subscribe_count: 1, id: crypto.randomUUID() };
    state.rows.push(row);
    return { status: 201, body: wantsObject ? row : [row] };
  }
  if (call.method === "PATCH") {
    const hit = state.updateTouchesNothing ? [] : matching(call.query);
    for (const r of hit) Object.assign(r, call.body);
    return { body: hit.map((r) => ({ id: r.id })) };
  }
  return { body: [] };
}

globalThis.fetch = (input: string | URL | Request, init?: RequestInit) => {
  const url = new URL(input instanceof Request ? input.url : String(input));
  if (url.origin !== BASE) return Promise.reject(new Error("unexpected outside request: " + url.origin));
  const headers = new Headers(input instanceof Request ? input.headers : init?.headers);
  const method = (init?.method ?? (input instanceof Request ? input.method : "GET")).toUpperCase();
  const raw = typeof init?.body === "string" ? init.body : null;
  const call: Call = { method, table: url.pathname.replace(/^\/rest\/v1\//, ""), query: url.searchParams, body: raw ? JSON.parse(raw) : null };
  state.calls.push(call);
  const a = answer(call, (headers.get("accept") ?? "").includes("vnd.pgrst.object"));
  return Promise.resolve(new Response(method === "HEAD" ? null : JSON.stringify(a.body ?? null), { status: a.status ?? 200, headers: { "content-type": "application/json", ...(a.headers ?? {}) } }));
};

let handler: ((req: Request) => Response | Promise<Response>) | null = null;
const serve = Deno.serve;
(Deno as unknown as { serve: unknown }).serve = (h: typeof handler) => { handler = h; return {} as never; };
await import("./index.ts");
(Deno as unknown as { serve: unknown }).serve = serve;

function reset(rows: Partial<Row>[] = []) {
  Object.assign(state, { calls: [], recent: 0, failInsert: null, failLookup: false, updateTouchesNothing: false, racing: null, prelaunchResult: "pending" });
  state.rows = rows.map((r) => ({ id: crypto.randomUUID(), status: "active", source: "homepage", subscribe_count: 1, email: "", ...r }) as Row);
}
async function post(payload: unknown, method = "POST") {
  assert(handler, "the function did not register its request handler");
  const response = await handler(new Request("https://fn.invalid/tnb-newsletter", {
    method, headers: { "content-type": "application/json", "x-forwarded-for": "203.0.113.7" }, body: method === "POST" ? JSON.stringify(payload) : undefined,
  }));
  return { status: response.status, body: await response.json().catch(() => null) as Record<string, unknown> | null };
}
const signup = (data: Record<string, unknown> = {}) =>
  post({ action: "subscribe", data: { first_name: "Jan", email: "jan@example.pl", consent: true, website: "", elapsedMs: 4000, source: "homepage", ...data } });
const writes = () => state.calls.filter((c) => c.table === "newsletter_subscribers" && ["POST", "PATCH", "DELETE"].includes(c.method));
const row = (email: string) => state.rows.find((r) => r.email === email);

Deno.test("a homepage newsletter sign-up is stored once, with a normalised address, source and consent", async () => {
  reset();
  const res = await signup({ email: "  Jan.Kowalski@Example.PL " });
  assertEquals(res.status, 200);
  assertEquals(res.body, { status: "subscribed" });
  assertEquals(state.rows.length, 1);
  const saved = row("jan.kowalski@example.pl");
  assert(saved, "the address is stored trimmed and in lower case");
  assertEquals(saved.source, "homepage");
  assertEquals(saved.status, "active");
  assertEquals(saved.first_name, "Jan");
  assertEquals(saved.opt_in_method, "single");
  assertEquals(saved.consent_version, "2026-09-28");
  assert(String(saved.consent_text).startsWith("Wyrażam zgodę"));
  assert(saved.consent_given_at && saved.confirmed_at && saved.ip_hash);
  assert(!JSON.stringify(saved).includes("203.0.113.7"), "the visitor's address is stored only as a hash");
});

Deno.test("the newsletter form on the site keeps its own source; an unknown source is refused", async () => {
  reset();
  assertEquals((await signup({ source: undefined })).body, { status: "subscribed" });
  assertEquals(row("jan@example.pl")?.source, "homepage");
  reset();
  const bad = await signup({ source: "import" });
  assertEquals(bad.status, 400);
  assertEquals(state.calls.length, 0);
});

Deno.test("signing up twice is idempotent: one row, no second write, whatever the letter case", async () => {
  reset();
  await signup();
  const before = structuredClone(state.rows);
  state.calls = [];
  const again = await signup({ email: "JAN@example.PL", first_name: "Inny" });
  assertEquals(again.body, { status: "already" });
  assertEquals(writes().length, 0);
  assertEquals(state.rows, before);
});

Deno.test("an address that only resembles a stored one is saved, not reported as already on the list", async () => {
  // "_" is a wildcard in ILIKE: jan_kowalski would match jan.kowalski without escaping.
  reset([{ email: "jan.kowalski@example.pl" }]);
  const res = await signup({ email: "jan_kowalski@example.pl" });
  assertEquals(res.body, { status: "subscribed" });
  assertEquals(state.rows.length, 2);
  assert(row("jan_kowalski@example.pl"));
});

Deno.test("a withdrawn address signing up again is reactivated in place and keeps its original source", async () => {
  reset([{ email: "jan@example.pl", status: "unsubscribed", source: "homepage", subscribe_count: 2, unsubscribed_at: "2026-01-01T00:00:00Z" }]);
  const res = await signup();
  assertEquals(res.body, { status: "resubscribed" });
  assertEquals(state.rows.length, 1);
  const saved = state.rows[0];
  assertEquals([saved.status, saved.source, saved.subscribe_count, saved.unsubscribed_at], ["active", "homepage", 3, null]);
});

Deno.test("a failed save is an error with a reason, never a success answer", async () => {
  for (const arrange of [
    () => { state.failInsert = "error"; },
    () => { state.failLookup = true; },
    () => { state.failInsert = "conflict"; }, // conflict reported but no stored row to answer from
  ]) {
    reset(); arrange();
    const res = await signup();
    assertEquals(res.status, 400);
    assertEquals(res.body, { message: SAVE_FAILED });
    assertEquals(state.rows.length, 0);
  }
  reset([{ email: "jan@example.pl", status: "unsubscribed" }]);
  state.updateTouchesNothing = true;
  const res = await signup();
  assertEquals([res.status, res.body?.message, res.body?.status], [400, SAVE_FAILED, undefined]);
  assertEquals(state.rows[0].status, "unsubscribed");
});

Deno.test("two simultaneous sign-ups of one address end as one row and an honest answer", async () => {
  reset();
  state.racing = { id: crypto.randomUUID(), email: "jan@example.pl", status: "active", source: "homepage", subscribe_count: 1 };
  const res = await signup();
  assertEquals(res.body, { status: "already" });
  assertEquals(state.rows.length, 1);
});

Deno.test("bots, hurried submissions, missing consent and bad addresses store nothing", async () => {
  for (const data of [{ website: "https://spam.example" }, { elapsedMs: 200 }, { consent: false }, { consent: "yes" }, { email: "not-an-address" }, { email: "" }]) {
    reset();
    const res = await signup(data);
    assertEquals(res.status, 400);
    assertEquals(res.body?.status, undefined);
    assertEquals(writes().length, 0);
    assertEquals(state.rows.length, 0);
  }
});

Deno.test("the hourly limit per connection refuses the sign-up with its own message", async () => {
  reset();
  state.recent = 5;
  const res = await signup();
  assertEquals(res.status, 400);
  assert(String(res.body?.message).startsWith("Zbyt wiele"));
  assertEquals(writes().length, 0);
});

Deno.test("withdrawal by address touches that address only", async () => {
  reset([{ email: "jan_kowalski@example.pl" }, { email: "jan.kowalski@example.pl" }]);
  const res = await post({ action: "unsubscribe", data: { email: "jan_kowalski@example.pl" } });
  assertEquals(res.body, { ok: true });
  assertEquals(row("jan_kowalski@example.pl")?.status, "unsubscribed");
  assertEquals(row("jan.kowalski@example.pl")?.status, "active");
});

Deno.test("a sign-up sends no e-mail and leaves no mail log entry while notifications are off; the list is not readable here", async () => {
  reset();
  await signup();
  assertEquals(state.calls.filter((c) => c.table === "email_notification_log").length, 0);
  for (const action of ["list", "listSubscribers", "export"]) {
    const res = await post({ action, data: {} });
    assertEquals(res.status, 400);
    assert(!JSON.stringify(res.body).includes("jan@example.pl"));
  }
  assertEquals((await post(null, "GET")).status, 405);
});


Deno.test("prelaunch uses separate RPC and never modifies a newsletter subscriber",async()=>{
  reset([{email:"jan.kowalski@example.pl",status:"active"}]);
  const res=await signup({source:"prelaunch",email:"  Jan.Kowalski@Example.PL "});
  assertEquals(res.body,{status:"pending"});
  const call=state.calls.find(c=>c.table==="rpc/tnb_prelaunch_subscribe");
  assert(call);
  assertEquals(call.body?.p_email,"jan.kowalski@example.pl");
  assertEquals(call.body?.p_first_name,"Jan");
  assert(typeof call.body?.p_ip_hash==="string" && call.body.p_ip_hash!== "203.0.113.7");
  assertEquals(writes().length,0);
  assertEquals(state.rows.length,1);
});
Deno.test("prelaunch request remains unconfirmed and reports mail failure if SMTP is off",async()=>{
  reset();state.prelaunchResult="send";
  const res=await signup({source:"prelaunch"});
  assertEquals(res.status,400);
  assert(String(res.body?.message).includes("SMTP"));
  assertEquals(writes().length,0);
  assert(state.calls.some(c=>c.table==="rpc/tnb_prelaunch_subscribe"));
});
Deno.test("prelaunch refuses closed list, abuse and missing name",async()=>{
  reset();state.prelaunchResult="closed";
  assertEquals((await signup({source:"prelaunch"})).status,400);
  reset();state.prelaunchResult="rate_limit";
  assert(String((await signup({source:"prelaunch"})).body?.message).includes("Zbyt wiele"));
  reset();assertEquals((await signup({source:"prelaunch",first_name:""})).status,400);
  assertEquals(state.calls.length,0);
});
Deno.test("anonymous calls cannot process the launch queue",async()=>{
  reset();
  assertEquals((await post({action:"processPrelaunch"})).status,401);
  assertEquals(state.calls.length,0);
});
