import { supabase } from "@/integrations/supabase/client";
import { INVALID_ANSWER, LibraryApiError, isFreeMaterialToken, isRecord, isSignedFileUrl, libraryError } from "@/lib/library-files";

type FreeMaterialInput = {
  slug: string;
  createAccount?: boolean;
  firstName: string;
  lastName: string;
  email: string;
  consent: true;
  website?: string;
  elapsedMs: number;
};

type FreeMaterialRequestResult =
  | { mode: "form_download"; token: string; mailed?: boolean; linked?: boolean }
  | { mode: "email" };

type RedeemFreeMaterialResult =
  | { status: "ok"; url: string; title: string }
  | { status: "invalid" | "expired" | "unavailable" };

type LibraryRequest = {
  id: string;
  item_id: string;
  item_title: string;
  mode: "direct" | "form_download" | "email";
  status: string;
  user_id: string | null;
  first_name: string | null;
  last_name: string | null;
  email: string | null;
  consent_text: string | null;
  privacy_version: string | null;
  consent_at: string | null;
  token_expires_at: string | null;
  downloaded_at: string | null;
  download_count: number;
  notification_status: string | null;
  retention_until: string | null;
  created_at: string;
  updated_at: string;
};

type AdminListInput = {
  itemId?: string | null;
  email?: string;
  mode?: "direct" | "form_download" | "email" | null;
  status?: string | null;
};

async function invokeLibraryDelivery(
  action: "myFreeMaterials" | "myFreeFile" | "requestFreeMaterial" | "redeemFreeMaterial" | "adminListLibraryRequests" | "adminEraseLibraryRequest",
  data: Record<string, unknown>,
): Promise<unknown> {
  const { data: result, error } = await supabase.functions.invoke<unknown>("tnb-library-delivery", {
    body: { action, data },
  });
  if (error) throw await libraryError(error);
  if (result == null) throw new LibraryApiError("Usługa Biblioteki zwróciła pustą odpowiedź.");
  return result;
}

export function requestFreeMaterial({ data }: { data: FreeMaterialInput }): Promise<FreeMaterialRequestResult> {
  return invokeLibraryDelivery("requestFreeMaterial", data).then((result) => {
    const r = (result ?? {}) as { mode?: unknown; token?: unknown; mailed?: unknown; linked?: unknown };
    // The panel thanks the visitor only for one of the two answers the backend can give.
    if (r.mode === "email") return { mode: "email" };
    if (r.mode === "form_download" && typeof r.token === "string" && r.token) return { mode: "form_download", token: r.token, ...(typeof r.mailed === "boolean" ? { mailed: r.mailed, linked: r.linked === true } : {}) };
    throw new LibraryApiError(INVALID_ANSWER);
  });
}

export function redeemFreeMaterial({ data }: { data: { token: string } }): Promise<RedeemFreeMaterialResult> {
  return invokeLibraryDelivery("redeemFreeMaterial", data).then((result) => {
    const r = isRecord(result) ? result : {};
    // A file is offered only for a signed address; the three refusals are passed on as they are.
    if (r.status === "ok" && isSignedFileUrl(r.url)) return { status: "ok", url: r.url, title: typeof r.title === "string" ? r.title : "" };
    if (r.status === "invalid" || r.status === "expired" || r.status === "unavailable") return { status: r.status };
    throw new LibraryApiError(INVALID_ANSWER);
  });
}

export type PickupResult =
  | { s: "ok"; url: string; title: string; issuedAt: number }
  | { s: "invalid" | "expired" | "unavailable" }
  | { s: "error"; message: string };

/**
 * Exchanges a free-material token for a short-lived file address.
 * "invalid", "expired" and "unavailable" are answers of the backend; a failed or
 * unreadable answer is "error" (retry), never "invalid link".
 */
export async function pickUpFreeMaterial(token: unknown): Promise<PickupResult> {
  if (!isFreeMaterialToken(token)) return { s: "invalid" };
  try {
    const r = await redeemFreeMaterial({ data: { token } });
    return r.status === "ok" ? { s: "ok", url: r.url, title: r.title, issuedAt: Date.now() } : { s: r.status };
  } catch (e) {
    // The backend refuses a token of the wrong shape with 400; that link can never work.
    if (e instanceof LibraryApiError && e.status === 400) return { s: "invalid" };
    return { s: "error", message: e instanceof Error && e.message ? e.message : "Nie udało się przygotować pliku." };
  }
}

export function adminListLibraryRequests({ data }: { data: AdminListInput }): Promise<LibraryRequest[]> {
  return invokeLibraryDelivery("adminListLibraryRequests", data).then((r) => {
    if (!Array.isArray(r)) throw new LibraryApiError(INVALID_ANSWER);
    return r as LibraryRequest[];
  });
}

export function adminEraseLibraryRequest({ data }: { data: { id: string } }): Promise<{ ok: true }> {
  return invokeLibraryDelivery("adminEraseLibraryRequest", data).then((r) => {
    if (!isRecord(r) || r.ok !== true) throw new LibraryApiError(INVALID_ANSWER);
    return { ok: true };
  });
}

export async function listMyFreeMaterials() {
  const r = await invokeLibraryDelivery("myFreeMaterials", {});
  if (!Array.isArray(r) || !r.every(x => isRecord(x) && typeof x.id === "string" && typeof x.title === "string"))
    throw new LibraryApiError(INVALID_ANSWER);
  return r as { id: string; title: string }[];
}
export async function myFreeFile(id: string) {
  const issuedAt = Date.now();
  const r = await invokeLibraryDelivery("myFreeFile", { id });
  if (!isRecord(r) || !isSignedFileUrl(r.url)) throw new LibraryApiError(INVALID_ANSWER);
  return { url: r.url, issuedAt };
}
