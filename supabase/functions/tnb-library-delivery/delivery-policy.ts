export type FreeMaterialMode = "form_download" | "email";

export type FreeMaterialItemPolicy = {
  status: string;
  access: string;
  free_delivery: string | null;
};

export const FREE_MATERIAL_TTL_HOURS: Record<FreeMaterialMode, number> = {
  form_download: 24,
  email: 72,
};

export function resolveFreeMaterialMode(item: FreeMaterialItemPolicy | null): FreeMaterialMode | null {
  if (!item || item.status !== "published" || item.access !== "public") return null;
  return item.free_delivery === "form_download" || item.free_delivery === "email"
    ? item.free_delivery
    : null;
}

export function isBotSubmission(website: string, elapsedMs: number): boolean {
  return website.length > 0 || elapsedMs < 2500;
}

export function isFreeMaterialTokenExpired(expiresAt: string | null, now = Date.now()): boolean {
  if (!expiresAt) return true;
  const expiry = Date.parse(expiresAt);
  return !Number.isFinite(expiry) || expiry <= now;
}
