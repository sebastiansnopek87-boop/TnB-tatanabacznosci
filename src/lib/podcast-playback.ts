import { snapshot } from "./cookie-preferences";
import type { EpisodeMedia } from "./podcast";

export function playableSource(media: Extract<EpisodeMedia, { allowed: true }>): string | null {
  for (const [url, external] of [[media.src, false], [media.external, true]] as const) {
    if (!url) continue;
    try {
      const parsed = new URL(url);
      if (parsed.protocol !== "https:" || parsed.username || parsed.password) continue;
      if (external ? /\.(mp3|m4a|aac|ogg|wav|webm|mp4)$/i.test(parsed.pathname) : parsed.pathname.startsWith("/storage/v1/object/sign/podcast-files/") && !!parsed.searchParams.get("token")) return parsed.href;
    } catch { /* malformed URL */ }
  }
  return null;
}
const temporary = new Map<string, number>();
const key = (account: string, id: string) => "tnb-podcast-progress:v1:" + account + ":" + id;
export function readProgress(account: string, id: string): number {
  if (!snapshot()?.progress) return temporary.get(key(account,id)) ?? 0;
  try {
    const n = Number(localStorage.getItem(key(account, id)));
    return Number.isFinite(n) && n > 0 ? n : 0;
  } catch { return 0; }
}
export function saveProgress(account: string, id: string, time: number, duration: number) {
  if (!Number.isFinite(time) || !Number.isFinite(duration) || duration <= 0) return;
  if (!snapshot()?.progress) {
    temporary.set(key(account,id), time < 5 || duration - time < 5 ? 0 : Math.floor(time));
    return;
  }
  temporary.delete(key(account,id));
  try {
    if (time < 5 || duration - time < 5) localStorage.removeItem(key(account, id));
    else localStorage.setItem(key(account, id), String(Math.floor(time)));
  } catch { /* storage disabled */ }
}
