import {
  listPageVersions,
  restorePageDraft,
  savePageDraft,
  type PageHistoryStore,
} from "./page-history.ts";
import type { PageDraft, PageVersion } from "./pages.ts";

const draft: PageDraft = {
  slug: "regulamin", title: "Regulamin", intro: "Wprowadzenie",
  sections: [], seo_title: "", seo_description: "",
};
const previous: PageDraft = { ...draft, intro: "Poprzedni szkic" };
const pageId = "page-1";
const actorId = "admin-1";
const savedAt = "2026-11-30T10:00:00.000Z";

function createStore(overrides: Partial<PageHistoryStore> = {}) {
  const calls: Array<{ name: string; args: unknown[] }> = [];
  const implementation: PageHistoryStore = {
    insertVersion: async (row) => { calls.push({ name: "insertVersion", args: [row] }); return { data: null }; },
    updateDraft: async (id, value, at) => { calls.push({ name: "updateDraft", args: [id, value, at] }); return { data: null }; },
    findVersion: async (id, versionId) => {
      calls.push({ name: "findVersion", args: [id, versionId] });
      return { data: { snapshot: previous } };
    },
    listVersions: async (id, limit) => {
      calls.push({ name: "listVersions", args: [id, limit] });
      return { data: [] };
    },
    ...overrides,
  };
  return { calls, implementation };
}

Deno.test("saving a versioned draft records the requested page and actor before updating only draft fields", async () => {
  const { calls, implementation } = createStore();
  const result = await savePageDraft(
    { pageId, actorId, draft, savedAt, saveVersion: true },
    implementation,
  );
  if (!result.ok || result.savedAt !== savedAt) throw new Error("Draft save should succeed.");
  if (calls.map((call) => call.name).join(",") !== "insertVersion,updateDraft") {
    throw new Error("Version must be stored before the draft is changed.");
  }
  const row = calls[0].args[0] as Record<string, unknown>;
  if (row.page_id !== pageId || row.kind !== "draft" || row.created_by !== actorId || row.snapshot !== draft) {
    throw new Error("Draft history must retain the exact page, actor and snapshot.");
  }
  if (JSON.stringify(calls[1].args) !== JSON.stringify([pageId, draft, savedAt])) {
    throw new Error("Draft update must be scoped to the requested page and timestamp.");
  }
});

Deno.test("saving without a version does not create a history row", async () => {
  const { calls, implementation } = createStore();
  const result = await savePageDraft(
    { pageId, actorId, draft, savedAt, saveVersion: false },
    implementation,
  );
  if (!result.ok || calls.length !== 1 || calls[0].name !== "updateDraft") {
    throw new Error("A draft save without versioning must only update the draft.");
  }
});

Deno.test("a failed version insert prevents a versioned draft update", async () => {
  const { calls, implementation } = createStore({
    insertVersion: async () => { calls.push({ name: "insertVersion", args: [] }); return { error: new Error("db") }; },
  });
  const result = await savePageDraft(
    { pageId, actorId, draft, savedAt, saveVersion: true },
    implementation,
  );
  if (result.ok || result.reason !== "version_insert_failed") throw new Error("Version failure must be reported.");
  if (calls.some((call) => call.name === "updateDraft")) throw new Error("Draft must not change when its requested history row fails.");
});

Deno.test("a draft update failure is surfaced after the history snapshot is stored", async () => {
  const { calls, implementation } = createStore({
    updateDraft: async () => { calls.push({ name: "updateDraft", args: [] }); return { error: new Error("db") }; },
  });
  const result = await savePageDraft(
    { pageId, actorId, draft, savedAt, saveVersion: true },
    implementation,
  );
  if (result.ok || result.reason !== "draft_save_failed") throw new Error("Draft update failure must be reported.");
  if (!calls.some((call) => call.name === "insertVersion")) throw new Error("The attempted draft version should remain auditable.");
});

Deno.test("version listing is scoped to the page and capped at thirty rows", async () => {
  const { calls, implementation } = createStore();
  const result = await listPageVersions(pageId, implementation);
  if (!result.ok || result.versions.length !== 0) throw new Error("Expected an empty version list.");
  if (JSON.stringify(calls) !== JSON.stringify([{ name: "listVersions", args: [pageId, 30] }])) {
    throw new Error("Version listing must keep page scope and the thirty-row limit.");
  }
});

Deno.test("version listing fails closed on database errors", async () => {
  const { implementation } = createStore({
    listVersions: async () => ({ error: new Error("db") }),
  });
  const result = await listPageVersions(pageId, implementation);
  if (result.ok || result.reason !== "versions_read_failed") throw new Error("Version read errors must not return an empty success.");
});

Deno.test("restoring a version checks both page and version ids and stores restore history before changing the draft", async () => {
  const { calls, implementation } = createStore();
  const result = await restorePageDraft(
    { pageId, versionId: "version-1", actorId, restoredAt: savedAt },
    implementation,
  );
  if (!result.ok || result.draft !== previous) throw new Error("Expected the selected snapshot to be restored.");
  if (calls.map((call) => call.name).join(",") !== "findVersion,insertVersion,updateDraft") {
    throw new Error("Restore must read, preserve the restore snapshot, then update the draft.");
  }
  if (JSON.stringify(calls[0].args) !== JSON.stringify([pageId, "version-1"])) {
    throw new Error("Restore lookup must be scoped to both page and version.");
  }
  const row = calls[1].args[0] as Record<string, unknown>;
  if (row.page_id !== pageId || row.kind !== "restore" || row.created_by !== actorId || row.snapshot !== previous) {
    throw new Error("Restore history must preserve the selected snapshot and actor.");
  }
  if (JSON.stringify(calls[2].args) !== JSON.stringify([pageId, previous, savedAt])) {
    throw new Error("Restore must update only the draft of the selected page.");
  }
});

Deno.test("a missing or foreign version never changes the draft", async () => {
  const { calls, implementation } = createStore({
    findVersion: async (id, versionId) => {
      calls.push({ name: "findVersion", args: [id, versionId] });
      return { data: null };
    },
  });
  const result = await restorePageDraft(
    { pageId, versionId: "foreign-version", actorId, restoredAt: savedAt },
    implementation,
  );
  if (result.ok || result.reason !== "version_not_found") throw new Error("Missing versions must be rejected.");
  if (calls.length !== 1) throw new Error("A missing version must not be copied or restored.");
});

Deno.test("a restore history failure prevents changing the draft", async () => {
  const { calls, implementation } = createStore({
    insertVersion: async () => { calls.push({ name: "insertVersion", args: [] }); return { error: new Error("db") }; },
  });
  const result = await restorePageDraft(
    { pageId, versionId: "version-1", actorId, restoredAt: savedAt },
    implementation,
  );
  if (result.ok || result.reason !== "restore_history_failed") throw new Error("Restore history failure must be reported.");
  if (calls.some((call) => call.name === "updateDraft")) throw new Error("Draft must not change without restore history.");
});

Deno.test("a restore draft update failure is surfaced", async () => {
  const { calls, implementation } = createStore({
    updateDraft: async () => { calls.push({ name: "updateDraft", args: [] }); return { error: new Error("db") }; },
  });
  const result = await restorePageDraft(
    { pageId, versionId: "version-1", actorId, restoredAt: savedAt },
    implementation,
  );
  if (result.ok || result.reason !== "version_restore_failed") throw new Error("Restore update failure must be reported.");
});

const _versionTypeCheck: PageVersion["kind"] = "restore";
void _versionTypeCheck;
