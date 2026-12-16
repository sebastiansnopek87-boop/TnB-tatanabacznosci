// Shared rules for library files handed to the browser. Files live in a private bucket;
// the backend answers with a short-lived signed address, never with a storage path.

/** Lifetime of a signed library file address issued by the backend (createSignedUrl(…, 300)). */
export const SIGNED_URL_TTL_MS = 300_000;
/** The page stops offering an address a minute before it expires, so a click never lands on a dead link. */
export const SIGNED_URL_USABLE_MS = SIGNED_URL_TTL_MS - 60_000;

export const INVALID_ANSWER = "Usługa Biblioteki zwróciła nieprawidłową odpowiedź.";
export const UNREACHABLE = "Nie udało się połączyć z usługą Biblioteki. Sprawdź połączenie i spróbuj ponownie.";

/** A failed library call. `status` is the HTTP status of the answer, or null when no answer arrived. */
export class LibraryApiError extends Error {
  readonly status: number | null;
  constructor(message: string, status: number | null = null) {
    super(message);
    this.name = "LibraryApiError";
    this.status = status;
  }
}

/** The fields the library answers are checked for; every one is unknown until checked. */
export type Answer = { readonly [K in "ok" | "url" | "id" | "path" | "token" | "item" | "content" | "watermark" | "status" | "title" | "mode" | "error" | "order" | "hasFile"]?: unknown };
export const isRecord = (v: unknown): v is Answer => typeof v === "object" && v !== null && !Array.isArray(v);

/** Only an https address of a signed storage object counts as a file link. */
export function isSignedFileUrl(v: unknown): v is string {
  if (typeof v !== "string" || v.length > 4000) return false;
  try {
    const u = new URL(v);
    return u.protocol === "https:" && u.pathname.includes("/storage/v1/object/sign/") && !!u.searchParams.get("token");
  } catch { return false; }
}

export function isUrlFresh(issuedAt: number, now = Date.now()): boolean {
  return Number.isFinite(issuedAt) && now >= issuedAt && now - issuedAt < SIGNED_URL_USABLE_MS;
}

/** Shape of the token in a free-material link; anything else is not sent to the backend. */
export const isFreeMaterialToken = (v: unknown): v is string => typeof v === "string" && /^[A-Za-z0-9_-]{20,100}$/.test(v);

// Messages written for people are full sentences. A server fault may carry an internal
// text instead (e.g. a runtime error); that one is replaced, not shown.
const readable = (m: string) => /^[A-ZĄĆĘŁŃÓŚŹŻ]/.test(m) && /[.!?]$/.test(m);

/** Turns a failed function call into one error with a Polish message and the HTTP status. */
export async function libraryError(error: unknown, fallback = UNREACHABLE): Promise<LibraryApiError> {
  const context = (error as { context?: unknown } | null)?.context;
  if (typeof Response === "undefined" || !(context instanceof Response)) return new LibraryApiError(fallback, null);
  const payload = (await context.clone().json().catch(() => null)) as { message?: unknown } | null;
  const message = typeof payload?.message === "string" ? payload.message.trim() : "";
  if (message && (context.status < 500 || readable(message))) return new LibraryApiError(message, context.status);
  return new LibraryApiError(context.status >= 500 ? "Usługa Biblioteki jest chwilowo niedostępna. Spróbuj ponownie za chwilę." : fallback, context.status);
}
