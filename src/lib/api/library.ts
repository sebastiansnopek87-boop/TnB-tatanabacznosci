import { supabase } from "@/integrations/supabase/client";
import { INVALID_ANSWER, LibraryApiError, isRecord, isSignedFileUrl, libraryError } from "@/lib/library-files";

type Input = { data: Record<string, unknown> };

type LibraryListItem = {
  sector?:"library"|"shop"; activity?:"paid"|"business";
  deleted_at?: string | null;
  id: string;
  slug: string;
  title: string;
  summary: string;
  category: string;
  kind: string;
  status: string;
  access: string;
  cover_url: string | null;
  author_name: string;
  published_at: string | null;
  created_at: string;
  updated_at: string;
  price_amount: number | null;
};
type LibraryItemDetails = {
  item: LibraryListItem & {subtitle?:string;sales_description?:string;audience?:string;reader_value?:string;
    purchasable: boolean;
    payment_product_id: string | null;
    delivery_method: string;
    free_delivery: string;
  };
  content: {
    body: string | null;
    external_url: string | null;
    file_path: string | null;
    original_path: string | null;
    file_name: string | null;
    watermark_status: string | null;
    watermark_error: string | null;
    watermark_source: string | null;
    pdf_generated_at: string | null;
    body_updated_at: string | null;
  };
};
type WatermarkResult = { status: "ready" | "failed"; error?: string };

async function invokeLibrary(action: string, data: Record<string, unknown>): Promise<unknown> {
  const { data: result, error } = await supabase.functions.invoke<unknown>("tnb-library-admin", { body: { action, data } });
  if (error) throw await libraryError(error);
  if (result == null) throw new LibraryApiError("Usługa Biblioteki zwróciła pustą odpowiedź.");
  return result;
}

// Every answer is checked before the panel or the reader page acts on it: an unexpected
// answer is an error, never a saved change, an opened file or an empty list.
function expect<T>(ok: boolean, value: unknown): T {
  if (!ok) throw new LibraryApiError(INVALID_ANSWER);
  return value as T;
}
const confirmed = (r: unknown) => expect<{ ok: true }>(isRecord(r) && r.ok === true, r);
const fileUrl = (r: unknown) => expect<{ url: string }>(isRecord(r) && isSignedFileUrl(r.url), r);
const watermark = (r: unknown): r is WatermarkResult => isRecord(r) && (r.status === "ready" || r.status === "failed");

export const adminListLibrary = ({ data }: Input) => invokeLibrary("adminListLibrary", data).then((r) => expect<LibraryListItem[]>(Array.isArray(r), r));
export const adminGetLibraryItem = ({ data }: Input) => invokeLibrary("adminGetLibraryItem", data)
  .then((r) => expect<LibraryItemDetails>(isRecord(r) && isRecord(r.item) && typeof r.item.id === "string" && isRecord(r.content), r));
export const adminSaveLibraryItem = ({ data }: Input) => invokeLibrary("adminSaveLibraryItem", data)
  .then((r) => expect<{ id: string }>(isRecord(r) && typeof r.id === "string" && !!r.id, r));
export const adminSetLibraryStatus = ({ data }: Input) => invokeLibrary("adminSetLibraryStatus", data).then(confirmed);
export const adminCreateLibraryUpload = ({ data }: Input) => invokeLibrary("adminCreateLibraryUpload", data)
  .then((r) => expect<{ path: string; token: string }>(isRecord(r) && typeof r.path === "string" && !!r.path && typeof r.token === "string" && !!r.token, r));
export const adminFinalizeLibraryUpload = ({ data }: Input) => invokeLibrary("adminFinalizeLibraryUpload", data)
  .then((r) => expect<{ path: string | null; watermark: WatermarkResult | null }>(isRecord(r) && (r.watermark == null ? typeof r.path === "string" && !!r.path : watermark(r.watermark)), r));
export const adminRetryWatermark = ({ data }: Input) => invokeLibrary("adminRetryWatermark", data).then((r) => expect<WatermarkResult>(watermark(r), r));
/** Admin only (checked by the backend): `which` picks the marked copy readers get or the unmarked original. */
export const adminLibraryFileUrl = ({ data }: Input) => invokeLibrary("adminLibraryFileUrl", data).then(fileUrl);
export const adminRemoveLibraryFile = ({ data }: Input) => invokeLibrary("adminRemoveLibraryFile", data).then(confirmed);
/** Reader download: the backend checks the caller's access and signs only the marked copy. */
export const getLibraryFileUrl = ({ data }: Input) => invokeLibrary("getLibraryFileUrl", data).then(fileUrl);
export const adminLibraryCoverUrl = ({ data }: Input) => invokeLibrary("adminLibraryCoverUrl", data)
  .then((r) => expect<{ url: string | null }>(isRecord(r) && (r.url === null || isSignedFileUrl(r.url)), r));

export const moveLibraryItem = (id:string,restore:boolean) => invokeLibrary("adminLibraryTrash",{id,restore}).then(confirmed);
