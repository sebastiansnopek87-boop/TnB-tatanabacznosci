// Handler tests for the admin dashboard of tnb-admin. FAKE BACKEND: every
// database and auth request the function makes is answered by the stub below;
// nothing reaches a real project and no account or role is created or changed.
//
// The stub answers `has_role` with false for everybody, exactly as the
// auth.uid()-bound database function does on a service connection. The
// dashboard must therefore open from the account's own user_roles rows.
import { assert, assertEquals } from "jsr:@std/assert@1";

type Call = { method: string; table: string; query: URLSearchParams; token: string; body: Record<string, unknown> | null };
type Answer = { status?: number; body?: unknown; headers?: Record<string, string> };
const BASE = "https://backend.invalid";
const SUPER = "11111111-1111-4111-8111-111111111111";
const ADMIN = "22222222-2222-4222-8222-222222222222";
const PLAIN = "33333333-3333-4333-8333-333333333333";
const NOROWS = "44444444-4444-4444-8444-444444444444";
const SUPER_ONLY = "55555555-5555-4555-8555-555555555555";
const SESSIONS: Record<string, string> = { "tok-super": SUPER, "tok-admin": ADMIN, "tok-plain": PLAIN, "tok-norows": NOROWS, "tok-superonly": SUPER_ONLY };
const ROLES = [
  { user_id: SUPER, role: "admin" }, { user_id: SUPER, role: "superadmin" },
  { user_id: ADMIN, role: "admin" }, { user_id: PLAIN, role: "premium" }, { user_id: SUPER_ONLY, role: "superadmin" },
];
const state: { calls: Call[]; rolesError: boolean; listError: boolean } = { calls: [], rolesError: false, listError: false };
const SUBSCRIBERS = [
  { id: "77777777-7777-4777-8777-777777777777", first_name: "Jan", email: "jan@example.test", status: "active", source: "prelaunch", created_at: "2026-12-01T10:00:00Z" },
  { id: "88888888-8888-4888-8888-888888888888", first_name: null, email: "ola@example.test", status: "unsubscribed", source: "homepage", created_at: "2026-11-01T10:00:00Z" },
];

Deno.env.set("SUPABASE_URL", BASE);
Deno.env.set("SUPABASE_SERVICE_ROLE_KEY", "test-only-not-a-real-key");
for (const name of ["SUPABASE_PUBLISHABLE_KEYS", "SUPABASE_PUBLISHABLE_KEY", "SUPABASE_SECRET_KEYS", "SUPABASE_SECRET_KEY"]) Deno.env.delete(name);
Deno.env.set("SUPABASE_ANON_KEY", "test-only-publishable");
const POST_ID = "66666666-6666-4666-8666-666666666666";

const answerOverride: { patch: ((call: Call) => Answer) | null } = { patch: null };
function answer(call: Call): Answer {
  if (answerOverride.patch && call.table === "community_posts" && call.method === "PATCH") return answerOverride.patch(call);
  if (call.table === "auth:user") {
    const id = SESSIONS[call.token];
    return id ? { body: { id, aud: "authenticated", role: "authenticated", email: `${call.token}@example.test` } } : { status: 401, body: { code: 401, msg: "invalid JWT" } };
  }
  if (call.table === "rpc/has_role") return { body: false };
  if (call.table === "user_roles") {
    if (state.rolesError) return { status: 500, body: { code: "XX000", message: "database unavailable", details: null, hint: null } };
    const uid = call.query.get("user_id")?.replace(/^eq\./, ""), role = call.query.get("role")?.replace(/^eq\./, "");
    return { body: ROLES.filter((r) => (!uid || r.user_id === uid) && (!role || r.role === role)) };
  }
  if (call.table.startsWith("auth:admin/users")) return { body: { users: [], aud: "authenticated" } };
  if (call.table === "community_posts" && call.method === "PATCH") {
    // Like the trigger community_set_author: the status changes only when the request
    // carries the token of an account that holds the admin role; otherwise it stays as it was.
    const uid = SESSIONS[call.token];
    const isAdmin = !!uid && ROLES.some((r) => r.user_id === uid && r.role === "admin");
    return { body: [{ id: POST_ID, status: isAdmin ? call.body?.status : "published" }] };
  }
  if (call.table === "newsletter_subscribers" && call.method === "GET") {
    return state.listError ? { status: 500, body: { code: "XX000", message: "relation is unavailable", details: null, hint: null } } : { body: SUBSCRIBERS };
  }
  if (call.method === "HEAD") return { headers: { "content-range": "*/3" } };
  if (call.method === "POST") return { status: 201, body: [] };
  return { body: [] };
}

globalThis.fetch = (input: string | URL | Request, init?: RequestInit) => {
  const url = new URL(input instanceof Request ? input.url : String(input));
  if (url.origin !== BASE) return Promise.reject(new Error("unexpected outside request: " + url.origin));
  const headers = new Headers(input instanceof Request ? input.headers : init?.headers);
  const method = (init?.method ?? (input instanceof Request ? input.method : "GET")).toUpperCase();
  const table = url.pathname.replace(/^\/(rest|storage|auth)\/v1\//, (_m, kind) => kind === "rest" ? "" : kind + ":");
  const raw = typeof init?.body === "string" ? init.body : null;
  const call: Call = { method, table, query: url.searchParams, token: (headers.get("authorization") ?? "").replace(/^Bearer\s+/i, ""), body: raw ? JSON.parse(raw) : null };
  state.calls.push(call);
  const a = answer(call);
  return Promise.resolve(new Response(method === "HEAD" ? null : JSON.stringify(a.body ?? null), { status: a.status ?? 200, headers: { "content-type": "application/json", ...(a.headers ?? {}) } }));
};

let handler: ((req: Request) => Response | Promise<Response>) | null = null;
const serve = Deno.serve;
(Deno as unknown as { serve: unknown }).serve = (h: typeof handler) => { handler = h; return {} as never; };
await import("./index.ts");
(Deno as unknown as { serve: unknown }).serve = serve;

async function invoke(payload: unknown, token?: string, rolesError = false) {
  assert(handler, "the function did not register its request handler");
  state.calls = [];
  state.rolesError = rolesError;
  const headers: Record<string, string> = { "content-type": "application/json" };
  if (token) headers.authorization = "Bearer " + token;
  const response = await handler(new Request("https://fn.invalid/tnb-admin", { method: "POST", headers, body: JSON.stringify(payload) }));
  return { status: response.status, body: await response.json() as Record<string, unknown> };
}
const dashboard = (token?: string, rolesError = false) => invoke({ action: "getDashboard" }, token, rolesError);
const moderate = (action: "hide" | "restore", token?: string) => invoke({ action: "moderateCommunity", data: { action, id: POST_ID } }, token);
const reads = (table: string) => state.calls.filter((c) => c.table === table);
const dataReads = () => state.calls.filter((c) => !["auth:user", "user_roles", "admin_events"].includes(c.table) && !c.table.startsWith("rpc/"));
const DENIED = "Brak uprawnień administratora.";

Deno.test("superadmin (who also holds admin) gets the dashboard although has_role answers false on the service connection", async () => {
  const res = await dashboard("tok-super");
  assertEquals(res.status, 200);
  assert(!JSON.stringify(res.body).includes(DENIED));
  assert(dataReads().length > 5, "the dashboard figures were read");
  assertEquals(reads("rpc/has_role").length, 0, "the service connection must not ask has_role");
  const role = reads("user_roles")[0];
  assertEquals(role.query.get("user_id"), "eq." + SUPER);
  assertEquals(role.query.get("role"), "eq.admin");
});

Deno.test("admin gets the dashboard", async () => {
  const res = await dashboard("tok-admin");
  assertEquals(res.status, 200);
  assert(dataReads().length > 5);
});

Deno.test("ordinary signed-in user stays blocked with 403 and no dashboard data is read", async () => {
  const res = await dashboard("tok-plain");
  assertEquals(res.status, 403);
  assertEquals(res.body.message, DENIED);
  assertEquals(dataReads().length, 0);
});

Deno.test("account with no role rows stays blocked with 403", async () => {
  const res = await dashboard("tok-norows");
  assertEquals(res.status, 403);
  assertEquals(dataReads().length, 0);
});

Deno.test("superadmin row without the admin row is not enough (role model unchanged)", async () => {
  const res = await dashboard("tok-superonly");
  assertEquals(res.status, 403);
  assertEquals(dataReads().length, 0);
});

Deno.test("failed role read is a refusal, never an open panel", async () => {
  const res = await dashboard("tok-super", true);
  assertEquals(res.status, 403);
  assertEquals(dataReads().length, 0);
  assert(!JSON.stringify(res.body).includes("database unavailable"));
});

Deno.test("missing or rejected session answers 401 before any role or data read", async () => {
  for (const token of [undefined, "tok-unknown"]) {
    const res = await dashboard(token);
    assertEquals(res.status, 401);
    assertEquals(reads("user_roles").length, 0);
    assertEquals(dataReads().length, 0);
  }
});

Deno.test("hiding a community post is sent with the administrator's own token, so the database accepts the status change", async () => {
  const res = await moderate("hide", "tok-admin");
  assertEquals(res.status, 200);
  assertEquals(res.body, { ok: true });
  const [patch] = state.calls.filter((c) => c.table === "community_posts" && c.method === "PATCH");
  assertEquals(patch.token, "tok-admin");
  assertEquals(patch.body, { status: "hidden" });
  assertEquals(state.calls.filter((c) => c.table === "admin_events" && c.method === "POST").at(-1)?.body?.result, "ok");
  const restored = await moderate("restore", "tok-super");
  assertEquals(restored.status, 200);
  assertEquals(state.calls.find((c) => c.method === "PATCH")?.body, { status: "published" });
});

Deno.test("a status the database did not change is reported as a failure, not as success", async () => {
  // tok-superonly passes no admin check, so use an admin whose update the fake trigger reverts.
  ROLES.push({ user_id: NOROWS, role: "admin" });
  SESSIONS["tok-reverted"] = NOROWS;
  const revertFor = ROLES.findIndex((r) => r.user_id === NOROWS);
  const original = answerOverride.patch;
  answerOverride.patch = () => ({ body: [{ id: POST_ID, status: "published" }] });
  try {
    const res = await moderate("hide", "tok-reverted");
    assertEquals(res.status, 400);
    assertEquals(state.calls.filter((c) => c.table === "admin_events" && c.method === "POST").at(-1)?.body?.result, "failed");
  } finally {
    answerOverride.patch = original;
    ROLES.splice(revertFor, 1);
    delete SESSIONS["tok-reverted"];
  }
});

Deno.test("moderation stays closed to an ordinary account and to a missing session", async () => {
  assertEquals((await moderate("hide", "tok-plain")).status, 403);
  assertEquals(state.calls.filter((c) => c.method === "PATCH").length, 0);
  assertEquals((await moderate("hide")).status, 401);
  assertEquals(state.calls.filter((c) => c.method === "PATCH").length, 0);
});

Deno.test("without the publishable key the status change is refused instead of silently using the service connection", async () => {
  const names = ["SUPABASE_PUBLISHABLE_KEYS", "SUPABASE_PUBLISHABLE_KEY", "SUPABASE_ANON_KEY"];
  const saved = names.map((name) => Deno.env.get(name));
  for (const name of names) Deno.env.delete(name);
  try {
    const res = await moderate("restore", "tok-admin");
    assertEquals(res.status, 503);
    assertEquals(state.calls.filter((c) => c.method === "PATCH").length, 0);
  } finally {
    names.forEach((name, i) => { if (saved[i] !== undefined) Deno.env.set(name, saved[i]!); });
  }
});

// ---- Waiting list / newsletter sign-ups (listSubscribers). FAKE BACKEND as above. ----
const subscribers = (token?: string, data: Record<string, unknown> = {}) => invoke({ action: "listSubscribers", data }, token);

Deno.test("admin and superadmin read the sign-up list with date, address, status and source", async () => {
  for (const token of ["tok-admin", "tok-super"]) {
    const res = await subscribers(token);
    assertEquals(res.status, 200);
    assertEquals(res.body as unknown, SUBSCRIBERS);
    const read = reads("newsletter_subscribers")[0];
    for (const column of ["email", "status", "source", "created_at"]) assert(read.query.get("select")!.split(",").includes(column));
    for (const secret of ["confirm_token", "unsubscribe_token", "ip_hash", "user_agent"]) assert(!read.query.get("select")!.includes(secret), secret + " must not leave the backend");
    assertEquals(read.query.get("order"), "created_at.desc");
    assertEquals(read.query.get("source"), null);
  }
});

Deno.test("the sign-up list is refused to a guest (401) and to an account without the admin role (403), with no read of the table", async () => {
  for (const [token, status] of [[undefined, 401], ["tok-unknown", 401], ["tok-plain", 403], ["tok-norows", 403], ["tok-superonly", 403]] as const) {
    const res = await subscribers(token);
    assertEquals(res.status, status);
    assertEquals(reads("newsletter_subscribers").length, 0);
    assert(!JSON.stringify(res.body).includes("example.test"));
  }
});

Deno.test("status, source, date and literal address filters reach the query; an invalid filter is refused", async () => {
  await subscribers("tok-admin", { status: "active", source: "prelaunch", q: "jan_k%", from: "2026-12-01", to: "2026-12-31" });
  const q = reads("newsletter_subscribers")[0].query;
  assertEquals(q.get("status"), "eq.active");
  assertEquals(q.get("source"), "eq.prelaunch");
  assertEquals(q.get("email"), "ilike.%jan\\_k%");
  assertEquals(q.getAll("created_at"), ["gte.2026-12-01T00:00:00Z", "lte.2026-12-31T23:59:59.999Z"]);
  const bad = await subscribers("tok-admin", { source: "everything" });
  assertEquals(bad.status, 400);
  assertEquals(reads("newsletter_subscribers").length, 0);
});

Deno.test("a failed read of the list is an error, not an empty list, and does not leak the database message", async () => {
  state.listError = true;
  try {
    const res = await invoke({ action: "listSubscribers", data: {} }, "tok-admin");
    assertEquals(res.status, 500);
    assertEquals(res.body.message, "Nie udało się pobrać subskrybentów.");
    assert(!JSON.stringify(res.body).includes("relation"));
  } finally { state.listError = false; }
});
