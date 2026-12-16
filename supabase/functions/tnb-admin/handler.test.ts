// Handler tests for the admin dashboard of tnb-admin. FAKE BACKEND: every
// database and auth request the function makes is answered by the stub below;
// nothing reaches a real project and no account or role is created or changed.
//
// The stub answers `has_role` with false for everybody, exactly as the
// auth.uid()-bound database function does on a service connection. The
// dashboard must therefore open from the account's own user_roles rows.
import { assert, assertEquals } from "jsr:@std/assert@1";

type Call = { method: string; table: string; query: URLSearchParams; token: string };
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
const state: { calls: Call[]; rolesError: boolean } = { calls: [], rolesError: false };

Deno.env.set("SUPABASE_URL", BASE);
Deno.env.set("SUPABASE_SERVICE_ROLE_KEY", "test-only-not-a-real-key");

function answer(call: Call): Answer {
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
  const call: Call = { method, table, query: url.searchParams, token: (headers.get("authorization") ?? "").replace(/^Bearer\s+/i, "") };
  state.calls.push(call);
  const a = answer(call);
  return Promise.resolve(new Response(method === "HEAD" ? null : JSON.stringify(a.body ?? null), { status: a.status ?? 200, headers: { "content-type": "application/json", ...(a.headers ?? {}) } }));
};

let handler: ((req: Request) => Response | Promise<Response>) | null = null;
const serve = Deno.serve;
(Deno as unknown as { serve: unknown }).serve = (h: typeof handler) => { handler = h; return {} as never; };
await import("./index.ts");
(Deno as unknown as { serve: unknown }).serve = serve;

async function dashboard(token?: string, rolesError = false) {
  assert(handler, "the function did not register its request handler");
  state.calls = [];
  state.rolesError = rolesError;
  const headers: Record<string, string> = { "content-type": "application/json" };
  if (token) headers.authorization = "Bearer " + token;
  const response = await handler(new Request("https://fn.invalid/tnb-admin", { method: "POST", headers, body: JSON.stringify({ action: "getDashboard" }) }));
  return { status: response.status, body: await response.json() as Record<string, unknown> };
}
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
