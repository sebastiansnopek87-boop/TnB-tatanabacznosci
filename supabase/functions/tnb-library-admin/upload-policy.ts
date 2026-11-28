export const COVER_TYPES = ["image/jpeg", "image/png", "image/webp"] as const;
export const FILE_TYPES = ["application/pdf", "audio/mpeg", "audio/mp4", "audio/x-m4a", "audio/wav", "video/mp4", "video/webm"] as const;
export type LibraryUploadTarget = "cover" | "file";

const EXTENSION_BY_TYPE: Record<string, string> = {
  "image/jpeg": "jpg",
  "image/png": "png",
  "image/webp": "webp",
  "application/pdf": "pdf",
  "audio/mpeg": "mp3",
  "audio/mp4": "m4a",
  "audio/x-m4a": "m4a",
  "audio/wav": "wav",
  "video/mp4": "mp4",
  "video/webm": "webm",
};

export function isAllowedLibraryUploadType(target: LibraryUploadTarget, type: string): boolean {
  return (target === "cover" ? COVER_TYPES as readonly string[] : FILE_TYPES as readonly string[]).includes(type);
}
export function libraryUploadMaxBytes(target: LibraryUploadTarget): number {
  return target === "cover" ? 5 * 1024 * 1024 : 25 * 1024 * 1024;
}
export function createLibraryUploadPath(input: { id: string; target: LibraryUploadTarget; type: string; name: string; uuid: string }): string {
  const folder = input.target === "cover" ? "covers" : input.type === "application/pdf" ? "originals" : "files";
  const extension = EXTENSION_BY_TYPE[input.type] ?? "bin";
  return folder + "/" + input.id + "/" + input.uuid + "." + extension;
}
export function isValidLibraryUploadPath(input: { path: string; id: string; target: LibraryUploadTarget; type: string }): boolean {
  const folder = input.target === "cover" ? "covers" : input.type === "application/pdf" ? "originals" : "files";
  const extension = EXTENSION_BY_TYPE[input.type];
  if (!extension) return false;
  const prefix = folder + "/" + input.id + "/";
  if (!input.path.startsWith(prefix)) return false;
  const filename = input.path.slice(prefix.length);
  return /^[A-Za-z0-9-]+\\.[a-z0-9]+$/.test(filename)
    && filename.endsWith("." + extension)
    && !input.path.includes("..");
}
export function isValidLibraryUploadSize(target: LibraryUploadTarget, size: number): boolean {
  return Number.isFinite(size) && size > 0 && size <= libraryUploadMaxBytes(target);
}
