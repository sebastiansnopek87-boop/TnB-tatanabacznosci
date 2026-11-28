import { approvalDetail, legalDigest, legalSnapshot } from "./legal-approval.ts";
import type { PageDraft } from "./pages.ts";

type DbResult = { data?: unknown; error?: unknown };
export type LegalPublicationInput = {
  pageId: string;
  actorId: string;
  expectedUpdatedAt: string;
  expectedDigest?: string;
  fields: PageDraft;
  versionId: string;
  publishedAt: string;
};
export type LegalPublicationStore = {
  insertVersion(row: Record<string, unknown>): Promise<DbResult>;
  insertApproval(row: Record<string, unknown>): Promise<DbResult>;
  publishPage(patch: Record<string, unknown>, expectedUpdatedAt: string): Promise<DbResult>;
  logPublished(detail: string): Promise<void>;
};
export type LegalPublicationResult =
  | { ok: true; digest: string; detail: string }
  | { ok: false; reason: "digest_mismatch" | "version_insert_failed" | "approval_log_failed" | "page_changed" };

export async function persistLegalPublication(
  input: LegalPublicationInput,
  store: LegalPublicationStore,
): Promise<LegalPublicationResult> {
  const digest = await legalDigest(input.fields);
  if (digest !== input.expectedDigest) return { ok: false, reason: "digest_mismatch" };

  const detail = approvalDetail(input.versionId, digest);
  const version = await store.insertVersion({
    id: input.versionId,
    page_id: input.pageId,
    kind: "publish",
    snapshot: { ...legalSnapshot(input.fields), _legal: { digest, publishedAt: input.publishedAt } },
    created_by: input.actorId,
  });
  if (version.error) return { ok: false, reason: "version_insert_failed" };

  const approval = await store.insertApproval({
    type: "legal_document_approved",
    actor: input.actorId,
    object_kind: "page",
    object_id: input.pageId,
    result: "ok",
    detail,
  });
  if (approval.error) return { ok: false, reason: "approval_log_failed" };

  const published = await store.publishPage({
    ...input.fields,
    draft: input.fields,
    draft_updated_at: input.publishedAt,
    status: "published",
    published_at: input.publishedAt,
  }, input.expectedUpdatedAt);
  if (published.error || !published.data) return { ok: false, reason: "page_changed" };

  await store.logPublished(detail);
  return { ok: true, digest, detail };
}
