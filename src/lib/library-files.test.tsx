import { readFileSync, readdirSync } from "node:fs";
import { renderToStaticMarkup } from "react-dom/server";
import { beforeEach, describe, expect, it, vi } from "vitest";

// MOCK: every backend answer in this file is a test double. Nothing is read from or written to
// a real database, bucket or function; "source contract" tests only read files of this repository.
const { invoke, rows, selected } = vi.hoisted(() => ({ invoke: vi.fn(), rows: vi.fn(), selected: [] as string[] }));
vi.mock("@/integrations/supabase/client", () => {
  const chain: Record<string, unknown> = {};
  for (const k of ["eq", "order", "limit", "or"]) chain[k] = () => chain;
  chain["select"] = (columns: string) => { selected.push(columns); return chain; };
  chain["maybeSingle"] = () => rows();
  return {
    supabase: {
      from: () => chain,
      functions: { invoke },
      auth: { getSession: () => Promise.resolve({ data: { session: { access_token: "mock-session" } }, error: null }) },
    },
  };
});

import { SignedDownloadLink } from "@/components/library/SignedDownloadLink";
import { adminLibraryCoverUrl, adminLibraryFileUrl, adminListLibrary, adminSaveLibraryItem, getLibraryFileUrl } from "./api/library";
import { adminListLibraryRequests, pickUpFreeMaterial, redeemFreeMaterial } from "./api/library-delivery";
import { getPurchasedMaterial, listMyPurchases } from "./api/orders";
import { getLibraryItem, toContent } from "./library";
import { LibraryApiError, SIGNED_URL_TTL_MS, SIGNED_URL_USABLE_MS, isFreeMaterialToken, isSignedFileUrl, isUrlFresh } from "./library-files";

const SIGNED = "https://backend.example/storage/v1/object/sign/library-files/files/item/copy-tnb.pdf?token=mock-signature";
const TOKEN = "t".repeat(43);
const id = "11111111-1111-4111-8111-111111111111";
const answer = (data: unknown) => invoke.mockResolvedValueOnce({ data, error: null });
// The shape the functions client gives a non-2xx answer: an error carrying the Response.
const refusal = (status: number, message: unknown) =>
  invoke.mockResolvedValueOnce({ data: null, error: Object.assign(new Error("Edge Function returned a non-2xx status code"), { context: Response.json({ message }, { status }) }) });
const unreachable = () => invoke.mockResolvedValueOnce({ data: null, error: new Error("Failed to send a request to the Edge Function") });
const edge = (name: string) => readFileSync(new URL(`../../supabase/functions/${name}`, import.meta.url), "utf8");

beforeEach(() => { invoke.mockReset(); rows.mockReset(); selected.length = 0; });

describe("signed file address (mock)", () => {
  it("accepts only an https address of a signed storage object", () => {
    expect(isSignedFileUrl(SIGNED)).toBe(true);
    for (const bad of [
      "files/item/copy-tnb.pdf", "originals/item/source.pdf", "http://backend.example/storage/v1/object/sign/library-files/a.pdf?token=x",
      "https://backend.example/storage/v1/object/sign/library-files/a.pdf", "https://backend.example/storage/v1/object/public/library-files/a.pdf?token=x",
      "javascript:alert(1)", "", null, undefined, 5, { url: SIGNED },
    ]) expect(isSignedFileUrl(bad)).toBe(false);
  });

  it("is offered for less than its lifetime and never before it was issued", () => {
    const issued = 1_000_000;
    expect(SIGNED_URL_USABLE_MS).toBeLessThan(SIGNED_URL_TTL_MS);
    expect(isUrlFresh(issued, issued)).toBe(true);
    expect(isUrlFresh(issued, issued + SIGNED_URL_USABLE_MS - 1)).toBe(true);
    expect(isUrlFresh(issued, issued + SIGNED_URL_USABLE_MS)).toBe(false);
    expect(isUrlFresh(issued, issued + SIGNED_URL_TTL_MS)).toBe(false);
    expect(isUrlFresh(issued, issued - 1)).toBe(false);
    expect(isUrlFresh(Number.NaN, issued)).toBe(false);
  });

  it("is a link while it works and a 'prepare again' button afterwards", () => {
    const fresh = renderToStaticMarkup(<SignedDownloadLink url={SIGNED} issuedAt={Date.now()} onRefresh={() => {}} />);
    expect(fresh).toContain(`href="${SIGNED.replace("&", "&amp;")}"`);
    expect(fresh).toMatch(/referrerpolicy="no-referrer"/i);
    const expired = renderToStaticMarkup(<SignedDownloadLink url={SIGNED} issuedAt={Date.now() - SIGNED_URL_TTL_MS} onRefresh={() => {}} />);
    expect(expired).not.toContain("mock-signature");
    expect(expired).not.toContain("<a ");
    expect(expired).toContain("Przygotuj plik ponownie");
  });
});

describe("reader download of a library file (mock)", () => {
  it("returns the signed address and nothing else on success", async () => {
    answer({ url: SIGNED });
    await expect(getLibraryFileUrl({ data: { slug: "material" } })).resolves.toEqual({ url: SIGNED });
    expect(invoke).toHaveBeenCalledWith("tnb-library-admin", { body: { action: "getLibraryFileUrl", data: { slug: "material" } } });
  });

  it.each([
    [401, "Sesja wygasła. Zaloguj się ponownie."],
    [403, "Nie masz dostępu do tego materiału."],
    [403, "Ten materiał odbierzesz po wypełnieniu krótkiego formularza."],
    [404, "Ten materiał nie ma pliku."],
  ])("passes on refusal %i with its message and opens no file", async (status, message) => {
    refusal(status, message);
    const error = await getLibraryFileUrl({ data: { slug: "cudzy-material-premium" } }).catch((e: unknown) => e);
    expect(error).toBeInstanceOf(LibraryApiError);
    expect(error).toMatchObject({ status, message });
  });

  it.each([
    ["a storage path", { url: "files/item/copy-tnb.pdf" }], ["an original path", { url: "originals/item/source.pdf" }],
    ["an http address", { url: SIGNED.replace("https:", "http:") }], ["no address", { ok: true }], ["a list", [SIGNED]], ["a script address", { url: "javascript:alert(1)" }],
  ])("treats %s as an invalid answer", async (_name, data) => {
    answer(data);
    await expect(getLibraryFileUrl({ data: { slug: "material" } })).rejects.toThrow("nieprawidłową odpowiedź");
  });

  it("explains a failed connection in Polish instead of the transport text", async () => {
    unreachable();
    const error = await getLibraryFileUrl({ data: { slug: "material" } }).catch((e: unknown) => e) as LibraryApiError;
    expect(error.status).toBeNull();
    expect(error.message).toContain("Nie udało się połączyć");
    expect(error.message).not.toContain("Edge Function");
  });

  it("does not show an internal server text to the reader", async () => {
    refusal(500, "sha256 is not defined");
    const hidden = await getLibraryFileUrl({ data: { slug: "material" } }).catch((e: unknown) => e) as LibraryApiError;
    expect(hidden.status).toBe(500);
    expect(hidden.message).not.toContain("sha256");
    refusal(500, "Nie udało się przygotować pliku.");
    await expect(getLibraryFileUrl({ data: { slug: "material" } })).rejects.toThrow("Nie udało się przygotować pliku.");
  });
});

describe("free material pickup (mock)", () => {
  it("sends only a token of the expected shape", async () => {
    expect(isFreeMaterialToken(TOKEN)).toBe(true);
    for (const bad of [undefined, null, "", "short", "x".repeat(101), "bad token with spaces 1234567", "../../../../etc/passwd/aaaaaa", 42]) {
      expect(await pickUpFreeMaterial(bad)).toEqual({ s: "invalid" });
    }
    expect(invoke).not.toHaveBeenCalled();
  });

  it("offers the file only for a signed address and records when it was issued", async () => {
    answer({ status: "ok", url: SIGNED, title: "Poradnik" });
    const before = Date.now();
    const ok = await pickUpFreeMaterial(TOKEN);
    expect(ok).toMatchObject({ s: "ok", url: SIGNED, title: "Poradnik" });
    expect(ok.s === "ok" && ok.issuedAt >= before && isUrlFresh(ok.issuedAt)).toBe(true);
    expect(invoke).toHaveBeenCalledWith("tnb-library-delivery", { body: { action: "redeemFreeMaterial", data: { token: TOKEN } } });
  });

  it.each(["invalid", "expired", "unavailable"] as const)("passes on the backend answer '%s' without an address", async (status) => {
    answer({ status, url: SIGNED });
    expect(await pickUpFreeMaterial(TOKEN)).toEqual({ s: status });
  });

  it.each([
    ["no status", { url: SIGNED }], ["ok without an address", { status: "ok", title: "Poradnik" }], ["ok with a storage path", { status: "ok", url: "files/a.pdf", title: "x" }],
    ["an unknown status", { status: "done" }], ["a confirmation only", { ok: true }], ["text", "ok"],
  ])("treats %s as an invalid answer, not as a file and not as a bad link", async (_name, data) => {
    answer(data);
    await expect(redeemFreeMaterial({ data: { token: TOKEN } })).rejects.toThrow("nieprawidłową odpowiedź");
    answer(data);
    expect(await pickUpFreeMaterial(TOKEN)).toMatchObject({ s: "error" });
  });

  it("reports a failed request as an error to retry, then succeeds on the next attempt", async () => {
    unreachable();
    expect(await pickUpFreeMaterial(TOKEN)).toMatchObject({ s: "error", message: expect.stringContaining("Nie udało się połączyć") });
    refusal(500, "sha256 is not defined");
    const fault = await pickUpFreeMaterial(TOKEN);
    expect(fault.s).toBe("error");
    expect(JSON.stringify(fault)).not.toContain("sha256");
    answer({ status: "ok", url: SIGNED, title: "Poradnik" });
    expect(await pickUpFreeMaterial(TOKEN)).toMatchObject({ s: "ok" });
    expect(invoke).toHaveBeenCalledTimes(3);
  });

  it("treats a token the backend rejects as malformed as an invalid link", async () => {
    refusal(400, '[{"code":"too_small","message":"String must contain at least 20 character(s)"}]');
    expect(await pickUpFreeMaterial(TOKEN)).toEqual({ s: "invalid" });
  });
});

describe("reader view of a material (mock)", () => {
  const item = { id, slug: "material", title: "Poradnik", access: "premium", kind: "pdf", status: "published" };

  it("keeps storage paths out of the page and never asks for the original", async () => {
    rows.mockResolvedValueOnce({ data: item, error: null })
      .mockResolvedValueOnce({ data: { body: "Treść", file_path: "files/item/copy-tnb.pdf", file_name: "poradnik.pdf", external_url: null }, error: null });
    const result = await getLibraryItem("material");
    expect(result?.content).toEqual({ body: "Treść", has_file: true, file_name: "poradnik.pdf", external_url: null });
    expect(JSON.stringify(result)).not.toContain("files/item");
    expect(selected.join(" ")).not.toMatch(/original_path|watermark|\*/);
  });

  it("no content row means no access; a failed read is an error, not 'no access'", async () => {
    rows.mockResolvedValueOnce({ data: item, error: null }).mockResolvedValueOnce({ data: null, error: null });
    expect((await getLibraryItem("material"))?.content).toBeNull();
    rows.mockResolvedValueOnce({ data: item, error: null }).mockResolvedValueOnce({ data: null, error: { message: "fetch failed" } });
    await expect(getLibraryItem("material")).rejects.toThrow("Nie udało się pobrać treści materiału.");
  });

  it("distinguishes a missing material from a failed or malformed read", async () => {
    rows.mockResolvedValueOnce({ data: null, error: null });
    expect(await getLibraryItem("brak")).toBeNull();
    rows.mockResolvedValueOnce({ data: null, error: { message: "fetch failed" } });
    await expect(getLibraryItem("material")).rejects.toThrow("Nie udało się pobrać materiału.");
    rows.mockResolvedValueOnce({ data: { error: "internal_error" }, error: null });
    await expect(getLibraryItem("material")).rejects.toThrow("Nie udało się pobrać materiału.");
  });

  it("the admin preview of a card never loads content", async () => {
    rows.mockResolvedValueOnce({ data: { ...item, status: "draft" }, error: null });
    expect((await getLibraryItem("material", true))?.content).toBeNull();
    expect(rows).toHaveBeenCalledTimes(1);
  });

  it("repairs a damaged content row instead of crashing the page", () => {
    expect(toContent({ body: null, file_path: "", file_name: 5, external_url: "javascript:alert(1)" })).toEqual({ body: "", has_file: false, file_name: null, external_url: null });
    expect(toContent({ body: "x", file_path: null, external_url: "https://example.com/material" })).toMatchObject({ has_file: false, external_url: "https://example.com/material" });
    for (const none of [null, undefined, [], "x"]) expect(toContent(none)).toBeNull();
  });
});

describe("purchased material (mock)", () => {
  const token = id;
  it("opens a file only for a signed address", async () => {
    answer({ url: SIGNED });
    await expect(getPurchasedMaterial({ data: { token, file: true } })).resolves.toEqual({ url: SIGNED });
    for (const data of [{ url: "files/item/copy-tnb.pdf" }, { url: "originals/item/source.pdf" }, { ok: true }, { item: null, hasFile: true }, "ok"]) {
      answer(data);
      await expect(getPurchasedMaterial({ data: { token, file: true } })).rejects.toThrow("nieprawidłową odpowiedź");
    }
  });

  it("passes on a refusal and the order state instead of a file", async () => {
    answer({ error: "Link wygasł. Poproś o nowy na stronie materiału." });
    await expect(getPurchasedMaterial({ data: { token, file: true } })).resolves.toEqual({ error: "Link wygasł. Poproś o nowy na stronie materiału." });
    const order = { order: { status: "refunded", number: "TNB-1", amount: 4900, email: "jan@example.com", title: "Poradnik", slug: "material", method: "online", provider: null } };
    answer(order);
    await expect(getPurchasedMaterial({ data: { token, file: true } })).resolves.toEqual(order);
  });

  it("rejects a material view of an unknown shape and a purchase list that is not a list", async () => {
    for (const data of [{}, { ok: true }, { url: SIGNED }, { item: { title: "x" } }]) {
      answer(data);
      await expect(getPurchasedMaterial({ data: { token, file: false } })).rejects.toThrow("nieprawidłową odpowiedź");
    }
    answer({ item: { title: "Poradnik", slug: "material", summary: null, kind: "pdf" }, body: "", hasFile: true, fileName: "poradnik.pdf", externalUrl: null, expiresAt: null });
    await expect(getPurchasedMaterial({ data: { token, file: false } })).resolves.toMatchObject({ hasFile: true });
    answer({ ok: true });
    await expect(listMyPurchases()).rejects.toThrow("nieprawidłową odpowiedź");
  });
});

describe("administrator file access (mock)", () => {
  it("asks for the marked copy and the original as separate, named versions", async () => {
    answer({ url: SIGNED });
    await adminLibraryFileUrl({ data: { id, which: "final", download: false } });
    answer({ url: SIGNED.replace("files/item/copy-tnb.pdf", "originals/item/source.pdf") });
    await adminLibraryFileUrl({ data: { id, which: "original", download: true } });
    expect(invoke.mock.calls.map((c) => c[1].body)).toEqual([
      { action: "adminLibraryFileUrl", data: { id, which: "final", download: false } },
      { action: "adminLibraryFileUrl", data: { id, which: "original", download: true } },
    ]);
  });

  it("passes on the refusal for a signed-in account without the admin role", async () => {
    refusal(403, "Brak uprawnień administratora.");
    await expect(adminLibraryFileUrl({ data: { id, which: "original", download: true } })).rejects.toMatchObject({ status: 403, message: "Brak uprawnień administratora." });
    refusal(401, "Sesja wygasła. Zaloguj się ponownie.");
    await expect(adminListLibrary({ data: {} })).rejects.toMatchObject({ status: 401 });
  });

  it("does not report a save, a list or a cover that the backend did not confirm", async () => {
    answer({ ok: true });
    await expect(adminSaveLibraryItem({ data: {} })).rejects.toThrow("nieprawidłową odpowiedź");
    answer({ ok: true });
    await expect(adminListLibrary({ data: {} })).rejects.toThrow("nieprawidłową odpowiedź");
    answer({ ok: true });
    await expect(adminListLibraryRequests({ data: {} })).rejects.toThrow("nieprawidłową odpowiedź");
    answer({ url: "covers/item/cover.png" });
    await expect(adminLibraryCoverUrl({ data: { id } })).rejects.toThrow("nieprawidłową odpowiedź");
    answer({ url: null });
    await expect(adminLibraryCoverUrl({ data: { id } })).resolves.toEqual({ url: null });
  });
});

describe("source contract: backend code and migrations in this repository", () => {
  const admin = edge("tnb-library-admin/index.ts"), delivery = edge("tnb-library-delivery/index.ts"), orders = edge("tnb-orders/index.ts");
  const between = (source: string, from: string, to: string) => source.slice(source.indexOf(from), source.indexOf(to));
  const reader = between(admin, 'if (input.action === "getLibraryFileUrl")', "const actor = await requireAdmin");
  const redeem = between(delivery, 'if (input.action === "redeemFreeMaterial")', "const actor = await requireAdmin");
  const purchased = between(orders, "async function getPurchasedMaterial", "async function recoverAccess");

  it("signs every file address handed to a reader for the lifetime the page assumes", () => {
    const seconds = String(SIGNED_URL_TTL_MS / 1000);
    for (const source of [reader, redeem, purchased]) {
      const calls = source.match(/createSignedUrl\(([^)]*)\)/g) ?? [];
      expect(calls).toHaveLength(1);
      expect(calls[0]).toMatch(new RegExp(`, ${seconds}[,)]`));
    }
    expect(between(admin, 'if (input.action === "adminLibraryFileUrl")', 'if (input.action === "adminRemoveLibraryFile")')).toContain(`createSignedUrl(path, ${seconds}, options)`);
  });

  it("gives readers the marked copy only; the original is chosen only after the admin check", () => {
    expect(reader).not.toContain("original_path");
    expect(redeem).toContain('resolveLibraryFilePath(content, "public")');
    expect(redeem).not.toContain("original_path");
    expect(purchased).toContain('resolveLibraryFilePath(content, "public")');
    expect(admin.indexOf('resolveLibraryFilePath(content, "admin", input.data.which)')).toBeGreaterThan(admin.indexOf("const actor = await requireAdmin"));
    const shared = edge("_shared/library-file-access.ts");
    expect(shared).toContain('if (audience === "public") return paths.file_path;');
  });

  it("checks the caller's own access before a reader address is signed and binds a purchase to its token", () => {
    expect(reader.indexOf('client.rpc("library_can_read"')).toBeGreaterThan(-1);
    expect(reader.indexOf('client.rpc("library_can_read"')).toBeLessThan(reader.indexOf("createSignedUrl"));
    expect(purchased.indexOf('.eq("access_token", data.token)')).toBeLessThan(purchased.indexOf("createSignedUrl"));
    expect(purchased.indexOf("if (!hasAccess(order))")).toBeLessThan(purchased.indexOf("createSignedUrl"));
  });

  it("keeps the library bucket private and adds no direct read rule on stored files", () => {
    const dir = new URL("../../supabase/migrations/", import.meta.url);
    const all = readdirSync(dir).filter((f) => f.endsWith(".sql")).map((f) => readFileSync(new URL(f, dir), "utf8"));
    expect(all.some((sql) => /\('library-files', 'library-files', false\)/.test(sql))).toBe(true);
    for (const sql of all) {
      expect(sql).not.toMatch(/create\s+policy[^;]*on\s+storage\.objects/i);
      expect(sql).not.toMatch(/'library-files'[^;]*public\s*=\s*true/i);
    }
  });

  it("does not keep a signed address or a pickup token in browser storage", () => {
    for (const file of ["../components/library/SignedDownloadLink.tsx", "../components/library/FreeMaterialPanel.tsx", "../routes/biblioteka.pobierz.tsx", "./api/library.ts", "./api/library-delivery.ts", "./library-files.ts"]) {
      expect(readFileSync(new URL(file, import.meta.url), "utf8")).not.toMatch(/localStorage|sessionStorage|document\.cookie|indexedDB/);
    }
  });
});
