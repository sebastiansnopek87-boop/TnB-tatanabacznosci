import type { PageDraft, PageVersion } from "./pages.ts";

type DbResult<T = unknown> = { data?: T | null; error?: unknown };

export type PageHistoryStore = {
  insertVersion(row: { page_id: string; kind: PageVersion["kind"]; snapshot: unknown; created_by: string }): Promise<DbResult>;
  updateDraft(pageId: string, draft: unknown, updatedAt: string): Promise<DbResult>;
  findVersion(pageId: string, versionId: string): Promise<DbResult<{ snapshot: PageDraft }>>;
  listVersions(pageId: string, limit: number): Promise<DbResult<PageVersion[]>>;
};

export type PageHistoryResult =
  | { ok: true; savedAt: string }
  | { ok: false; reason: "version_insert_failed" | "draft_save_failed" | "version_not_found" | "restore_history_failed" | "version_restore_failed" };

export async function savePageDraft(input: {
  pageId: string; actorId: string; draft: PageDraft; savedAt: string; saveVersion: boolean;
}, store: Pick<PageHistoryStore, "insertVersion" | "updateDraft">): Promise<PageHistoryResult> {
  if (input.saveVersion) {
    const version = await store.insertVersion({
      page_id: input.pageId, kind: "draft", snapshot: input.draft, created_by: input.actorId,
    });
    if (version.error) return { ok: false, reason: "version_insert_failed" };
  }
  const updated = await store.updateDraft(input.pageId, input.draft, input.savedAt);
  if (updated.error) return { ok: false, reason: "draft_save_failed" };
  return { ok: true, savedAt: input.savedAt };
}

export async function restorePageDraft(input: {
  pageId: string; versionId: string; actorId: string; restoredAt: string;
}, store: Pick<PageHistoryStore, "findVersion" | "insertVersion" | "updateDraft">): Promise<
  | { ok: true; draft: PageDraft }
  | { ok: false; reason: "version_not_found" | "restore_history_failed" | "version_restore_failed" }
> {
  const found = await store.findVersion(input.pageId, input.versionId);
  if (found.error || !found.data?.snapshot) return { ok: false, reason: "version_not_found" };
  const snapshot = found.data.snapshot;
  const history = await store.insertVersion({
    page_id: input.pageId, kind: "restore", snapshot, created_by: input.actorId,
  });
  if (history.error) return { ok: false, reason: "restore_history_failed" };
  const updated = await store.updateDraft(input.pageId, snapshot, input.restoredAt);
  if (updated.error) return { ok: false, reason: "version_restore_failed" };
  return { ok: true, draft: snapshot };
}

export async function listPageVersions(
  pageId: string,
  store: Pick<PageHistoryStore, "listVersions">,
): Promise<{ ok: true; versions: PageVersion[] } | { ok: false; reason: "versions_read_failed" }> {
  const result = await store.listVersions(pageId, 30);
  if (result.error || !result.data) return { ok: false, reason: "versions_read_failed" };
  return { ok: true, versions: result.data };
}
