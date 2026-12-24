import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { createMemoryHistory, createRootRouteWithContext, createRouter, Outlet, RouterProvider, type AnyRouter } from "@tanstack/react-router";
import { renderToString } from "react-dom/server";
import { beforeEach, describe, expect, it, vi } from "vitest";

// Test doubles only: the article row is read from the database, episodes and meetings from their functions.
const { invoke, articleRead, eq, lte } = vi.hoisted(() => ({ invoke: vi.fn(), articleRead: vi.fn(), eq: vi.fn(), lte: vi.fn() }));
vi.mock("@/integrations/supabase/client", () => {
  const chain: Record<string, unknown> = {};
  for (const k of ["select", "order", "limit"]) chain[k] = () => chain;
  chain["eq"] = (...args: unknown[]) => { eq(...args); return chain; };
  chain["lte"] = (...args: unknown[]) => { lte(...args); return chain; };
  chain["maybeSingle"] = () => articleRead();
  chain["then"] = (ok: (v: unknown) => unknown) => Promise.resolve({ data: [], error: null }).then(ok);
  return {
    supabase: {
      from: () => chain,
      functions: { invoke },
      auth: {
        getSession: () => Promise.resolve({ data: { session: null }, error: null }),
        getUser: () => Promise.resolve({ data: { user: null }, error: null }),
        onAuthStateChange: () => ({ data: { subscription: { unsubscribe() {} } } }),
      },
    },
  };
});
vi.mock("@/components/tnb/SiteHeader", () => ({ SiteHeader: () => <header data-testid="site-header" /> }));
vi.mock("@/components/tnb/SiteFooter", () => ({ SiteFooter: () => <footer data-testid="site-footer" /> }));
vi.mock("@/components/articles/ArticleInteractions", () => ({ ArticleInteractions: () => null }));

import { Route as ArticleRoute } from "@/routes/artykuly.$slug";
import { Route as EpisodeRoute } from "@/routes/podcast.$slug";
import { Route as MeetingRoute } from "@/routes/spotkania.$slug";

const root = createRootRouteWithContext<{ queryClient: QueryClient }>()({ component: Outlet });
const routes = [
  ["/artykuly/$slug", ArticleRoute], ["/podcast/$slug", EpisodeRoute], ["/spotkania/$slug", MeetingRoute],
] as const;
// The generated route tree does the same wiring; only these three routes are mounted here.
const mounted = routes.map(([path, route]) => (route as unknown as { update: (o: object) => unknown }).update({ id: path, path, getParentRoute: () => root }));
const routeTree = root.addChildren(mounted as never);

async function open(url: string) {
  const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  // Typed loosely on purpose: the app's registered router type describes the full generated tree.
  const router = createRouter({ routeTree, history: createMemoryHistory({ initialEntries: [url] }), context: { queryClient } } as never) as unknown as AnyRouter;
  await router.load();
  const html = () => renderToString(<QueryClientProvider client={queryClient}><RouterProvider router={router} /></QueryClientProvider>);
  const status = () => router.state.matches.at(-1)?.status;
  return { router, html, status };
}

const inShell = (html: string) => html.includes('data-testid="site-header"') && html.includes('data-testid="site-footer"');
const article = { id: "a1", slug: "pierwszy", title: "Tekst testowy", excerpt: "Zajawka", category: null, cover: null, cover_alt: "", author_name: "Autor", reading_minutes: 1, published_at: "2026-01-01T10:00:00Z", updated_at: "2026-01-01T10:00:00Z", sections: [], seo_title: "", seo_description: "", reflection_question: "", discussion_question: "" };

// One row per detail route: how its read is answered, and the texts each outcome must show.
const cases = [
  {
    name: "article", url: "/artykuly/pierwszy", errorTitle: "Nie udało się wczytać artykułu", missing: "Nie znaleziono artykułu", back: 'href="/artykuly"',
    fail: () => articleRead.mockResolvedValue({ data: null, error: { message: "fetch failed" } }),
    none: () => articleRead.mockResolvedValue({ data: null, error: null }),
    malformed: () => articleRead.mockResolvedValue({ data: { error: "internal_error" }, error: null }),
    ok: () => articleRead.mockResolvedValue({ data: article, error: null }), okText: "Tekst testowy",
  },
  {
    name: "podcast episode", url: "/podcast/odcinek-1", errorTitle: "Nie udało się wczytać odcinka", missing: "Nie znaleziono odcinka", back: 'href="/podcast"',
    fail: () => invoke.mockImplementation((_fn: string, o: { body: { action: string } }) => Promise.resolve(o.body.action === "getEpisode" ? { data: null, error: { message: "Failed to send a request to the Edge Function" } } : { data: [], error: null })),
    none: () => invoke.mockResolvedValue({ data: null, error: null }),
    malformed: () => invoke.mockImplementation((_fn: string, o: { body: { action: string } }) => Promise.resolve({ data: o.body.action === "getEpisode" ? { message: "internal" } : [], error: null })),
  },
  {
    name: "meeting", url: "/spotkania/spotkanie-1", errorTitle: "Nie udało się wczytać spotkania", missing: "Nie znaleziono spotkania", back: 'href="/spotkania"',
    fail: () => invoke.mockResolvedValue({ data: null, error: { message: "Failed to send a request to the Edge Function" } }),
    none: () => invoke.mockResolvedValue({ data: null, error: null }),
    malformed: () => invoke.mockResolvedValue({ data: ["not", "a", "meeting"], error: null }),
  },
];

beforeEach(() => { invoke.mockReset(); articleRead.mockReset(); });

describe.each(cases)("detail route: $name", (c) => {
  it("shows the load-error view with header, footer, retry and a way back when the read fails", async () => {
    c.fail();
    const page = await open(c.url);
    expect(page.status()).toBe("error");
    const html = page.html();
    expect(inShell(html)).toBe(true);
    expect(html).toContain(c.errorTitle);
    expect(html).toContain("Spróbuj ponownie");
    expect(html).toContain(c.back);
    expect(html).not.toContain(c.missing);
  });

  it("treats a malformed response as a failed read, not as a missing record", async () => {
    c.malformed();
    const html = (await open(c.url)).html();
    expect(html).toContain(c.errorTitle);
    expect(html).not.toContain(c.missing);
  });

  it("shows not-found, without a retry, when the record is not published", async () => {
    c.none();
    const html = (await open(c.url)).html();
    expect(inShell(html)).toBe(true);
    expect(html).toContain(c.missing);
    expect(html).not.toContain(c.errorTitle);
    expect(html).not.toContain("Spróbuj ponownie");
  });

  it("leaves the error view after a retry once the read succeeds again", async () => {
    c.fail();
    const page = await open(c.url);
    expect(page.status()).toBe("error");
    c.none();
    await page.router.invalidate();
    expect(page.status()).not.toBe("error");
    const html = page.html();
    expect(html).toContain(c.missing);
    expect(html).not.toContain(c.errorTitle);
  });
});

describe("detail route: article content", () => {
  it("renders the article when the read succeeds", async () => {
    eq.mockClear(); lte.mockClear();
    cases[0]!.ok!();
    const html = (await open("/artykuly/pierwszy")).html();
    expect(eq).toHaveBeenCalledWith("status", "published");
    expect(lte).toHaveBeenCalledWith("published_at", "now");
    expect(html).toContain("Tekst testowy");
    expect(html).not.toContain("Nie udało się wczytać artykułu");
  });
});
