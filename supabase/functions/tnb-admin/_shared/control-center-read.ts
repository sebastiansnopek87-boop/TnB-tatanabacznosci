import {
  CC_SEARCH_LIMIT, ccReadState, ccFilterValue, ccSearchParts, ccMaterialSearchQuery,
  type CCMaterialSearchDb, type CCMaterialSearchRow, ccRequestNameFilter, ccHasAccess, ccAccessPresentation,
  ccAccountMatches, ccHistoryPage, ccHistoryQueries, type CCHistoryEvent, type CCHistoryDb,
} from "./control-center.ts";

// Query orchestration and response shaping are isolated from the HTTP/auth boundary
// so the read contract can be tested with a deterministic database adapter.
const CC_ORDER_COLS = "id, order_number, created_at, paid_at, delivered_at, status, delivery_status, buyer_email, buyer_name, amount, currency, payment_method, provider, environment, is_test, user_id, access_expires_at, access_revoked_at, item_id, library_items(title, slug)";
const CC_REQUEST_COLS = "id, item_id, item_title, mode, status, user_id, first_name, last_name, email, downloaded_at, download_count, notification_status, created_at";
type CCOrderRow = {
  id: string; order_number: string; created_at: string; paid_at: string | null; delivered_at: string | null;
  status: string; delivery_status: string; buyer_email: string; buyer_name: string | null; amount: number;
  currency: string; payment_method: string; provider: string | null; environment: string; is_test: boolean;
  user_id: string | null; access_expires_at: string | null; access_revoked_at: string | null; item_id: string;
  library_items: { title: string; slug: string } | null;
};
type CCRequestRow = {
  id: string; item_id: string; item_title: string; mode: string; status: string; user_id: string | null;
  first_name: string | null; last_name: string | null; email: string | null; downloaded_at: string | null;
  download_count: number; notification_status: string | null; created_at: string;
};
type CCAuthUser = {
  id: string; email?: string; created_at: string; email_confirmed_at?: string | null;
  user_metadata?: Record<string, unknown>;
};


async function ccRead<T>(query: PromiseLike<{ data: T | null; error: unknown }>): Promise<{ data: T | null; error: unknown }> {
  try { return await query; } catch { return { data: null, error: true }; }
}
// eslint-disable-next-line @typescript-eslint/no-explicit-any -- Supabase client is injected at the HTTP boundary.
export async function controlCenterSearch(db: any, query: string, invalidQuery: () => Error = () => new Error("Wpisz co najmniej 2 znaki wyszukiwania.")) {
  const { safe, words } = ccSearchParts(query);
  if (safe.length < 2) throw invalidQuery();
  const pattern = ccFilterValue("%" + safe + "%");
  const [identSearch, authResult, materials] = await Promise.all([
    ccRead<Array<{ user_id: string; tnb_id: string | null }>>(db.from("user_identities").select("user_id, tnb_id").ilike("tnb_id", "%" + safe + "%").limit(CC_SEARCH_LIMIT + 1)),
    ccRead<{ users: CCAuthUser[] }>(db.auth.admin.listUsers({ page: 1, perPage: 1000 })),
    ccRead<CCMaterialSearchRow[]>(ccMaterialSearchQuery(db as unknown as CCMaterialSearchDb, safe)),
  ]);
  const authUsers: CCAuthUser[] = authResult.error ? [] : authResult.data?.users ?? [];
// eslint-disable-next-line @typescript-eslint/no-explicit-any -- legacy Supabase result typing; replace with generated database types.
  const matched = new Set<string>(identSearch.error ? [] : (identSearch.data ?? []).slice(0, CC_SEARCH_LIMIT).map((row: any) => row.user_id));
  const userName = (user: CCAuthUser) => {
    const meta = user.user_metadata ?? {};
    const val = (key: string) => typeof meta[key] === "string" ? (meta[key] as string).trim() : "";
    return [val("first_name"), val("last_name")].filter(Boolean).join(" ") || val("full_name") || val("name");
  };
  for (const user of authUsers) {
    if ((user.email ?? "").toLowerCase().includes(safe.toLowerCase()) || userName(user).toLowerCase().includes(safe.toLowerCase())) matched.add(user.id);
  }
// eslint-disable-next-line @typescript-eslint/no-explicit-any -- legacy Supabase result typing; replace with generated database types.
  const itemIds = materials.error ? [] : (materials.data ?? []).slice(0, CC_SEARCH_LIMIT).map((item: any) => item.id);
  const itemFilter = itemIds.length ? ",item_id.in.(" + itemIds.join(",") + ")" : "";
  const fullName = ccRequestNameFilter(words);
  const [orderSearch, requestSearch] = await Promise.all([
    ccRead<CCOrderRow[]>(db.from("library_orders").select(CC_ORDER_COLS)
      .or("order_number.ilike." + pattern + ",buyer_email.ilike." + pattern + ",buyer_name.ilike." + pattern + itemFilter)
      .order("created_at", { ascending: false }).limit(CC_SEARCH_LIMIT + 1)),
    ccRead<CCRequestRow[]>(db.from("library_requests").select(CC_REQUEST_COLS)
      .or("email.ilike." + pattern + ",first_name.ilike." + pattern + ",last_name.ilike." + pattern + (fullName ? "," + fullName : "") + itemFilter)
      .order("created_at", { ascending: false }).limit(CC_SEARCH_LIMIT + 1)),
  ]);
  const orders = (orderSearch.error ? [] : orderSearch.data ?? []) as unknown as CCOrderRow[];
  const requests = (requestSearch.error ? [] : requestSearch.data ?? []) as unknown as CCRequestRow[];
  for (const order of orders.slice(0, CC_SEARCH_LIMIT)) if (order.user_id) matched.add(order.user_id);
  for (const request of requests.slice(0, CC_SEARCH_LIMIT)) if (request.user_id) matched.add(request.user_id);
  const emailsFound = new Set([
    ...orders.slice(0, CC_SEARCH_LIMIT).map((order) => order.buyer_email.toLowerCase()),
    ...requests.slice(0, CC_SEARCH_LIMIT).flatMap((request) => request.email ? [request.email.toLowerCase()] : []),
  ]);
  for (const user of authUsers) if (user.email && emailsFound.has(user.email.toLowerCase())) matched.add(user.id);
  const ids = [...matched].slice(0, CC_SEARCH_LIMIT);
  const emails = authUsers.filter((user) => ids.includes(user.id)).flatMap((user) => user.email ? [user.email.toLowerCase()] : []);
  const orderLinks = [...ids.map((id) => "user_id.eq." + id), ...emails.map((email) => "buyer_email.eq." + ccFilterValue(email))];
  const requestLinks = [...ids.map((id) => "user_id.eq." + id), ...emails.map((email) => "email.eq." + ccFilterValue(email))];
  const empty = { data: [], error: null };
  const [roles, identities, linkedOrders, linkedRequests] = await Promise.all([
    ids.length ? ccRead<Array<{ user_id: string; role: string }>>(db.from("user_roles").select("user_id, role").in("user_id", ids)) : empty,
    ids.length ? ccRead<Array<{ user_id: string; tnb_id: string | null }>>(db.from("user_identities").select("user_id, tnb_id").in("user_id", ids)) : empty,
    orderLinks.length ? ccRead<CCOrderRow[]>((itemIds.length ? db.from("library_orders").select(CC_ORDER_COLS).in("item_id", itemIds) : db.from("library_orders").select(CC_ORDER_COLS))
      .or(orderLinks.join(",")).order("created_at", { ascending: false }).limit(CC_SEARCH_LIMIT + 1)) : empty,
    requestLinks.length ? ccRead<CCRequestRow[]>((itemIds.length ? db.from("library_requests").select(CC_REQUEST_COLS).in("item_id", itemIds) : db.from("library_requests").select(CC_REQUEST_COLS))
      .or(requestLinks.join(",")).order("created_at", { ascending: false }).limit(CC_SEARCH_LIMIT + 1)) : empty,
  ]);
  const users = ids.map((id) => {
    const user = authUsers.find((candidate) => candidate.id === id);
    return {
      id, email: user?.email ?? null, name: user ? userName(user) || null : null,
// eslint-disable-next-line @typescript-eslint/no-explicit-any -- legacy Supabase result typing; replace with generated database types.
      tnbId: identities.error ? null : identities.data?.find((row: any) => row.user_id === id)?.tnb_id ?? null,
// eslint-disable-next-line @typescript-eslint/no-explicit-any -- legacy Supabase result typing; replace with generated database types.
      roles: roles.error ? null : (roles.data ?? []).filter((row: any) => row.user_id === id).map((row: any) => row.role),
      confirmed: user ? !!user.email_confirmed_at : null, createdAt: user?.created_at ?? null,
    };
  });
  const allOrders = [...new Map([
    ...orders.slice(0, CC_SEARCH_LIMIT),
    ...(linkedOrders.error ? [] : linkedOrders.data ?? []) as unknown as CCOrderRow[],
  ].map((order) => [order.id, order])).values()].sort((a, b) => b.created_at.localeCompare(a.created_at));
  const allRequests = [...new Map([
    ...requests.slice(0, CC_SEARCH_LIMIT),
    ...(linkedRequests.error ? [] : linkedRequests.data ?? []) as unknown as CCRequestRow[],
  ].map((request) => [request.id, request])).values()].sort((a, b) => b.created_at.localeCompare(a.created_at));
  const sourceIncomplete = !!(identSearch.error || authResult.error || materials.error)
    || authUsers.length >= 1000 || matched.size > CC_SEARCH_LIMIT || (materials.data?.length ?? 0) > CC_SEARCH_LIMIT;
  return {
    states: {
      users: ccReadState(authResult.error || identSearch.error || roles.error || identities.error, Math.max(matched.size, identSearch.data?.length ?? 0), CC_SEARCH_LIMIT, authUsers.length >= 1000),
      materials: ccReadState(materials.error, materials.data?.length ?? 0, CC_SEARCH_LIMIT),
      orders: ccReadState(orderSearch.error || linkedOrders.error, Math.max(orders.length, linkedOrders.data?.length ?? 0, allOrders.length), CC_SEARCH_LIMIT, sourceIncomplete),
      requests: ccReadState(requestSearch.error || linkedRequests.error, Math.max(requests.length, linkedRequests.data?.length ?? 0, allRequests.length), CC_SEARCH_LIMIT, sourceIncomplete),
    },
    users,
    materials: materials.error ? [] : (materials.data ?? []).slice(0, CC_SEARCH_LIMIT),
    orders: allOrders.slice(0, CC_SEARCH_LIMIT).map((order) => {
      const access = ccAccessPresentation(ccHasAccess(order), order.access_expires_at);
      const warnings: string[] = [];
      if (["paid", "refund_pending", "refunded"].includes(order.status) && !order.paid_at) warnings.push("Status płatności bez daty opłacenia.");
      if (order.paid_at && ["pending", "failed", "cancelled"].includes(order.status)) warnings.push("Data opłacenia przy statusie bez płatności.");
      if (order.status === "paid" && order.access_revoked_at) warnings.push("Dostęp cofnięty przy statusie „Opłacone”.");
      if (order.delivered_at && !access.allowed) warnings.push("Oznaczono jako dostarczone bez spełnienia reguły dostępu.");
      return {
        id: order.id, orderNumber: order.order_number, itemId: order.item_id, itemTitle: order.library_items?.title ?? "",
        itemSlug: order.library_items?.slug ?? null, createdAt: order.created_at, status: order.status, amount: order.amount,
        currency: order.currency, isTest: order.is_test, paidAt: order.paid_at, buyerEmail: order.buyer_email,
        userId: order.user_id, access, accessExpiresAt: order.access_expires_at, accessRevokedAt: order.access_revoked_at,
        matches: ccAccountMatches(order.user_id, order.buyer_email, users), warnings,
      };
    }),
    requests: allRequests.slice(0, CC_SEARCH_LIMIT).map((request) => ({
      id: request.id, itemId: request.item_id, itemTitle: request.item_title, mode: request.mode, status: request.status,
      userId: request.user_id, name: [request.first_name, request.last_name].filter(Boolean).join(" ") || null,
      email: request.email, createdAt: request.created_at, downloadedAt: request.downloaded_at,
      downloadCount: request.download_count, notificationStatus: request.notification_status,
      matches: ccAccountMatches(request.user_id, request.email, users),
      warnings: request.download_count > 0 && !request.downloaded_at ? ["Pobrania bez daty pobrania."] : [],
    })),
  };
}

type CCHistoryInput = {
  kind: "order" | "user" | "library_request" | "actor";
  id: string;
  offsets: { order: number; admin: number; mail: number };
  before?: string;
};
// eslint-disable-next-line @typescript-eslint/no-explicit-any -- Supabase client is injected at the HTTP boundary.
export async function controlCenterHistory(db: any, input: CCHistoryInput) {
  const before = input.before ?? new Date().toISOString();
  const queries = ccHistoryQueries(db as unknown as CCHistoryDb, { ...input, before });
  const [orderRes, adminRes, mailRes] = await Promise.all([
    ccRead(queries.order), ccRead(queries.admin), ccRead(queries.mail),
  ]);
  if (orderRes.error || adminRes.error || mailRes.error) {
    return { ...ccHistoryPage([], [], input.offsets), error: "Nie udało się pobrać historii. Spróbuj ponownie.", before };
  }
// eslint-disable-next-line @typescript-eslint/no-explicit-any -- legacy Supabase result typing; replace with generated database types.
  const orderRows: CCHistoryEvent[] = ((orderRes.data ?? []) as any[]).map((event: any) => ({
    id: event.id, at: event.created_at, source: "order", type: event.type, actor: null,
    objectKind: "order", objectId: event.order_id, detail: event.detail, result: null,
  }));
// eslint-disable-next-line @typescript-eslint/no-explicit-any -- legacy Supabase result typing; replace with generated database types.
  const adminRows: CCHistoryEvent[] = ((adminRes.data ?? []) as any[]).map((event: any) => ({
    id: event.id, at: event.created_at, source: "admin", type: event.type, actor: event.actor,
    objectKind: event.object_kind ?? "—", objectId: event.object_id ?? "—", detail: event.detail, result: event.result,
  }));
// eslint-disable-next-line @typescript-eslint/no-explicit-any -- legacy Supabase result typing; replace with generated database types.
  const mailRows: CCHistoryEvent[] = ((mailRes.data ?? []) as any[]).map((event: any) => ({
    id: event.id, at: event.created_at, source: "mail", type: event.template_key ?? event.kind,
    actor: null, objectKind: "order", objectId: event.related_id ?? input.id,
    detail: "Tryb: " + event.mode + (event.reason ? " · " + event.reason : ""),
    result: event.status === "simulated" ? "symulacja (nie wysłano)" : event.status === "sent" ? "wysłano" : event.status,
  }));
  return { ...ccHistoryPage(orderRows, adminRows, input.offsets, mailRows), error: null, before };
}

