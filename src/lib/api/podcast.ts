import { supabase } from "@/integrations/supabase/client";
import type { Tables } from "@/integrations/supabase/types";
import { readDetail } from "@/lib/content-read";
import { isContentSlug } from "@/lib/pages";
import type { EpisodeDetail, EpisodeMedia, EpAccess, EpStatus, PublicEpisode } from "@/lib/podcast";

type PodcastErrorBody = { message?: unknown };

async function invokePodcast<T>(
  action: string,
  data?: Record<string, unknown>,
  options: { allowAnonymous?: boolean; allowNull?: boolean; account?: string } = {},
): Promise<T> {
  const { data: sessionData, error: sessionError } = await supabase.auth.getSession();
  const accessToken = sessionData.session?.access_token;
  if (options.account && options.account !== sessionData.session?.user?.id) throw new Error("Zmieniono konto.");

  if (sessionError && !options.allowAnonymous) {
    throw new Error("Nie udało się odczytać sesji. Zaloguj się ponownie.");
  }
  if (!accessToken && !options.allowAnonymous) {
    throw new Error("Sesja wygasła. Zaloguj się ponownie.");
  }

  const headers: Record<string, string> = {};
  if (accessToken) headers["Authorization"] = "Bearer " + accessToken;

  const body = data ? { action, data } : { action };
  const { data: result, error } = await supabase.functions.invoke<T>("tnb-podcast", {
    body,
    headers,
  });

  if (error) {
    const context = (error as { context?: unknown }).context;
    if (typeof Response !== "undefined" && context instanceof Response) {
      const payload = (await context.clone().json().catch(() => null)) as PodcastErrorBody | null;
      if (typeof payload?.message === "string" && payload.message.trim()) {
        throw new Error(payload.message);
      }
    }
    throw new Error(error.message || "Nie udało się połączyć z usługą podcastu.");
  }

  if (result === null && !options.allowNull) {
    throw new Error("Usługa podcastu zwróciła pustą odpowiedź.");
  }
  return result as T;
}

export function listEpisodes(): Promise<PublicEpisode[]> {
  return invokePodcast<unknown>("listEpisodes", undefined, { allowAnonymous: true }).then((list) => {
    if (!Array.isArray(list)) throw new Error("Usługa podcastu zwróciła nieprawidłową odpowiedź.");
    return list as PublicEpisode[];
  });
}

export function getEpisode({ data }: { data: { slug: string } }): Promise<EpisodeDetail | null> {
  // An address that cannot be an episode slug is "not found", not a failed request.
  if (!isContentSlug(data.slug)) return Promise.resolve(null);
  return invokePodcast<unknown>("getEpisode", data, { allowAnonymous: true, allowNull: true })
    .then((row) => readDetail<EpisodeDetail>(row, "Usługa podcastu zwróciła nieprawidłową odpowiedź."));
}

export function getEpisodeMedia({ data }: { data: { id: string } }): Promise<EpisodeMedia> {
  return invokePodcast<unknown>("getEpisodeMedia", data, { allowAnonymous: true }).then((raw): EpisodeMedia => {
    const invalid = () => new Error("Usługa podcastu zwróciła nieprawidłową odpowiedź.");
    if (!raw || typeof raw !== "object" || Array.isArray(raw)) throw invalid();
    const media = raw as Record<string, unknown>;
    if (media["allowed"] === false && (media["reason"] === "premium" || media["reason"] === "login")) return { allowed: false, reason: media["reason"] };
    const https = (value: unknown): value is string | null => {
      if (value === null) return true;
      if (typeof value !== "string") return false;
      try { const url = new URL(value); return url.protocol === "https:" && !url.username && !url.password; } catch { return false; }
    };
    if (media["allowed"] === true && https(media["src"]) && https(media["external"])) return { allowed: true, src: media["src"], external: media["external"] };
    throw invalid();
  });
}

export function adminListEpisodes(): Promise<Array<{
  id: string;
  slug: string;
  title: string;
  episode_number: number | null;
  category: string;
  access: EpAccess;
  status: EpStatus;
  featured: boolean;
  sort_order: number;
  published_at: string | null;
  audio_path: string | null;
  external_url: string | null;
  cover_path: string | null;
  audio_exists?: boolean;
  cover_exists?: boolean;
}>> {
  return invokePodcast("adminListEpisodes");
}

export function adminGetEpisode({ data }: { data: { id: string } }): Promise<Tables<"podcast_episodes"> & { audio_exists?: boolean; cover_exists?: boolean }> {
  return invokePodcast("adminGetEpisode", data);
}

export type AdminEpisodeInput = {
  id: string | null;
  slug: string;
  title: string;
  subtitle: string;
  episode_number: number | null;
  summary: string;
  description: string;
  script: string;
  category: string;
  access: EpAccess;
  external_url: string;
  duration_seconds: number | null;
  featured: boolean;
  sort_order: number;
  published_at: string | null;
};

export function adminSaveEpisode({ data }: { data: AdminEpisodeInput }): Promise<{ id: string }> {
  return invokePodcast("adminSaveEpisode", data);
}

export function adminSetEpisodeStatus({
  data,
}: {
  data: { id: string; status: EpStatus };
}): Promise<{ ok: true }> {
  return invokePodcast("adminSetEpisodeStatus", data);
}

export function adminCreateUpload({
  data,
}: {
  data: { id: string; kind: "audio" | "cover"; type: string; size: number };
}): Promise<{ path: string; token: string }> {
  return invokePodcast("adminCreateUpload", data);
}

export function adminAttachFile({
  data,
}: {
  data: { id: string; kind: "audio" | "cover"; path: string; type?: string };
}): Promise<{ ok: true }> {
  return invokePodcast("adminAttachFile", data);
}

export function adminRemoveFile({
  data,
}: {
  data: { id: string; kind: "audio" | "cover" };
}): Promise<{ ok: true }> {
  return invokePodcast("adminRemoveFile", data);
}

export function adminPreviewAudio({ data }: { data: { id: string } }): Promise<{ src: string | null }> {
  return invokePodcast("adminPreviewAudio", data);
}


export type ListenerChange = { kind: "favorite"; value: boolean } | { kind: "position"; value: number };
export type ListenerRow = { episode_id: string; favorite: boolean; position_seconds: number };
export async function listenerState(account: string): Promise<ListenerRow[]> {
  const rows = await invokePodcast<unknown>("listenerState", undefined, {account});
  if (!Array.isArray(rows) || !rows.every(row => row && typeof row.episode_id === "string" &&
    typeof row.favorite === "boolean" && Number.isInteger(row.position_seconds) &&
    row.position_seconds >= 0 && row.position_seconds <= 86400)) throw new Error("Nieprawidłowa historia podcastów.");
  return rows;
}
export async function saveListenerState(id: string, change: ListenerChange, account: string) {
  const result = await invokePodcast<{ok?: boolean}>("saveListenerState", {id, change}, {account});
  if (result?.ok !== true) throw new Error("Serwer nie potwierdził zapisu.");
}
