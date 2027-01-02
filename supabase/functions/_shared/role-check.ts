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

/**
 * Team permission check on the SERVICE connection.
 *
 * Reads `team_assignments` + `team_roles` + `team_role_permissions` directly
 * (same reason as `roleCheck`: `team_has_permission` RPC is bound to `auth.uid()`
 * and returns false on a service connection).
 *
 * An assignment is active when:
 *   - revoked_at IS NULL
 *   - expires_at IS NULL OR expires_at > now()
 *   - the role's deleted_at IS NULL (soft-deleted roles are inactive)
 *
 * Fail closed: any read error or unexpected shape → false.
 */
export async function teamHasPermission(db: RoleReader, userId: unknown, permission: string): Promise<RoleAnswer> {
  if (typeof userId !== "string" || !UUID.test(userId)) return { data: false, error: { message: "team permission: invalid user id" } };
  if (typeof permission !== "string" || !permission) return { data: false, error: { message: "team permission: empty key" } };
  try {
    const { data, error } = await (db.from("team_assignments") as TeamPermTable)
      .select("role_id")
      .eq("user_id", userId)
      .is("revoked_at", null)
      .or("expires_at.is.null,expires_at.gt." + new Date().toISOString())
      .limit(200);
    if (error) return { data: false, error: { message: "team permission: read failed" } };
    if (!Array.isArray(data)) return { data: false, error: { message: "team permission: unexpected answer" } };
    if (data.length === 0) return { data: false, error: null };

    const activeRoleIds: string[] = [];
    for (const row of data as Array<{ role_id?: unknown }>) {
      if (typeof row?.role_id !== "string") continue;
      activeRoleIds.push(row.role_id);
    }
    if (activeRoleIds.length === 0) return { data: false, error: null };

    // Check if any active role has the requested permission and is not soft-deleted.
    // We query team_role_permissions joined with team_roles.
    // Since we're on a service connection, we read team_role_permissions and team_roles separately.
    const roleIds = activeRoleIds;
    const { data: permData, error: permError } = await (db.from("team_role_permissions") as TeamPermCheckTable)
      .select("role_id, permission_key")
      .in("role_id", roleIds)
      .eq("permission_key", permission)
      .limit(1);
    if (permError) return { data: false, error: { message: "team permission: perm read failed" } };
    if (!Array.isArray(permData) || permData.length === 0) return { data: false, error: null };

    // Verify the role is not soft-deleted.
    const matchRoleId = (permData[0] as { role_id?: string })?.role_id;
    if (typeof matchRoleId !== "string") return { data: false, error: null };

    const { data: roleData, error: roleError } = await (db.from("team_roles") as TeamRoleCheckTable)
      .select("id, deleted_at")
      .eq("id", matchRoleId)
      .limit(1);
    if (roleError) return { data: false, error: { message: "team permission: role read failed" } };
    if (!Array.isArray(roleData) || roleData.length === 0) return { data: false, error: null };
    const roleRow = roleData[0] as { deleted_at?: string | null } | undefined;
    if (roleRow?.deleted_at) return { data: false, error: null };

    return { data: true, error: null };
  } catch {
    return { data: false, error: { message: "team permission: read failed" } };
  }
}

/**
 * Reads ALL team permissions for a user on the SERVICE connection.
 * Returns a deduplicated array of permission keys. Fail closed → empty array.
 */
export async function teamUserPermissions(db: RoleReader, userId: unknown): Promise<string[]> {
  if (typeof userId !== "string" || !UUID.test(userId)) return [];
  try {
    const { data: assignments, error: aErr } = await (db.from("team_assignments") as TeamPermTable)
      .select("role_id")
      .eq("user_id", userId)
      .is("revoked_at", null)
      .or("expires_at.is.null,expires_at.gt." + new Date().toISOString())
      .limit(200);
    if (aErr || !Array.isArray(assignments)) return [];
    const activeRoleIds = (assignments as Array<{ role_id?: unknown }>)
      .map((r) => r?.role_id)
      .filter((id): id is string => typeof id === "string");
    if (activeRoleIds.length === 0) return [];

    const { data: roles, error: rErr } = await (db.from("team_roles") as TeamRoleListTable)
      .select("id, deleted_at")
      .in("id", activeRoleIds)
      .limit(200);
    if (rErr || !Array.isArray(roles)) return [];
    const liveRoleIds = new Set((roles as Array<{ id?: string; deleted_at?: string | null }>)
      .filter((r) => typeof r?.id === "string" && !r.deleted_at)
      .map((r) => r.id as string));
    if (liveRoleIds.size === 0) return [];

    const { data: perms, error: pErr } = await (db.from("team_role_permissions") as TeamPermListTable)
      .select("permission_key")
      .in("role_id", [...liveRoleIds]);
    if (pErr || !Array.isArray(perms)) return [];
    return [...new Set((perms as Array<{ permission_key?: string }>).map((p) => p.permission_key).filter((k): k is string => typeof k === "string"))];
  } catch {
    return [];
  }
}

// Extended query-builder types for team tables (loose, same pattern as RoleQuery).
// Each query type also satisfies RoleRows so it can be awaited at any point in the chain.
type TeamPermTable = { select(columns: string): TeamPermQuery };
type TeamPermQuery = RoleRows & { eq(column: string, value: string): TeamPermQuery; is(column: string, value: null): TeamPermQuery; or(filters: string): TeamPermQuery; limit(count: number): RoleRows };
type TeamPermCheckTable = { select(columns: string): TeamPermCheckQuery };
type TeamPermCheckQuery = RoleRows & { eq(column: string, value: string): TeamPermCheckQuery; in(column: string, values: string[]): TeamPermCheckQuery; limit(count: number): RoleRows };
type TeamRoleCheckTable = { select(columns: string): TeamRoleCheckQuery };
type TeamRoleCheckQuery = RoleRows & { eq(column: string, value: string): TeamRoleCheckQuery; limit(count: number): RoleRows };
type TeamRoleListTable = { select(columns: string): TeamRoleListQuery };
type TeamRoleListQuery = RoleRows & { in(column: string, values: string[]): TeamRoleListQuery; limit(count: number): RoleRows };
type TeamPermListTable = { select(columns: string): TeamPermListQuery };
type TeamPermListQuery = RoleRows & { in(column: string, values: string[]): TeamPermListQuery; limit(count: number): RoleRows };
