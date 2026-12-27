import { readFileSync, readdirSync } from "node:fs";
import type { ReactElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { beforeEach, describe, expect, it, vi } from "vitest";

// MOCK: every backend answer in this file is a test double. No request leaves
// the test, nothing is stored and no e-mail is sent. These tests prove what the
// browser code does with an answer, not that the deployed backend gives it.
const { invoke, query, getSession } = vi.hoisted(() => ({ invoke: vi.fn(), query: vi.fn(), getSession: vi.fn() }));
vi.mock("@/integrations/supabase/client", () => ({ supabase: { functions: { invoke }, auth: { getSession, getUser: vi.fn() }, rpc: vi.fn() } }));
vi.mock("@tanstack/react-query", () => ({ useQueryClient: () => ({ invalidateQueries: vi.fn() }), useQuery: (options: { queryKey: unknown[] }) => query(options) }));
vi.mock("@tanstack/react-router", () => ({
  createFileRoute: () => (options: Record<string, unknown>) => ({ options }),
  Link: ({ to, children }: { to: string; children: unknown }) => <a href={to}>{children as never}</a>,
}));

import { Route as SubscribersRoute } from "@/routes/_authenticated/admin.subskrybenci";
import { fmtDate } from "@/components/admin/format";
import { listSubscribers } from "./api/admin";
import { joinWaitlist, WAITLIST_MESSAGES, confirmNewsletter, unsubscribeNewsletter, PRELAUNCH_CONSENT_TEXT } from "./api/newsletter";
import { bySource, readSubscribers, sourceLabel, summarize, type SubscriberRow } from "./subscribers";

const read = (path: string) => readFileSync(new URL(path, import.meta.url), "utf8");
const row = (over: Partial<SubscriberRow>): SubscriberRow => ({
  id: "1", first_name: "Jan", email: "jan@example.test", status: "active", source: "prelaunch", consent_text: "Zgoda", consent_version: "v1",
  consent_given_at: "2026-12-01T10:00:00Z", opt_in_method: "single", confirmed_at: "2026-12-01T10:00:00Z", unsubscribed_at: null,
  subscribe_count: 1, created_at: "2026-12-01T10:00:00Z", updated_at: "2026-12-01T10:00:00Z", ...over,
});
const ROWS = [
  row({}),
  row({ id: "2", email: "ola@example.test", source: "homepage", status: "pending", confirmed_at: null }),
  row({ id: "3", email: "piotr@example.test", source: "homepage", status: "unsubscribed" }),
];
const form = { firstName: "Jan", email: "jan@example.test", consent: true, website: "", elapsedMs: 4000 };

beforeEach(() => {
  invoke.mockReset();
  query.mockReset();
  getSession.mockReset().mockResolvedValue({ data: { session: { access_token: "admin-token" } }, error: null });
});

describe("pre-launch sign-up form (MOCK backend)", () => {
  it("sends a trimmed, lower-case address marked as coming from the pre-launch page", async () => {
    invoke.mockResolvedValue({ data: { status: "subscribed" }, error: null });
    const out = await joinWaitlist({ ...form, email: "  Jan.Kowalski@Example.PL " });
    expect(out).toEqual({ ok: true, text: WAITLIST_MESSAGES.subscribed });
    expect(invoke).toHaveBeenCalledTimes(1);
    expect(invoke).toHaveBeenCalledWith("tnb-newsletter", {
      body: { action: "subscribe", data: { first_name: "Jan", email: "jan.kowalski@example.pl", consent: true, website: "", elapsedMs: 4000, source: "prelaunch" } },
    });
  });

  it.each(["subscribed", "resubscribed", "already", "pending"] as const)("backend status %s is shown with its own text", async (status) => {
    invoke.mockResolvedValue({ data: { status }, error: null });
    expect(await joinWaitlist(form)).toEqual({ ok: true, text: WAITLIST_MESSAGES[status] });
  });

  it.each([
    ["no name", { firstName: " " }, "Wpisz swoje imię."],
    ["bad address", { email: "jan@" }, "Podaj poprawny adres e-mail"],
    ["consent not ticked", { consent: false }, "Zaznacz zgodę na powiadomienie o premierze."],
  ])("%s: the reason is shown and nothing is sent", async (_name, over, text) => {
    expect(await joinWaitlist({ ...form, ...over })).toEqual({ ok: false, text });
    expect(invoke).not.toHaveBeenCalled();
  });

  it.each([
    ["refused save", { data: null, error: { message: "x", context: new Response(JSON.stringify({ message: "Nie udało się zapisać adresu." }), { status: 400 }) } }, "Nie udało się zapisać. Spróbuj ponownie za chwilę."],
    ["hourly limit", { data: null, error: { message: "x", context: new Response(JSON.stringify({ message: "Zbyt wiele prób. Spróbuj ponownie później." }), { status: 400 }) } }, "Zbyt wiele prób z tego połączenia. Spróbuj ponownie później."],
    ["no connection", { data: null, error: { message: "Failed to fetch" } }, "Nie udało się zapisać. Spróbuj ponownie za chwilę."],
    ["empty answer", { data: null, error: null }, "Nie udało się zapisać. Spróbuj ponownie za chwilę."],
    ["answer without a known status", { data: { ok: true }, error: null }, "Nie udało się zapisać. Spróbuj ponownie za chwilę."],
    ["unknown status", { data: { status: "queued" }, error: null }, "Nie udało się zapisać. Spróbuj ponownie za chwilę."],
  ])("%s is an error, never a success message", async (_name, answer, text) => {
    invoke.mockResolvedValue(answer);
    expect(await joinWaitlist(form)).toEqual({ ok: false, text });
  });

  it("the page sends through joinWaitlist and clears the fields only after a confirmed save", () => {
    const page = read("../components/tnb/PrelaunchPage.tsx");
    expect(page).toContain("await joinWaitlist(");
    expect(page).not.toMatch(/subscribeNewsletter|MESSAGES\[/);
    expect(page).toMatch(/if \(outcome\.ok\) \{\s*setFirstName\(""\);/);
  });
});

describe("sign-up list in the admin panel (MOCK backend)", () => {
  it("asks the admin function with the chosen filters and returns the rows as given", async () => {
    invoke.mockResolvedValue({ data: ROWS, error: null });
    expect(await listSubscribers({ data: { status: "all", source: "prelaunch", q: "jan" } })).toEqual(ROWS);
    expect(invoke).toHaveBeenCalledWith("tnb-admin", {
      body: { action: "listSubscribers", data: { status: "all", source: "prelaunch", q: "jan" } },
      headers: { Authorization: "Bearer admin-token" },
    });
  });

  it("without a session nothing is asked and the list is not shown as empty", async () => {
    getSession.mockResolvedValue({ data: { session: null }, error: null });
    await expect(listSubscribers({ data: {} })).rejects.toThrow("Sesja wygasła");
    expect(invoke).not.toHaveBeenCalled();
  });

  it.each([
    ["an object", { rows: ROWS }],
    ["a row without an address", [{ ...ROWS[0], email: "" }]],
    ["a row without a date", [{ ...ROWS[0], created_at: null }]],
    ["text", "ok"],
  ])("%s instead of the list is an error, not an empty list", async (_name, data) => {
    invoke.mockResolvedValue({ data, error: null });
    await expect(listSubscribers({ data: {} })).rejects.toThrow("nieprawidłową listę zapisów");
  });

  it("a refusal keeps the backend's reason (401 / 403)", async () => {
    for (const [status, message] of [[401, "Wymagane jest zalogowanie."], [403, "Brak uprawnień administratora."]] as const) {
      invoke.mockResolvedValue({ data: null, error: { message: "x", context: new Response(JSON.stringify({ message }), { status }) } });
      await expect(listSubscribers({ data: {} })).rejects.toThrow(message);
    }
  });

  it("an empty list is a valid answer", () => expect(readSubscribers([])).toEqual([]));

  it("counts and source filter work on the rows shown", () => {
    expect(summarize(ROWS)).toEqual({ total: 3, active: 1, pending: 1, unsubscribed: 1, prelaunch: 1 });
    expect(bySource(ROWS, "prelaunch").map((r) => r.id)).toEqual(["1"]);
    expect(bySource(ROWS, "homepage").map((r) => r.id)).toEqual(["2", "3"]);
    expect(bySource(ROWS, "all")).toBe(ROWS);
    expect([sourceLabel("prelaunch"), sourceLabel("homepage"), sourceLabel("import")]).toEqual(["Strona przedpremierowa", "Formularz na stronie", "Inne"]);
  });
});

describe("sign-up list page (MOCK backend)", () => {
  const Page = (SubscribersRoute as unknown as { options: { component: () => ReactElement } }).options.component;
  const render = (list: Record<string, unknown>) => {
    query.mockImplementation(({ queryKey }: { queryKey: unknown[] }) =>
      queryKey[0] === "admin-subs" ? { refetch: vi.fn(), isFetching: false, isLoading: false, error: null, ...list } : { data: undefined });
    return renderToStaticMarkup(<Page />);
  };

  it("shows every sign-up with address, date, status, source and the counter", () => {
    const html = render({ data: ROWS });
    expect(html).toContain("Zapisy na otwarcie i newsletter");
    expect(html).toContain("Lista oczekujących na premierę");
    expect(html).toContain("Uruchom premierę i powiadom zapisanych");
    for (const r of ROWS) expect(html).toContain(r.email);
    expect(html).toContain("Strona przedpremierowa");
    expect(html).toContain("Formularz na stronie");
    expect(html).toMatch(/Wyświetlono: <b[^>]*>3<\/b> · Aktywni: 1 · Oczekują na potwierdzenie: 1 · Wypisani: 1 · Ze strony przedpremierowej: 1/);
    expect(html).toContain(fmtDate(ROWS[0]!.created_at));
    expect(html).not.toContain("Brak zapisów");
  });

  it("a failed read shows the reason with a retry, not an empty list or a counter", () => {
    const html = render({ data: undefined, error: new Error("Brak uprawnień administratora.") });
    expect(html).toContain("Nie udało się wczytać zapisów: Brak uprawnień administratora.");
    expect(html).toContain("Spróbuj ponownie");
    expect(html).not.toContain("Brak zapisów");
    expect(html).not.toContain("Wyświetlono:");
  });

  it("loading and an empty list are told apart", () => {
    expect(render({ data: undefined, isLoading: true })).toContain("Ładowanie…");
    const empty = render({ data: [] });
    expect(empty).toContain("Brak zapisów dla wybranych filtrów.");
    expect(empty).toMatch(/Wyświetlono: <b[^>]*>0<\/b>/);
  });
});

describe("who may read the sign-ups (repository sources)", () => {
  const sql = readdirSync(new URL("../../supabase/migrations/", import.meta.url)).filter((f) => f.endsWith(".sql")).sort()
    .map((f) => read("../../supabase/migrations/" + f)).join("\n");
  const statements = sql.split(";").filter((s) => /newsletter_subscribers/.test(s));

  it("the table has row-level security, one admin-only read policy and no grant to guests", () => {
    expect(sql).toMatch(/ALTER TABLE public\.newsletter_subscribers ENABLE ROW LEVEL SECURITY/);
    const policies = statements.filter((s) => /CREATE POLICY/i.test(s));
    expect(policies).toHaveLength(1);
    expect(policies[0]).toMatch(/FOR SELECT TO authenticated USING \(public\.has_role\(auth\.uid\(\),\s*'admin'\)\)/);
    const grants = statements.filter((s) => /\bGRANT\b/i.test(s));
    expect(grants.some((s) => /\banon\b|\bpublic\b(?!\.)/i.test(s.replace(/public\.newsletter_subscribers/g, "")))).toBe(false);
    expect(grants.filter((s) => /TO authenticated/.test(s)).every((s) => /GRANT SELECT ON/.test(s))).toBe(true);
    expect(statements.some((s) => /DISABLE ROW LEVEL SECURITY|DROP POLICY/i.test(s))).toBe(false);
  });

  it("the browser reads the list only through the admin function, never the table", () => {
    const files = [read("./api/admin.ts"), read("./api/newsletter.ts"), read("./subscribers.ts"), read("../routes/_authenticated/admin.subskrybenci.tsx"), read("../components/tnb/PrelaunchPage.tsx")];
    for (const file of files) expect(file).not.toMatch(/from\(["']newsletter_subscribers/);
    expect(read("../routes/_authenticated/admin.subskrybenci.tsx")).toContain('createFileRoute("/_authenticated/admin/subskrybenci")');
    expect(read("../routes/_authenticated/admin.tsx")).toContain('{ to: "/admin/subskrybenci", label: "Zapisy na otwarcie / Newsletter" }');
  });

  it("the functions: list behind the admin check, sign-up stores the source and matches addresses exactly", () => {
    const admin = read("../../supabase/functions/tnb-admin/index.ts");
    expect(admin.indexOf("requireAdmin(")).toBeGreaterThan(-1);
    expect(admin.indexOf("requireAdmin(", admin.indexOf("Deno.serve"))).toBeLessThan(admin.indexOf('case "listSubscribers"'));
    const select = admin.slice(admin.indexOf("async function listSubscribers"), admin.indexOf("async function getEmailSettings"));
    expect(select).not.toMatch(/confirm_token|unsubscribe_token|ip_hash|user_agent|select\("\*"\)/);
    const signup = read("../../supabase/functions/tnb-newsletter/index.ts");
    expect(signup).toContain('source: z.enum(["homepage", "prelaunch"])');
    expect(signup).toContain("source: data.source");
    expect(signup).not.toMatch(/ilike\("email", data\.email\)/);
    expect(signup).not.toContain("listSubscribers");
  });
});


describe("separate launch-only consent and dispatch", () => {
  const edge=read("../../supabase/functions/tnb-newsletter/index.ts");
  const migration=read("../../supabase/migrations/20261225045715_prelaunch_waitlist_and_announcement.sql");
  it("uses the distinct waitlist and restricts tokens and queue operations",()=>{
    expect(migration).toContain(PRELAUNCH_CONSENT_TEXT);
    expect(migration).toContain("alter table public.prelaunch_subscribers enable row level security");
    expect(migration).toContain("revoke all on public.prelaunch_subscribers from public, anon, authenticated");
    expect(migration).toContain("for update skip locked");
    expect(migration).toContain("and not maintenance_enabled");
    const publication=read("../../supabase/migrations/20261225050329_explicit_prelaunch_publication.sql");
    expect(publication).toContain("drop trigger if exists tnb_prelaunch_on_open");
    expect(publication).toContain("p_confirm is distinct from true");
    expect(publication).toContain("public.has_role(auth.uid(),\u0027admin\u0027::public.app_role)");
    expect(edge).toContain('if (data.source === "prelaunch") return subscribePrelaunch(db,req,data)');
    expect(edge).toContain('tnb_prelaunch_cron_authorized');
    expect(edge).toContain('prelaunch-open-');
  });
  it("confirmation and withdrawal specify launch scope without changing newsletter",async()=>{
    invoke.mockResolvedValue({data:{ok:true},error:null});
    const token="00000000-0000-4000-8000-000000000002";
    await confirmNewsletter({data:{token,scope:"prelaunch"}});
    await unsubscribeNewsletter({data:{token,scope:"prelaunch"}});
    expect(invoke).toHaveBeenCalledWith("tnb-newsletter",{body:{action:"confirm",data:{token,scope:"prelaunch"}}});
    expect(invoke).toHaveBeenCalledWith("tnb-newsletter",{body:{action:"unsubscribe",data:{token,scope:"prelaunch"}}});
  });
});
