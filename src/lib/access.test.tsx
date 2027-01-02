import { existsSync, readdirSync, readFileSync } from "node:fs";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { createMemoryHistory, createRootRouteWithContext, createRouter, isRedirect, Outlet, RouterProvider, type AnyRouter } from "@tanstack/react-router";
import { renderToString } from "react-dom/server";
import { beforeEach, describe, expect, it, vi } from "vitest";

// MOCK: the backend client and the sign-in state are test doubles; no account, session or role is real here.
const { getUser, rpc, authState } = vi.hoisted(() => ({
  getUser: vi.fn(), rpc: vi.fn(),
  authState: { current: { status: "loading", user: null } as { status: string; user: { id: string } | null } },
}));
vi.mock("@/integrations/supabase/client", () => ({
  supabase: { auth: { getUser, getSession: vi.fn(), signOut: vi.fn(), onAuthStateChange: () => ({ data: { subscription: { unsubscribe() {} } } }) }, rpc, functions: { invoke: vi.fn() } },
}));
vi.mock("@/hooks/use-auth", () => ({ useAuth: () => authState.current }));
vi.mock("@/lib/api/two-factor", () => ({
  get2faSettings: vi.fn(async () => ({ method: "none", state: "ready", responsibility_acknowledged_at: null, responsibility_notice_version: null })),
}));

import { adminGate, afterSignIn, isExpiredSession, mayOpen, returnSearch, roleGranted, routeAccess, safeReturn, type Role } from "./access";
import { getAdminStatus } from "./api/admin";
import { Route as AdminRoute } from "@/routes/_authenticated/admin";
import { Route as AuthenticatedRoute } from "@/routes/_authenticated/route";

const A = "00000000-0000-4000-8000-00000000000a", B = "00000000-0000-4000-8000-00000000000b";
const ROUTES_DIR = "src/routes", PROTECTED_DIR = "src/routes/_authenticated", FUNCTIONS_DIR = "supabase/functions";
const routeId = (file: string) => readFileSync(file, "utf8").match(/createFileRoute\(["']([^"']+)["']\)/)?.[1] ?? "";
const publicPath = (id: string) => id.replace("/_authenticated", "").replace(/\/$/, "") || "/";

beforeEach(() => { getUser.mockReset(); rpc.mockReset(); authState.current = { status: "loading", user: null }; });

describe("role matrix for routes", () => {
  const protectedFiles = readdirSync(PROTECTED_DIR).filter((f) => f.endsWith(".tsx") && f !== "route.tsx");
  const adminPaths = protectedFiles.filter((f) => f.startsWith("admin")).map((f) => publicPath(routeId(`${PROTECTED_DIR}/${f}`)));
  const accountPaths = protectedFiles.filter((f) => !f.startsWith("admin")).map((f) => publicPath(routeId(`${PROTECTED_DIR}/${f}`)));

  it("finds the protected routes it is about to check", () => {
    expect(adminPaths.length).toBeGreaterThanOrEqual(25);
    expect(accountPaths.sort()).toEqual(["/moje-tnb", "/ustawienia-konta"]);
  });

  it("keeps every protected route file under the session guard and every admin page under the admin layout", () => {
    for (const f of protectedFiles) {
      const id = routeId(`${PROTECTED_DIR}/${f}`);
      expect(id.startsWith("/_authenticated/"), f).toBe(true);
      if (f.startsWith("admin")) expect(id === "/_authenticated/admin" || id.startsWith("/_authenticated/admin/"), f).toBe(true);
    }
  });

  it("has no admin or account page outside the guarded folder", () => {
    for (const f of readdirSync(ROUTES_DIR).filter((n) => n.endsWith(".tsx"))) {
      const id = routeId(`${ROUTES_DIR}/${f}`);
      expect(routeAccess(id), f).toBe("public");
    }
  });

  const expected: Record<Role, { admin: string; account: string; open: string }> = {
    guest: { admin: "sign-in", account: "sign-in", open: "open" },
    user: { admin: "denied", account: "open", open: "open" },
    moderator: { admin: "denied", account: "open", open: "open" },
    editor: { admin: "denied", account: "open", open: "open" },
    support: { admin: "denied", account: "open", open: "open" },
    admin: { admin: "open", account: "open", open: "open" },
    superadmin: { admin: "open", account: "open", open: "open" },
  };
  it.each(Object.keys(expected) as Role[])("%s: every admin page, account page and public page", (role) => {
    for (const p of adminPaths) expect(mayOpen(role, p), p).toBe(expected[role].admin);
    for (const p of accountPaths) expect(mayOpen(role, p), p).toBe(expected[role].account);
    for (const p of ["/", "/auth", "/artykuly/tekst", "/biblioteka", "/administracja"]) expect(mayOpen(role, p), p).toBe(expected[role].open);
  });
});

describe("admin panel gate (fail closed)", () => {
  const ok = { userId: A, isAdmin: true, email: "a@example.com", mfaState: "off" as const };
  it.each([
    ["session still loading, role answer cached", { auth: "loading", userId: null, status: ok, error: null }, "checking"],
    ["signed in, no answer yet", { auth: "signed-in", userId: A, status: undefined, error: null }, "checking"],
    ["signed in, confirmed admin", { auth: "signed-in", userId: A, status: ok, error: null }, "allowed"],
    ["signed in, not an admin", { auth: "signed-in", userId: A, status: { ...ok, isAdmin: false, mfaState: null }, error: null }, "denied"],
    ["answer belongs to another account", { auth: "signed-in", userId: B, status: ok, error: null }, "checking"],
    ["role check failed", { auth: "signed-in", userId: A, status: undefined, error: new Error("Nie udało się sprawdzić uprawnień administratora.") }, "error"],
    ["session expired during the check", { auth: "signed-in", userId: A, status: ok, error: new Error("Sesja wygasła. Zaloguj się ponownie.") }, "signed-out"],
    ["signed out with a cached admin answer", { auth: "signed-out", userId: null, status: ok, error: null }, "signed-out"],
    ["truthy text instead of a boolean", { auth: "signed-in", userId: A, status: { ...ok, isAdmin: "true" }, error: null }, "error"],
    ["answer without the account", { auth: "signed-in", userId: A, status: { isAdmin: true, email: null }, error: null }, "error"],
    ["answer is a list", { auth: "signed-in", userId: A, status: [true], error: null }, "error"],
    ["signed in without an account id", { auth: "signed-in", userId: null, status: ok, error: null }, "checking"],
  ] as const)("%s", (_name, input, gate) => {
    expect(adminGate(input as never)).toBe(gate);
  });

  it("opens the panel for exactly one combination of inputs", () => {
    const auths = ["loading", "signed-in", "signed-out"] as const;
    const statuses = [undefined, null, ok, { ...ok, isAdmin: false }, { ...ok, isAdmin: 1 }, { ...ok, userId: B }, "admin", {}];
    const errors = [null, new Error("x"), new Error("Sesja wygasła.")];
    const open = [];
    for (const auth of auths) for (const userId of [null, A]) for (const status of statuses) for (const error of errors)
      if (adminGate({ auth, userId, status, error }) === "allowed") open.push({ auth, userId, status, error: error?.message ?? null });
    // A confirmed answer for this account also survives a failed background re-check (not a session error).
    expect(open).toEqual([{ auth: "signed-in", userId: A, status: ok, error: null }, { auth: "signed-in", userId: A, status: ok, error: "x" }]);
  });

  it("treats only an exact true as a granted role", () => {
    for (const v of ["true", 1, {}, [], "t", null, undefined, false]) expect(roleGranted(v)).toBe(false);
    expect(roleGranted(true)).toBe(true);
  });

  it("recognises an expired session, not an ordinary failure", () => {
    expect(isExpiredSession(new Error("Sesja wygasła. Zaloguj się ponownie."))).toBe(true);
    expect(isExpiredSession(new Error("JWT expired"))).toBe(true);
    expect(isExpiredSession(new Error("Nie udało się sprawdzić uprawnień administratora."))).toBe(false);
    expect(isExpiredSession(new Error("Failed to fetch"))).toBe(false);
  });
});

describe("getAdminStatus (MOCK backend)", () => {
  const user = { id: A, email: "a@example.com" };
  it("grants only on an explicit true and names the account it checked", async () => {
    getUser.mockResolvedValue({ data: { user }, error: null });
    rpc.mockImplementation((fn: string) => fn === "admin_mfa_state" ? Promise.resolve({ data: "off", error: null }) : Promise.resolve({ data: true, error: null }));
    expect(await getAdminStatus()).toEqual({ userId: A, isAdmin: true, isTeamMember: false, email: "a@example.com", mfaState: "off" });
    expect(rpc).toHaveBeenCalledWith("has_role", { _user_id: A, _role: "admin" });
  });
  it.each([["true"], [1], [{ ok: true }], [null], [undefined], [false]])("does not grant on %j", async (answer) => {
    getUser.mockResolvedValue({ data: { user }, error: null });
    rpc.mockImplementation((fn: string) => fn === "admin_mfa_state" ? Promise.resolve({ data: "off", error: null }) : Promise.resolve({ data: answer, error: null }));
    expect((await getAdminStatus()).isAdmin).toBe(false);
  });
  it("throws instead of answering when the role check fails", async () => {
    getUser.mockResolvedValue({ data: { user }, error: null });
    rpc.mockImplementation((fn: string) => fn === "admin_mfa_state" ? Promise.resolve({ data: "off", error: null }) : Promise.resolve({ data: true, error: { message: "permission denied" } }));
    await expect(getAdminStatus()).rejects.toThrow("Nie udało się sprawdzić uprawnień administratora.");
  });
  it.each([
    [{ data: { user: null }, error: null }], [{ data: { user }, error: { message: "invalid JWT" } }], [{ data: { user: { email: "x@example.com" } }, error: null }], [{ data: null, error: null }],
  ])("reports an expired session and never asks for the role without an account", async (answer) => {
    getUser.mockResolvedValue(answer);
    await expect(getAdminStatus()).rejects.toThrow("Sesja wygasła");
    expect(rpc).not.toHaveBeenCalled();
  });
});

describe("return after sign-in", () => {
  it("accepts only known in-app paths", () => {
    for (const p of ["/admin", "/admin/strony", "/admin/centrum-kontroli", "/moje-tnb", "/ustawienia-konta", "/biblioteka/poradnik-1", "/artykuly/tekst"]) expect(safeReturn(p), p).toBe(true);
    for (const p of ["//evil.example", "https://evil.example/admin", "/admin/../auth", "/admin?next=//evil.example", "/admin/strony/x", "/auth", "/", "/admin/", "/Admin", "/admin\\evil", "javascript:alert(1)", "/moje-tnb#x", "", null, undefined, 5, ["/admin"]]) expect(safeReturn(p), String(p)).toBe(false);
  });
  it("carries the asked-for page to the sign-in page only when it is safe", () => {
    expect(returnSearch("/admin/strony")).toEqual({ powrot: "/admin/strony" });
    expect(returnSearch("/admin/")).toEqual({ powrot: "/admin" });
    expect(returnSearch("/moje-tnb")).toEqual({ powrot: "/moje-tnb" });
    expect(returnSearch("/cos-innego")).toEqual({});
    expect(returnSearch("/")).toEqual({});
  });
  it("never sends a signed-in visitor back to the sign-in page", () => {
    expect(afterSignIn({ adminOnly: false, stored: null })).toBe("/moje-tnb");
    expect(afterSignIn({ adminOnly: false, stored: "/admin/strony" })).toBe("/admin/strony");
    expect(afterSignIn({ adminOnly: false, stored: "/auth" })).toBe("/moje-tnb");
    expect(afterSignIn({ adminOnly: false, stored: "//evil.example" })).toBe("/moje-tnb");
    expect(afterSignIn({ adminOnly: true, stored: null })).toBe("/admin");
    expect(afterSignIn({ adminOnly: true, stored: "/admin/zamowienia" })).toBe("/admin/zamowienia");
    expect(afterSignIn({ adminOnly: true, stored: "/moje-tnb" })).toBe("/admin");
  });
});

describe("session guard of protected routes (MOCK backend)", () => {
  const guard = (pathname: string) => (AuthenticatedRoute.options.beforeLoad as unknown as (c: { location: { pathname: string } }) => Promise<unknown>)({ location: { pathname } });
  const redirected = async (pathname: string) => {
    try { await guard(pathname); } catch (e) { if (isRedirect(e)) return (e as unknown as { options: { to: string; search: unknown } }).options; throw e; }
    return null;
  };
  it("lets a confirmed account through", async () => {
    const user = { id: A, email_confirmed_at: "2026-12-24T00:00:00Z" };
    getUser.mockResolvedValue({ data: { user }, error: null });
    expect(await guard("/moje-tnb")).toEqual({ user });
  });
  it.each([
    ["no session", () => getUser.mockResolvedValue({ data: { user: null }, error: null })],
    ["rejected session", () => getUser.mockResolvedValue({ data: { user: { id: A } }, error: { message: "invalid JWT" } })],
    ["failed request", () => getUser.mockRejectedValue(new Error("Failed to fetch"))],
    ["malformed answer", () => getUser.mockResolvedValue({})],
  ])("sends the visitor to sign-in on %s and remembers the page", async (_n, arrange) => {
    arrange();
    const to = await redirected("/admin/strony");
    expect(to?.to).toBe("/auth");
    expect(to?.search).toEqual({ powrot: "/admin/strony" });
  });
});

describe("admin layout rendering (MOCK session and role answer)", () => {
  const root = createRootRouteWithContext<{ queryClient: QueryClient }>()({ component: Outlet });
  const mounted = (AdminRoute as unknown as { update: (o: object) => unknown }).update({ id: "/admin", path: "/admin", getParentRoute: () => root });
  const routeTree = root.addChildren([mounted] as never);
  async function render(seed: (qc: QueryClient) => unknown) {
    const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    await seed(queryClient);
    const router = createRouter({ routeTree, history: createMemoryHistory({ initialEntries: ["/admin"] }), context: { queryClient } } as never) as unknown as AnyRouter;
    await router.load();
    return renderToString(<QueryClientProvider client={queryClient}><RouterProvider router={router} /></QueryClientProvider>);
  }
  const PANEL = 'aria-label="Menu panelu"';
  const admin = { userId: A, isAdmin: true, email: "a@example.com", mfaState: "off" as const };

  it("shows the panel to a confirmed admin", async () => {
    authState.current = { status: "signed-in", user: { id: A } };
    const html = await render((qc) => qc.setQueryData(["admin-status", A], admin));
    expect(html).toContain(PANEL);
    expect(html).toContain("a@example.com");
  });
  it("renders no panel before the session is confirmed, even with a cached admin answer", async () => {
    authState.current = { status: "loading", user: null };
    const html = await render((qc) => { qc.setQueryData(["admin-status", A], admin); qc.setQueryData(["admin-status", null], admin); qc.setQueryData(["admin-status"], admin); });
    expect(html).not.toContain(PANEL);
    expect(html).toContain("Sprawdzanie uprawnień");
  });
  it("does not reuse the previous account's admin answer for the next account in the same tab", async () => {
    authState.current = { status: "signed-in", user: { id: B } };
    const html = await render((qc) => { qc.setQueryData(["admin-status", A], admin); qc.setQueryData(["admin-status"], admin); qc.setQueryData(["admin-status", B], admin); });
    expect(html).not.toContain(PANEL);
  });
  it("shows the 403 view without the panel to a signed-in account that is not an admin", async () => {
    authState.current = { status: "signed-in", user: { id: A } };
    const html = await render((qc) => qc.setQueryData(["admin-status", A], { ...admin, isAdmin: false, mfaState: null }));
    expect(html).toContain("Brak dostępu");
    expect(html).toContain('href="/moje-tnb"');
    expect(html).not.toContain(PANEL);
    expect(html).not.toContain("Spróbuj ponownie");
  });
  it("shows a retry view, not 'no access' and not the panel, when the role answer cannot be trusted", async () => {
    authState.current = { status: "signed-in", user: { id: A } };
    const html = await render((qc) => qc.setQueryData(["admin-status", A], { userId: A, isAdmin: "true", email: null }));
    expect(html).toContain("Nie udało się sprawdzić uprawnień");
    // The retry button is busy here because the layout is already re-checking the untrusted answer.
    expect(html).toMatch(/Spróbuj ponownie|Sprawdzanie…<\/button>/);
    expect(html).not.toContain("Brak dostępu");
    expect(html).not.toContain(PANEL);
  });
  it("renders no panel once the session is gone", async () => {
    authState.current = { status: "signed-out", user: null };
    const html = await render((qc) => qc.setQueryData(["admin-status", A], admin));
    expect(html).not.toContain(PANEL);
  });
});

// Source contracts: read from the repository, not from a running backend.
describe("backend role checks (source contract, not a deployed function)", () => {
  const src = (name: string) => readdirSync(`${FUNCTIONS_DIR}/${name}`).filter((f) => f.endsWith(".ts") && !f.endsWith(".test.ts")).map((f) => readFileSync(`${FUNCTIONS_DIR}/${name}/${f}`, "utf8")).join("\n");
  const functions = readdirSync(FUNCTIONS_DIR).filter((n) => n.startsWith("tnb-") && existsSync(`${FUNCTIONS_DIR}/${n}/index.ts`)).sort();
  // Functions that expose admin or superadmin operations, and the ones that deliberately do not.
  const WITH_ROLE_CHECK = ["tnb-admin", "tnb-article-newsletter", "tnb-articles", "tnb-brand", "tnb-consult", "tnb-editor-ai", "tnb-editor-materials", "tnb-library-admin", "tnb-library-delivery", "tnb-media-admin", "tnb-meetings", "tnb-notifications", "tnb-orders", "tnb-pages", "tnb-payments", "tnb-platform", "tnb-podcast", "tnb-shop-trials", "tnb-team", "tnb-templates", "tnb-users", "tnb-voice", "tnb-youtube"];
  const NO_ADMIN_OPERATIONS = ["tnb-alerts", "tnb-assets", "tnb-avatar", "tnb-contact", "tnb-guest-comments", "tnb-health", "tnb-media", "tnb-newsletter", "tnb-recommend"];
  const checksAdmin = (code: string) => /_role: "admin"|row\.role === "admin"|hasRole\(ctx(?:, \w+)?, "admin"\)|roleCheck\([\w.]+, [\w.]+, "admin"\)|isAppRole\(ctx, "admin"\)/.test(code);
  const adminActions = (code: string) => [...new Set([...code.matchAll(/"(admin[A-Z][A-Za-z]+)"/g)].map((m) => m[1]!))];

  it("classifies every function in the repository, so a new one needs an explicit decision", () => {
    expect([...WITH_ROLE_CHECK, ...NO_ADMIN_OPERATIONS].sort()).toEqual(functions);
  });
  it.each(WITH_ROLE_CHECK)("%s checks the admin role on the server", (name) => {
    expect(checksAdmin(src(name))).toBe(true);
  });
  it("isolates shop trials behind both role checks and never writes live orders", () => {
    const code = src("tnb-shop-trials");
    expect(code).toContain('roleCheck(db, user.id, "superadmin")');
    expect(code).toContain('db.auth.getUser(token)');
    expect(code).not.toContain("library_orders");
    expect(code).not.toContain("payment_providers");
    expect(code).toContain('startsWith("sk_test_")');
  });
  it.each(NO_ADMIN_OPERATIONS)("%s exposes no admin operation", (name) => {
    expect(adminActions(src(name))).toEqual([]);
  });

  it.each([
    ["tnb-orders", /case "(admin\w+)": \{\s*(?:const user = )?await requireAdmin\(db, req\);/g],
  ])("%s guards each admin operation in its own branch", (name, guarded) => {
    const code = src(name);
    const inSwitch = [...code.matchAll(/case "(admin\w+)"/g)].map((m) => m[1]);
    expect(inSwitch.length).toBeGreaterThan(0);
    expect([...code.matchAll(guarded)].map((m) => m[1])).toEqual(inSwitch);
  });
  it.each([
    ["tnb-consult", "ADMIN_ACTIONS"], ["tnb-meetings", "ADMIN_ACTIONS"], ["tnb-podcast", "protectedActions"], ["tnb-youtube", "protectedActions"], ["tnb-voice", "adminActions"],
  ])("%s lists every admin operation in the set that requires the admin role", (name, setName) => {
    const code = src(name);
    const set = code.match(new RegExp(`${setName}\\s*=\\s*new Set\\(\\[([^\\]]+)\\]`))?.[1] ?? "";
    const listed = [...set.matchAll(/"(\w+)"/g)].map((m) => m[1]);
    const handled = [...code.matchAll(/case "(admin\w+)"/g)].map((m) => m[1]);
    expect(handled.length).toBeGreaterThan(0);
    expect(listed.filter((a) => a!.startsWith("admin")).sort()).toEqual([...handled].sort());
    expect(code).toMatch(new RegExp(`${setName}\\.has\\(input\\.action\\)\\s*\\)?\\s*\\??[^;]*requireAdmin\\(`));
  });
  it.each([
    ["tnb-articles", /async function (admin\w+)\(ctx: Context[^)]*\)[^{]*\{\s*await requireAdmin\(ctx\);/g],
    ["tnb-pages", /async function (admin\w+)\(ctx: Context[^)]*\)[^{]*\{\s*await requireAdmin\(ctx\);/g],
  ])("%s starts every admin operation with the admin check", (name, guarded) => {
    const code = src(name);
    const handled = [...code.matchAll(/case "(admin\w+)"/g)].map((m) => m[1]);
    expect(handled.length).toBeGreaterThan(0);
    expect([...code.matchAll(guarded)].map((m) => m[1]).sort()).toEqual([...handled].sort());
  });

  it("keeps superadmin-only operations behind the superadmin check, after the admin check", () => {
    expect(src("tnb-admin")).toContain('const needsSuperadmin = input.action === "updateEmailSettings";');
    expect(src("tnb-payments")).toContain('const superOnly = input.action === "updatePaymentProvider" || input.action === "setPaymentEnvironment";');
    expect(src("tnb-notifications")).toContain('const superOnly = new Set(["configureSmtp", "saveTemplate", "resetTemplate", "setEventEnabled", "updateDeliveryConfig", "sendTestMessage", "runDuplicateCheck", "retryNotification"]);');
    expect(src("tnb-article-newsletter")).toMatch(/parsed\.action === "sendArticleNewsletter"\) \{\s*const actor = await requireAdmin\(s, req, true\);/);
    const platform = src("tnb-platform");
    for (const fn of ["updatePlatformSettings", "setVisualEffects", "setModuleVisibility"]) expect(platform).toMatch(new RegExp(`async function ${fn}\\([^)]*\\) \\{\\s*await requireSuperadmin\\(`));
    const brand = src("tnb-brand");
    for (const fn of ["createBrandUpload", "finalizeBrandUpload", "saveBrandSettings"]) expect(brand).toMatch(new RegExp(`async function ${fn}\\([^)]*\\) \\{\\s*await requireSuperadmin\\(`));
    for (const code of [platform, brand]) expect(code).toMatch(/async function requireSuperadmin\([^)]*\): Promise<void> \{\s*await requireAdmin\(ctx\);/);
    expect(src("tnb-users")).toMatch(/async function setUserRole\([\s\S]{0,200}?await requireAdmin\(ctx, actorId\);\s*await requireSuperadmin\(ctx, actorId\);/);
    expect(src("tnb-editor-materials")).toMatch(/!ACTIONS\.has\(raw\.action\)\) return[^\n]+\n\s*const auth = await requireSuperadminEdge\(req\);/);
    expect(src("tnb-editor-ai")).toMatch(/actor = await requireSuperadmin\(s, req\)/);
  });

  // has_role is bound to auth.uid() (migration 0060): on a service connection it answers false for
  // everybody, which showed as "Brak uprawnień administratora." inside a correctly opened panel.
  it("has_role stays bound to the caller's own session in the migrations", () => {
    const dir = `${FUNCTIONS_DIR}/../migrations`;
    const sql = readdirSync(dir).filter((f) => /0060_security_definer_execution_hardening\.sql$/.test(f)).map((f) => readFileSync(`${dir}/${f}`, "utf8")).join("\n");
    expect(sql).toMatch(/FUNCTION public\.has_role[\s\S]{0,300}_user_id = auth\.uid\(\)/);
  });
  it("no function asks has_role over the service connection", () => {
    // Only these four ask has_role, and they do it with the caller's own token (ctx.supabase).
    const USER_SCOPED = ["tnb-brand", "tnb-media-admin", "tnb-platform", "tnb-users"];
    const asking = functions.filter((name) => /rpc\(\s*"has_role"/.test(src(name)));
    expect(asking).toEqual(USER_SCOPED);
    for (const name of USER_SCOPED) {
      const code = src(name);
      // Every has_role call goes through the caller-scoped client, none through the service one.
      expect([...new Set([...code.matchAll(/([\w.]+)\.rpc\(\s*"has_role"/g)].map((m) => m[1]))], name).toEqual(["ctx.supabase"]);
      expect(code, name).toMatch(/createClient\(url, publishable\w*, \{[\s\S]{0,200}Authorization: "Bearer " \+ token/);
    }
  });
  it("the shared service-connection role check reads the verified account's own rows and fails closed", () => {
    const code = readFileSync(`${FUNCTIONS_DIR}/_shared/role-check.ts`, "utf8");
    expect(code).toMatch(/from\("user_roles"\) as RoleTable\)\.select\("user_id, role"\)\.eq\("user_id", userId\)\.eq\("role", role\)/);
    expect(code).not.toMatch(/rpc\(/);
    expect(code).toMatch(/if \(error\) return \{ data: false/);
  });
  it("role checks on the service connection take the account from the verified session, never from the request", () => {
    // `id` is allowed for tnb-team/activeTaskAssignees: it loops over user_id values read from
    // team_assignments on the service connection (database-sourced), not from the request body.
    for (const name of functions) {
      for (const m of src(name).matchAll(/roleCheck\([\w.]+, ([\w.]+), "/g)) expect(["user.id", "data.user.id", "ctx.userId", "userId", "viewer", "id"], `${name}: ${m[1]}`).toContain(m[1]);
    }
  });

  it("answers a missing session with 401 and a missing role with 403", () => {
    for (const name of ["tnb-admin", "tnb-orders", "tnb-notifications", "tnb-payments", "tnb-library-admin", "tnb-article-newsletter"]) {
      const code = src(name);
      expect(code, name).toMatch(/HttpError\(401, "Sesja wygasła/);
      expect(code, name).toMatch(/HttpError\(403, "/);
    }
  });
});
