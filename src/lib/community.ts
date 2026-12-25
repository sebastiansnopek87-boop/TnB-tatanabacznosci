// Community data access through the browser client. Every write is enforced by
// RLS + database triggers (author identity, ownership, status) — not by the UI.
import { useQuery } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { useAuth } from "@/hooks/use-auth";

export const POST_MAX = 5000;
export const COMMENT_MAX = 2000;
export const PAGE = 10;

export type Post = {
  id: string; author_id: string; author_name: string; body: string; status: string;
  created_at: string; updated_at: string; comments: number; reactions: number; reacted: boolean;
  visibility: Visibility; guest: boolean; sector: Sector;
};
export type Sort = "newest" | "oldest" | "active";
export const SORT_LABEL: Record<Sort, string> = { newest: "Najnowsze", oldest: "Najstarsze", active: "Najaktywniejsze" };
export const SECTORS = { ogolne: "Ogólne", malzenstwo: "Małżeństwo", mundur: "Mundur", meskie_rozmowy: "Męskie rozmowy", ojcostwo: "Ojcostwo", rozwoj: "Rozwój", sport_zdrowie: "Sport i zdrowie", wiara: "Wiara" } as const;
/** Sectors shown in the left navigation ("Ogólne" posts appear only under "Wszystkie wpisy"). */
export const NAV_SECTORS = ["malzenstwo", "mundur", "meskie_rozmowy", "ojcostwo", "rozwoj", "sport_zdrowie", "wiara"] as const satisfies readonly Sector[];
export type Sector = keyof typeof SECTORS;
export type Visibility = "public" | "community";
export const VIS_LABEL: Record<Visibility, string> = { public: "Publiczny", community: "Tylko dla społeczności" };
export type Comment = { parent?: { author_name: string; body: string } | null; id: string; post_id: string; author_id: string; author_name: string; body: string; created_at: string; updated_at: string };

const SELECT = "id, author_id, author_name, body, status, visibility, sector, created_at, updated_at, community_comments(count), community_reactions(count)";

// Anonymous visitors may only read these columns of public, published posts (RLS + column grants).
const PUBLIC_SELECT = "id, author_name, body, status, visibility, sector, created_at, updated_at";
type BaseRow = Pick<Post, "id" | "author_name" | "body" | "status" | "created_at" | "updated_at"> & { sector: string; visibility: string };
type JoinedRow = BaseRow & { author_id: string; community_comments: { count: number }[]; community_reactions: { count: number }[] };
function classify(r: BaseRow) {
  return { sector: (Object.prototype.hasOwnProperty.call(SECTORS, r.sector) ? r.sector : "ogolne") as Sector,
    visibility: (r.visibility === "public" ? "public" : "community") as Visibility };
}
const guestRow = (r: BaseRow): Post => ({ ...r, ...classify(r), author_id: "", comments: 0, reactions: 0, reacted: false, guest: true });

export function useUid() {
  const a = useAuth();
  return { uid: a.user?.id ?? null, ready: a.status !== "loading" };
}

async function me() {
  const { data } = await supabase.auth.getUser();
  if (!data.user) throw new Error("Sesja wygasła. Zaloguj się ponownie.");
  return data.user.id;
}

async function decorate(rows: JoinedRow[]): Promise<Post[]> {
  const uid = await me();
  const ids = rows.map((r) => r.id);
  const mine = ids.length
    ? (await supabase.from("community_reactions").select("post_id").eq("user_id", uid).in("post_id", ids)).data ?? []
    : [];
  const set = new Set(mine.map((r) => r.post_id));
  return rows.map((r) => ({
    id: r.id, author_id: r.author_id, author_name: r.author_name, body: r.body, status: r.status, ...classify(r), guest: false,
    created_at: r.created_at, updated_at: r.updated_at,
    comments: r.community_comments?.[0]?.count ?? 0, reactions: r.community_reactions?.[0]?.count ?? 0,
    reacted: set.has(r.id),
  }));
}

export async function listPosts(page: number, onlyMine: boolean, signedIn = true, sort: Sort = "newest", sector: Sector | null = null, author: string | null = null): Promise<Post[]> {
  const { data, error } = await supabase.rpc("community_feed_filtered", { _sort: sort, _only_mine: signedIn && onlyMine, _offset: page * PAGE, _limit: PAGE, _sector: sector as string, _author: author as string });
  if (error) throw new Error("Nie udało się pobrać postów.");
  return (data ?? []).map((r) => ({ ...r, ...classify(r), author_id: r.author_id ?? "", comments: Number(r.comments), reactions: Number(r.reactions), guest: !signedIn }));
}

export async function getPost(id: string, signedIn = true): Promise<Post | null> {
  if (!signedIn) {
    const { data, error } = await supabase.from("community_posts").select(PUBLIC_SELECT).eq("id", id).maybeSingle();
    if (error) throw new Error("Nie udało się pobrać posta.");
    if (!data) return null;
    const st = (await supabase.rpc("community_post_stats", { _post: id })).data?.[0];
    return { ...guestRow(data), comments: Number(st?.comments ?? 0), reactions: Number(st?.reactions ?? 0) };
  }
  const { data, error } = await supabase.from("community_posts").select(SELECT).eq("id", id).maybeSingle();
  if (error) throw new Error("Nie udało się pobrać posta.");
  return data ? (await decorate([data]))[0] ?? null : null;
}

export async function listComments(postId: string, signedIn = true, page = 0): Promise<Comment[]> {
  const { data, error } = await supabase.from("community_comments").select("id, post_id, author_name, body, created_at, updated_at, reply_to" + (signedIn ? ", author_id" : "")).eq("post_id", postId).order("created_at", { ascending: false }).order("id", { ascending: false }).range(page * 30, page * 30 + 29);
  if (error) throw new Error("Nie udało się pobrać komentarzy.");
  const rows = (data ?? []) as unknown as (Omit<Comment, "author_id"> & { author_id?: string; reply_to: string | null })[];
  const parents = new Map(rows.map(c => [c.id, { author_name:c.author_name, body:c.body }]));
  const missing = [...new Set(rows.flatMap(c => c.reply_to && !parents.has(c.reply_to) ? [c.reply_to] : []))];
  if (missing.length) {
    const result = await supabase.from("community_comments").select("id, author_name, body").eq("post_id",postId).in("id",missing);
    if(result.error) throw new Error("Nie udało się pobrać cytowanych komentarzy.");
    for(const c of result.data) parents.set(c.id,c);
  }
  return rows.map(c=>({ ...c, author_id:c.author_id ?? "", parent:c.reply_to ? parents.get(c.reply_to) ?? null : null }));
}

export async function reportPost(postId: string, reason: string) {
  const t = reason.trim();
  if (t.length < 3) throw new Error("Opisz krótko powód zgłoszenia (min. 3 znaki).");
  if (t.length > 500) throw new Error("Powód może mieć najwyżej 500 znaków.");
  const { error } = await supabase.from("community_reports").insert({ post_id: postId, reason: t });
  if (error) throw new Error((error as { code?: string }).code === "23505" ? "Ten wpis został już przez Ciebie zgłoszony." : "Nie udało się wysłać zgłoszenia.");
}

function check(body: string, max: number) {
  const t = body.trim();
  if (!t) throw new Error("Treść nie może być pusta.");
  if (t.length > max) throw new Error(`Treść może mieć najwyżej ${max} znaków.`);
  return t;
}

// Author signature missing for the chosen display mode (set in Moje TNB).
function signatureError(e: { message?: string }) {
  const messages: Record<string, string> = {
    community_duplicate: "Ta treść została już opublikowana w ciągu ostatniej godziny.",
    community_too_fast: "Odczekaj 20 sekund między publikacjami. Limit wynosi 30 wpisów lub 30 komentarzy na godzinę.",
    community_closed: "Ta dyskusja jest zamknięta.",
    email_unconfirmed: "Sprawdź aktywację konta i potwierdzenie adresu e-mail.",
    comment_profile_required: "Uzupełnij imię i nazwisko w Moje TNB.",
    comment_approval_required: "Publikowanie wymaga zgody administratora.",
  };
  if (e.message && Object.prototype.hasOwnProperty.call(messages, e.message)) return messages[e.message];
  return e.message?.includes("display_name_missing")
    ? "Uzupełnij w „Moje TNB” nick lub imię i nazwisko — zgodnie z wybranym sposobem podpisu — aby publikować."
    : null;
}

// Returns an error if RLS silently matched no row (e.g. someone else's content).
function one(res: { error: unknown; data: unknown[] | null }, fail: string) {
  if (res.error) throw new Error(signatureError(res.error as { message?: string }) ?? fail);
  if (!res.data?.length) throw new Error(fail);
}

export async function createPost(body: string, visibility: Visibility = "community", sector: Sector = "ogolne", question = "") {
  const { error } = await supabase.from("community_posts").insert({ body: check(body, POST_MAX), visibility, sector, poll_question: question.trim() || null });
  if (error) throw new Error(signatureError(error) ?? "Nie udało się opublikować posta.");
}
export async function updatePost(id: string, body: string, visibility: Visibility, sector: Sector) {
  one(await supabase.from("community_posts").update({ body: check(body, POST_MAX), visibility, sector }).eq("id", id).select("id"), "Nie udało się zapisać zmian.");
}
export async function deletePost(id: string) {
  one(await supabase.from("community_posts").delete().eq("id", id).select("id"), "Nie udało się usunąć posta.");
}
export async function createComment(postId: string, body: string, replyTo: string | null = null) {
  const { error } = await supabase.from("community_comments").insert({ post_id: postId, reply_to: replyTo, body: check(body, COMMENT_MAX) });
  if (error) throw new Error(signatureError(error) ?? "Nie udało się dodać komentarza.");
}
export async function updateComment(id: string, body: string) {
  one(await supabase.from("community_comments").update({ body: check(body, COMMENT_MAX) }).eq("id", id).select("id"), "Nie udało się zapisać komentarza.");
}
export async function deleteComment(id: string) {
  one(await supabase.from("community_comments").delete().eq("id", id).select("id"), "Nie udało się usunąć komentarza.");
}
export async function toggleReaction(postId: string, on: boolean) {
  const uid = await me();
  const { error } = on
    ? await supabase.from("community_reactions").insert({ post_id: postId })
    : await supabase.from("community_reactions").delete().eq("post_id", postId).eq("user_id", uid);
  if (error && (error as { code?: string }).code !== "23505") throw new Error("Nie udało się zapisać reakcji.");
}

export const fmtWhen = (s: string) =>
  new Date(s).toLocaleString("pl-PL", { day: "numeric", month: "long", year: "numeric", hour: "2-digit", minute: "2-digit", timeZone: "Europe/Warsaw" });

export async function sectorCounts(): Promise<Record<string, number>> {
  const { data, error } = await supabase.rpc("community_sector_counts");
  if (error) throw new Error("Nie udało się pobrać liczników.");
  return Object.fromEntries((data ?? []).map((r) => [r.sector, Number(r.posts)]));
}

export type SearchHit = { kind: "post" | "user"; id: string | null; label: string; snippet: string; sector: string | null };
export async function searchCommunity(q: string): Promise<SearchHit[]> {
  const { data, error } = await supabase.rpc("community_search", { _q: q });
  if (error) throw new Error("Wyszukiwanie nie powiodło się. Spróbuj ponownie.");
  return (data ?? []) as SearchHit[];
}
