// Pure, read-only rules shared by the tnb-admin Edge Function and its contract tests.
export const CC_SEARCH_LIMIT = 100;
export const CC_HISTORY_SIZE = 30;

export type CCHistoryEvent = {
  id: string; at: string; source: "order" | "admin" | "mail"; type: string; actor: string | null;
  objectKind: string; objectId: string; detail: string | null; result: string | null;
};

export function ccReadState(error: unknown, count: number, limit: number, incomplete = false) {
  return { error: error ? "Nie udało się pobrać danych. Spróbuj ponownie." : null, limited: !error && count > limit, incomplete };
}
export const ccFilterValue = (v: string) => '"' + v.replace(/\\/g, "\\\\").replace(/"/g, '\\"') + '"';
export function ccMaterialSearchFilter(safe: string) {
  return "slug.eq." + ccFilterValue(safe) + ",title.ilike." + ccFilterValue("%" + safe + "%");
}
export function ccRequestNameFilter(words: string[]) {
  return words.length > 1
    ? "and(first_name.ilike." + ccFilterValue("%" + words.slice(0, -1).join(" ") + "%")
      + ",last_name.ilike." + ccFilterValue("%" + words.at(-1) + "%") + ")"
    : null;
}
export function ccSearchParts(query: string) {
  const safe = query.replace(/[%,()*\\"\r\n]/g, " ").replace(/\s+/g, " ").trim();
  return { safe, words: safe.split(" ").filter(Boolean) };
}
export function ccHasAccess(order: { status: string; paid_at: string | null; access_revoked_at: string | null }) {
  return !!order.paid_at && !order.access_revoked_at && ["paid", "refund_pending", "refunded"].includes(order.status);
}
export function ccAccessPresentation(allowed: boolean, expiresAt: string | null, now = Date.now()) {
  const expired = !!expiresAt && new Date(expiresAt).getTime() <= now;
  return {
    allowed, expired,
    label: allowed && expired ? "Reguła dostępu spełniona — data ważności minęła, wymaga weryfikacji" : allowed ? "aktywny" : "brak",
  };
}
export type CCAccountMatch = { userId: string; kind: "user_id" | "email" };
export function ccAccountMatches(userId: string | null, email: string | null, users: Array<{ id: string; email: string | null }>): CCAccountMatch[] {
  return users.flatMap((user): CCAccountMatch[] => userId === user.id ? [{ userId: user.id, kind: "user_id" }]
    : email && user.email && email.toLowerCase() === user.email.toLowerCase() ? [{ userId: user.id, kind: "email" }] : []);
}
export function ccHistoryPage(order: CCHistoryEvent[], admin: CCHistoryEvent[], offsets: { order: number; admin: number; mail?: number }, mail: CCHistoryEvent[] = []) {
  const all = [...new Map([...order, ...admin, ...mail].map((event) => [event.source + "-" + event.id, event])).values()];
  const rows = all.sort((a, b) => b.at.localeCompare(a.at) || a.source.localeCompare(b.source) || a.id.localeCompare(b.id)).slice(0, CC_HISTORY_SIZE);
  return {
    rows,
    next: {
      order: offsets.order + rows.filter((row) => row.source === "order").length,
      admin: offsets.admin + rows.filter((row) => row.source === "admin").length,
      mail: (offsets.mail ?? 0) + rows.filter((row) => row.source === "mail").length,
    },
    hasMore: all.length > rows.length,
  };
}
