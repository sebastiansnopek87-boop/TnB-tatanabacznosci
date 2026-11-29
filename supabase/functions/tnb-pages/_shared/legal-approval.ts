import { normalizeSections, type PageDraft } from "./pages.ts";

// Stable across JSONB key ordering; approval covers all public editable fields.
function canonical(value: unknown): string {
  if (Array.isArray(value)) return `[${value.map(canonical).join(",")}]`;
  if (value && typeof value === "object") return `{${Object.entries(value).filter(([, v]) => v !== undefined).sort(([a], [b]) => a.localeCompare(b)).map(([k, v]) => `${JSON.stringify(k)}:${canonical(v)}`).join(",")}}`;
  return JSON.stringify(value) ?? "null";
}
export function legalSnapshot(page: PageDraft): PageDraft {
  return { slug: page.slug, title: page.title, intro: page.intro, sections: normalizeSections(page.sections).map(s => ({ ...s, hidden: s.hidden ?? false, optional: s.optional ?? false })), seo_title: page.seo_title, seo_description: page.seo_description };
}
export async function legalDigest(page: PageDraft): Promise<string> {
  const bytes = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(canonical(legalSnapshot(page))));
  return Array.from(new Uint8Array(bytes), b => b.toString(16).padStart(2, "0")).join("");
}
export const approvalDetail = (versionId: string, digest: string) => `legal-v1:${versionId}:${digest}`;
export type LegalApprovalEvent = {
  type?: string;
  actor?: string | null;
  object_kind?: string | null;
  object_id?: string | null;
  result?: string | null;
  detail?: string | null;
};
export type LegalApprovalVersion = {
  id?: string;
  created_by?: string | null;
  snapshot?: PageDraft & { _legal?: { digest?: string; publishedAt?: string | null } };
};

// A publication is approved only by an event bound to the exact immutable version,
// content digest, page and approving administrator.
export async function isLegalApprovalVerified(input: {
  pageId: string;
  page: PageDraft;
  publishedAt: string | null;
  version: LegalApprovalVersion;
  events: LegalApprovalEvent[];
}): Promise<boolean> {
  const { version } = input;
  if (!version.id || !version.created_by || !version.snapshot) return false;
  const digest = await legalDigest(input.page);
  if (version.snapshot._legal?.digest !== digest ||
      version.snapshot._legal?.publishedAt !== input.publishedAt ||
      await legalDigest(version.snapshot) !== digest) return false;
  const detail = approvalDetail(version.id, digest);
  return input.events.some((event) =>
    event.type === "legal_document_approved" &&
    event.actor === version.created_by &&
    event.object_kind === "page" &&
    event.object_id === input.pageId &&
    event.result === "ok" &&
    event.detail === detail
  );
}
