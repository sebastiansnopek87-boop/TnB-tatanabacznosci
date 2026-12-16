// Unit tests for the service-connection role check. FAKE reader: no database is contacted.
import { assertEquals } from "jsr:@std/assert@1";
import { APP_ROLES, type AppRole, roleCheck } from "./role-check.ts";

const USER = "11111111-1111-4111-8111-111111111111";
const OTHER = "22222222-2222-4222-8222-222222222222";
type Row = { user_id: string; role: string };

function reader(rows: Row[] | unknown, error: unknown = null, seen: string[] = []) {
  return {
    from(table: string) {
      seen.push("from:" + table);
      const filters: Record<string, string> = {};
      const q = {
        select(cols: string) { seen.push("select:" + cols); return q; },
        eq(col: string, value: string) { filters[col] = value; seen.push(`eq:${col}=${value}`); return q; },
        limit(_n: number) {
          if (error) return Promise.resolve({ data: null, error });
          if (!Array.isArray(rows)) return Promise.resolve({ data: rows, error: null });
          return Promise.resolve({ data: (rows as Row[]).filter((r) => r.user_id === filters.user_id && r.role === filters.role).slice(0, 1), error: null });
        },
      };
      return q;
    },
  };
}

Deno.test("grants each role only to the account that holds it", async () => {
  const rows = [{ user_id: USER, role: "admin" }, { user_id: USER, role: "superadmin" }, { user_id: OTHER, role: "premium" }];
  assertEquals(await roleCheck(reader(rows), USER, "admin"), { data: true, error: null });
  assertEquals(await roleCheck(reader(rows), USER, "superadmin"), { data: true, error: null });
  assertEquals(await roleCheck(reader(rows), USER, "premium"), { data: false, error: null });
  assertEquals(await roleCheck(reader(rows), OTHER, "admin"), { data: false, error: null });
  assertEquals(await roleCheck(reader(rows), OTHER, "premium"), { data: true, error: null });
});

Deno.test("superadmin alone does not count as admin (the admin row is still required)", async () => {
  const rows = [{ user_id: USER, role: "superadmin" }];
  assertEquals((await roleCheck(reader(rows), USER, "admin")).data, false);
  assertEquals((await roleCheck(reader(rows), USER, "superadmin")).data, true);
});

Deno.test("an account with no role rows is not granted anything", async () => {
  for (const role of APP_ROLES) assertEquals(await roleCheck(reader([]), USER, role), { data: false, error: null });
});

Deno.test("reads user_roles filtered by the verified account and the asked role, and never calls has_role", async () => {
  const seen: string[] = [];
  await roleCheck(reader([{ user_id: USER, role: "admin" }], null, seen), USER, "admin");
  assertEquals(seen, ["from:user_roles", "select:user_id, role", `eq:user_id=${USER}`, "eq:role=admin"]);
});

Deno.test("fails closed on a read error, a thrown error and an unexpected answer", async () => {
  const failed = await roleCheck(reader(null, { message: "permission denied for table user_roles" }), USER, "admin");
  assertEquals(failed.data, false);
  assertEquals(failed.error?.message, "role check: read failed"); // the database text is not passed on
  const thrown = await roleCheck({ from() { throw new Error("network down"); } }, USER, "admin");
  assertEquals(thrown, { data: false, error: { message: "role check: read failed" } });
  for (const odd of [null, undefined, true, "true", { role: "admin" }]) assertEquals((await roleCheck(reader(odd), USER, "admin")).data, false);
});

Deno.test("does not trust a row that names another account or another role", async () => {
  const lying = { from: () => ({ select: () => ({ eq: () => ({ eq: () => ({ limit: () => Promise.resolve({ data: [{ user_id: OTHER, role: "admin" }], error: null }) }) }) }) }) };
  assertEquals((await roleCheck(lying, USER, "admin")).data, false);
  const wrongRole = { from: () => ({ select: () => ({ eq: () => ({ eq: () => ({ limit: () => Promise.resolve({ data: [{ user_id: USER, role: "premium" }], error: null }) }) }) }) }) };
  assertEquals((await roleCheck(wrongRole, USER, "admin")).data, false);
});

Deno.test("rejects a malformed account id or an unknown role without reading anything", async () => {
  const seen: string[] = [];
  const db = reader([{ user_id: USER, role: "admin" }], null, seen);
  for (const id of [null, undefined, "", "admin", 42, `${USER}' or '1'='1`]) assertEquals((await roleCheck(db, id, "admin")).data, false);
  assertEquals((await roleCheck(db, USER, "owner" as unknown as AppRole)).data, false);
  assertEquals(seen, []);
});
