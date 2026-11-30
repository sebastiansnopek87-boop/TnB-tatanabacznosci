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

export type CCMaterialSearchRow = { id: string; slug: string; title: string };
export type CCMaterialSearchQuery = PromiseLike<{ data: CCMaterialSearchRow[] | null; error: unknown }> & {
  select(columns: string): CCMaterialSearchQuery;
  or(filters: string): CCMaterialSearchQuery;
  order(column: string, options: { ascending: boolean }): CCMaterialSearchQuery;
  limit(count: number): CCMaterialSearchQuery;
};
export type CCMaterialSearchDb = { from(table: string): CCMaterialSearchQuery };

// Keep the complete PostgREST OR expression in one place. Callers must not
// prepend another column/operator to this already-complete filter.
export function ccMaterialSearchQuery(db: CCMaterialSearchDb, safe: string) {
  return db.from("library_items").select("id, slug, title")
    .or(ccMaterialSearchFilter(safe))
    .order("id", { ascending: true })
    .limit(CC_SEARCH_LIMIT + 1);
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
  const sourceOrder = { admin: 0, order: 1, mail: 2 } as const;
  const rows = all.sort((a, b) => b.at.localeCompare(a.at) || sourceOrder[a.source] - sourceOrder[b.source] || a.id.localeCompare(b.id)).slice(0, CC_HISTORY_SIZE);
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

export type CCHistoryQueryBuilder = PromiseLike<{ data: unknown | null; error: unknown }> & {
  select(columns: string): CCHistoryQueryBuilder;
  eq(column: string, value: string): CCHistoryQueryBuilder;
  lte(column: string, value: string): CCHistoryQueryBuilder;
  order(column: string, options: { ascending: boolean }): CCHistoryQueryBuilder;
  range(from: number, to: number): CCHistoryQueryBuilder;
};
export type CCHistoryDb = { from(table: string): CCHistoryQueryBuilder };

export type CCHistoryQueryInput = {
  kind: "order" | "user" | "library_request" | "actor";
  id: string;
  offsets: { order: number; admin: number; mail: number };
  before: string;
};

// Shared read-only query construction; authorization stays in the Edge handler.
export function ccHistoryQueries(db: CCHistoryDb, input: CCHistoryQueryInput) {
  const empty = Promise.resolve({ data: [], error: null });
  let adminQuery = db.from("admin_events")
    .select("id, created_at, type, actor, object_kind, object_id, result, detail")
    .lte("created_at", input.before);
  adminQuery = input.kind === "actor"
    ? adminQuery.eq("actor", input.id)
    : adminQuery.eq("object_kind", input.kind).eq("object_id", input.id);
  return {
    order: input.kind === "order" ? db.from("library_order_events")
      .select("id, order_id, type, detail, created_at").eq("order_id", input.id)
      .lte("created_at", input.before).order("created_at", { ascending: false })
      .order("id", { ascending: true }).range(input.offsets.order, input.offsets.order + CC_HISTORY_SIZE) : empty,
    admin: adminQuery.order("created_at", { ascending: false }).order("id", { ascending: true })
      .range(input.offsets.admin, input.offsets.admin + CC_HISTORY_SIZE),
    mail: input.kind === "order" ? db.from("email_notification_log")
      .select("id, related_id, kind, template_key, status, reason, mode, created_at")
      .eq("related_id", input.id).lte("created_at", input.before)
      .order("created_at", { ascending: false }).order("id", { ascending: true })
      .range(input.offsets.mail, input.offsets.mail + CC_HISTORY_SIZE) : empty,
  };
}
