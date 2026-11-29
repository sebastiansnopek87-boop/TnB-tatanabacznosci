import {
  assertLegalPublication,
  hasLegalContent,
  isLegalKey,
  legalReady,
} from "./legal-pages.ts";
import {
  approvalDetail,
  legalDigest,
  legalSnapshot,\n  isLegalApprovalVerified,
} from "./legal-approval.ts";
import type { PageDraft } from "./pages.ts";

const draft: PageDraft = {
  slug: "regulamin",
  title: "Regulamin",
  intro: "",
  sections: [{
    id: "section1",
    kind: "text",
    eyebrow: "",
    layout: "right",
    display: "full",
    decorative: false,
    heading: "Warunki",
    body: "Treść dokumentu.",
    image: null,
    imageAlt: "",
    caption: "",
    quoteAuthor: "",
    buttons: [],
    items: [],
  }],
  seo_title: "",
  seo_description: "",
};

Deno.test("legal keys are explicit and unknown pages are not legal documents", () => {
  for (const key of ["regulamin", "polityka-prywatnosci", "polityka-cookies"]) {
    if (!isLegalKey(key)) throw new Error(`Expected ${key} to be a legal key.`);
  }
  if (isLegalKey("o-tnb")) throw new Error("Ordinary content page must not be treated as a legal document.");
  if (isLegalKey(null)) throw new Error("Null key must not be treated as a legal document.");
});

Deno.test("legal publication requires visible substantive text", () => {
  if (!hasLegalContent(draft.sections)) throw new Error("Visible section body should count as legal content.");
  if (hasLegalContent([])) throw new Error("Empty sections must not count as legal content.");
  if (hasLegalContent([{ ...draft.sections[0], hidden: true }])) {
    throw new Error("Hidden section content must not count as legal content.");
  }
  if (hasLegalContent([{ ...draft.sections[0], body: " ", items: [] }])) {
    throw new Error("Whitespace-only body must not count as legal content.");
  }
  if (!hasLegalContent([{ ...draft.sections[0], body: "", items: [{ title: "Punkt", body: "Treść punktu" }] }])) {
    throw new Error("Visible item body should count as legal content.");
  }
});

Deno.test("legal publication requires explicit approval for legal keys only", () => {
  let rejectedEmpty = false;
  try {
    assertLegalPublication("regulamin", [], true);
  } catch {
    rejectedEmpty = true;
  }
  if (!rejectedEmpty) throw new Error("Empty legal document must be rejected.");

  let rejectedUnconfirmed = false;
  try {
    assertLegalPublication("regulamin", draft.sections, false);
  } catch {
    rejectedUnconfirmed = true;
  }
  if (!rejectedUnconfirmed) throw new Error("Unconfirmed legal document must be rejected.");

  assertLegalPublication("regulamin", draft.sections, true);
  assertLegalPublication("o-tnb", [], false);
});

Deno.test("a legal page is ready only when key, publication, approval and content all match", () => {
  const base = { system_key: "regulamin", status: "published", legal_approved: true, sections: draft.sections };
  if (!legalReady("regulamin", base)) throw new Error("Approved published legal content should be ready.");
  if (legalReady("regulamin", { ...base, status: "draft" })) throw new Error("Draft must not be ready.");
  if (legalReady("regulamin", { ...base, legal_approved: false })) throw new Error("Unapproved content must not be ready.");
  if (legalReady("regulamin", { ...base, system_key: "polityka-cookies" })) throw new Error("A different legal key must not match.");
  if (legalReady("regulamin", { ...base, sections: [] })) throw new Error("Empty legal content must not be ready.");
});

Deno.test("legal snapshots normalize legacy sections and approval digests are deterministic", async () => {
  const legacyDraft = { ...draft, sections: [{ kind: "text", body: "Treść" }] } as unknown as PageDraft;
  const normalized = legalSnapshot(legacyDraft);
  if (normalized.sections[0].hidden !== false || normalized.sections[0].optional !== false) {
    throw new Error("Legacy section defaults must be normalized before approval.");
  }

  const first = await legalDigest(draft);
  const reordered = await legalDigest({
    ...draft,
    sections: draft.sections.map((section) =>
      Object.fromEntries(Object.entries(section).reverse()) as typeof section
    ),
  });
  if (first !== reordered) throw new Error("Object key order must not change the approval digest.");

  const edited = await legalDigest({ ...draft, intro: "Zmieniona treść" });
  if (first === edited) throw new Error("An editable content change must invalidate the approval digest.");
});

Deno.test("approval audit detail binds a version id to its digest", () => {
  const detail = approvalDetail("version-123", "a".repeat(64));
  if (detail !== `legal-v1:version-123:${"a".repeat(64)}`) {
    throw new Error("Approval audit detail must include the exact version and digest.");
  }
});

Deno.test("public legal approval requires the exact version, digest, timestamp, page and actor", async () => {
  const digest = await legalDigest(draft);
  const publishedAt = "2026-11-28T12:00:00.000Z";
  const version = {
    id: "version-1", created_by: "admin-1",
    snapshot: { ...legalSnapshot(draft), _legal: { digest, publishedAt } },
  };
  const event = {
    type: "legal_document_approved", actor: "admin-1", object_kind: "page",
    object_id: "page-1", result: "ok", detail: approvalDetail("version-1", digest),
  };
  const base = { pageId: "page-1", page: draft, publishedAt, version, events: [event] };
  if (!await isLegalApprovalVerified(base)) throw new Error("Exact approval event should verify the publication.");
  if (await isLegalApprovalVerified({ ...base, events: [] })) throw new Error("Missing audit event must invalidate approval.");
  if (await isLegalApprovalVerified({ ...base, events: [{ ...event, actor: "other-admin" }] })) throw new Error("Different actor must not verify approval.");
  if (await isLegalApprovalVerified({ ...base, events: [{ ...event, object_id: "other-page" }] })) throw new Error("Different page must not verify approval.");
  if (await isLegalApprovalVerified({ ...base, events: [{ ...event, detail: approvalDetail("other-version", digest) }] })) throw new Error("Different version must not verify approval.");
  if (await isLegalApprovalVerified({ ...base, publishedAt: "2026-11-29T12:00:00.000Z" })) throw new Error("Different publication timestamp must not verify approval.");
  if (await isLegalApprovalVerified({ ...base, page: { ...draft, intro: "Changed" } })) throw new Error("Changed content must invalidate approval.");
  if (await isLegalApprovalVerified({ ...base, version: { ...version, created_by: null } })) throw new Error("Version without creator must not verify approval.");
});
