import { getPublicPage } from "./public-page.ts";
import { approvalDetail, legalDigest, legalSnapshot } from "./legal-approval.ts";
import type { PageDraft } from "./pages.ts";

const pageId = "page-1";
const actorId = "admin-1";
const publishedAt = "2026-11-28T12:00:00.000Z";
const draft: PageDraft = {
  slug: "regulamin", title: "Regulamin", intro: "Wprowadzenie",
  sections: [{
    id: "section1", kind: "text", eyebrow: "", layout: "right", display: "full",
    decorative: false, heading: "Warunki", body: "Treść dokumentu.", image: null,
    imageAlt: "", caption: "", quoteAuthor: "", buttons: [], items: [],
  }],
  seo_title: "", seo_description: "",
};
function makePage(overrides: Record<string, unknown> = {}) {
  return {
    id: pageId, slug: "regulamin", system_key: "regulamin",
    title: draft.title, intro: draft.intro, sections: draft.sections,
    seo_title: draft.seo_title, seo_description: draft.seo_description,
    published_at: publishedAt, updated_at: publishedAt, status: "published",
    ...overrides,
  };
}
function createDb(input: {
  pages?: Record<string, unknown>[];
  versions?: Record<string, unknown>[];
  events?: Record<string, unknown>[];
  versionError?: boolean;
  eventError?: boolean;
} = {}) {
  const tables: Record<string, Record<string, unknown>[]> = {
    site_pages: input.pages ?? [],
    site_page_versions: input.versions ?? [],
    admin_events: input.events ?? [],
  };
  const calls: string[] = [];
  const db = {
    from(table: string) {
      let rows = [...(tables[table] ?? [])];
      let limit = Number.POSITIVE_INFINITY;
      const query: Record<string, (...args: any[]) => any> = {
        select: (...args: unknown[]) => { calls.push(table + ".select"); return query; },
        eq: (key: string, value: unknown) => {
          calls.push(table + ".eq:" + key);
          rows = rows.filter((row) => row[key] === value);
          return query;
        },
        is: (key: string, value: unknown) => {
          calls.push(table + ".is:" + key);
          rows = rows.filter((row) => row[key] === value);
          return query;
        },
        contains: (_key: string, value: any) => {
          calls.push(table + ".contains");
          rows = rows.filter((row) =>
            row.snapshot?._legal?.digest === value._legal.digest &&
            row.snapshot?._legal?.publishedAt === value._legal.publishedAt
          );
          return query;
        },
        limit: (value: number) => { limit = value; return query; },
        maybeSingle: async () => ({
          data: rows[0] ?? null,
          error: null,
        }),
        then: (resolve: (value: unknown) => unknown, reject?: (reason: unknown) => unknown) =>
          Promise.resolve({
            data: table === "site_page_versions" && input.versionError ? null : rows.slice(0, limit),
            error: table === "site_page_versions" && input.versionError
              ? new Error("versions unavailable")
              : table === "admin_events" && input.eventError ? new Error("events unavailable") : null,
          }).then(resolve, reject),
      };
      return query;
    },
  };
  return { db, calls };
}

Deno.test("public system-page lookup returns only a published page with the exact system key", async () => {
  for (const key of ["regulamin", "polityka-prywatnosci", "polityka-cookies"]) {
    const row = makePage({ system_key: key, slug: key });
    const { db } = createDb({ pages: [row] });
    const result = await getPublicPage(db, { key });
    if (!result || result.system_key !== key || result.status !== "published") {
      throw new Error("Expected the published system page " + key + ".");
    }
  }
});

Deno.test("missing, draft and archived system pages are not publicly readable", async () => {
  for (const status of ["draft", "archived"]) {
    const { db } = createDb({ pages: [makePage({ status })] });
    if (await getPublicPage(db, { key: "regulamin" }) !== null) {
      throw new Error(status + " legal page must not be public.");
    }
  }
  const { db } = createDb();
  if (await getPublicPage(db, { key: "regulamin" }) !== null) throw new Error("Missing page must return null.");
});

Deno.test("slug lookup excludes all system pages and no-selector lookup returns null", async () => {
  const { db, calls } = createDb({ pages: [makePage({ slug: "regulamin", system_key: "regulamin" })] });
  if (await getPublicPage(db, { slug: "regulamin" }) !== null) {
    throw new Error("A system page must not be reachable through the ordinary slug route.");
  }
  if (calls.join(",") !== "site_pages.select,site_pages.eq:status,site_pages.eq:slug,site_pages.is:system_key") {
    throw new Error("Ordinary slug lookup must include the system_key IS NULL restriction.");
  }
  if (await getPublicPage(db, {}) !== null) throw new Error("A lookup without a key or slug must return null.");
});

Deno.test("legal approval is true only for a matching immutable version and audit event", async () => {
  const digest = await legalDigest(draft);
  const version = {
    id: "version-1", created_by: actorId,
    snapshot: { ...legalSnapshot(draft), _legal: { digest, publishedAt } },
  };
  const event = {
    type: "legal_document_approved", actor: actorId, object_kind: "page",
    object_id: pageId, result: "ok", detail: approvalDetail(version.id, digest),
  };
  const { db, calls } = createDb({ pages: [makePage()], versions: [version], events: [event] });
  const result = await getPublicPage(db, { key: "regulamin" });
  if (!result?.legal_approved) throw new Error("The exact matching approval must be publicly verified: " + JSON.stringify({ result, calls, digest, version, event }));
});

Deno.test("legal page fails closed without an exact approval event or matching snapshot", async () => {
  const digest = await legalDigest(draft);
  const version = {
    id: "version-1", created_by: actorId,
    snapshot: { ...legalSnapshot(draft), _legal: { digest, publishedAt } },
  };
  const { db: noEventDb } = createDb({ pages: [makePage()], versions: [version] });
  const noEvent = await getPublicPage(noEventDb, { key: "regulamin" });
  if (noEvent?.legal_approved !== false) throw new Error("Missing approval event must fail closed.");

  const { db: wrongSnapshotDb } = createDb({
    pages: [makePage({ intro: "Zmodyfikowana treść" })],
    versions: [version],
    events: [{
      type: "legal_document_approved", actor: actorId, object_kind: "page",
      object_id: pageId, result: "ok", detail: approvalDetail(version.id, digest),
    }],
  });
  const wrongSnapshot = await getPublicPage(wrongSnapshotDb, { key: "regulamin" });
  if (wrongSnapshot?.legal_approved !== false) throw new Error("Changed public content must invalidate approval.");
});

Deno.test("database errors in version or audit lookup never grant legal approval", async () => {
  const digest = await legalDigest(draft);
  const version = {
    id: "version-1", created_by: actorId,
    snapshot: { ...legalSnapshot(draft), _legal: { digest, publishedAt } },
  };
  const { db: versionErrorDb } = createDb({ pages: [makePage()], versions: [version], versionError: true });
  const versionError = await getPublicPage(versionErrorDb, { key: "regulamin" });
  if (versionError?.legal_approved !== false) throw new Error("Version read failure must fail closed.");

  const { db: eventErrorDb } = createDb({ pages: [makePage()], versions: [version], eventError: true });
  const eventError = await getPublicPage(eventErrorDb, { key: "regulamin" });
  if (eventError?.legal_approved !== false) throw new Error("Audit read failure must fail closed.");
});

Deno.test("ordinary public pages do not query legal approval registries", async () => {
  const row = makePage({ slug: "o-tnb", system_key: "o-tnb" });
  const { db, calls } = createDb({ pages: [row] });
  const result = await getPublicPage(db, { key: "o-tnb" });
  if (!result || result.system_key !== "o-tnb") throw new Error("Ordinary system page should remain readable.");
  if (calls.some((call) => call.startsWith("site_page_versions") || call.startsWith("admin_events"))) {
    throw new Error("Ordinary pages must not query legal approval registries.");
  }
});
