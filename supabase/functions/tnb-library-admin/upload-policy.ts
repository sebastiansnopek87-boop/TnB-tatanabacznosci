export const COVER_TYPES = ["image/jpeg", "image/png", "image/webp"] as const;
export const FILE_TYPES = ["application/pdf", "audio/mpeg", "audio/mp4", "audio/x-m4a", "audio/wav", "video/mp4", "video/webm"] as const;
export type LibraryUploadTarget = "cover" | "file";
export function isAllowedLibraryUploadType(target: LibraryUploadTarget, type: string): boolean {
  return (target === "cover" ? COVER_TYPES as readonly string[] : FILE_TYPES as readonly string[]).includes(type);
}
export function libraryUploadMaxBytes(target: LibraryUploadTarget): number {
  return target === "cover" ? 5 * 1024 * 1024 : 25 * 1024 * 1024;
}
export function createLibraryUploadPath(input: { id: string; target: LibraryUploadTarget; type: string; name: string; uuid: string }): string {
  const ext = (input.name.split(".").pop() ?? "bin").toLowerCase().replace(/[^a-z0-9]/g, "").slice(0, 5);
  const folder = input.target === "cover" ? "covers" : input.type === "application/pdf" ? "originals" : "files";
  const safeExt = input.type === "image/jpeg" && ext === "jpeg" ? "jpg" : ext || "bin";
  return folder + "/" + input.id + "/" + input.uuid + "." + safeExt;
}
export function isValidLibraryUploadPath(input: { path: string; id: string; target: LibraryUploadTarget; type: string }): boolean {
  const folder = input.target === "cover" ? "covers" : input.type === "application/pdf" ? "originals" : "files";
  return input.path.startsWith(folder + "/" + input.id + "/") && !input.path.includes("..");
}
export function isValidLibraryUploadSize(target: LibraryUploadTarget, size: number): boolean {
  return Number.isFinite(size) && size > 0 && size <= libraryUploadMaxBytes(target);
}
