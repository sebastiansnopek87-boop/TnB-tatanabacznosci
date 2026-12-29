import { supabase } from "@/integrations/supabase/client";
import { publicAssetUrl } from "@/lib/public-assets";

export const KINDS = { article: "Artykuł", guide: "Poradnik", pdf: "PDF do pobrania", video: "Materiał wideo", audio: "Nagranie audio", link: "Link zewnętrzny" } as const;
export type Kind = keyof typeof KINDS;
export const ACCESS = { public: "Bezpłatny", members: "Dla zalogowanych", premium: "Premium" } as const;
export const ACCESS_FILTER = { public: "Bezpłatne", members: "Dla zalogowanych", premium: "Premium" } as const;
export const DELIVERY = { email_link: "E-mail z bezpiecznym linkiem", email_attachment: "E-mail z załącznikiem", account_access: "Dostęp na koncie" } as const;
export type Delivery = keyof typeof DELIVERY;
export const FREE_DELIVERY = { direct: "Bezpośrednie pobranie", form_download: "Pobranie po podaniu danych", email: "Dostarczenie na e-mail" } as const;
export type FreeDelivery = keyof typeof FREE_DELIVERY;
export const PRIVACY_VERSION = "2026-10-01";
export const FREE_CONSENT_TEXT = "Wyrażam zgodę na przetwarzanie moich danych (imię, nazwisko, adres e-mail) przez TATA NA BACZNOŚCI wyłącznie w celu udostępnienia wybranego bezpłatnego materiału. Dane są przechowywane do 12 miesięcy, potem usuwane. Zapoznałem się z Polityką prywatności.";
export type Access = keyof typeof ACCESS;
export const STATUS = { draft: "Szkic", published: "Opublikowany", archived: "Archiwalny" } as const;
export type Status = keyof typeof STATUS;

export type LibraryItem = {
  id: string; slug: string; title: string; summary: string; category: string; kind: Kind;
  cover_url: string | null; access: Access; author_name: string; published_at: string | null; updated_at: string;
  price_amount: number | null; currency: string; delivery_method: Delivery; purchasable: boolean; free_delivery: FreeDelivery;
  sector?:"shop"|"library"; subtitle: string; sales_description: string; audience: string; reader_value: string; status?: Status;
};
// The storage path of the file stays out of the page: the reader only needs to know that a file exists.
export type LibraryContent = { body: string; has_file: boolean; file_name: string | null; external_url: string | null };

const COLS = "sector, id, slug, title, summary, category, kind, cover_url, access, author_name, published_at, updated_at, price_amount, currency, delivery_method, purchasable, free_delivery, subtitle, sales_description, audience, reader_value";

export const coverSrc = (it: { id: string; cover_url: string | null; updated_at: string }) =>
  it.cover_url ? publicAssetUrl("library", it.id, it.updated_at) : null;

export const fmtPrice = (amount: number | null) =>
  amount == null ? null : `${(amount / 100).toLocaleString("pl-PL", { minimumFractionDigits: amount % 100 ? 2 : 0, maximumFractionDigits: 2 })} zł`;

export const accessLabel = (it: Pick<LibraryItem, "access" | "price_amount">) =>
  it.access === "premium" ? (fmtPrice(it.price_amount) ? `Premium — ${fmtPrice(it.price_amount)}` : "Premium — cena wkrótce") : ACCESS[it.access];

export const fmtDay = (s: string | null) =>
  s ? new Date(s).toLocaleDateString("pl-PL", { day: "numeric", month: "long", year: "numeric", timeZone: "Europe/Warsaw" }) : "—";

export async function listCategories() {
  const { data, error } = await supabase.from("library_categories").select("slug, name, sort_order").order("sort_order");
  if (error) throw new Error("Nie udało się pobrać kategorii.");
  return data;
}

export async function listLibrary(f: { q: string; category: string | null; access: Access | null; kind?: Kind | null; sort?: "newest" | "az" }) {
  let q = supabase.from("library_items").select(COLS).eq("status", "published").eq("sector","library");
  q = f.sort === "az" ? q.order("title", { ascending: true }).order("id") : q.order("published_at", { ascending: false }).order("id");
  q = q.limit(200);
  if (f.kind) q = q.eq("kind", f.kind);
  if (f.category) q = q.eq("category", f.category);
  if (f.access) q = q.eq("access", f.access);
  const s = f.q.trim().replace(/[%,()*\\]/g, " ").slice(0, 80);
  if (s.length >= 2) q = q.or(`title.ilike.%${s}%,summary.ilike.%${s}%`);
  const { data, error } = await q;
  if (error || !Array.isArray(data)) throw new Error("Nie udało się pobrać materiałów.");
  return data as LibraryItem[];
}

// Content row is returned only when database rules allow this viewer to read it.
// preview=true: admin-only draft preview (RLS hides drafts from others); content is never returned.
export async function getLibraryItem(slug: string, preview = false) {
  let q = supabase.from("library_items").select(`${COLS}, status`).eq("slug", slug);
  if (!preview) q = q.eq("status", "published");
  const { data: item, error } = await q.maybeSingle();
  if (error) throw new Error("Nie udało się pobrać materiału.");
  if (!item) return null;
  const row = item as Partial<LibraryItem>;
  if (typeof row.id !== "string" || typeof row.slug !== "string" || typeof row.title !== "string") throw new Error("Nie udało się pobrać materiału.");
  if (preview) return { item: item as LibraryItem, content: null as LibraryContent | null };
  // No row means "no access" (database rules hide it). A failed read is an error, so a reader
  // with access is never shown the purchase or sign-in panel because of a network fault.
  const { data: content, error: contentError } = await supabase.from("library_item_content").select("body, has_file, file_name, external_url").eq("item_id", item.id).maybeSingle();
  if (contentError) throw new Error("Nie udało się pobrać treści materiału.");
  return { item: item as LibraryItem, content: toContent(content) };
}

export function toContent(row: unknown): LibraryContent | null {
  if (typeof row !== "object" || row === null || Array.isArray(row)) return null;
  const r = row as { body?: unknown; has_file?: unknown; file_name?: unknown; external_url?: unknown };
  const text = (v: unknown) => (typeof v === "string" && v.trim() ? v : null);
  const link = text(r.external_url);
  return { body: typeof r.body === "string" ? r.body : "", has_file: r.has_file === true, file_name: text(r.file_name), external_url: link && /^https:\/\/\S+$/.test(link) ? link : null };
}

export function slugify(s: string) {
  const map: Record<string, string> = { ą: "a", ć: "c", ę: "e", ł: "l", ń: "n", ó: "o", ś: "s", ź: "z", ż: "z" };
  return s.toLowerCase().replace(/[ąćęłńóśźż]/g, (c) => map[c] ?? c).replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "").slice(0, 120);
}
