import { existsSync, readFileSync } from "node:fs";
import { beforeEach, describe, expect, it, vi } from "vitest";

const invoke = vi.hoisted(() => vi.fn());
vi.mock("@/integrations/supabase/client", () => ({
  supabase: { functions: { invoke } },
}));

import {
  adminCreateLibraryUpload,
  adminFinalizeLibraryUpload,
  adminGetLibraryItem,
  adminLibraryCoverUrl,
  adminLibraryFileUrl,
  adminListLibrary,
  adminRemoveLibraryFile,
  adminRetryWatermark,
  adminSaveLibraryItem,
  adminSetLibraryStatus,
  getLibraryFileUrl,
} from "./api/library";
import {
  adminEraseLibraryRequest,
  adminListLibraryRequests,
  redeemFreeMaterial,
  requestFreeMaterial,
} from "./api/library-delivery";

const adminActions = [
  "adminListLibrary",
  "adminGetLibraryItem",
  "adminSaveLibraryItem",
  "adminSetLibraryStatus",
  "adminCreateLibraryUpload",
  "adminFinalizeLibraryUpload",
  "adminRetryWatermark",
  "adminLibraryFileUrl",
  "adminRemoveLibraryFile",
  "getLibraryFileUrl",
  "adminLibraryCoverUrl",
] as const;

const deliveryActions = [
  "requestFreeMaterial",
  "redeemFreeMaterial",
  "adminListLibraryRequests",
  "adminEraseLibraryRequest",
] as const;

beforeEach(() => {
  invoke.mockReset();
  // Mock answers in the shape each action returns; the adapters reject any other shape.
  const signed = "https://backend.example/storage/v1/object/sign/library-files/files/item/copy-tnb.pdf?token=mock";
  const answers: Record<string, unknown> = {
    adminListLibrary: [], adminGetLibraryItem: { item: { id: "11111111-1111-4111-8111-111111111111" }, content: {} },
    adminSaveLibraryItem: { id: "11111111-1111-4111-8111-111111111111" }, adminCreateLibraryUpload: { path: "files/item/a.pdf", token: "upload-token" },
    adminFinalizeLibraryUpload: { path: null, watermark: { status: "ready" } }, adminRetryWatermark: { status: "ready" },
    adminLibraryFileUrl: { url: signed }, getLibraryFileUrl: { url: signed }, adminLibraryCoverUrl: { url: null },
    requestFreeMaterial: { mode: "email" }, redeemFreeMaterial: { status: "unavailable" }, adminListLibraryRequests: [],
  };
  invoke.mockImplementation(async (_name: string, options: { body: { action?: string } }) => ({
    data: answers[options.body.action ?? ""] ?? { ok: true }, error: null,
  }));
});

describe("library SPA adapter contracts", () => {
  it("removes migrated TanStack Start library handlers and PDF helpers", () => {
    for (const path of [
      "./library.functions.ts",
      "./library-delivery.functions.ts",
      "./library/pdf.server.ts",
      "./library/watermark.server.ts",
      "./library/watermark-logo.server.ts",
    ]) {
      expect(existsSync(new URL(path, import.meta.url))).toBe(false);
    }
  });
  it("keeps every admin action in the Edge Function", () => {
    const edge = readFileSync(new URL("../../supabase/functions/tnb-library-admin/index.ts", import.meta.url), "utf8");

    for (const action of adminActions) {
      expect(edge).toContain('input.action === "' + action + '"');
    }
  });

  it("routes all admin operations through tnb-library-admin with their action and data", async () => {
    const data = { id: "11111111-1111-4111-8111-111111111111", probe: "library-contract" };
    await Promise.all([
      adminListLibrary({ data }), adminGetLibraryItem({ data }), adminSaveLibraryItem({ data }),
      adminSetLibraryStatus({ data }), adminCreateLibraryUpload({ data }), adminFinalizeLibraryUpload({ data }),
      adminRetryWatermark({ data }), adminLibraryFileUrl({ data }), adminRemoveLibraryFile({ data }),
      getLibraryFileUrl({ data }), adminLibraryCoverUrl({ data }),
    ]);

    expect(invoke).toHaveBeenCalledTimes(adminActions.length);
    for (const action of adminActions) {
      expect(invoke).toHaveBeenCalledWith("tnb-library-admin", {
        body: { action, data },
      });
    }
  });

  it("keeps every free-delivery action in the Edge Function", () => {
    const edge = readFileSync(new URL("../../supabase/functions/tnb-library-delivery/index.ts", import.meta.url), "utf8");

    for (const action of deliveryActions) {
      expect(edge).toContain('action: z.literal("' + action + '")');
      if (action === "requestFreeMaterial" || action === "redeemFreeMaterial") {
        expect(edge).toContain('if (input.action === "' + action + '")');
      }
    }
  });

  it("routes free-delivery and request-history operations through tnb-library-delivery", async () => {
    const data = { probe: "delivery-contract" };
    await Promise.all([
      requestFreeMaterial({ data: { slug: "material", firstName: "Jan", lastName: "Kowalski", email: "jan@example.com", consent: true, elapsedMs: 3000 } }),
      redeemFreeMaterial({ data: { token: "x".repeat(32) } }),
      adminListLibraryRequests({ data: { itemId: null, email: "", mode: null, status: null } }),
      adminEraseLibraryRequest({ data: { id: "11111111-1111-4111-8111-111111111111" } }),
    ]);

    expect(invoke).toHaveBeenCalledTimes(deliveryActions.length);
    for (const action of deliveryActions) {
      expect(invoke).toHaveBeenCalledWith("tnb-library-delivery", {
        body: { action, data: expect.any(Object) },
      });
    }
  });

  it("keeps admin operations behind server-verified admin role checks", () => {
    const adminEdge = readFileSync(new URL("../../supabase/functions/tnb-library-admin/index.ts", import.meta.url), "utf8");
    const deliveryEdge = readFileSync(new URL("../../supabase/functions/tnb-library-delivery/index.ts", import.meta.url), "utf8");

    expect(adminEdge).toContain('roleCheck(s, user.id, "admin")');
    expect(adminEdge).not.toContain('rpc("has_role"');
    expect(adminEdge.indexOf("const actor = await requireAdmin(s, req)")).toBeGreaterThan(adminEdge.indexOf('if (input.action === "getLibraryFileUrl")'));
    expect(deliveryEdge).toContain('roleCheck(s, user.id, "admin")');
    expect(deliveryEdge).not.toContain('rpc("has_role"');
    expect(deliveryEdge.indexOf("const actor = await requireAdmin(s, req)")).toBeGreaterThan(deliveryEdge.indexOf('if (input.action === "redeemFreeMaterial")'));
  });

  it("checks direct-download entitlement as the caller before issuing a service-role signed URL", () => {
    const edge = readFileSync(new URL("../../supabase/functions/tnb-library-admin/index.ts", import.meta.url), "utf8");
    const direct = edge.slice(edge.indexOf('if (input.action === "getLibraryFileUrl")'), edge.indexOf("const actor = await requireAdmin"));
    expect(direct).toContain('client.rpc("library_can_read", { _item: item.id })');
    expect(direct).toContain('s.storage.from(BUCKET).createSignedUrl(content.file_path, 300)');
    expect(direct.indexOf('client.rpc("library_can_read"')).toBeLessThan(direct.indexOf("createSignedUrl"));
  });

  it("binds redemption to a hashed token and the item recorded on its request", () => {
    const edge = readFileSync(new URL("../../supabase/functions/tnb-library-delivery/index.ts", import.meta.url), "utf8");
    const redeem = edge.slice(edge.indexOf('if (input.action === "redeemFreeMaterial")'), edge.indexOf("const actor = await requireAdmin"));
    expect(redeem).toContain('const hash = await hashFreeMaterialToken(input.data.token);');
    expect(redeem).toContain('.or("token_hash.eq." + hash + ",browser_token_hash.eq." + hash)');
    // Stored and looked-up hashes come from the same helper; no undefined helper or constant is referenced.
    expect(edge).toContain('browser_token_hash: mode === "form_download" ? await hashFreeMaterialToken(token) : null');
    expect(edge).toContain('token_hash: await hashFreeMaterialToken(mailToken), token_expires_at: expires, ip_hash: ipHash');
    expect(edge).toContain('import { createFreeMaterialToken, hashFreeMaterialToken } from "./token.ts";');
    expect(edge).toContain('hours: FREE_MATERIAL_TTL_HOURS[mode]');
    expect(edge).toContain('waznosc_linku: (input.hours ?? FREE_MATERIAL_TTL_HOURS.email) + " godziny"');
    expect(edge).not.toMatch(/\bsha256\(|\bTTL_H\b/);
    expect(redeem).toContain("request.item_id");
    expect(redeem).toContain('resolveLibraryFilePath(content, "public")');
    expect(redeem).toContain("createSignedUrl(publicFilePath, 300");
    expect(redeem).not.toContain("input.data.itemId");
  });

  it("keeps the TNB watermark logo as a PNG asset in the Edge runtime", () => {
    const edge = readFileSync(new URL("../../supabase/functions/tnb-library-admin/watermark-logo.ts", import.meta.url), "utf8");
    const encoded = edge.match(/TNB_LOGO_PNG_BASE64\s*=\s*["']([^"']+)["']/)?.[1] ?? null;
    expect(encoded).not.toBeNull();
    expect(encoded).toMatch(/^iVBORw0KGgo/);
  });

  it("uses the shared PDF watermark policy in the Edge Function", () => {
    const edge = readFileSync(new URL("../../supabase/functions/tnb-library-admin/index.ts", import.meta.url), "utf8");
    const policy = readFileSync(new URL("../../supabase/functions/tnb-library-admin/watermark-policy.ts", import.meta.url), "utf8");
    expect(edge).toContain('from "./watermark-policy.ts"');
    expect(policy).toContain("sizeMm: 8, rightMm: 4, bottomMm: 3");
    expect(policy).toContain('TATA NA BACZNOŚCI — znak wodny TNB');
    expect(policy).toContain("WATERMARK_MIN_PAGE_WIDTH_MM = 60");
    expect(policy).toContain("getWatermarkPlacement");
  });

  it("rejects an empty Edge response", async () => {
    invoke.mockResolvedValueOnce({ data: null, error: null });
    await expect(adminListLibrary({ data: {} })).rejects.toThrow("pustą odpowiedź");
  });

  it("does not turn a failed Edge invocation into a successful library result", async () => {
    const failure = Object.assign(new Error("Edge Function returned a non-2xx status code"), { context: Response.json({ message: "Brak uprawnień administratora." }, { status: 403 }) });
    invoke.mockResolvedValueOnce({ data: null, error: failure });
    await expect(adminListLibrary({ data: {} })).rejects.toThrow("Brak uprawnień administratora.");
  });

  it("preserves uploaded cover images byte-for-byte by storing the uploaded object directly", () => {
    const edge = readFileSync(new URL("../../supabase/functions/tnb-library-admin/index.ts", import.meta.url), "utf8");
    const finalize = edge.slice(edge.indexOf('if (input.action === "adminFinalizeLibraryUpload")'), edge.indexOf('if (input.action === "adminRetryWatermark")'));
    expect(finalize).toContain('if (d.target === "cover")');
    expect(finalize).toContain('update({ cover_url: d.path })');
    expect(finalize).not.toContain("sharp");
    expect(finalize).not.toContain("canvas");
    expect(finalize).not.toContain("embedPng");
    expect(finalize).not.toContain("watermarkPdf");
    expect(finalize).toContain('return { path: d.path, watermark: null }');
  });

  it("retains the original PDF object and creates a separate marked derivative", () => {
    const edge = readFileSync(new URL("../../supabase/functions/tnb-library-admin/index.ts", import.meta.url), "utf8");
    const process = edge.slice(edge.indexOf("async function processPdf"), edge.indexOf("const Id = z.string().uuid()"));
    expect(process).toContain("original_path: input.originalPath");
    expect(process).toContain("readOriginal: async () =>");
    expect(process).toContain('download(input.originalPath)');
    expect(process).toContain("transform: async (bytes) =>");
    expect(process).toContain('input.premarked ? bytes : await watermarkPdf(bytes)');
    expect(process).toContain("uploadFinal: async (bytes) =>");
    expect(process).toContain('const path = "files/" + itemId + "/"');
    expect(process).toContain(".upload(path, bytes");
    expect(process).toContain("attachFinal: async (path) =>");
    expect(process).toContain("file_path: path");
    expect(process).not.toContain('upload(input.originalPath');
  });

  it("keeps supported image MIME types in the shared Edge upload policy", () => {
    const edge = readFileSync(new URL("../../supabase/functions/tnb-library-admin/index.ts", import.meta.url), "utf8");
    const policy = readFileSync(new URL("../../supabase/functions/tnb-library-admin/upload-policy.ts", import.meta.url), "utf8");
    expect(edge).toContain('./upload-policy.ts');
    for (const type of ["image/jpeg", "image/png", "image/webp"]) {
      expect(policy).toContain('"'+type+'"');
    }
  });

});


describe("library browser column privileges", () => {
  const migration = readFileSync(new URL("../../supabase/migrations/20261216173000_library_browser_column_privileges.sql", import.meta.url), "utf8");
  const api = readFileSync(new URL("./library.ts", import.meta.url), "utf8");

  it("uses the generated reader-safe file flag instead of selecting Storage paths", () => {
    expect(api).toContain('.select("body, has_file, file_name, external_url")');
    expect(api).toContain("has_file: r.has_file === true");
    expect(api).not.toContain("file_path");
    expect(api).not.toContain("original_path");
  });

  it("revokes table-wide reads while retaining only the public catalogue columns", () => {
    expect(migration).toContain("REVOKE SELECT ON TABLE public.library_items FROM anon, authenticated");
    expect(migration).not.toMatch(/GRANT SELECT\\s*\\([^)]*payment_product_id[^)]*\\)\\s*ON public\\.library_items/);
    expect(migration).toContain("price_amount");
    expect(migration).toContain("free_delivery");
    expect(migration).toContain("reader_value");
  });

  it("exposes only the reader-safe content projection to browser roles", () => {
    expect(migration).toContain("GENERATED ALWAYS AS (file_path IS NOT NULL) STORED");
    expect(migration).toContain("item_id, body, file_name, external_url, updated_at, has_file");
    expect(migration).toContain("REVOKE SELECT ON TABLE public.library_item_content FROM anon, authenticated");
    for (const column of ["file_path", "original_path", "watermark_status", "watermark_error", "watermark_source", "pdf_generated_at"]) {
      expect(migration).not.toMatch(new RegExp("GRANT SELECT\\s*\\([^)]*" + column + "[^)]*\\)\\s*ON public\\.library_item_content"));
    }
  });
});


describe("form-delivered library content access", () => {
  it("denies browser content reads for form and email delivery while preserving direct public reads", () => {
    const migration = readFileSync(new URL("../../supabase/migrations/20261216190000_library_form_body_access.sql", import.meta.url), "utf8");
    expect(migration).toContain("i.access = 'public'");
    expect(migration).toContain("coalesce(i.free_delivery, 'direct') = 'direct'");
    expect(migration).toContain("public.has_role(auth.uid(), 'admin')");
    expect(migration).toContain("public.has_role(auth.uid(), 'premium')");
    expect(migration).not.toContain("public.library_orders");
  });

  it("keeps the form redemption UI visible when RLS correctly hides the content row", () => {
    const route = readFileSync(new URL("../routes/biblioteka.$slug.tsx", import.meta.url), "utf8");
    expect(route).toContain('!content && it.access === "public" && it.free_delivery !== "direct" && !preview');
    expect(route).toContain('<FreeMaterialPanel slug={it.slug} mode={it.free_delivery as "form_download" | "email"} />');
  });
});
