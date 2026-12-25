import { existsSync, readFileSync } from "node:fs";
import { beforeEach, describe, expect, it, vi } from "vitest";

const { invoke, getSession } = vi.hoisted(() => ({ invoke: vi.fn(), getSession: vi.fn() }));
vi.mock("@/integrations/supabase/client", () => ({
  supabase: { auth: { getSession }, functions: { invoke } },
}));

import {
  adminCheckSlug, adminCreatePageUpload, adminGetPage, adminListPages, adminListVersions,
  adminPageImageUrls, adminPublishDraft, adminRestoreVersion, adminSaveDraft, adminSavePage,
  adminSetPageStatus, adminStartHomeDraft, getPublicPage,
} from "./api/pages";

import { bundledPageImageUrl, pageImageUrl } from "./pages";

const id = "00000000-0000-4000-8000-000000000002";
const versionId = "00000000-0000-4000-8000-000000000003";
const draft = {} as never;
const publicPage = { id, slug: "strona-testowa", system_key: null, title: "Strona testowa", intro: "", sections: [], seo_title: "", seo_description: "", published_at: null, updated_at: "2026-12-01T10:00:00Z" };

beforeEach(() => {
  invoke.mockReset().mockImplementation(async (_name: string, options: { body: { action: string } }) => ({
    data: options.body.action === "getPublicPage" ? publicPage : { ok: true }, error: null,
  }));
  getSession.mockReset().mockResolvedValue({ data: { session: { access_token: "admin-token" } }, error: null });
});

describe("pages SPA contract", () => {
  it("removes the migrated TanStack Start pages handler", () => {
    expect(existsSync(new URL("./pages.functions.ts", import.meta.url))).toBe(false);
  });
  it("routes public read and all twelve admin actions through tnb-pages", async () => {
    const save = {
      id, slug: "strona-testowa", title: "Strona testowa", intro: "Wprowadzenie",
      sections: [], seo_title: "SEO", seo_description: "Opis SEO",
    };
    await Promise.all([
      getPublicPage({ data: { slug: "strona-testowa" } }),
      adminListPages(),
      adminGetPage({ data: { id } }),
      adminCheckSlug({ data: { slug: "strona-testowa", id: null } }),
      adminSavePage({ data: save }),
      adminSetPageStatus({ data: { id, status: "published" } }),
      adminCreatePageUpload({ data: { id, type: "image/png", size: 1024 } }),
      adminPageImageUrls({ data: { id, names: ["cover.png"] } }),
      adminSaveDraft({ data: { id, draft, version: true } }),
      adminPublishDraft({ data: { id, legalConfirmed: true, expectedDigest: "a".repeat(64) } }),
      adminListVersions({ data: { id } }),
      adminRestoreVersion({ data: { id, versionId } }),
      adminStartHomeDraft({ data: { id, draft } }),
    ]);
    expect(invoke).toHaveBeenCalledTimes(13);
    expect(invoke).toHaveBeenCalledWith("tnb-pages", {
      body: { action: "getPublicPage", data: { slug: "strona-testowa" } },
    });
    for (const action of [
      "adminListPages", "adminGetPage", "adminCheckSlug", "adminSavePage", "adminSetPageStatus",
      "adminCreatePageUpload", "adminPageImageUrls", "adminSaveDraft", "adminPublishDraft",
      "adminListVersions", "adminRestoreVersion", "adminStartHomeDraft",
    ]) {
      expect(invoke).toHaveBeenCalledWith("tnb-pages", {
        body: expect.objectContaining({ action }),
        headers: { Authorization: "Bearer admin-token" },
      });
    }
  });

  it("serves bundled O TNB images in public and admin views without querying Storage for them", async () => {
    const aboutId = "bf449c3d-b94d-4eb5-8676-de05f7a6f00f";
    const file = "otnb-hero-v2.webp";
    expect(pageImageUrl(aboutId, file)).toBe("/otnb/" + file);
    expect(bundledPageImageUrl(id, file)).toBeUndefined();
    expect(bundledPageImageUrl(aboutId, "../" + file)).toBeUndefined();
    for (const name of [file, "otnb-why-v2.webp", "otnb-closing-v2.webp"]) {
      expect(existsSync(new URL("../../public/otnb/" + name, import.meta.url))).toBe(true);
    }
    invoke.mockResolvedValueOnce({ data: { "upload.webp": "signed-url" }, error: null });
    await expect(adminPageImageUrls({ data: { id: aboutId, names: [file, "upload.webp"] } })).resolves.toEqual({
      [file]: "/otnb/" + file, "upload.webp": "signed-url",
    });
    expect(invoke).toHaveBeenCalledWith("tnb-pages", {
      body: { action: "adminPageImageUrls", data: { id: aboutId, names: ["upload.webp"] } },
      headers: { Authorization: "Bearer admin-token" },
    });
    getSession.mockResolvedValueOnce({ data: { session: null }, error: null });
    await expect(adminPageImageUrls({ data: { id: aboutId, names: [file] } })).rejects.toThrow("Sesja wygasła");
  });

  it("serves only exact story placeholders for the correct page in public and admin previews", async () => {
    const storyId = "819e26a8-a942-485f-9cd2-41c9a2ae96d4";
    const files = ["mh-portrait-v2.webp", "mh-service-v2.webp", "mh-family-v2.webp", "mh-writing-v2.webp"];
    for (const file of files) {
      expect(pageImageUrl(storyId, file)).toBe("/moja-historia-media/" + file);
      expect(bundledPageImageUrl(id, file)).toBeUndefined();
      expect(existsSync(new URL("../../public/moja-historia-media/" + file, import.meta.url))).toBe(true);
    }
    expect(bundledPageImageUrl(storyId, "../" + files[0])).toBeUndefined();
    invoke.mockResolvedValueOnce({ data: { "upload.webp": "signed-url" }, error: null });
    await expect(adminPageImageUrls({ data: { id: storyId, names: [files[0]!, "upload.webp"] } })).resolves.toEqual({
      [files[0]!]: "/moja-historia-media/" + files[0], "upload.webp": "signed-url",
    });
    expect(invoke).toHaveBeenCalledWith("tnb-pages", {
      body: { action: "adminPageImageUrls", data: { id: storyId, names: ["upload.webp"] } },
      headers: { Authorization: "Bearer admin-token" },
    });
  });

  it("keeps public reads anonymous and blocks admin actions without a session", async () => {
    getSession.mockResolvedValueOnce({ data: { session: null }, error: null });
    await expect(getPublicPage({ data: { key: "home" } })).resolves.toEqual(publicPage);
    expect(invoke).toHaveBeenCalledWith("tnb-pages", { body: { action: "getPublicPage", data: { key: "home" } } });
    getSession.mockResolvedValueOnce({ data: { session: null }, error: null });
    await expect(adminListPages()).rejects.toThrow("Sesja wygasła");
    expect(invoke).toHaveBeenCalledTimes(1);
  });

  it("preserves Edge permission errors and validates publication safeguards", async () => {
    invoke.mockResolvedValueOnce({
      data: null,
      error: { message: "Edge failed", context: new Response(JSON.stringify({ message: "Brak uprawnień administratora." }), { status: 403 }) },
    });
    await expect(adminPublishDraft({ data: { id, legalConfirmed: true } })).rejects.toThrow("Brak uprawnień administratora.");
    const edge = readFileSync(new URL("../../supabase/functions/tnb-pages/index.ts", import.meta.url), "utf8");
    expect(edge).toContain("expectedDigest");
    expect(edge).toContain("legalConfirmed");
    expect(edge).toContain("requireAdmin(ctx)");
    expect(edge).toContain("DraftInput");
    expect(edge).toContain("adminListVersions");
  });

  it("keeps all Edge action schemas aligned", () => {
    const edge = readFileSync(new URL("../../supabase/functions/tnb-pages/index.ts", import.meta.url), "utf8");
    const actions = [
      "getPublicPage", "adminListPages", "adminGetPage", "adminCheckSlug", "adminSavePage",
      "adminSetPageStatus", "adminCreatePageUpload", "adminPageImageUrls", "adminSaveDraft",
      "adminPublishDraft", "adminListVersions", "adminRestoreVersion", "adminStartHomeDraft",
    ];
    for (const action of actions) {
      expect(edge).toContain('z.literal("' + action + '")');
      if (action === "getPublicPage") {
        expect(edge).toContain('if (parsed.data.action === "getPublicPage")');
      } else {
        expect(edge).toContain('case "' + action + '":');
      }
    }
  });
});
