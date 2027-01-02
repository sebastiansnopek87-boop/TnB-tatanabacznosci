import { createClient } from "@supabase/supabase-js";
import { z } from "zod";
import { corsHeaders as supabaseCorsHeaders } from "npm:@supabase/supabase-js@2.117.2/cors";
import { roleCheck, teamHasPermission, teamUserPermissions, type AppRole } from "../_shared/role-check.ts";
import { readAdminMfaState } from "../_shared/admin-mfa.ts";

type Context = {
  supabase: any;
  supabaseAdmin: any;
  userClaims?: { id?: string; email?: string; sessionId?: string; aal?: string };
};

class ApiError extends Error {
  constructor(message: string, readonly status: number, readonly code: string) {
    super(message);
  }
}

const allowedOrigins = new Set([
  "https://tatanabacznosci.pl",
  "https://www.tatanabacznosci.pl",
  "http://localhost:5173",
]);

function corsHeaders(origin: string | null): Headers {
  const headers = new Headers(supabaseCorsHeaders);
  headers.set("Access-Control-Allow-Methods", "POST, OPTIONS");
  headers.set("Access-Control-Max-Age", "86400");
  headers.set("Vary", "Origin");
  headers.delete("Access-Control-Allow-Origin");
  if (origin && allowedOrigins.has(origin)) headers.set("Access-Control-Allow-Origin", origin);
  return headers;
}

function envKey(...names: string[]): string | null {
  for (const name of names) {
    const raw = Deno.env.get(name);
    if (!raw) continue;
    try {
      const value = JSON.parse(raw);
      if (typeof value === "string") return value;
      if (value && typeof value.default === "string") return value.default;
      continue;
    } catch {
      return raw;
    }
  }
  return null;
}

function createSupabaseFetch(apiKey: string): typeof fetch {
  return (input, init) => {
    const headers = new Headers(
      typeof Request !== "undefined" && input instanceof Request ? input.headers : undefined,
    );
    if (init?.headers) new Headers(init.headers).forEach((value, key) => headers.set(key, value));
    if (
      (apiKey.startsWith("sb_publishable_") || apiKey.startsWith("sb_secret_")) &&
      headers.get("Authorization") === "Bearer " + apiKey
    ) headers.delete("Authorization");
    headers.set("apikey", apiKey);
    return fetch(input, { ...init, headers });
  };
}

async function createRequestContext(req: Request): Promise<Context> {
  const authorization = req.headers.get("authorization");
  if (!authorization?.startsWith("Bearer ")) {
    throw new ApiError("Wymagane jest zalogowanie.", 401, "unauthorized");
  }

  const token = authorization.slice("Bearer ".length).trim();
  if (!token) throw new ApiError("Wymagane jest zalogowanie.", 401, "unauthorized");

  const url = Deno.env.get("SUPABASE_URL");
  const publishableKey = envKey("SUPABASE_PUBLISHABLE_KEYS", "SUPABASE_PUBLISHABLE_KEY", "SUPABASE_ANON_KEY");
  const secretKey = envKey("SUPABASE_SECRET_KEYS", "SUPABASE_SECRET_KEY", "SUPABASE_SERVICE_ROLE_KEY");

  if (!url || !publishableKey || !secretKey) {
    console.error("TNB Supabase runtime configuration is incomplete");
    throw new ApiError("Usługa jest chwilowo niedostępna.", 503, "backend_not_configured");
  }

  const supabase = createClient(url, publishableKey, {
    global: {
      fetch: createSupabaseFetch(publishableKey),
      headers: { Authorization: "Bearer " + token },
    },
    auth: { storage: undefined, persistSession: false, autoRefreshToken: false, detectSessionInUrl: false },
  });

  const { data, error } = await supabase.auth.getUser(token);
  const userId = data?.user?.id;
  if (error || typeof userId !== "string" || !userId) {
    throw new ApiError("Sesja jest nieprawidłowa lub wygasła.", 401, "unauthorized");
  }

  const supabaseAdmin = createClient(url, secretKey, {
    global: { fetch: createSupabaseFetch(secretKey) },
    auth: { storage: undefined, persistSession: false, autoRefreshToken: false, detectSessionInUrl: false },
  });

  const jwtPayload = decodeJwtPayload(token);
  const sessionId = typeof jwtPayload?.["session_id"] === "string" ? jwtPayload["session_id"] : undefined;
  const aal = typeof jwtPayload?.["aal"] === "string" ? jwtPayload["aal"] : undefined;

  return {
    supabase,
    supabaseAdmin,
    userClaims: { id: userId, email: data.user.email ?? undefined, sessionId, aal },
  };
}

function decodeJwtPayload(token: string): Record<string, unknown> | null {
  try {
    const parts = token.split(".");
    if (parts.length !== 3) return null;
    const payload = atob(parts[1].replace(/-/g, "+").replace(/_/g, "/"));
    return JSON.parse(decodeURIComponent(escape(payload)));
  } catch {
    return null;
  }
}

function addCors(response: Response, headers: Headers): Response {
  const merged = new Headers(response.headers);
  headers.forEach((value, key) => merged.set(key, value));
  return new Response(response.body, {
    status: response.status,
    statusText: response.statusText,
    headers: merged,
  });
}

// --- Katalog uprawnień (musi być zgodny z src/lib/team-permissions.ts) ---
const ALL_PERMISSIONS = [
  "dashboard.view",
  "content.articles.manage", "content.podcast.manage", "content.multimedia.manage", "content.ai.use", "content.standards.manage",
  "community.moderate", "community.reports.handle",
  "communication.messages.read", "communication.newsletter.manage", "communication.templates.manage", "communication.events.manage", "communication.notifications.view", "communication.smtp.configure",
  "sales.orders.view", "sales.products.manage", "sales.payments.manage", "sales.delivery.manage",
  "finance.invoices.view", "finance.payouts.view",
  "users.list", "users.roles.manage", "users.accounts.manage",
  "meetings.manage", "meetings.consultations.manage",
  "team.roles.manage", "team.tasks.manage", "team.approvals.handle", "team.activity.view",
  "system.security.manage", "system.settings.manage", "system.brand.manage", "system.modules.manage", "system.pages.manage",
];

const SUPERADMIN_ONLY_PERMS = new Set([
  "system.security.manage", "system.settings.manage", "team.roles.manage", "communication.smtp.configure",
]);

const SYSTEM_ROLES: Array<{ key: string; name: string; description: string; permissions: string[] }> = [
  { key: "superadmin", name: "Superadministrator", description: "Pełna kontrola nad platformą", permissions: ALL_PERMISSIONS.slice() },
  { key: "admin", name: "Administrator", description: "Prawa ręka superadmina — kluczowe operacje wymagają zatwierdzenia", permissions: ALL_PERMISSIONS.filter((p) => !SUPERADMIN_ONLY_PERMS.has(p)) },
  { key: "editor_in_chief", name: "Redaktor naczelny", description: "Zarządzanie treściami i redakcją", permissions: ["dashboard.view", "content.articles.manage", "content.podcast.manage", "content.multimedia.manage", "content.ai.use", "content.standards.manage", "community.moderate", "community.reports.handle", "users.list", "team.tasks.manage", "team.approvals.handle", "team.activity.view"] },
  { key: "editor", name: "Redaktor", description: "Tworzenie i edycja artykułów", permissions: ["dashboard.view", "content.articles.manage", "content.ai.use", "team.tasks.manage", "team.activity.view"] },
  { key: "moderator", name: "Moderator", description: "Moderacja społeczności", permissions: ["dashboard.view", "community.moderate", "community.reports.handle", "team.tasks.manage", "team.activity.view"] },
  { key: "support", name: "Obsługa użytkowników", description: "Wsparcie użytkowników", permissions: ["dashboard.view", "users.list", "communication.messages.read", "team.tasks.manage", "team.activity.view"] },
  { key: "meetings_coordinator", name: "Koordynator spotkań", description: "Organizacja spotkań i webinarów", permissions: ["dashboard.view", "meetings.manage", "meetings.consultations.manage", "team.tasks.manage", "team.activity.view"] },
  { key: "sales_specialist", name: "Specjalista sprzedaży", description: "Zarządzanie sprzedażą", permissions: ["dashboard.view", "sales.orders.view", "sales.products.manage", "sales.delivery.manage", "team.tasks.manage", "team.activity.view"] },
  { key: "accounting", name: "Księgowość", description: "Faktury i rozliczenia", permissions: ["dashboard.view", "sales.orders.view", "finance.invoices.view", "finance.payouts.view", "team.tasks.manage", "team.activity.view"] },
  { key: "multimedia_manager", name: "Opiekun multimediów", description: "Zarządzanie multimediami", permissions: ["dashboard.view", "content.multimedia.manage", "content.podcast.manage", "team.tasks.manage", "team.activity.view"] },
  { key: "local_leader", name: "Lider lokalny", description: "Lokalne spotkania i społeczność", permissions: ["dashboard.view", "meetings.manage", "community.moderate", "team.tasks.manage", "team.activity.view"] },
];

// --- Weryfikacja ról i uprawnień ---
async function isAppRole(ctx: Context, role: AppRole): Promise<boolean> {
  const { data } = await roleCheck(ctx.supabaseAdmin, ctx.userClaims!.id, role);
  return data === true;
}

async function requireAdmin(ctx: Context): Promise<void> {
  const isAdmin = await isAppRole(ctx, "admin");
  if (!isAdmin) throw new ApiError("Brak uprawnień administratora.", 403, "forbidden");
  await requireMfa(ctx);
}

async function requireMfa(ctx: Context): Promise<void> {
  const mfaState = await readAdminMfaState(ctx.supabase);
  if (mfaState === "required") throw new ApiError("Wymagane uwierzytelnienie dwuskładnikowe.", 403, "mfa_required");
  if (mfaState === "unavailable") throw new ApiError("Nie udało się sprawdzić uwierzytelnienia dwuskładnikowego.", 503, "mfa_check_failed");
}

async function isSuperadmin(ctx: Context): Promise<boolean> {
  const isAdmin = await isAppRole(ctx, "admin");
  if (!isAdmin) return false;
  const { data } = await roleCheck(ctx.supabaseAdmin, ctx.userClaims!.id, "superadmin");
  return data === true;
}

async function requireSuperadmin(ctx: Context): Promise<void> {
  await requireAdmin(ctx);
  if (!(await isSuperadmin(ctx))) throw new ApiError("Ta operacja wymaga uprawnień superadministratora.", 403, "superadmin_required");
}

async function hasTeamPerm(ctx: Context, permission: string): Promise<boolean> {
  if (await isSuperadmin(ctx)) return true;
  const { data } = await teamHasPermission(ctx.supabaseAdmin, ctx.userClaims!.id, permission);
  return data === true;
}

async function requireTeamPerm(ctx: Context, permission: string): Promise<void> {
  await requireAdmin(ctx);
  if (!(await hasTeamPerm(ctx, permission))) {
    throw new ApiError("Brak uprawnień do tej operacji.", 403, "forbidden");
  }
}

// System roles and their default permissions are seeded by a one-time SQL
// migration (team_roles_permissions). The Edge function never re-seeds —
// superadmin can freely remove permissions without them being restored.

// --- logActivity ---
async function logActivity(ctx: Context, entry: {
  action: string;
  targetType: string;
  targetId?: string;
  detail?: string;
}): Promise<void> {
  try {
    const { error } = await ctx.supabaseAdmin.from("team_activity_log").insert({
      actor_id: ctx.userClaims!.id,
      action: entry.action,
      target_kind: entry.targetType,
      target_id: entry.targetId ?? null,
      detail: entry.detail?.slice(0, 500) ?? null,
    });
    if (error) throw error;
  } catch {
    console.error("team activity log failed");
    throw new ApiError("Zmiana została zapisana, ale nie udało się zapisać jej w historii.", 500, "audit_write_failed");
  }
}

// --- Pobierz e-mail użytkownika po ID ---
async function getUserEmail(ctx: Context, userId: string): Promise<string | null> {
  const { data } = await ctx.supabaseAdmin.auth.admin.getUserById(userId);
  return data?.user?.email ?? null;
}

// --- Zod schema ---
const RequestSchema = z.discriminatedUnion("action", [
  z.object({ action: z.literal("listRoles") }),
  z.object({
    action: z.literal("createRole"),
    key: z.string().min(2).max(60).regex(/^[a-z0-9_-]+$/),
    name: z.string().min(2).max(100),
    description: z.string().max(500).default(""),
    permissions: z.array(z.string()).default([]),
  }),
  z.object({
    action: z.literal("updateRole"),
    id: z.string().uuid(),
    name: z.string().min(2).max(100).optional(),
    description: z.string().max(500).optional(),
    permissions: z.array(z.string()).optional(),
  }),
  z.object({ action: z.literal("deleteRole"), id: z.string().uuid() }),
  z.object({ action: z.literal("listAssignments"), userId: z.string().uuid().optional() }),
  z.object({
    action: z.literal("assignRole"),
    userId: z.string().uuid(),
    roleId: z.string().uuid(),
    expiresAt: z.string().datetime().optional(),
    approvalId: z.string().uuid().optional(),
  }),
  z.object({ action: z.literal("revokeAssignment"), assignmentId: z.string().uuid() }),
  z.object({ action: z.literal("listTaskAssignees") }),
  z.object({
    action: z.literal("listTasks"),
    status: z.enum(["", "open", "in_progress", "review", "done", "rejected"]).default(""),
  }),
  z.object({
    action: z.literal("createTask"),
    title: z.string().min(1).max(200),
    description: z.string().max(2000).default(""),
    assignedTo: z.string().uuid().optional(),
    priority: z.enum(["low", "normal", "high"]).default("normal"),
  }),
  z.object({
    action: z.literal("updateTaskStatus"),
    taskId: z.string().uuid(),
    status: z.enum(["open", "in_progress", "review", "done", "rejected"]),
  }),
  z.object({
    action: z.literal("addTaskComment"),
    taskId: z.string().uuid(),
    body: z.string().min(1).max(2000),
  }),
  z.object({
    action: z.literal("listApprovals"),
    status: z.enum(["", "pending", "approved", "rejected", "executed"]).default(""),
    assignment: z.object({ userId: z.string().uuid(), roleId: z.string().uuid() }).optional(),
  }),
  z.object({
    action: z.literal("createApproval"),
    operationType: z.string().min(1).max(100),
    targetType: z.string().min(1).max(100),
    targetId: z.string().max(200).default(""),
    reason: z.string().max(500).default(""),
    expiresAt: z.string().datetime().optional(),
    roleId: z.string().uuid().optional(),
  }),
  z.object({
    action: z.literal("decideApproval"),
    approvalId: z.string().uuid(),
    decision: z.enum(["approved", "rejected"]),
    note: z.string().max(500).default(""),
  }),
  z.object({ action: z.literal("listActivityLog"), page: z.number().int().min(0).max(100).default(0) }),
  z.object({ action: z.literal("getMyPermissions") }),
  z.object({ action: z.literal("getRolePermissions"), roleId: z.string().uuid() }),
]);

// --- Akcje: Role ---
async function listRoles(ctx: Context): Promise<Response> {
  await requireAdmin(ctx);
  const { data, error } = await ctx.supabaseAdmin
    .from("team_roles")
    .select("id, key, name, description, is_system, created_at, created_by")
    .is("deleted_at", null)
    .order("is_system", { ascending: false })
    .order("name", { ascending: true });
  if (error) throw new ApiError("Nie udało się pobrać ról.", 500, "db_error");

  // Dołącz liczbę uprawnień i przypisań.
  const roles = Array.isArray(data) ? data : [];
  const result = [];
  for (const role of roles) {
    const { count: permCount } = await ctx.supabaseAdmin
      .from("team_role_permissions")
      .select("role_id", { count: "exact", head: true })
      .eq("role_id", role.id);
    const { count: assignCount } = await ctx.supabaseAdmin
      .from("team_assignments")
      .select("id", { count: "exact", head: true })
      .eq("role_id", role.id)
      .is("revoked_at", null);
    result.push({ ...role, permissions_count: permCount ?? 0, assignments_count: assignCount ?? 0 });
  }
  return Response.json({ roles: result });
}

async function createRole(ctx: Context, input: {
  key: string; name: string; description: string; permissions: string[];
}): Promise<Response> {
  await requireSuperadmin(ctx);
  // Sprawdź unikalność klucza.
  const { data: existing } = await ctx.supabaseAdmin.from("team_roles").select("id").eq("key", input.key).is("deleted_at", null).limit(1);
  if (Array.isArray(existing) && existing.length > 0) {
    throw new ApiError("Rola o tym kluczu już istnieje.", 409, "duplicate_key");
  }
  // Filtruj uprawnienia: nowa rola nie może mieć SUPERADMIN_ONLY_PERMS.
  const validPerms = input.permissions.filter((p) => ALL_PERMISSIONS.includes(p) && !SUPERADMIN_ONLY_PERMS.has(p));

  const { data, error } = await ctx.supabaseAdmin.from("team_roles").insert({
    key: input.key,
    name: input.name,
    description: input.description,
    is_system: false,
    created_by: ctx.userClaims!.id,
  }).select("id").single();
  if (error) throw new ApiError("Nie udało się utworzyć roli.", 500, "db_error");

  if (validPerms.length > 0) {
    await ctx.supabaseAdmin.from("team_role_permissions").insert(
      validPerms.map((p) => ({ role_id: data.id, permission_key: p })),
    );
  }

  await logActivity(ctx, { action: "role_created", targetType: "team_role", targetId: data.id, detail: input.name + " (" + input.key + ")" });
  return Response.json({ ok: true, id: data.id });
}

async function updateRole(ctx: Context, input: {
  id: string; name?: string; description?: string; permissions?: string[];
}): Promise<Response> {
  await requireSuperadmin(ctx);
  const { data: role, error: roleErr } = await ctx.supabaseAdmin.from("team_roles").select("id, key, is_system").eq("id", input.id).is("deleted_at", null).single();
  if (roleErr || !role) throw new ApiError("Rola nie została znaleziona.", 404, "not_found");

  const updates: Record<string, unknown> = {};
  if (input.name !== undefined) updates.name = input.name;
  if (input.description !== undefined) updates.description = input.description;
  if (Object.keys(updates).length > 0) {
    const { error } = await ctx.supabaseAdmin.from("team_roles").update(updates).eq("id", input.id);
    if (error) throw new ApiError("Nie udało się zaktualizować roli.", 500, "db_error");
  }

  if (input.permissions !== undefined) {
    // Dla roli systemowej superadmin: wszystkie uprawnienia; dla admin: wszystkie oprócz SUPERADMIN_ONLY;
    // dla roli niestandardowej: tylko dozwolone uprawnienia.
    let validPerms = input.permissions.filter((p) => ALL_PERMISSIONS.includes(p));
    if (role.is_system && role.key === "superadmin") {
      validPerms = ALL_PERMISSIONS.slice();
    } else if (role.is_system && role.key === "admin") {
      validPerms = validPerms.filter((p) => !SUPERADMIN_ONLY_PERMS.has(p));
    } else {
      validPerms = validPerms.filter((p) => !SUPERADMIN_ONLY_PERMS.has(p));
    }

    // Replace: usuń stare, wstaw nowe.
    await ctx.supabaseAdmin.from("team_role_permissions").delete().eq("role_id", input.id);
    if (validPerms.length > 0) {
      await ctx.supabaseAdmin.from("team_role_permissions").insert(
        validPerms.map((p) => ({ role_id: input.id, permission_key: p })),
      );
    }
  }

  await logActivity(ctx, { action: "role_updated", targetType: "team_role", targetId: input.id, detail: role.key });
  return Response.json({ ok: true });
}

async function deleteRole(ctx: Context, input: { id: string }): Promise<Response> {
  await requireSuperadmin(ctx);
  const { data: role, error: roleErr } = await ctx.supabaseAdmin.from("team_roles").select("id, key, is_system").eq("id", input.id).is("deleted_at", null).single();
  if (roleErr || !role) throw new ApiError("Rola nie została znaleziona.", 404, "not_found");
  if (role.is_system) throw new ApiError("Nie można usunąć roli systemowej.", 400, "system_role_protected");

  // Sprawdź aktywne przypisania.
  const { count } = await ctx.supabaseAdmin.from("team_assignments").select("id", { count: "exact", head: true }).eq("role_id", input.id).is("revoked_at", null);
  if (typeof count === "number" && count > 0) {
    throw new ApiError("Nie można usunąć roli z aktywnymi przypisaniami.", 400, "has_assignments");
  }

  const { error } = await ctx.supabaseAdmin.from("team_roles").update({ deleted_at: new Date().toISOString() }).eq("id", input.id);
  if (error) throw new ApiError("Nie udało się usunąć roli.", 500, "db_error");

  await logActivity(ctx, { action: "role_deleted", targetType: "team_role", targetId: input.id, detail: role.key });
  return Response.json({ ok: true });
}

async function getRolePermissions(ctx: Context, input: { roleId: string }): Promise<Response> {
  await requireAdmin(ctx);
  const { data: role } = await ctx.supabaseAdmin.from("team_roles").select("id, key, name, description, is_system").eq("id", input.roleId).is("deleted_at", null).single();
  if (!role) throw new ApiError("Rola nie została znaleziona.", 404, "not_found");
  const { data: perms } = await ctx.supabaseAdmin.from("team_role_permissions").select("permission_key").eq("role_id", input.roleId);
  const permissions = Array.isArray(perms) ? perms.map((p: { permission_key?: string }) => p.permission_key).filter((k): k is string => typeof k === "string") : [];
  return Response.json({ role, permissions });
}

// --- Akcje: Przypisania ---
async function listAssignments(ctx: Context, input: { userId?: string }): Promise<Response> {
  await requireAdmin(ctx);
  let query = ctx.supabaseAdmin
    .from("team_assignments")
    .select("id, user_id, role_id, assigned_by, assigned_at, expires_at, revoked_at, team_roles(key, name)")
    .order("assigned_at", { ascending: false });
  if (input.userId) query = query.eq("user_id", input.userId);
  const { data, error } = await query;
  if (error) throw new ApiError("Nie udało się pobrać przypisań.", 500, "db_error");

  const assignments = Array.isArray(data) ? data : [];
  const result = [];
  for (const a of assignments) {
    const email = await getUserEmail(ctx, a.user_id);
    result.push({
      id: a.id,
      user_id: a.user_id,
      user_email: email,
      role_id: a.role_id,
      role_key: a.team_roles?.key ?? null,
      role_name: a.team_roles?.name ?? null,
      assigned_by: a.assigned_by,
      assigned_at: a.assigned_at,
      expires_at: a.expires_at,
      revoked_at: a.revoked_at,
    });
  }
  return Response.json({ assignments: result });
}

async function assignRole(ctx: Context, input: {
  userId: string; roleId: string; expiresAt?: string; approvalId?: string;
}): Promise<Response> {
  await requireAdmin(ctx);
  // Sprawdź rolę.
  const { data: role } = await ctx.supabaseAdmin.from("team_roles").select("id, key, is_system").eq("id", input.roleId).is("deleted_at", null).single();
  if (!role) throw new ApiError("Rola nie została znaleziona.", 404, "not_found");

  const isSystemAdmin = role.is_system && role.key === "admin";
  const isSystemSuperadmin = role.is_system && role.key === "superadmin";

  // Tylko rola systemowa admin może być nadana przez administratora na podstawie
  // zatwierdzonego wniosku. Dla wszystkich pozostałych ról (w tym superadmin)
  // approvalId jest odrzucane — nie można nim obejść requireSuperadmin ani
  // oznaczyć niepowiązanego wniosku jako wykonanego.
  if (input.approvalId && !isSystemAdmin) {
    throw new ApiError("Wniosek o zatwierdzenie nie dotyczy tej operacji.", 400, "approval_not_applicable");
  }

  // superadmin oraz admin bez wniosku zawsze wymagają requireSuperadmin.
  if (isSystemSuperadmin || (isSystemAdmin && !input.approvalId)) {
    await requireSuperadmin(ctx);
  }

  // Sprawdź czy już nie ma aktywnego przypisania tej roli.
  const { data: existing } = await ctx.supabaseAdmin
    .from("team_assignments")
    .select("id")
    .eq("user_id", input.userId)
    .eq("role_id", input.roleId)
    .is("revoked_at", null)
    .limit(1);
  if (Array.isArray(existing) && existing.length > 0) {
    throw new ApiError("Ten użytkownik ma już tę rolę.", 409, "already_assigned");
  }

  // Dla roli admin z approvalId: zablokuj wniosek atomowo przed insercją.
  // Warunkowy UPDATE sprawdza wszystkie ograniczenia (status, executed_at,
  // wnioskodawca, operacja, cel, rola, wygaśnięcie) w jednej operacji DB.
  // Jeśli 0 wierszy zostało zmienionych — wniosek był nieważny.
  if (isSystemAdmin && input.approvalId) {
    const nowIso = new Date().toISOString();
    const { data: locked, error: lockErr } = await ctx.supabaseAdmin.from("team_approvals")
      .update({ status: "executed", executed_at: nowIso })
      .eq("id", input.approvalId)
      .eq("status", "approved")
      .is("executed_at", null)
      .eq("requested_by", ctx.userClaims!.id)
      .eq("action_key", "assign_role")
      .eq("target_kind", "user")
      .eq("target_id", input.userId)
      .eq("payload->>userId", input.userId)
      .eq("payload->>roleId", input.roleId)
      .or("expires_at.is.null,expires_at.gt." + nowIso)
      .select("id");
    if (lockErr || !Array.isArray(locked) || locked.length === 0) {
      throw new ApiError("Wniosek nie został zatwierdzony, wygasł, dotyczy innej operacji lub został już wykonany.", 400, "approval_invalid");
    }
  }

  const { data, error } = await ctx.supabaseAdmin.from("team_assignments").insert({
    user_id: input.userId,
    role_id: input.roleId,
    assigned_by: ctx.userClaims!.id,
    expires_at: input.expiresAt ?? null,
  }).select("id").single();
  if (error) {
    // Przywróć wniosek do statusu approved, jeśli blokada została zastosowana.
    if (isSystemAdmin && input.approvalId) {
      await ctx.supabaseAdmin.from("team_approvals").update({ status: "approved", executed_at: null }).eq("id", input.approvalId);
    }
    throw new ApiError("Nie udało się przypisać roli.", 500, "db_error");
  }

  await logActivity(ctx, {
    action: "role_assigned",
    targetType: "user",
    targetId: input.userId,
    detail: role.key + (input.expiresAt ? " do " + input.expiresAt : "") + (input.approvalId ? " (wniosek " + input.approvalId + ")" : ""),
  });
  return Response.json({ ok: true, id: data.id });
}

async function revokeAssignment(ctx: Context, input: { assignmentId: string }): Promise<Response> {
  await requireAdmin(ctx);
  const { data: assignment } = await ctx.supabaseAdmin
    .from("team_assignments")
    .select("id, user_id, role_id, team_roles(key, is_system)")
    .eq("id", input.assignmentId)
    .is("revoked_at", null)
    .single();
  if (!assignment) throw new ApiError("Przypisanie nie zostało znalezione lub już odebrane.", 404, "not_found");

  // Role systemowe superadmin i admin wymagają superadmina do odebrania.
  if (assignment.team_roles?.is_system && (assignment.team_roles?.key === "superadmin" || assignment.team_roles?.key === "admin")) {
    await requireSuperadmin(ctx);
  }

  const { error } = await ctx.supabaseAdmin.from("team_assignments")
    .update({ revoked_at: new Date().toISOString() })
    .eq("id", input.assignmentId);
  if (error) throw new ApiError("Nie udało się odebrać roli.", 500, "db_error");

  await logActivity(ctx, {
    action: "role_revoked",
    targetType: "user",
    targetId: assignment.user_id,
    detail: assignment.team_roles?.key ?? "",
  });
  return Response.json({ ok: true });
}

// --- Akcje: Zadania ---
async function requireTaskAccess(ctx: Context, needsPermission = false): Promise<boolean> {
  await requireMfa(ctx);
  const isAdmin = await isAppRole(ctx, "admin");
  if ((!isAdmin || needsPermission) && !(await hasTeamPerm(ctx, "team.tasks.manage"))) {
    throw new ApiError("Brak uprawnień do zadań.", 403, "forbidden");
  }
  return isAdmin;
}

async function listTasks(ctx: Context, input: { status: string }): Promise<Response> {
  const isAdmin = await requireTaskAccess(ctx);
  let query = ctx.supabaseAdmin
    .from("team_tasks")
    .select("id, title, description, status, priority, assigned_to, created_by:assigned_by, created_at, updated_at")
    .order("created_at", { ascending: false });
  if (!isAdmin) {
    const userId = ctx.userClaims!.id;
    query = query.or(`assigned_by.eq.${userId},assigned_to.eq.${userId}`);
  }
  if (input.status) query = query.eq("status", input.status);
  const { data, error } = await query.limit(100);
  if (error) throw new ApiError("Nie udało się pobrać zadań.", 500, "db_error");

  const tasks = Array.isArray(data) ? data : [];
  const result = [];
  for (const t of tasks) {
    const assignedEmail = t.assigned_to ? await getUserEmail(ctx, t.assigned_to) : null;
    const createdEmail = await getUserEmail(ctx, t.created_by);
    // Pobierz komentarze.
    const { data: comments } = await ctx.supabaseAdmin
      .from("team_task_comments")
      .select("id, author_id, body, created_at")
      .eq("task_id", t.id)
      .order("created_at", { ascending: true });
    const commentList = [];
    if (Array.isArray(comments)) {
      for (const c of comments) {
        commentList.push({
          id: c.id,
          author_id: c.author_id,
          author_email: await getUserEmail(ctx, c.author_id),
          body: c.body,
          created_at: c.created_at,
        });
      }
    }
    result.push({
      ...t,
      assigned_to_email: assignedEmail,
      created_by_email: createdEmail,
      comments: commentList,
    });
  }
  return Response.json({ tasks: result });
}

async function activeTaskAssignees(ctx: Context, userId?: string): Promise<string[]> {
  let query = ctx.supabaseAdmin.from("team_assignments")
    .select("user_id, team_roles!inner(id)")
    .is("revoked_at", null)
    .is("team_roles.deleted_at", null)
    .or("expires_at.is.null,expires_at.gt." + new Date().toISOString());
  if (userId) query = query.eq("user_id", userId).limit(1);
  const { data, error } = await query;
  if (error) throw new ApiError(userId ? "Nie udało się sprawdzić wykonawcy." : "Nie udało się pobrać wykonawców.", 500, "db_error");
  const ids = new Set<string>();
  for (const row of Array.isArray(data) ? data : []) {
    if (typeof row.user_id === "string") ids.add(row.user_id);
  }
  const eligible = await Promise.all([...ids].map(async (id) => {
    if ((await roleCheck(ctx.supabaseAdmin, id, "admin")).data === true) return id;
    return (await teamHasPermission(ctx.supabaseAdmin, id, "team.tasks.manage")).data === true ? id : null;
  }));
  return eligible.filter((id): id is string => id !== null);
}

async function listTaskAssignees(ctx: Context): Promise<Response> {
  await requireTaskAccess(ctx, true);
  const ids = await activeTaskAssignees(ctx);
  const assignees = await Promise.all(ids.map(async (id) => ({ id, email: await getUserEmail(ctx, id) })));
  return Response.json({ assignees });
}

async function createTask(ctx: Context, input: {
  title: string; description: string; assignedTo?: string; priority: string;
}): Promise<Response> {
  await requireTaskAccess(ctx, true);
  if (input.assignedTo && (await activeTaskAssignees(ctx, input.assignedTo)).length === 0) {
    throw new ApiError("Wykonawca musi mieć aktywną rolę zespołową i dostęp do zadań.", 400, "invalid_assignee");
  }
  const { data, error } = await ctx.supabaseAdmin.from("team_tasks").insert({
    title: input.title,
    description: input.description,
    status: "open",
    priority: input.priority,
    assigned_to: input.assignedTo ?? null,
    assigned_by: ctx.userClaims!.id,
  }).select("id").single();
  if (error) throw new ApiError("Nie udało się utworzyć zadania.", 500, "db_error");

  await logActivity(ctx, {
    action: "task_created",
    targetType: "team_task",
    targetId: data.id,
    detail: input.title + (input.assignedTo ? " → " + input.assignedTo : ""),
  });
  return Response.json({ ok: true, id: data.id });
}

async function updateTaskStatus(ctx: Context, input: {
  taskId: string; status: string;
}): Promise<Response> {
  const isAdmin = await requireTaskAccess(ctx);
  const { data: task } = await ctx.supabaseAdmin.from("team_tasks").select("id, created_by:assigned_by, assigned_to").eq("id", input.taskId).single();
  if (!task) throw new ApiError("Zadanie nie zostało znalezione.", 404, "not_found");

  // Twórca, przypisany użytkownik lub ktoś z team.tasks.manage.
  const isCreator = task.created_by === ctx.userClaims!.id;
  const isAssigned = task.assigned_to === ctx.userClaims!.id;
  if (!isCreator && !isAssigned) {
    if (!isAdmin) throw new ApiError("Zadanie nie zostało znalezione.", 404, "not_found");
    await requireTeamPerm(ctx, "team.tasks.manage");
  }

  const { error } = await ctx.supabaseAdmin.from("team_tasks")
    .update({ status: input.status, updated_at: new Date().toISOString() })
    .eq("id", input.taskId);
  if (error) throw new ApiError("Nie udało się zaktualizować zadania.", 500, "db_error");

  await logActivity(ctx, {
    action: "task_status_changed",
    targetType: "team_task",
    targetId: input.taskId,
    detail: "→ " + input.status,
  });
  return Response.json({ ok: true });
}

async function addTaskComment(ctx: Context, input: {
  taskId: string; body: string;
}): Promise<Response> {
  const isAdmin = await requireTaskAccess(ctx);
  const { data: task } = await ctx.supabaseAdmin.from("team_tasks").select("id, created_by:assigned_by, assigned_to").eq("id", input.taskId).single();
  if (!task) throw new ApiError("Zadanie nie zostało znalezione.", 404, "not_found");

  const isCreator = task.created_by === ctx.userClaims!.id;
  const isAssigned = task.assigned_to === ctx.userClaims!.id;
  if (!isCreator && !isAssigned) {
    if (!isAdmin) throw new ApiError("Zadanie nie zostało znalezione.", 404, "not_found");
    await requireTeamPerm(ctx, "team.tasks.manage");
  }

  const { data, error } = await ctx.supabaseAdmin.from("team_task_comments").insert({
    task_id: input.taskId,
    author_id: ctx.userClaims!.id,
    body: input.body,
  }).select("id").single();
  if (error) throw new ApiError("Nie udało się dodać komentarza.", 500, "db_error");

  return Response.json({ ok: true, id: data.id });
}

// --- Akcje: Zatwierdzenia ---
async function listApprovals(ctx: Context, input: { status: string; assignment?: { userId: string; roleId: string } }): Promise<Response> {
  await requireAdmin(ctx);
  let query = ctx.supabaseAdmin
    .from("team_approvals")
    .select("id, operation_type:action_key, target_type:target_kind, target_id, payload, status, requested_by, decided_by, decided_at, executed_at, note:decision_note, expires_at, created_at:requested_at")
    .order("requested_at", { ascending: false });
  if (input.assignment) {
    query = query.eq("status", "approved")
      .eq("requested_by", ctx.userClaims!.id)
      .eq("action_key", "assign_role")
      .eq("target_kind", "user")
      .eq("target_id", input.assignment.userId)
      .eq("payload->>userId", input.assignment.userId)
      .eq("payload->>roleId", input.assignment.roleId)
      .is("executed_at", null)
      .or("expires_at.is.null,expires_at.gt." + new Date().toISOString());
  } else if (input.status) {
    query = query.eq("status", input.status);
  }
  const { data, error } = await query.limit(100);
  if (error) throw new ApiError("Nie udało się pobrać wniosków.", 500, "db_error");

  const approvals = Array.isArray(data) ? data : [];
  const result = [];
  for (const a of approvals) {
    const requestedEmail = await getUserEmail(ctx, a.requested_by);
    let decidedEmail: string | null = null;
    if (a.decided_by) decidedEmail = await getUserEmail(ctx, a.decided_by);
    const { payload, ...approval } = a;
    result.push({
      ...approval,
      reason: typeof payload?.reason === "string" ? payload.reason : "",
      requested_by_email: requestedEmail,
      decided_by_email: decidedEmail,
    });
  }
  return Response.json({ approvals: result });
}

async function createApproval(ctx: Context, input: {
  operationType: string; targetType: string; targetId: string; reason: string; expiresAt?: string; roleId?: string;
}): Promise<Response> {
  await requireAdmin(ctx);
  const { data, error } = await ctx.supabaseAdmin.from("team_approvals").insert({
    action_key: input.operationType,
    target_kind: input.targetType,
    target_id: input.targetId || null,
    payload: { reason: input.reason, userId: input.targetId || null, roleId: input.roleId ?? null },
    status: "pending",
    requested_by: ctx.userClaims!.id,
    expires_at: input.expiresAt ?? null,
  }).select("id").single();
  if (error) throw new ApiError("Nie udało się utworzyć wniosku.", 500, "db_error");

  await logActivity(ctx, {
    action: "approval_requested",
    targetType: input.targetType,
    targetId: input.targetId || undefined,
    detail: input.operationType + ": " + input.reason,
  });
  return Response.json({ ok: true, id: data.id });
}

async function decideApproval(ctx: Context, input: {
  approvalId: string; decision: string; note: string;
}): Promise<Response> {
  await requireSuperadmin(ctx);
  const { data: approval } = await ctx.supabaseAdmin.from("team_approvals").select("id, status, operation_type:action_key").eq("id", input.approvalId).single();
  if (!approval) throw new ApiError("Wniosek nie został znaleziony.", 404, "not_found");
  if (approval.status !== "pending") throw new ApiError("Wniosek został już rozstrzygnięty.", 400, "already_decided");

  const { error } = await ctx.supabaseAdmin.from("team_approvals").update({
    status: input.decision,
    decided_by: ctx.userClaims!.id,
    decided_at: new Date().toISOString(),
    decision_note: input.note || null,
  }).eq("id", input.approvalId);
  if (error) throw new ApiError("Nie udało się rozstrzygnąć wniosku.", 500, "db_error");

  await logActivity(ctx, {
    action: "approval_decided",
    targetType: "team_approval",
    targetId: input.approvalId,
    detail: approval.operation_type + " → " + input.decision,
  });
  return Response.json({ ok: true });
}

// --- Akcja: Historia działań ---
async function listActivityLog(ctx: Context, input: { page: number }): Promise<Response> {
  await requireMfa(ctx);
  const isAdminRole = await isAppRole(ctx, "admin");
  if (!isAdminRole && !(await hasTeamPerm(ctx, "team.activity.view"))) {
    throw new ApiError("Brak uprawnień do tej operacji.", 403, "forbidden");
  }
  const perPage = 50;
  const offset = input.page * perPage;
  let query = ctx.supabaseAdmin
    .from("team_activity_log")
    .select("id, actor_id, action, target_type:target_kind, target_id, detail, created_at", { count: "exact" })
    .order("created_at", { ascending: false });
  // Non-admin members see only task-related entries (task_created, task_status_changed)
  // for tasks they created or are assigned to. This prevents leaking task details
  // from tasks they don't have access to (e.g. titles containing customer data).
  if (!isAdminRole) {
    // Pobierz identyfikatory zadań, do których użytkownik ma dostęp.
    const { data: myTasks } = await ctx.supabaseAdmin.from("team_tasks")
      .select("id")
      .or(`assigned_by.eq.${ctx.userClaims!.id},assigned_to.eq.${ctx.userClaims!.id}`);
    const taskIds = Array.isArray(myTasks) ? myTasks.map((t: { id?: string }) => t.id).filter((id): id is string => typeof id === "string") : [];
    if (taskIds.length === 0) {
      return Response.json({ entries: [], total: 0, page: input.page, pageSize: perPage });
    }
    const taskIdsStr = taskIds.map((id) => id);
    query = query
      .in("target_kind", ["team_task"])
      .in("action", ["task_created", "task_status_changed"])
      .in("target_id", taskIdsStr);
  }
  const { data, error, count } = await query.range(offset, offset + perPage - 1);
  if (error) throw new ApiError("Nie udało się pobrać historii.", 500, "db_error");

  const entries = Array.isArray(data) ? data : [];
  const result = [];
  for (const e of entries) {
    result.push({
      ...e,
      // Non-admin members don't see actor emails.
      actor_email: isAdminRole ? await getUserEmail(ctx, e.actor_id) : null,
      detail: e.detail == null ? null : typeof e.detail === "string" ? e.detail : JSON.stringify(e.detail),
    });
  }
  return Response.json({ entries: result, total: count ?? 0, page: input.page, pageSize: perPage });
}

// --- Akcja: getMyPermissions ---
async function getMyPermissions(ctx: Context): Promise<Response> {
  // Każdy zalogowany może sprawdzić swoje uprawnienia (dla filtrowania menu).
  if (await isSuperadmin(ctx)) {
    return Response.json({ permissions: ALL_PERMISSIONS.slice(), is_superadmin: true, is_admin: true });
  }
  const isAdminRole = await isAppRole(ctx, "admin");
  const perms = await teamUserPermissions(ctx.supabaseAdmin, ctx.userClaims!.id);
  // Uprawnienia zespołowe pochodzą z przypisań, a dotychczasową nawigację administratora zachowuje flaga is_admin.
  return Response.json({ permissions: perms, is_superadmin: false, is_admin: isAdminRole });
}

// --- Handler ---
async function handleRequest(req: Request): Promise<Response> {
  if (req.method === "OPTIONS") {
    return new Response("ok", { headers: corsHeaders(req.headers.get("origin")) });
  }

  let origin = null;
  try { origin = new URL(req.url).origin; } catch { /* ignore */ }
  const headers = corsHeaders(req.headers.get("origin") ?? origin);

  try {
    const ctx = await createRequestContext(req);

    const body = await req.json().catch(() => ({}));
    const parsed = RequestSchema.safeParse(body);
    if (!parsed.success) {
      throw new ApiError("Nieprawidłowe żądanie.", 400, "bad_request");
    }

    const input = parsed.data;
    let response: Response;

    switch (input.action) {
      case "listRoles": response = await listRoles(ctx); break;
      case "createRole": response = await createRole(ctx, input); break;
      case "updateRole": response = await updateRole(ctx, input); break;
      case "deleteRole": response = await deleteRole(ctx, input); break;
      case "getRolePermissions": response = await getRolePermissions(ctx, input); break;
      case "listAssignments": response = await listAssignments(ctx, input); break;
      case "assignRole": response = await assignRole(ctx, input); break;
      case "revokeAssignment": response = await revokeAssignment(ctx, input); break;
      case "listTasks": response = await listTasks(ctx, input); break;
      case "listTaskAssignees": response = await listTaskAssignees(ctx); break;
      case "createTask": response = await createTask(ctx, input); break;
      case "updateTaskStatus": response = await updateTaskStatus(ctx, input); break;
      case "addTaskComment": response = await addTaskComment(ctx, input); break;
      case "listApprovals": response = await listApprovals(ctx, input); break;
      case "createApproval": response = await createApproval(ctx, input); break;
      case "decideApproval": response = await decideApproval(ctx, input); break;
      case "listActivityLog": response = await listActivityLog(ctx, input); break;
      case "getMyPermissions": response = await getMyPermissions(ctx); break;
      default: throw new ApiError("Nieznana akcja.", 400, "bad_request");
    }

    return addCors(response, headers);
  } catch (err) {
    const status = err instanceof ApiError ? err.status : 500;
    const code = err instanceof ApiError ? err.code : "internal_error";
    const message = err instanceof ApiError ? err.message : "Wystąpił nieoczekiwany błąd.";
    return addCors(Response.json({ message, code }, { status }), headers);
  }
}

Deno.serve(handleRequest);
