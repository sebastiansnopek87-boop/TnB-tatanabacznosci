import {
  ccAccessPresentation, ccAccountMatches, ccFilterValue, ccMaterialSearchFilter, ccRequestNameFilter, ccHasAccess, ccHistoryPage, ccHistoryQueries,
  ccReadState, ccSearchParts, ccMaterialSearchQuery, CC_HISTORY_SIZE, CC_SEARCH_LIMIT, type CCHistoryEvent, type CCHistoryDb, type CCMaterialSearchDb,
} from "./control-center.ts";

Deno.test("control center search strips PostgREST filter syntax", () => {
  const result = ccSearchParts('  jan,(nowak)%\\\\ "test"  ');
  if (result.safe !== "jan nowak test") throw new Error("unsafe search input was not normalized");
  if (ccFilterValue('a,b\\c"d') !== '"a,b\\\\c\\"d"') throw new Error("filter escaping changed");
});
Deno.test("read states report limits and incomplete sources without hiding errors", () => {
  if (!ccReadState(null, CC_SEARCH_LIMIT + 1, CC_SEARCH_LIMIT).limited) throw new Error("limit not reported");
  if (!ccReadState(null, 1, CC_SEARCH_LIMIT, true).incomplete) throw new Error("incomplete source not reported");
  if (!ccReadState(new Error("db"), 0, CC_SEARCH_LIMIT).error) throw new Error("read error not reported");
});
Deno.test("access is granted only with paid timestamp and no revocation", () => {
  const paid = { status: "paid", paid_at: "2026-01-01T00:00:00Z", access_revoked_at: null };
  if (!ccHasAccess(paid)) throw new Error("valid paid order denied");
  if (ccHasAccess({ ...paid, paid_at: null })) throw new Error("missing paid timestamp accepted");
  if (ccHasAccess({ ...paid, access_revoked_at: "2026-01-02T00:00:00Z" })) throw new Error("revoked order accepted");
  if (ccHasAccess({ ...paid, status: "pending" })) throw new Error("pending order accepted");
});
Deno.test("access expiry is presentation only and does not change eligibility", () => {
  const state = ccAccessPresentation(true, "2020-01-01T00:00:00Z", Date.parse("2026-01-01T00:00:00Z"));
  if (!state.allowed || !state.expired || !state.label.includes("wymaga weryfikacji")) throw new Error("expiry presentation mismatch");
});
Deno.test("account matches distinguish exact id from email-only candidates", () => {
  const users = [{ id: "u1", email: "a@example.com" }];
  const id = ccAccountMatches("u1", "other@example.com", users);
  const email = ccAccountMatches(null, "A@example.com", users);
  if (id[0]?.kind !== "user_id" || email[0]?.kind !== "email") throw new Error("match classification mismatch");
});
Deno.test("history keeps source identity, stable ordering, independent cursors and cap", () => {
  const event = (source: CCHistoryEvent["source"], id: string, at: string): CCHistoryEvent => ({
    id, at, source, type: "event", actor: null, objectKind: source, objectId: id, detail: null, result: null,
  });
  const rows = Array.from({ length: CC_HISTORY_SIZE + 2 }, (_, i) => event("mail", String(i), "2026-01-01T00:00:00Z"));
  const result = ccHistoryPage(
    [event("order", "same", "2026-01-02T00:00:00Z")],
    [event("admin", "same", "2026-01-01T00:00:00Z")],
    { order: 2, admin: 3, mail: 4 },
    rows,
  );
  if (result.rows.length !== CC_HISTORY_SIZE || !result.hasMore) throw new Error("history cap mismatch");
  if (result.rows.filter((r) => r.id === "same").length !== 2) throw new Error("same id across sources collapsed");
  if (result.next.order !== 3 || result.next.admin !== 4 || result.next.mail !== 4 + CC_HISTORY_SIZE - 2) throw new Error("independent cursors mismatch");
});

Deno.test("material search uses exact slug and escaped partial title filters", () => {
  const query = ccSearchParts("  test-zakupu-etap-21  ");
  const filter = ccMaterialSearchFilter(query.safe);
  if (filter !== 'slug.eq."test-zakupu-etap-21",title.ilike."%test-zakupu-etap-21%"') {
    throw new Error("material search filter changed");
  }
  const special = ccMaterialSearchFilter("a,b\\c");
  if (!special.includes('slug.eq."a,b\\\\c"') || !special.includes('title.ilike."%a,b\\\\c%"')) {
    throw new Error("material filter escaping changed");
  }
});
Deno.test("request search supports Polish full names and keeps single-word behavior", () => {
  const fullName = ccRequestNameFilter(ccSearchParts("  Żaneta   Nowak  ").words);
  if (fullName !== 'and(first_name.ilike."%Żaneta%",last_name.ilike."%Nowak%")') {
    throw new Error("Polish full-name filter changed");
  }
  if (ccRequestNameFilter(["Żaneta"]) !== null) throw new Error("single word unexpectedly created a full-name filter");
});
Deno.test("search normalization preserves Polish letters while removing filter operators", () => {
  const result = ccSearchParts('  Łukasz,(Żółć)%\\\\ "test"  ');
  if (result.safe !== "Łukasz Żółć test") throw new Error("Polish search text was not preserved safely");
  if (result.words.join("|") !== "Łukasz|Żółć|test") throw new Error("search word boundaries changed");
});

Deno.test("history read queries keep exact object scope, fixed boundary and independent cursors", () => {
  const calls: Array<{ table: string; op: string; args: unknown[] }> = [];
  const db = { from(table: string) {
    const query: Record<string, (...args: unknown[]) => unknown> = {};
    for (const op of ["select", "eq", "lte", "order", "range"]) {
      query[op] = (...args: unknown[]) => { calls.push({ table, op, args }); return query; };
    }
    return query;
  } };
  const typedDb = db as unknown as CCHistoryDb;
  const before = "2026-10-18T18:00:00.000Z";
  ccHistoryQueries(typedDb, { kind: "order", id: "order-1", before, offsets: { order: 30, admin: 60, mail: 90 } });
  const has = (table: string, op: string, args: unknown[]) =>
    calls.some((call) => call.table === table && call.op === op && JSON.stringify(call.args) === JSON.stringify(args));
  if (!has("library_order_events", "eq", ["order_id", "order-1"])) throw new Error("order history scope changed");
  if (!has("email_notification_log", "eq", ["related_id", "order-1"])) throw new Error("mail history must use exact related_id");
  if (!has("email_notification_log", "lte", ["created_at", before])) throw new Error("mail history boundary missing");
  if (!has("email_notification_log", "range", [90, 90 + CC_HISTORY_SIZE])) throw new Error("mail cursor changed");
  const selected = calls.find((call) => call.table === "email_notification_log" && call.op === "select")?.args[0];
  if (typeof selected !== "string" || selected.includes("recipient") || selected.includes("payload")) {
    throw new Error("mail history exposed recipient or payload fields");
  }
  calls.length = 0;
  ccHistoryQueries(typedDb, { kind: "actor", id: "admin-1", before, offsets: { order: 0, admin: 30, mail: 0 } });
  if (!has("admin_events", "eq", ["actor", "admin-1"])) throw new Error("actor history scope changed");
  if (calls.some((call) => call.table === "email_notification_log" || call.table === "library_order_events")) {
    throw new Error("non-order history queried order or mail events");
  }
  if (!has("admin_events", "range", [30, 30 + CC_HISTORY_SIZE])) throw new Error("admin cursor changed");
});


Deno.test("material search query passes the complete OR filter unchanged", async () => {
  const calls: Array<{ table: string; op: string; args: unknown[] }> = [];
  const db = {
    from(table: string) {
      const query: Record<string, (...args: unknown[]) => unknown> & { then?: (resolve: (value: unknown) => unknown) => unknown } = {};
      for (const op of ["select", "or", "order", "limit"]) {
        query[op] = (...args: unknown[]) => { calls.push({ table, op, args }); return query; };
      }
      query.then = (resolve) => Promise.resolve({ data: [], error: null }).then(resolve);
      return query as unknown as import("./control-center.ts").CCMaterialSearchQuery;
    },
  };
  const safe = "test-zakupu-etap-21";
  await ccMaterialSearchQuery(db as unknown as CCMaterialSearchDb, safe);
  const filter = ccMaterialSearchFilter(safe);
  const orCall = calls.find((call) => call.op === "or");
  if (orCall?.table !== "library_items" || orCall.args[0] !== filter) {
    throw new Error("Material search query must pass the complete filter without a duplicated prefix");
  }
  if (filter !== 'slug.eq."test-zakupu-etap-21",title.ilike."%test-zakupu-etap-21%"') {
    throw new Error("Material search filter no longer supports exact slug and partial title matching");
  }
  if (!calls.some((call) => call.op === "limit" && call.args[0] === CC_SEARCH_LIMIT + 1)) {
    throw new Error("Material search limit contract changed");
  }
});

Deno.test("user and library request history stay scoped to the matching admin object only", () => {
  for (const kind of ["user", "library_request"] as const) {
    const calls: Array<{ table: string; op: string; args: unknown[] }> = [];
    const db = { from(table: string) {
      const query: Record<string, (...args: unknown[]) => unknown> = {};
      for (const op of ["select", "eq", "lte", "order", "range"]) {
        query[op] = (...args: unknown[]) => { calls.push({ table, op, args }); return query; };
      }
      return query;
    } };
    ccHistoryQueries(db as unknown as CCHistoryDb, {
      kind, id: "record-1", before: "2026-10-18T18:00:00.000Z",
      offsets: { order: 12, admin: 24, mail: 36 },
    });
    const has = (table: string, op: string, args: unknown[]) =>
      calls.some((call) => call.table === table && call.op === op && JSON.stringify(call.args) === JSON.stringify(args));
    if (!has("admin_events", "eq", ["object_kind", kind])) throw new Error(kind + " history object kind scope changed");
    if (!has("admin_events", "eq", ["object_id", "record-1"])) throw new Error(kind + " history object id scope changed");
    if (!has("admin_events", "lte", ["created_at", "2026-10-18T18:00:00.000Z"])) throw new Error(kind + " history boundary missing");
    if (!has("admin_events", "range", [24, 24 + CC_HISTORY_SIZE])) throw new Error(kind + " admin cursor changed");
    if (calls.some((call) => call.table === "library_order_events" || call.table === "email_notification_log")) {
      throw new Error(kind + " history must not query order or mail registries");
    }
  }
});
