import {
  ccAccessPresentation, ccAccountMatches, ccFilterValue, ccHasAccess, ccHistoryPage,
  ccReadState, ccSearchParts, CC_HISTORY_SIZE, CC_SEARCH_LIMIT, type CCHistoryEvent,
} from "./control-center.ts";

Deno.test("control center search strips PostgREST filter syntax", () => {
  const result = ccSearchParts("  jan,(nowak)%\\\\ \\"test\\"  ");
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
