/**
 * Role check for code that holds the SERVICE connection.
 *
 * `public.has_role(_user_id, _role)` is bound to `auth.uid()` since migration
 * 0060: it answers true only when the caller's own JWT belongs to `_user_id`.
 * A service connection carries no user JWT, so `auth.uid()` is empty there and
 * `has_role` answers false for everybody, real administrators included. That
 * showed as "Brak uprawnień administratora." inside a panel the browser had
 * correctly opened.
 *
 * So a function that already verified the caller's session token
 * (`auth.getUser(token)`) reads that account's row in `user_roles` directly.
 * The user id must come from the verified token, never from the request body.
 *
 * Fail closed: a read error, an unexpected answer shape, a malformed id or an
 * unknown role are all "not granted". The answer keeps the `{ data, error }`
 * shape of the former RPC call so call sites keep their existing handling.
 */
export const APP_ROLES = ["superadmin", "admin", "moderator", "editor", "support", "premium"] as const;
export type AppRole = (typeof APP_ROLES)[number];

// Loose on purpose: every function builds its own client type, and comparing the
// full query-builder types here makes the compiler give up (TS2589).
type RoleReader = { from: (table: string) => unknown };
type RoleRows = PromiseLike<{ data: unknown; error: unknown }>;
type RoleQuery = { eq(column: string, value: string): RoleQuery; limit(count: number): RoleRows };
type RoleTable = { select(columns: string): RoleQuery };

export type RoleAnswer = { data: boolean; error: { message: string } | null };

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export async function roleCheck(db: RoleReader, userId: unknown, role: AppRole): Promise<RoleAnswer> {
  if (typeof userId !== "string" || !UUID.test(userId)) return { data: false, error: { message: "role check: invalid user id" } };
  if (!(APP_ROLES as readonly string[]).includes(role)) return { data: false, error: { message: "role check: unknown role" } };
  try {
    const { data, error } = await (db.from("user_roles") as RoleTable).select("user_id, role").eq("user_id", userId).eq("role", role).limit(1);
    if (error) return { data: false, error: { message: "role check: read failed" } };
    if (!Array.isArray(data)) return { data: false, error: { message: "role check: unexpected answer" } };
    // Re-check the row itself: the answer counts only when it names this account and this role.
    const row = data[0] as { user_id?: unknown; role?: unknown } | undefined;
    const granted = data.length === 1 && row?.user_id === userId && row?.role === role;
    return { data: granted, error: null };
  } catch {
    return { data: false, error: { message: "role check: read failed" } };
  }
}
