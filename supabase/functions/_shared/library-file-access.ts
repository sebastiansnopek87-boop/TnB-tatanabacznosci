export type LibraryFilePaths = {
  file_path: string | null;
  original_path: string | null;
};

/**
 * Public delivery may only resolve the finalized file. Original uploads are
 * restricted to authenticated administrative workflows.
 */
export function resolveLibraryFilePath(paths: Pick<LibraryFilePaths, "file_path"> | null, audience: "public", version?: "final" | "original"): string | null;
export function resolveLibraryFilePath(paths: LibraryFilePaths | null, audience: "admin", version?: "final" | "original"): string | null;
export function resolveLibraryFilePath(
  paths: (Pick<LibraryFilePaths, "file_path"> & Partial<LibraryFilePaths>) | null,
  audience: "public" | "admin",
  version: "final" | "original" = "final",
): string | null {
  if (!paths) return null;
  if (audience === "public") return paths.file_path;
  return version === "final" ? paths.file_path : paths.original_path ?? null;
}
