import { legalDigest } from "./legal-approval.ts";
import { persistLegalPublication, type LegalPublicationStore } from "./legal-publish.ts";
import type { PageDraft } from "./pages.ts";

function assertEquals(actual: unknown, expected: unknown) {\n  if (JSON.stringify(actual) !== JSON.stringify(expected)) throw new Error(`Expected ${JSON.stringify(expected)}, received ${JSON.stringify(actual)}`);\n}\n\nconst fields: PageDraft = {
  slug: "regulamin", title: "Regulamin", intro: "Wprowadzenie",
  sections: [{
    id: "section1", kind: "text", eyebrow: "", layout: "right", display: "full",
    decorative: false, heading: "Warunki", body: "Treść dokumentu.", image: null,
    imageAlt: "", caption: "", quoteAuthor: "", buttons: [], items: [],
  }],
  seo_title: "", seo_description: "",
};
const base = {
  pageId: "page-1", actorId: "admin-1", expectedUpdatedAt: "version-a",
  versionId: "version-1", publishedAt: "2026-11-28T12:00:00.000Z", fields,
};
function store(overrides: Partial<LegalPublicationStore> = {}) {
  const calls: string[] = [];
  const implementation: LegalPublicationStore = {
    insertVersion: async () => { calls.push("version"); return { data: { id: "version-1" } }; },
    insertApproval: async () => { calls.push("approval"); return { data: { id: "event-1" } }; },
    publishPage: async (_patch, expected) => { calls.push("publish:" + expected); return { data: { id: "page-1" } }; },
    logPublished: async () => { calls.push("published-event"); },
    ...overrides,
  };
  return { calls, implementation };
}

Deno.test("publishes only after version and exact approval audit are persisted", async () => {
  const { calls, implementation } = store();
  const digest = await legalDigest(fields);
  const result = await persistLegalPublication({ ...base, expectedDigest: digest }, implementation);
  assertEquals(result.ok, true);
  assertEquals(calls, ["version", "approval", "publish:version-a", "published-event"]);
});

Deno.test("rejects a stale digest before any persistence side effect", async () => {
  const { calls, implementation } = store();
  const result = await persistLegalPublication({ ...base, expectedDigest: "0".repeat(64) }, implementation);
  assertEquals(result, { ok: false, reason: "digest_mismatch" });
  assertEquals(calls, []);
});

Deno.test("fails closed when the immutable version cannot be stored", async () => {
  const { calls, implementation } = store({ insertVersion: async () => { calls.push("version"); return { error: new Error("db") }; } });
  const result = await persistLegalPublication({ ...base, expectedDigest: await legalDigest(fields) }, implementation);
  assertEquals(result, { ok: false, reason: "version_insert_failed" });
  assertEquals(calls, ["version"]);
});

Deno.test("does not publish when the approval audit cannot be stored", async () => {
  const { calls, implementation } = store({ insertApproval: async () => { calls.push("approval"); return { error: new Error("db") }; } });
  const result = await persistLegalPublication({ ...base, expectedDigest: await legalDigest(fields) }, implementation);
  assertEquals(result, { ok: false, reason: "approval_log_failed" });
  assertEquals(calls, ["version", "approval"]);
});

Deno.test("optimistic concurrency conflict prevents successful publication", async () => {
  const { calls, implementation } = store({ publishPage: async (_patch, expected) => { calls.push("publish:" + expected); return { data: null }; } });
  const result = await persistLegalPublication({ ...base, expectedDigest: await legalDigest(fields) }, implementation);
  assertEquals(result, { ok: false, reason: "page_changed" });
  assertEquals(calls, ["version", "approval", "publish:version-a"]);
});
