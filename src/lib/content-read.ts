// A public detail read has three outcomes that the UI must keep apart:
// the record, "not published" (null) and a failed read (throws).
// A response that is neither a record nor null is a failed read, never "not found".
export function readDetail<T>(raw: unknown, message: string, required: readonly string[] = ["id", "slug", "title"]): T | null {
  if (raw === null) return null;
  const row = raw as Record<string, unknown>;
  if (typeof raw !== "object" || Array.isArray(raw) || required.some((k) => typeof row[k] !== "string" || !row[k])) {
    throw new Error(message);
  }
  return raw as T;
}
