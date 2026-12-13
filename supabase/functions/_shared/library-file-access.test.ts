import { assertEquals } from "jsr:@std/assert@1";
import { resolveLibraryFilePath } from "./library-file-access.ts";

const paths = { file_path: "files/item/final.pdf", original_path: "originals/item/source.pdf" };

Deno.test("public access resolves only the finalized file", () => {
  assertEquals(resolveLibraryFilePath(paths, "public"), paths.file_path);
  assertEquals(resolveLibraryFilePath({ ...paths, file_path: null }, "public"), null);
});

Deno.test("public access never resolves the original upload", () => {
  assertEquals(resolveLibraryFilePath(paths, "public", "original"), paths.file_path);
});

Deno.test("administrators can explicitly select final or original files", () => {
  assertEquals(resolveLibraryFilePath(paths, "admin", "final"), paths.file_path);
  assertEquals(resolveLibraryFilePath(paths, "admin", "original"), paths.original_path);
});

Deno.test("missing content and paths fail closed", () => {
  assertEquals(resolveLibraryFilePath(null, "public"), null);
  assertEquals(resolveLibraryFilePath(null, "admin", "original"), null);
  assertEquals(resolveLibraryFilePath({ file_path: null, original_path: null }, "admin", "original"), null);
});
