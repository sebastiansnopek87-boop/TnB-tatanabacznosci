import { controlCenterHistory, controlCenterSearch } from "./control-center-read.ts";

const id = "11111111-1111-4111-8111-111111111111";
const other = "22222222-2222-4222-8222-222222222222";
const before = "2026-10-18T18:00:00.000Z";

type Row = Record<string, unknown>;
type FakeDbOptions = { tables?: Record<string, Row[]>; errorTable?: string; users?: Array<Record<string, unknown>> };

function client(options: FakeDbOptions = {}) {
  const calls: Array<{ table: string; op: string; args: unknown[] }> = [];
  const tables = options.tables ?? {};
  const db = {
    auth: { admin: { listUsers: async () => ({ data: { users: options.users ?? [] }, error: null }) } },
    from(table: string) {
      let rows = [...(tables[table] ?? [])];
      const query: Record<string, (...args: unknown[]) => unknown> = {};
      query.select = (...args) => { calls.push({ table, op: "select", args }); return query; };
      query.eq = (...args) => {
        calls.push({ table, op: "eq", args });
        rows = rows.filter((row) => row[String(args[0])] === args[1]);
        return query;
      };
      query.lte = (...args) => {
        calls.push({ table, op: "lte", args });
        rows = rows.filter((row) => String(row[String(args[0])] ?? "") <= String(args[1]));
        return query;
      };
      query.ilike = (...args) => {
        calls.push({ table, op: "ilike", args });
        const needle = String(args[1]).replaceAll("%", "").toLowerCase();
        rows = rows.filter((row) => String(row[String(args[0])] ?? "").toLowerCase().includes(needle));
        return query;
      };
      query.in = (...args) => {
        calls.push({ table, op: "in", args });
        const values = args[1] as unknown[];
        rows = rows.filter((row) => values.includes(row[String(args[0])]));
        return query;
      };
      query.or = (...args) => {
        calls.push({ table, op: "or", args });
        if (table === "library_items") {
          const match = String(args[0]).match(/^slug\.eq\."(.*)",title\.ilike\."%(.*)%"/);
          const slug = match?.[1] ?? "";
          const title = (match?.[2] ?? "").toLowerCase();
          rows = rows.filter((row) => row.slug === slug || String(row.title ?? "").toLowerCase().includes(title));
        }
        return query;
      };
      query.order = (...args) => {
        calls.push({ table, op: "order", args });
        const key = String(args[0]);
        const ascending = (args[1] as { ascending?: boolean }).ascending !== false;
        rows.sort((a, b) => {
          const left = String(a[key] ?? "");
          const right = String(b[key] ?? "");
          return (ascending ? 1 : -1) * left.localeCompare(right);
        });
        return query;
      };
      query.limit = (...args) => {
        calls.push({ table, op: "limit", args });
        rows = rows.slice(0, Number(args[0]));
        return query;
      };
      query.range = (...args) => {
        calls.push({ table, op: "range", args });
        rows = rows.slice(Number(args[0]), Number(args[1]) + 1);
        return query;
      };
      query.then = (resolve, reject) => Promise.resolve({
        data: options.errorTable === table ? null : rows,
        error: options.errorTable === table ? new Error("database read failed") : null,
      }).then(resolve, reject);
      return query;
    },
  };
  return { db, calls };
}

Deno.test("material search finds exact slug and partial title and queries linked records", async () => {
  for (const q of ["test-zakupu-etap-21", "Wolę siedzieć gdy sikam", "siedzieć"]) {
    const { db, calls } = client({
      tables: { library_items: [{ id, slug: "test-zakupu-etap-21", title: "Wolę siedzieć gdy sikam" }] },
    });
    const result = await controlCenterSearch(db, q, async () => ({ id: "admin-1" }));
    if (result.materials.length !== 1 || result.materials[0].id !== id) {
      throw new Error("Material search failed for " + q);
    }
    const filter = calls.find((call) => call.table === "library_items" && call.op === "or")?.args[0];
    if (typeof filter !== "string" || !filter.includes("slug.eq.") || !filter.includes("title.ilike.")) {
      throw new Error("Search must retain exact slug and partial title matching.");
    }
    for (const table of ["library_orders", "library_requests"]) {
      const linked = calls.find((call) => call.table === table && call.op === "or");
      if (!linked || !String(linked.args[0]).includes("item_id.in.(" + id + ")")) {
        throw new Error(table + " search must include records linked to the found material.");
      }
    }
  }
});

Deno.test("material search returns an empty list for unmatched queries", async () => {
  const { db } = client({ tables: { library_items: [{ id, slug: "different", title: "Inny materiał" }] } });
  const result = await controlCenterSearch(db, "brak", async () => ({ id: "admin-1" }));
  if (result.materials.length !== 0) throw new Error("Unmatched material search must return an empty list.");
});

Deno.test("material search caps results at one hundred and reports incomplete linked sources", async () => {
  const materials = Array.from({ length: 102 }, (_, n) => ({
    id: String(n), slug: "material-" + n, title: "Materiał testowy",
  }));
  const { db } = client({ tables: { library_items: materials } });
  const result = await controlCenterSearch(db, "Materiał", async () => ({ id: "admin-1" }));
  if (result.materials.length !== 100) throw new Error("Material results must be capped at 100.");
  if (!result.states.materials.limited || !result.states.orders.incomplete || !result.states.requests.incomplete) {
    throw new Error("Limit overflow must mark related sources incomplete.");
  }
});

Deno.test("short search input is rejected before any database query", async () => {
  const { db, calls } = client();
  let rejected = false;
  try {
    await controlCenterSearch(db, "x", async () => ({ id: "admin-1" }), () => new Error("invalid search"));
  } catch {
    rejected = true;
  }
  if (!rejected || calls.length !== 0) throw new Error("Short input must be rejected before querying.");
});

Deno.test("history links mail only by exact related_id and excludes recipient and payload columns", async () => {
  const rows = [id, other, null].map((related_id, n) => ({
    id: String(n), related_id, created_at: before, kind: "order_paid", status: "simulated", mode: "test",
  }));
  const { db, calls } = client({ tables: { email_notification_log: rows } });
  const result = await controlCenterHistory(db, { kind: "order", id, offsets: { order: 0, admin: 0, mail: 0 }, before }, async () => ({ id: "admin-1" }));
  if (result.rows.length !== 1 || result.rows[0].id !== "0" || result.rows[0].source !== "mail") {
    throw new Error("Mail history must link only by exact related_id.");
  }
  if (result.rows[0].result !== "symulacja (nie wysłano)") throw new Error("Simulation status mapping changed.");
  const selected = calls.find((call) => call.table === "email_notification_log" && call.op === "select")?.args[0];
  if (typeof selected !== "string" || selected.includes("recipient") || selected.includes("payload")) {
    throw new Error("Mail history must not select recipient or payload.");
  }
});

Deno.test("history pages 31 mails with a fixed time boundary and no duplicates", async () => {
  const rows = Array.from({ length: 31 }, (_, n) => ({
    id: String(n), related_id: id, created_at: "2026-10-17T18:00:00.000Z",
    kind: "order_paid", status: "simulated", mode: "test",
  }));
  rows.push({ id: "new", related_id: id, created_at: "2026-10-19T00:00:00.000Z", kind: "order_paid", status: "sent", mode: "live" });
  const { db } = client({ tables: { email_notification_log: rows } });
  const first = await controlCenterHistory(db, { kind: "order", id, offsets: { order: 0, admin: 0, mail: 0 }, before }, async () => ({ id: "admin-1" }));
  const second = await controlCenterHistory(db, { kind: "order", id, offsets: first.next, before: first.before }, async () => ({ id: "admin-1" }));
  if (first.rows.length !== 30 || !first.hasMore || first.next.mail !== 30) throw new Error("First history page mismatch.");
  if (second.rows.length !== 1 || second.hasMore || second.before !== before) throw new Error("Second history page mismatch.");
  if (new Set([...first.rows, ...second.rows].map((row) => row.id)).size !== 31) {
    throw new Error("History pagination must not duplicate records.");
  }
});

Deno.test("history read errors do not advance cursors and empty history is valid", async () => {
  const offsets = { order: 0, admin: 0, mail: 0 };
  const failed = await controlCenterHistory(
    client({ errorTable: "email_notification_log" }).db,
    { kind: "order", id, offsets, before }, async () => ({ id: "admin-1" }),
  );
  if (!failed.error || JSON.stringify(failed.next) !== JSON.stringify(offsets) || failed.before !== before) {
    throw new Error("Read failure must preserve cursor and time boundary.");
  }
  const empty = await controlCenterHistory(client().db, { kind: "order", id, offsets, before }, async () => ({ id: "admin-1" }));
  if (empty.error !== null || empty.rows.length !== 0) throw new Error("Empty history should be a successful empty result.");
});

Deno.test("history sorting preserves distinct registry rows with the same id", async () => {
  const { db } = client({
    tables: {
      library_order_events: [{ id: "same", order_id: id, type: "paid", detail: null, created_at: before }],
      admin_events: [{ id: "same", actor: null, object_kind: "order", object_id: id, type: "paid", detail: null, result: "ok", created_at: before }],
      email_notification_log: [{ id: "same", related_id: id, kind: "paid", template_key: null, mode: "test", status: "simulated", reason: null, created_at: before }],
    },
  });
  const result = await controlCenterHistory(db, { kind: "order", id, offsets: { order: 0, admin: 0, mail: 0 }, before }, async () => ({ id: "admin-1" }));
  if (result.rows.length !== 3 || result.rows.map((row) => row.source).join(",") !== "admin,order,mail") {
    throw new Error("History must preserve source identity and stable ordering.");
  }
});

Deno.test("Control Center search denies unauthorized requests before any database read", async () => {
  const { db, calls } = client();
  let rejected = false;
  try {
    await controlCenterSearch(db, "search", async () => { throw new Error("Forbidden"); });
  } catch (error) {
    rejected = error instanceof Error && error.message === "Forbidden";
  }
  if (!rejected || calls.length !== 0) throw new Error("Search must authorize before querying.");
});

Deno.test("Control Center history denies unauthorized requests before any database read", async () => {
  const { db, calls } = client();
  let rejected = false;
  try {
    await controlCenterHistory(db, { kind: "order", id, offsets: { order: 0, admin: 0, mail: 0 }, before }, async () => {
      throw new Error("Forbidden");
    });
  } catch (error) {
    rejected = error instanceof Error && error.message === "Forbidden";
  }
  if (!rejected || calls.length !== 0) throw new Error("History must authorize before querying.");
});
