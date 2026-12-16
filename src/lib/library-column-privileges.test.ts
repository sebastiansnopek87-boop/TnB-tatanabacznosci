import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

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
    expect(migration).toContain("payment_product_id");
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
