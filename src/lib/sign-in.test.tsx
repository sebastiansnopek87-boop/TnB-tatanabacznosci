import { readFileSync, readdirSync, statSync } from "node:fs";
import { join } from "node:path";
import { beforeEach, describe, expect, it, vi } from "vitest";

// MOCK: every test here runs against test doubles. No request leaves the test,
// no real account, password or provider is used, nothing is stored.
const { signInWithOAuth, setSession, getUser } = vi.hoisted(() => ({ signInWithOAuth: vi.fn(), setSession: vi.fn(), getUser: vi.fn() }));
vi.mock("@/integrations/supabase/client", () => ({ supabase: { auth: { signInWithOAuth, setSession, getUser } } }));
vi.mock("@/lib/api/two-factor", () => ({
  get2faSettings: vi.fn(async () => ({ method: "none", state: "ready", responsibility_acknowledged_at: null, responsibility_notice_version: null })),
}));

import { Route as AuthenticatedRoute } from "@/routes/_authenticated/route";
import { isAdminOnlyEntry } from "@/lib/access";
import {
  CONNECTION_FAILED, WRONG_PASSWORD, isConnectionFailure, isOwnAuthorizeUrl, oauthChannel, passwordLoginText, returnNotice, signInWithProvider, socialNotice,
  type SocialDeps,
} from "./api/sign-in";

const BACKEND = "https://backend.example.test";
const AUTHORIZE = `${BACKEND}/auth/v1/authorize?provider=google&redirect_to=x`;

function deps(over: Partial<SocialDeps> = {}) {
  const assign = vi.fn();
  const fetch = vi.fn(async () => ({ type: "opaqueredirect", status: 0 }) as Response);
  const brokerSignIn = vi.fn();
  const d: SocialDeps = {
    hostname: "tatanabacznosci.pl", origin: "https://tatanabacznosci.pl", backendUrl: BACKEND,
    fetch: fetch as unknown as typeof globalThis.fetch, assign, broker: async () => ({ signInWithOAuth: brokerSignIn }), ...over,
  };
  return { d, assign, fetch, brokerSignIn };
}

beforeEach(() => {
  signInWithOAuth.mockReset(); setSession.mockReset(); getUser.mockReset();
  signInWithOAuth.mockResolvedValue({ data: { url: AUTHORIZE }, error: null });
  setSession.mockResolvedValue({ error: null });
});

describe("login mode selection", () => {
  it("only confirmed maintenance or an explicit admin entry restricts login to administrators", () => {
    expect(isAdminOnlyEntry({ explicitAdmin: false, maintenanceEnabled: true })).toBe(true);
    expect(isAdminOnlyEntry({ explicitAdmin: true, maintenanceEnabled: false })).toBe(true);
    expect(isAdminOnlyEntry({ explicitAdmin: false, maintenanceEnabled: false })).toBe(false);
    expect(isAdminOnlyEntry({ explicitAdmin: false, maintenanceEnabled: undefined })).toBe(false);
    expect(isAdminOnlyEntry({ explicitAdmin: false, maintenanceEnabled: null })).toBe(false);
  });
});

describe("Google/Apple channel", () => {
  it.each([
    ["id-preview--182d8df3.lovable.app", "lovable"],
    ["182d8df3.lovableproject.com", "lovable"],
    ["LOVABLE.APP", "lovable"],
    ["tatanabacznosci.pl", "direct"],
    ["localhost", "direct"],
    ["lovable.app.evil.example", "direct"],
    ["notlovable.app", "direct"],
  ])("%s → %s", (host, channel) => expect(oauthChannel(host)).toBe(channel));

  it.each([
    [AUTHORIZE, true],
    ["https://other.example.test/auth/v1/authorize?provider=google", false],
    [`${BACKEND}/auth/v1/token`, false],
    ["http://backend.example.test/auth/v1/authorize", false],
    ["javascript:alert(1)", false],
    [undefined, false],
  ])("authorize address %s is own: %s", (url, own) => expect(isOwnAuthorizeUrl(url, BACKEND)).toBe(own));

  it("no backend address configured → nothing is an own address", () => expect(isOwnAuthorizeUrl(AUTHORIZE, undefined)).toBe(false));
});

describe("Google/Apple on the production host (auth server of the configured project)", () => {
  it("asks without leaving the page, then opens the provider only after a redirect answer", async () => {
    const { d, assign, fetch, brokerSignIn } = deps();
    expect(await signInWithProvider("google", d)).toEqual({ s: "leaving" });
    expect(signInWithOAuth).toHaveBeenCalledWith({ provider: "google", options: { redirectTo: "https://tatanabacznosci.pl/auth", skipBrowserRedirect: true } });
    expect(fetch).toHaveBeenCalledWith(AUTHORIZE, { redirect: "manual", credentials: "omit" });
    expect(assign).toHaveBeenCalledExactlyOnceWith(AUTHORIZE);
    expect(brokerSignIn).not.toHaveBeenCalled();
  });

  it("400 'missing OAuth secret' → provider unavailable, the visitor stays on the form", async () => {
    const { d, assign } = deps({ fetch: (async () => ({ type: "cors", status: 400 })) as unknown as typeof fetch });
    const result = await signInWithProvider("apple", d);
    expect(result).toEqual({ s: "unavailable" });
    expect(assign).not.toHaveBeenCalled();
    expect(socialNotice(result, "apple")).toEqual({ tone: "error", text: expect.stringContaining("przez Apple jest teraz niedostępne") });
  });

  it("auth server failure (5xx) → error, no navigation", async () => {
    const { d, assign } = deps({ fetch: (async () => ({ type: "cors", status: 503 })) as unknown as typeof fetch });
    expect(await signInWithProvider("google", d)).toEqual({ s: "error" });
    expect(assign).not.toHaveBeenCalled();
  });

  it("a probe that cannot run does not block sign-in", async () => {
    const { d, assign } = deps({ fetch: (async () => { throw new TypeError("offline"); }) as unknown as typeof fetch });
    expect(await signInWithProvider("google", d)).toEqual({ s: "leaving" });
    expect(assign).toHaveBeenCalledExactlyOnceWith(AUTHORIZE);
  });

  it.each([
    ["an address of another project", { data: { url: "https://other.example.test/auth/v1/authorize?provider=google" }, error: null }],
    ["no address", { data: { url: null }, error: null }],
    ["a malformed answer", { data: null, error: null }],
    ["a client error", { data: { url: null }, error: new Error("boom") }],
  ])("%s → error, nothing requested or opened", async (_n, answer) => {
    signInWithOAuth.mockResolvedValue(answer);
    const { d, assign, fetch } = deps();
    expect(await signInWithProvider("google", d)).toEqual({ s: "error" });
    expect(fetch).not.toHaveBeenCalled();
    expect(assign).not.toHaveBeenCalled();
  });

  it("a thrown client call is an error, never a crash", async () => {
    signInWithOAuth.mockRejectedValue(new Error("network"));
    expect(await signInWithProvider("google", deps().d)).toEqual({ s: "error" });
  });
});

describe("Google/Apple on a Lovable-hosted origin (managed sign-in through the broker)", () => {
  const lovable = { hostname: "id-preview--x.lovable.app", origin: "https://id-preview--x.lovable.app" };

  it("never asks the auth server directly — that is the 400 'missing OAuth secret' path", async () => {
    const { d, brokerSignIn, assign, fetch } = deps(lovable);
    brokerSignIn.mockResolvedValue({ redirected: true, error: null });
    expect(await signInWithProvider("google", d)).toEqual({ s: "leaving" });
    expect(brokerSignIn).toHaveBeenCalledWith("google", { redirect_uri: "https://id-preview--x.lovable.app/auth" });
    expect(signInWithOAuth).not.toHaveBeenCalled();
    expect(fetch).not.toHaveBeenCalled();
    expect(assign).not.toHaveBeenCalled();
  });

  it("returned tokens become the session of the one configured client", async () => {
    const { d, brokerSignIn } = deps(lovable);
    const tokens = { access_token: "a", refresh_token: "r" };
    brokerSignIn.mockResolvedValue({ tokens, error: null });
    expect(await signInWithProvider("apple", d)).toEqual({ s: "signed-in" });
    expect(setSession).toHaveBeenCalledExactlyOnceWith(tokens);
  });

  it.each([
    ["session refused", { tokens: { access_token: "a", refresh_token: "r" }, error: null }, { error: new Error("bad") }, "error"],
    ["tokens missing", { error: null }, { error: null }, "error"],
    ["half a token pair", { tokens: { access_token: "a", refresh_token: "" }, error: null }, { error: null }, "error"],
    ["broker error", { error: new Error("Unsupported provider") }, { error: null }, "error"],
    ["window closed by the visitor", { error: new Error("Popup closed by user") }, { error: null }, "cancelled"],
  ])("%s → %s, not signed in", async (_n, answer, session, outcome) => {
    const { d, brokerSignIn } = deps(lovable);
    brokerSignIn.mockResolvedValue(answer);
    setSession.mockResolvedValue(session);
    expect(await signInWithProvider("google", d)).toEqual({ s: outcome });
  });

  it("a broker that cannot load is an error", async () => {
    const { d } = deps({ ...lovable, broker: async () => { throw new Error("chunk failed"); } });
    expect(await signInWithProvider("google", d)).toEqual({ s: "error" });
  });
});

describe("messages", () => {
  it("success and leaving show nothing; the rest name the provider", () => {
    expect(socialNotice({ s: "signed-in" }, "google")).toBeNull();
    expect(socialNotice({ s: "leaving" }, "google")).toBeNull();
    expect(socialNotice({ s: "cancelled" }, "google")).toEqual({ tone: "info", text: "Logowanie zostało anulowane." });
    expect(socialNotice({ s: "error" }, "google")?.text).toContain("przez Google");
  });

  it.each([
    [{ code: "invalid_credentials", status: 400 }, WRONG_PASSWORD],
    [{ status: 400 }, WRONG_PASSWORD],
    [{ code: "email_not_confirmed", status: 400 }, "nie został potwierdzony"],
    [{ code: "user_banned", status: 400 }, "nieaktywne"],
    [{ code: "over_request_rate_limit", status: 429 }, "Zbyt wiele prób"],
    [{ status: 429 }, "Zbyt wiele prób"],
    [{ code: "email_provider_disabled", status: 400 }, "wyłączone"],
    [{ name: "AuthRetryableFetchError", status: 0 }, "Nie udało się połączyć"],
    [{ status: 503 }, "Nie udało się połączyć"],
    [{}, "Nie udało się zalogować. Spróbuj ponownie."],
    [null, "Nie udało się zalogować. Spróbuj ponownie."],
  ])("password sign-in %j", (error, text) => expect(passwordLoginText(error)).toContain(text));

  it("an unreachable server is never reported as a wrong password", () => {
    for (const e of [{ name: "AuthRetryableFetchError", status: 0 }, { status: 500 }, { status: 502 }, {}]) expect(passwordLoginText(e)).not.toContain("Nieprawidłowy");
  });

  it("the wrong-password text is one text for every address and points to both ways in", () => {
    expect(WRONG_PASSWORD).toContain("Google lub Apple");
    expect(WRONG_PASSWORD).toContain("Nie pamiętasz hasła?");
  });

  it.each([
    [{ type: null, errorCode: "otp_expired" }, "error", "Link wygasł"],
    [{ type: null, errorCode: "access_denied" }, "info", "anulowane"],
    [{ type: null, errorCode: "unexpected_failure" }, "error", "Google lub Apple"],
    [{ type: null, errorCode: "server_error" }, "error", "Google lub Apple"],
    [{ type: null, errorCode: "something_else" }, "error", "Link jest nieprawidłowy"],
    [{ type: "signup", errorCode: null }, "ok", "potwierdzony"],
    [{ type: "email_change", errorCode: null }, "ok", "potwierdzony"],
  ])("return to /auth %j → %s", (params, tone, text) => {
    expect(returnNotice(params)).toEqual({ tone, text: expect.stringContaining(text) });
  });

  it.each([{ type: null, errorCode: null }, { type: "recovery", errorCode: null }])("return to /auth %j → no message", (p) => expect(returnNotice(p)).toBeNull());
});

describe("session guard after sign-in", () => {
  const beforeLoad = (AuthenticatedRoute.options as unknown as { beforeLoad: (a: { location: { pathname: string } }) => Promise<{ user: { id: string } }> }).beforeLoad;
  const open = (pathname: string) => beforeLoad({ location: { pathname } });

  it("a confirmed account passes", async () => {
    const user = { id: "u1", email_confirmed_at: "2026-12-24T00:00:00Z" };
    getUser.mockResolvedValue({ data: { user }, error: null });
    expect(await open("/moje-tnb")).toEqual({ user });
  });

  it.each([
    ["unconfirmed account", () => getUser.mockResolvedValue({ data: { user: { id: "u1", email_confirmed_at: null } }, error: null })],
    ["no session", () => getUser.mockResolvedValue({ data: { user: null }, error: null })],
    ["a rejected session", () => getUser.mockResolvedValue({ data: { user: { id: "u1" } }, error: new Error("expired") })],
    ["an unreachable auth server", () => getUser.mockRejectedValue(new Error("network"))],
  ])("%s → sent to /auth with the way back, nothing rendered", async (_n, arrange) => {
    arrange();
    await expect(open("/moje-tnb")).rejects.toMatchObject({ options: { to: "/auth", replace: true, search: { powrot: "/moje-tnb" } } });
  });
});

describe("source contracts", () => {
  const files = (dir: string): string[] => readdirSync(dir).flatMap((n) => {
    const p = join(dir, n);
    return statSync(p).isDirectory() ? files(p) : /\.(ts|tsx)$/.test(n) && !/\.test\./.test(n) ? [p] : [];
  });
  const read = (p: string) => readFileSync(p, "utf8");
  const auth = read("src/routes/auth.tsx");

  it("only the sign-in adapter starts Google/Apple sign-in or loads the broker", () => {
    const direct = files("src").filter((p) => /\.signInWithOAuth\(|cloud-auth-js/.test(read(p)));
    expect(direct).toEqual(["src/lib/api/sign-in.ts"]);
  });

  it("Google/Apple start only from a button press, never on page load", () => {
    expect(auth.match(/signInWithProvider\(/g)).toHaveLength(1);
    expect(auth.match(/\boauth\(/g)).toHaveLength(3); // the handler and its two buttons
    expect(auth).toMatch(/onClick=\{\(\) => oauth\("google"\)\}/);
    expect(auth).toMatch(/onClick=\{\(\) => oauth\("apple"\)\}/);
  });

  it("email 2FA enrollment separates method choice from sending the code", () => {
    const src = read("src/components/account/AccountForms.tsx");
    expect(src).toContain('enroll-email-select');
    expect(src).toContain("Zatwierdź i wyślij kod");
    const choose = src.slice(src.indexOf("function chooseEmail"), src.indexOf("async function sendEmailCode"));
    expect(choose).toContain('setMode("enroll-email-select")');
    expect(choose).not.toContain("send2faEmailCode");
    expect(src).toContain('send2faEmailCode("enroll")');
    expect(src).toContain("e instanceof Error && e.message.trim() ? e.message");
  });

  it("totp_required is shown for every sign-in and OAuth completes through 2FA", () => {
    const totpBlock = auth.slice(auth.indexOf('if (state === "totp_required")'), auth.indexOf('if (state === "email_required")'));
    expect(totpBlock).not.toMatch(/adminOnly/);
    expect(auth).toContain('if (result.s === "signed-in") return completeSignIn()');
    expect(auth).toContain("e instanceof Error && e.message.trim() ? e.message");
  });

  it("the page reports password errors through the shared text and keeps the admin-only role check", () => {
    expect(auth).toContain("passwordLoginText(error)");
    expect(auth).not.toMatch(/function loginError|function linkError/);
    expect(auth.match(/rpc\("has_role"/g)).toHaveLength(1);
    expect(auth).toContain("{!adminOnly && social}");
    expect(auth).not.toContain("|| settingsError");
    expect(auth).toContain("isAdminOnlyEntry({ explicitAdmin: search.admin === true, maintenanceEnabled: publicSettings?.maintenance_enabled })");
  });

  it.each([
    [{ name: "AuthRetryableFetchError", status: 0 }, true], [{ status: 0 }, true], [{ status: 502 }, true],
    [{ code: "invalid_credentials", status: 400 }, false], [{ code: "same_password", status: 422 }, false], [{}, false], [null, false],
  ])("connection failure %j: %s", (error, yes) => expect(isConnectionFailure(error)).toBe(yes));

  it.each(["src/components/account/AccountForms.tsx", "src/routes/reset-password.tsx"])("%s: a failed connection is reported as such, before any password or link verdict", (p) => {
    const src = read(p);
    expect(src).toContain("isConnectionFailure(");
    expect(src).toContain("CONNECTION_FAILED");
    expect(CONNECTION_FAILED).toContain("Nie udało się połączyć");
  });

  it("password change still verifies the current password and tells a Google/Apple account where to set one", () => {
    const src = read("src/components/account/AccountForms.tsx");
    expect(src).toContain("signInWithPassword({ email, password: cur })");
    expect(src).toContain("current_password: cur");
    expect(src).toContain("Konto założone przez Google lub Apple nie ma hasła");
  });

  it("the client is built from the one configured project — no second address or key in the sign-in code", () => {
    for (const p of ["src/lib/api/sign-in.ts", "src/routes/auth.tsx"]) {
      expect(read(p)).not.toMatch(/createClient\(|supabase\.co|sb_publishable_|eyJ[A-Za-z0-9_-]{10,}/);
    }
  });
});
