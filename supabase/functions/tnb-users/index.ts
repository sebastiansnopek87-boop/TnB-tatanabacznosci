import { createClient } from "@supabase/supabase-js";
import { z } from "zod";
import { corsHeaders as supabaseCorsHeaders } from "npm:@supabase/supabase-js@2.117.2/cors";
import { readAdminMfaState } from "../_shared/admin-mfa.ts";
import { smtpConfig, smtpSender, sendSmtpMail, loadSmtpFromVault } from "../_shared/smtp.ts";
import { layout } from "../_shared/email-layout.ts";

type Context = {
  supabase: any;
  supabaseAdmin: any;
  userClaims?: { id?: string; email?: string; sessionId?: string; aal?: string };
};

class ApiError extends Error {
  constructor(
    message: string,
    readonly status: number,
    readonly code: string,
  ) {
    super(message);
  }
}

const Roles = ["superadmin", "admin", "moderator", "editor", "support", "premium"] as const;
type Role = (typeof Roles)[number];
const PER_PAGE = 25;

const RequestSchema = z.discriminatedUnion("action", [
  z.object({
    action: z.literal("listUsers"),
    q: z.string().trim().max(100).default(""),
    role: z.enum(["", "none", ...Roles]).default(""),
    status: z.enum(["", "confirmed", "unconfirmed"]).default(""),
    page: z.number().int().min(0).max(1000).default(0),
  }),
  z.object({
    action: z.literal("getUserDetail"),
    id: z.string().uuid(),
  }),
  z.object({
    action: z.literal("setUserRole"),
    id: z.string().uuid(),
    role: z.enum(Roles),
    grant: z.boolean(),
  }),
  z.object({ action: z.literal("get2faSettings") }),
  z.object({
    action: z.literal("banUser"),
    id: z.string().uuid(),
    reason: z.string().trim().min(1).max(200),
  }),
  z.object({
    action: z.literal("suspendUser"),
    id: z.string().uuid(),
    until: z.string().datetime(),
    reason: z.string().trim().min(1).max(200),
  }),
  z.object({ action: z.literal("adminResetPassword"), id: z.string().uuid() }),
  z.object({ action: z.literal("resetUser2fa"), id: z.string().uuid(), eventId: z.string().uuid().optional() }),
  z.object({ action: z.literal("unbanUser"), id: z.string().uuid() }),
  z.object({
    action: z.literal("set2faMethod"),
    method: z.enum(["none", "totp"]),
    noticeVersion: z.string().max(100).optional(),
  }),
  z.object({
    action: z.literal("send2faEmailCode"),
    purpose: z.enum(["login", "enroll"]),
  }),
  z.object({
    action: z.literal("verify2faEmailCode"),
    purpose: z.enum(["login", "enroll"]),
    challengeId: z.string().uuid(),
    code: z.string().regex(/^\d{6}$/),
  }),
]);

type AdminUser = {
  id: string;
  email: string | null;
  created_at: string;
  confirmed: boolean;
  last_sign_in_at: string | null;
  banned: boolean;
  name: string | null;
  nick: string | null;
  roles: string[];
  tnb_id: string | null;
};

type AuthUser = {
  id: string;
  email?: string;
  created_at: string;
  email_confirmed_at?: string | null;
  last_sign_in_at?: string | null;
  banned_until?: string | null;
  user_metadata?: Record<string, unknown>;
  app_metadata?: Record<string, unknown>;
};


const allowedOrigins = new Set([
  "https://tatanabacznosci.pl",
  "https://www.tatanabacznosci.pl",
  "http://localhost:5173",
]);

function corsHeaders(origin: string | null): Headers {
  // Keep the SDK's required header list in sync with the supabase-js version used by the browser.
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
  const publishableKey = envKey(
    "SUPABASE_PUBLISHABLE_KEYS",
    "SUPABASE_PUBLISHABLE_KEY",
    "SUPABASE_ANON_KEY",
  );
  const secretKey = envKey(
    "SUPABASE_SECRET_KEYS",
    "SUPABASE_SECRET_KEY",
    "SUPABASE_SERVICE_ROLE_KEY",
  );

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

  // Supabase Auth verifies the session using the project's active signing configuration.
  // This supports the project's existing Auth tokens; do not trust browser-supplied user IDs.
  const { data, error } = await supabase.auth.getUser(token);
  const userId = data?.user?.id;
  if (error || typeof userId !== "string" || !userId) {
    throw new ApiError("Sesja jest nieprawidłowa lub wygasła.", 401, "unauthorized");
  }

  const supabaseAdmin = createClient(url, secretKey, {
    global: { fetch: createSupabaseFetch(secretKey) },
    auth: { storage: undefined, persistSession: false, autoRefreshToken: false, detectSessionInUrl: false },
  });

  // Extract session_id and aal from the verified token's JWT payload.
  const jwtPayload = decodeJwtPayload(token);
  const sessionId = typeof jwtPayload?.["session_id"] === "string" ? jwtPayload["session_id"] : undefined;
  const aal = typeof jwtPayload?.["aal"] === "string" ? jwtPayload["aal"] : undefined;

  return {
    supabase,
    supabaseAdmin,
    userClaims: {
      id: userId,
      email: data.user.email ?? undefined,
      sessionId,
      aal,
    },
  };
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

// Decode JWT payload to extract session_id and aal without verifying — the token is already verified by getUser().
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

// HMAC-SHA-256 hash of the 2FA code using a server secret.
async function hmacCode(value: string): Promise<string> {
  const secret = Deno.env.get("TNB_2FA_HMAC_SECRET") ?? envKey("SUPABASE_SECRET_KEYS", "SUPABASE_SECRET_KEY", "SUPABASE_SERVICE_ROLE_KEY");
  const enc = new TextEncoder();
  const key = await crypto.subtle.importKey("raw", enc.encode(secret ?? "tnb-fallback"), { name: "HMAC", hash: "SHA-256" }, false, ["sign"]);
  const sig = await crypto.subtle.sign("HMAC", key, enc.encode(value));
  return Array.from(new Uint8Array(sig), (b) => b.toString(16).padStart(2, "0")).join("");
}

// Generate a 6-digit code from CSPRNG, preserving leading zeros.
function generateCode(): string {
  const buf = new Uint32Array(1);
  crypto.getRandomValues(buf);
  return String(buf[0] % 1000000).padStart(6, "0");
}

async function get2faSettings(ctx: Context, userId: string): Promise<Response> {
  const { data, error } = await ctx.supabaseAdmin.rpc("tnb_2fa_state", {
    _user_id: userId,
    _session_id: ctx.userClaims?.sessionId ?? null,
    _aal: ctx.userClaims?.aal ?? null,
  });
  // Fail closed: a database/RPC error must NOT return a fake "ready" state —
  // that would silently disable 2FA enforcement during an outage.
  if (error || !data) {
    throw new ApiError("Nie udało się sprawdzić ustawień bezpieczeństwa.", 503, "state_check_failed");
  }
  return Response.json(data);
}

async function handleSet2faMethod(ctx: Context, userId: string, method: "none" | "totp", noticeVersion?: string): Promise<Response> {
  const { data, error } = await ctx.supabaseAdmin.rpc("tnb_2fa_set_method", {
    _user_id: userId,
    _session_id: ctx.userClaims?.sessionId ?? null,
    _aal: ctx.userClaims?.aal ?? null,
    _method: method,
    _notice_version: noticeVersion ?? null,
  });
  if (error) throw new ApiError("Nie udało się zapisać ustawienia 2FA.", 500, "db_error");
  if (!data?.ok) {
    const errCode = data?.error ?? "unknown";
    const msg = errCode === "session_not_ready" ? "Sesja nie jest gotowa do zmiany metody. Ukończ najpierw bieżące logowanie."
      : errCode === "totp_aal2_required" ? "Aby użyć aplikacji Authenticator, najpierw zweryfikuj czynnik TOTP."
      : errCode === "notice_version_required" ? "Wymagane jest potwierdzenie informacji o odpowiedzialności."
      : "Nie udało się zapisać ustawienia 2FA.";
    return Response.json({ ok: false, error: errCode, message: msg }, { status: 400 });
  }
  return Response.json(data);
}

async function handleSend2faEmailCode(ctx: Context, userId: string, purpose: "login" | "enroll"): Promise<Response> {
  // Load SMTP config from Vault before checking — smtpConfig() only reads env if Vault hasn't set runtime config.
  try {
    await loadSmtpFromVault(() => ctx.supabaseAdmin.rpc("tnb_smtp_get_config"));
  } catch {
    // Vault read failed — fall back to env SMTP config in smtpConfig().
  }
  const smtpState = smtpConfig();
  if (!smtpState.configured) {
    const suffix = purpose === "login" ? " Jeśli problem się powtarza, skontaktuj się z obsługą." : "";
    throw new ApiError("Wysyłka e-mail jest teraz niedostępna." + suffix, 503, "smtp_not_configured");
  }

  // Get recipient: verified_email for login, auth.users email for enroll
  let recipient: string | null = null;
  if (purpose === "login") {
    const { data: settings } = await ctx.supabaseAdmin.from("user_2fa_settings").select("verified_email").eq("user_id", userId).single();
    recipient = settings?.verified_email ?? null;
  } else {
    const { data: authUser } = await ctx.supabaseAdmin.auth.admin.getUserById(userId);
    recipient = authUser?.user?.email ?? null;
  }
  if (!recipient) throw new ApiError("Nie można ustalić adresu e-mail.", 400, "no_recipient");

  const code = generateCode();
  const codeHash = await hmacCode(code);

  const { data, error } = await ctx.supabaseAdmin.rpc("tnb_2fa_issue", {
    _user_id: userId,
    _session_id: ctx.userClaims?.sessionId ?? null,
    _aal: ctx.userClaims?.aal ?? null,
    _purpose: purpose,
    _code_hash: codeHash,
    _recipient: recipient,
  });
  if (error) throw new ApiError("Nie udało się wygenerować kodu.", 500, "db_error");
  if (!data?.ok) {
    const errCode = data?.error ?? "unknown";
    const status = errCode === "rate_limited" || errCode === "rate_limited_hourly" ? 429 : 400;
    const msg = errCode === "rate_limited" ? "Zbyt często prosisz o kod. Odczekaj minutę i spróbuj ponownie."
      : errCode === "rate_limited_hourly" ? "Osiągnąłeś limit kodów na godzinę. Spróbuj później."
      : errCode === "not_applicable" ? "Kod e-mail nie jest wymagany dla tej sesji."
      : errCode === "session_not_ready" ? "Sesja nie jest gotowa do wydania kodu."
      : "Nie udało się wysłać kodu.";
    return Response.json({ ok: false, error: errCode, message: msg }, { status });
  }

  // tnb_2fa_issue always creates a fresh challenge via upsert — the reused branch is a safety net.
  if (data.reused === true) {
    if (!data.sent_at) {
      throw new ApiError("Nie udało się wysłać kodu e-mail. Spróbuj ponownie po chwili.", 503, "smtp_send_failed");
    }
    return Response.json({ ok: true, challenge_id: data.challenge_id });
  }

  // Send the email — code is only in the message body, never in logs or responses.
  const sender = smtpSender();
  const subject = "Twój kod weryfikacyjny — Tata Na Baczności";
  const inner = `<h1>Kod weryfikacyjny</h1><p>Użyj tego kodu, aby dokończyć logowanie lub włączyć weryfikację dwuskładnikową. Kod jest ważny 10 minut.</p><p style="font-size:32px;font-weight:700;letter-spacing:0.3em;text-align:center;padding:20px 0;">${code}</p><p>Jeśli nie prosiłeś o ten kod, zignoruj tę wiadomość — ktoś może próbować uzyskać dostęp do Twojego konta.</p>`;
  try {
    await sendSmtpMail({
      to: recipient,
      from: sender,
      subject,
      html: layout(inner, "Tata Na Baczności", subject),
      text: `Kod weryfikacyjny: ${code}\n\nKod jest ważny 10 minut. Jeśli nie prosiłeś o ten kod, zignoruj tę wiadomość.`,
    });
  } catch (e) {
    // Failed send invalidates only the issued challenge.
    console.error("2FA email send failed");
    const suffix = purpose === "login" ? " Jeśli problem się powtarza, skontaktuj się z obsługą." : "";
    throw new ApiError("Nie udało się wysłać kodu e-mail. Spróbuj ponownie." + suffix, 503, "smtp_send_failed");
  }

  return Response.json({ ok: true, challenge_id: data.challenge_id });
}

async function handleVerify2faEmailCode(
  ctx: Context,
  userId: string,
  purpose: "login" | "enroll",
  challengeId: string,
  code: string,
): Promise<Response> {
  const codeHash = await hmacCode(code);
  const { data, error } = await ctx.supabaseAdmin.rpc("tnb_2fa_verify", {
    _user_id: userId,
    _session_id: ctx.userClaims?.sessionId ?? null,
    _aal: ctx.userClaims?.aal ?? null,
    _purpose: purpose,
    _challenge_id: challengeId,
    _code_hash: codeHash,
  });
  if (error) throw new ApiError("Nie udało się zweryfikować kodu.", 500, "db_error");
  if (!data?.ok) {
    const errCode = data?.error ?? "unknown";
    const msg = errCode === "wrong_code" ? `Nieprawidłowy kod. Pozostało prób: ${data?.attempts_remaining ?? 0}.`
      : errCode === "expired" ? "Kod wygasł. Poproś o nowy."
      : errCode === "blocked" ? "Zbyt wiele nieudanych prób. Poproś o nowy kod."
      : errCode === "already_used" ? "Ten kod został już użyty. Poproś o nowy."
      : errCode === "no_challenge" ? "Nie znaleziono kodu. Poproś o nowy."
      : "Nie udało się zweryfikować kodu.";
    return Response.json({ ok: false, error: errCode, message: msg }, { status: 400 });
  }
  return Response.json({ ok: true });
}

function nonEmptyString(value: unknown): string | null {
  return typeof value === "string" && value.trim() ? value.trim() : null;
}

function shapeUser(user: AuthUser, roles: string[], tnbId: string | null): AdminUser {
  const metadata = user.user_metadata ?? {};
  const first = nonEmptyString(metadata["first_name"]);
  const last = nonEmptyString(metadata["last_name"]);

  return {
    id: user.id,
    email: user.email ?? null,
    created_at: user.created_at,
    confirmed: !!user.email_confirmed_at,
    last_sign_in_at: user.last_sign_in_at ?? null,
    banned: !!(user.banned_until && new Date(user.banned_until) > new Date()),
    name:
      [first, last].filter(Boolean).join(" ") ||
      nonEmptyString(metadata["full_name"]) ||
      nonEmptyString(metadata["name"]),
    nick: nonEmptyString(metadata["nick"]),
    roles,
    tnb_id: tnbId,
  };
}

async function logEvent(
  ctx: Context,
  event: {
    type: string;
    actor: string;
    objectId?: string;
    result: "ok" | "failed" | "denied";
    detail?: string;
  },
): Promise<void> {
  try {
    const { error } = await ctx.supabaseAdmin.from("admin_events").insert({
      type: event.type,
      actor: event.actor,
      object_kind: "user",
      object_id: event.objectId ?? null,
      result: event.result,
      detail: event.detail?.slice(0, 300) ?? null,
    });
    if (error) console.error("admin event log failed");
  } catch {
    console.error("admin event log failed");
  }
}

async function hasRole(ctx: Context, userId: string, role: Role): Promise<boolean> {
  const { data, error } = await ctx.supabase.rpc("has_role", {
    _user_id: userId,
    _role: role,
  });
  if (error) return false;
  return data === true;
}

async function requireAdmin(ctx: Context, userId: string): Promise<void> {
  if (!(await hasRole(ctx, userId, "admin"))) {
    await logEvent(ctx, {
      type: "access_denied",
      actor: userId,
      result: "denied",
      detail: "Wymagana rola administratora",
    });
    throw new ApiError("Brak uprawnień administratora.", 403, "forbidden");
  }
  // MFA enforcement: when admin_mfa_required is true, the caller must be AAL2.
  const mfaState = await readAdminMfaState(ctx.supabase);
  if (mfaState === "required") {
    await logEvent(ctx, {
      type: "access_denied",
      actor: userId,
      result: "denied",
      detail: "Wymagane uwierzytelnienie dwuskładnikowe",
    });
    throw new ApiError("Wymagane jest uwierzytelnienie dwuskładnikowe (MFA). Zweryfikuj kod z aplikacji autoryzującej.", 403, "mfa_required");
  }
  if (mfaState === "unavailable") {
    throw new ApiError("Nie udało się sprawdzić stanu uwierzytelnienia dwuskładnikowego. Spróbuj ponownie.", 503, "mfa_unavailable");
  }
}

async function requireSuperadmin(ctx: Context, userId: string): Promise<void> {
  await requireAdmin(ctx, userId);
  if (await hasRole(ctx, userId, "superadmin")) return;

  await logEvent(ctx, {
    type: "access_denied",
    actor: userId,
    objectId: "user_roles",
    result: "denied",
    detail: "Wymagana rola superadministratora",
  });
  throw new ApiError("Tylko superadministrator może zmieniać role.", 403, "forbidden");
}

async function rolesFor(ctx: Context, ids: string[], withTeam = false): Promise<Map<string, string[]>> {
  const map = new Map<string, string[]>();
  if (!ids.length) return map;

  const { data, error } = await ctx.supabaseAdmin
    .from("user_roles")
    .select("user_id, role")
    .in("user_id", ids);

  if (error) throw new ApiError("Nie udało się pobrać ról użytkowników.", 500, "database_error");

  for (const row of data ?? []) {
    map.set(row.user_id, [...(map.get(row.user_id) ?? []), row.role]);
  }
  if (!withTeam) return map;
  const { data: assignments, error: teamError } = await ctx.supabaseAdmin
    .from("team_assignments").select("user_id,team_roles!inner(name)")
    .in("user_id",ids).is("revoked_at",null).is("team_roles.deleted_at",null)
    .or("expires_at.is.null,expires_at.gt."+new Date().toISOString());
  if(teamError) throw new ApiError("Nie udało się odczytać przypisań zespołu.",503,"team_read_failed");
  for(const item of assignments ?? []) {
    const name=item.team_roles?.name;
    if(name) map.set(item.user_id,[...(map.get(item.user_id) ?? []),"team:"+name]);
  }
  return map;
}

async function tnbIdsFor(ctx: Context, ids: string[]): Promise<Map<string, string>> {
  const map = new Map<string, string>();
  if (!ids.length) return map;

  // Backfill missing TNB IDs in the same way as the current server implementation.
  const { error: ensureError } = await ctx.supabaseAdmin.rpc("ensure_identities", {
    _ids: ids,
  });
  if (ensureError) console.warn("ensure_identities did not complete");

  const { data, error } = await ctx.supabaseAdmin
    .from("user_identities")
    .select("user_id, tnb_id")
    .in("user_id", ids);

  if (error) throw new ApiError("Nie udało się pobrać identyfikatorów TNB.", 500, "database_error");

  for (const row of data ?? []) map.set(row.user_id, row.tnb_id);
  return map;
}

async function isSuperadmin(ctx: Context, userId: string): Promise<boolean> {
  return hasRole(ctx, userId, "superadmin");
}

// TNB 2FA readiness check for sensitive account actions (separate from Supabase Auth MFA/AAL).
async function requireReady2fa(ctx: Context, userId: string): Promise<void> {
  const { data, error } = await ctx.supabaseAdmin.rpc("tnb_2fa_state", {
    _user_id: userId,
    _session_id: ctx.userClaims?.sessionId ?? null,
    _aal: ctx.userClaims?.aal ?? null,
  });
  if (error || !data) {
    throw new ApiError("Nie udało się sprawdzić weryfikacji dwuskładnikowej.", 503, "mfa_unavailable");
  }
  if (data.state !== "ready") {
    throw new ApiError("Wymagane jest uwierzytelnienie dwuskładnikowe TNB.", 403, "tnb_2fa_required");
  }
}

// Check whether an Auth user is currently banned (banned_until in the future).
function accountIsBlocked(user: AuthUser): boolean {
  return !!(user.banned_until && new Date(user.banned_until) > new Date());
}

// Read a user from Auth Admin API, throw a proper ApiError on failure.
async function readAuthUser(ctx: Context, id: string): Promise<AuthUser> {
  const { data, error } = await ctx.supabaseAdmin.auth.admin.getUserById(id);
  if (error || !data.user) {
    throw new ApiError("Nie znaleziono użytkownika.", 404, "user_not_found");
  }
  return data.user as AuthUser;
}

// Insert a pending moderation event and return its id for atomic settlement.
async function writePendingModeration(
  ctx: Context,
  event: { type: string; actor: string; objectId: string; detail?: string },
): Promise<string> {
  const { data, error } = await ctx.supabaseAdmin.from("admin_events").insert({
    type: event.type,
    actor: event.actor,
    object_kind: "user",
    object_id: event.objectId,
    result: "pending",
    detail: event.detail?.slice(0, 300) ?? null,
  }).select("id").single();
  if (error || !data) throw new ApiError("Nie udało się zapisać zdarzenia moderacji.", 503, "event_log_failed");
  return data.id;
}

// Settle a pending moderation event only if it is still pending (never overwrite an atomically settled result).
async function settleModeration(
  ctx: Context,
  eventId: string,
  result: "ok" | "failed" | "denied",
): Promise<void> {
  try {
    const { error: updError } = await ctx.supabaseAdmin
      .from("admin_events")
      .update({ result })
      .eq("id", eventId)
      .eq("result", "pending");
    if (updError) console.error("admin event settle failed");
  } catch {
    console.error("admin event settle failed");
  }
}

// Prevent banning/suspending the last active administrator.
async function assertNotLastActiveAdmin(ctx: Context, targetId: string): Promise<void> {
  const { data: adminRoles, error: rolesError } = await ctx.supabaseAdmin
    .from("user_roles")
    .select("user_id")
    .eq("role", "admin");
  if (rolesError) {
    throw new ApiError("Nie udało się sprawdzić ról administratorów.", 503, "database_error");
  }
  // If the target is not an admin, there is no last-admin risk.
  if (!(adminRoles ?? []).some((r: { user_id: string }) => r.user_id === targetId)) return;
  const adminIds = (adminRoles ?? []).map((r: { user_id: string }) => r.user_id).filter((id: string) => id !== targetId);
  if (adminIds.length === 0) {
    throw new ApiError("Nie można zablokować ostatniego aktywnego administratora.", 400, "last_active_admin");
  }
  for (const adminId of adminIds) {
    const { data: adminUser } = await ctx.supabaseAdmin.auth.admin.getUserById(adminId);
    // Only a confirmed, unblocked admin can enter the panel and lift the ban.
    if (adminUser?.user?.email_confirmed_at && !accountIsBlocked(adminUser.user as AuthUser)) return;
  }
  throw new ApiError("Nie można zablokować ostatniego aktywnego administratora.", 400, "last_active_admin");
}

async function listUsers(
  ctx: Context,
  actorId: string,
  input: Extract<z.infer<typeof RequestSchema>, { action: "listUsers" }>,
) {
  await requireAdmin(ctx, actorId);

  const filtered = !!(input.q || input.role || input.status);
  if (!filtered) {
    const { data, error } = await ctx.supabaseAdmin.auth.admin.listUsers({
      page: input.page + 1,
      perPage: PER_PAGE,
    });
    if (error) throw new ApiError("Nie udało się pobrać użytkowników.", 500, "auth_admin_error");

    const ids = data.users.map((user: AuthUser) => user.id);
    const [roles, tnbIds, canManage] = await Promise.all([
      rolesFor(ctx, ids, true),
      tnbIdsFor(ctx, ids),
      isSuperadmin(ctx, actorId),
    ]);

    const total = (data as typeof data & { total?: number }).total ?? data.users.length;
    return {
      rows: data.users.map((user: AuthUser) =>
        shapeUser(user, roles.get(user.id) ?? [], tnbIds.get(user.id) ?? null)
      ),
      total,
      pageSize: PER_PAGE,
      canManage,
    };
  }

  const search = input.q.toLowerCase();
  const matches: AdminUser[] = [];

  // Auth Admin API has no server-side search. Preserve the current 20,000-user scan cap.
  for (let page = 1; page <= 20; page++) {
    const { data, error } = await ctx.supabaseAdmin.auth.admin.listUsers({
      page,
      perPage: 1000,
    });
    if (error) throw new ApiError("Nie udało się pobrać użytkowników.", 500, "auth_admin_error");

    const ids = data.users.map((user: AuthUser) => user.id);
    const [roles, tnbIds] = await Promise.all([
      rolesFor(ctx, ids, true),
      tnbIdsFor(ctx, ids),
    ]);

    for (const user of data.users as AuthUser[]) {
      const shaped = shapeUser(user, roles.get(user.id) ?? [], tnbIds.get(user.id) ?? null);

      if (
        search &&
        ![shaped.email, shaped.name, shaped.nick, shaped.tnb_id]
          .some((value) => value?.toLowerCase().includes(search))
      ) continue;

      if (input.status === "confirmed" && !shaped.confirmed) continue;
      if (input.status === "unconfirmed" && shaped.confirmed) continue;
      if (input.role === "none" ? shaped.roles.length > 0 : input.role && !shaped.roles.includes(input.role)) {
        continue;
      }

      matches.push(shaped);
    }

    if (data.users.length < 1000) break;
  }

  return {
    rows: matches.slice(input.page * PER_PAGE, input.page * PER_PAGE + PER_PAGE),
    total: matches.length,
    pageSize: PER_PAGE,
    canManage: await isSuperadmin(ctx, actorId),
  };
}

async function getUserDetail(ctx: Context, actorId: string, targetId: string) {
  await requireAdmin(ctx, actorId);

  const { data, error } = await ctx.supabaseAdmin.auth.admin.getUserById(targetId);
  if (error || !data.user) {
    throw new ApiError("Nie znaleziono użytkownika.", 404, "user_not_found");
  }

  const [roles, tnbIds, canManage] = await Promise.all([
    rolesFor(ctx, [targetId], true),
    tnbIdsFor(ctx, [targetId]),
    isSuperadmin(ctx, actorId),
  ]);

  const user = data.user as AuthUser;
  const providers = (user.app_metadata?.["providers"] as string[] | undefined) ?? [];

  return {
    ...shapeUser(user, roles.get(targetId) ?? [], tnbIds.get(targetId) ?? null),
    providers,
    isSelf: targetId === actorId,
    canManage,
  };
}

const roleErrorMessages: Record<string, { status: number; message: string }> = {
  actor_not_superadmin: {
    status: 403,
    message: "Tylko superadministrator może zmieniać role.",
  },
  target_user_not_found: {
    status: 404,
    message: "Nie znaleziono użytkownika.",
  },
  superadmin_requires_admin: {
    status: 400,
    message: "Najpierw nadaj rolę Administrator.",
  },
  cannot_revoke_admin_from_superadmin: {
    status: 400,
    message: "Najpierw odbierz rolę Superadministrator.",
  },
  last_superadmin_protected: {
    status: 400,
    message: "Nie można odebrać roli ostatniemu superadministratorowi.",
  },
};

async function setUserRole(
  ctx: Context,
  actorId: string,
  targetId: string,
  role: Role,
  grant: boolean,
) {
  await requireAdmin(ctx, actorId);
  await requireSuperadmin(ctx, actorId);

  if (grant && role !== "admin" && role !== "superadmin" && role !== "premium") {
    throw new ApiError("Role pracownicze nadajesz w zakładce Zespół → Przypisania.", 409, "team_role_required");
  }
  // Serialize with resetUser2fa when granting admin/superadmin — prevents a race
  // where a role change happens between resetUser2fa's role check and factor deletion.
  const needsLock = grant && (role === "admin" || role === "superadmin");
  let lockHolder: string | null = null;
  if (needsLock) {
    lockHolder = await acquireGlobalModerationLock(ctx);
    if (!lockHolder) {
      throw new ApiError("Inna operacja na kontach jest w toku. Spróbuj ponownie za chwilę.", 503, "lock_busy");
    }
  }
  try {
    // R5: Reject admin grant if there is ANY unresolved resetUser2fa for this user
    // (pending, or ok with auth_mfa=deleting/incomplete). No date filter — an Edge
    // timeout can leave auth_mfa=deleting indefinitely, and we must not grant admin
    // while factor deletion status is unknown.
    if (needsLock) {
      const { data: unresolvedReset, error: resetErr } = await ctx.supabaseAdmin
        .from("admin_events")
        .select("result,detail")
        .eq("type", "resetUser2fa")
        .eq("object_id", targetId)
        .or("result.eq.pending,result.eq.ok")
        .order("created_at", { ascending: false })
        .limit(1);
      if (resetErr) {
        throw new ApiError("Nie udało się sprawdzić stanu resetu 2FA.", 503, "database_error");
      }
      const resetResult = unresolvedReset?.[0]?.result ?? "";
      const resetDetail = unresolvedReset?.[0]?.detail ?? "";
      if (
        resetResult === "pending" ||
        resetDetail.includes("auth_mfa=deleting") ||
        resetDetail.includes("auth_mfa=incomplete")
      ) {
        throw new ApiError("Trwa resetowanie 2FA tego konta. Dokończ reset przed nadaniem roli.", 409, "reset_in_progress");
      }
    }
    // Atomic database procedure serializes role changes and protects the last superadmin.
    const { error } = await ctx.supabaseAdmin.rpc("admin_set_user_role", {
      _actor_id: actorId,
      _target_user_id: targetId,
      _role: role,
      _grant: grant,
    });

    if (error) {
      const known = Object.entries(roleErrorMessages)
        .find(([key]) => error.message?.includes(key));

      if (known) {
        const [code, info] = known;
        await logEvent(ctx, {
          type: grant ? "role_granted" : "role_revoked",
          actor: actorId,
          objectId: targetId,
          result: "denied",
          detail: "role=" + role + "; " + code,
        });
        throw new ApiError(info.message, info.status, code);
      }

      await logEvent(ctx, {
        type: grant ? "role_granted" : "role_revoked",
        actor: actorId,
        objectId: targetId,
        result: "failed",
        detail: "role=" + role,
      });
      throw new ApiError("Nie udało się zmienić roli.", 500, "role_update_failed");
    }

    return { ok: true as const };
  } finally {
    if (needsLock) await releaseAccountLock(ctx, lockHolder);
  }
}


// Global serialization lock for account moderation actions (ban/suspend).
// Prevents two admins from simultaneously banning each other and locking out the panel.
const ACCOUNT_MODERATION_LOCK_ID = "00000000-0000-0000-0000-000000000001";
const STALE_LOCK_MS = 150000; // 2.5 minutes — exceeds Edge Function timeout

async function acquireGlobalModerationLock(ctx: Context): Promise<string | null> {
  const holder = crypto.randomUUID();
  const staleBefore = new Date(Date.now() - STALE_LOCK_MS).toISOString();
  for (let attempt = 0; attempt < 300; attempt++) {
    // Delete stale locks held by crashed/timed-out invocations.
    await ctx.supabaseAdmin
      .from("moderation_locks")
      .delete()
      .eq("id", ACCOUNT_MODERATION_LOCK_ID)
      .lt("acquired_at", staleBefore);
    // Try to acquire — insert fails if row already exists (PK conflict).
    const { error } = await ctx.supabaseAdmin.from("moderation_locks").insert({
      id: ACCOUNT_MODERATION_LOCK_ID,
      holder,
      acquired_at: new Date().toISOString(),
    });
    if (!error) return holder;
    // Lock is held — wait 100ms and retry.
    await new Promise((resolve) => setTimeout(resolve, 100));
  }
  return null;
}

async function releaseAccountLock(ctx: Context, holder: string | null): Promise<void> {
  if (!holder) return;
  for (let attempt = 0; attempt < 2; attempt++) {
    try {
      const { error } = await ctx.supabaseAdmin
        .from("moderation_locks")
        .delete()
        .eq("id", ACCOUNT_MODERATION_LOCK_ID)
        .eq("holder", holder);
      if (!error) return;
    } catch {
      /* Retry. */
    }
  }
  console.error("account lock release failed");
}

async function banUser(ctx: Context, actorId: string, id: string, reason: string): Promise<{ ok: true; account_blocked: true }> {
  await requireAdmin(ctx, actorId);
  await requireReady2fa(ctx, actorId);
  const eventId = await writePendingModeration(ctx, {
    type: "banUser",
    actor: actorId,
    objectId: id,
    detail: reason.slice(0, 200),
  });
  let lockHolder: string | null = null;
  try {
    lockHolder = await acquireGlobalModerationLock(ctx);
    if (!lockHolder) {
      throw new ApiError("Inna operacja na kontach jest w toku. Spróbuj ponownie za chwilę.", 503, "lock_busy");
    }
    await readAuthUser(ctx, id);
    await assertNotLastActiveAdmin(ctx, id);
    const { error, data } = await ctx.supabaseAdmin.auth.admin.updateUserById(id, { ban_duration: "876000h" });
    if (error || !data?.user || !accountIsBlocked(data.user as AuthUser)) {
      throw new ApiError("Nie udało się zablokować konta.", 503, "auth_admin_error");
    }
    await settleModeration(ctx, eventId, "ok");
    return { ok: true, account_blocked: true };
  } catch (error) {
    if (error instanceof ApiError && (error.status === 400 || error.status === 403 || error.status === 404)) {
      await settleModeration(ctx, eventId, "denied");
    } else {
      await settleModeration(ctx, eventId, "failed");
    }
    throw error;
  } finally {
    await releaseAccountLock(ctx, lockHolder);
  }
}

async function suspendUser(ctx: Context, actorId: string, id: string, until: string, reason: string): Promise<{ ok: true }> {
  await requireAdmin(ctx, actorId);
  await requireReady2fa(ctx, actorId);
  const eventId = await writePendingModeration(ctx, {
    type: "suspendUser",
    actor: actorId,
    objectId: id,
    detail: `${reason.slice(0, 200)}; until=${until}`,
  });
  let lockHolder: string | null = null;
  try {
    lockHolder = await acquireGlobalModerationLock(ctx);
    if (!lockHolder) {
      throw new ApiError("Inna operacja na kontach jest w toku. Spróbuj ponownie za chwilę.", 503, "lock_busy");
    }
    const target = await readAuthUser(ctx, id);
    const currentBan = target.banned_until;
    const requestedUntil = new Date(until);
    if (!Number.isFinite(requestedUntil.getTime())) {
      throw new ApiError("Nieprawidłowy termin zawieszenia.", 400, "invalid_input");
    }
    if (currentBan && new Date(currentBan) > requestedUntil) {
      throw new ApiError("Konto ma już dłuższą blokadę. Nie można jej skrócić przez zawieszenie.", 400, "longer_ban_active");
    }
    await assertNotLastActiveAdmin(ctx, id);
    const seconds = Math.ceil((requestedUntil.getTime() - Date.now()) / 1000);
    if (!Number.isFinite(seconds) || seconds <= 0 || seconds >= 876000 * 3600) {
      throw new ApiError("Podaj przyszły termin zawieszenia w dozwolonym zakresie.", 400, "invalid_until");
    }
    const { error, data } = await ctx.supabaseAdmin.auth.admin.updateUserById(id, { ban_duration: `${seconds}s` });
    if (error || !data?.user) {
      throw new ApiError("Nie udało się zawiesić konta.", 503, "auth_admin_error");
    }
    await settleModeration(ctx, eventId, "ok");
    return { ok: true };
  } catch (error) {
    if (error instanceof ApiError && (error.status === 400 || error.status === 403 || error.status === 404)) {
      await settleModeration(ctx, eventId, "denied");
    } else {
      await settleModeration(ctx, eventId, "failed");
    }
    throw error;
  } finally {
    await releaseAccountLock(ctx, lockHolder);
  }
}

async function adminResetPassword(ctx: Context, actorId: string, id: string): Promise<{ ok: true }> {
  await requireAdmin(ctx, actorId);
  await requireReady2fa(ctx, actorId);
  const eventId = await writePendingModeration(ctx, {
    type: "adminResetPassword",
    actor: actorId,
    objectId: id,
    detail: "Wysłano link do resetu hasła",
  });
  try {
    const target = await readAuthUser(ctx, id);
    const email = target.email?.trim();
    if (!email) {
      throw new ApiError("Konto nie ma adresu e-mail.", 400, "no_email");
    }
    // resetPasswordForEmail is a public Auth method, not an admin one.
    const url = Deno.env.get("SUPABASE_URL");
    const publishableKey = envKey("SUPABASE_PUBLISHABLE_KEYS", "SUPABASE_PUBLISHABLE_KEY", "SUPABASE_ANON_KEY");
    if (!url || !publishableKey) {
      throw new ApiError("Usługa jest chwilowo niedostępna.", 503, "backend_not_configured");
    }
    const publicClient = createClient(url, publishableKey, { auth: { flowType: "implicit" } });
    const { error } = await publicClient.auth.resetPasswordForEmail(email, {
      redirectTo: Deno.env.get("TNB_RESET_REDIRECT_URL") ?? "https://tatanabacznosci.pl/reset-password",
    });
    if (error) {
      throw new ApiError("Nie udało się wysłać linku do resetu hasła.", 503, "auth_admin_error");
    }
    await settleModeration(ctx, eventId, "ok");
    return { ok: true };
  } catch (error) {
    if (error instanceof ApiError && (error.status === 400 || error.status === 403 || error.status === 404)) {
      await settleModeration(ctx, eventId, "denied");
    } else {
      await settleModeration(ctx, eventId, "failed");
    }
    throw error;
  }
}

async function resetUser2fa(ctx: Context, actorId: string, id: string, eventIdFromClient?: string): Promise<{ ok: true; authMfa?: "cleared" | "retained" | "incomplete" }> {
  await requireAdmin(ctx, actorId);
  await requireReady2fa(ctx, actorId);

  const clientEventId = eventIdFromClient ?? crypto.randomUUID();

  // R6: managedEventId tracks only the event we own and may settle.
  // It stays null until we acquire the lock AND verify/create our pending event.
  // The catch block only settles a non-null managedEventId, so a lock_busy or
  // event_mismatch rejection never marks a concurrent request's event as failed.
  let managedEventId: string | null = null;
  let lockHolder: string | null = null;
  try {
    lockHolder = await acquireGlobalModerationLock(ctx);
    if (!lockHolder) {
      throw new ApiError("Inna operacja na kontach jest w toku. Spróbuj ponownie za chwilę.", 503, "lock_busy");
    }

    // R6: Read priorEvent under the lock with type/actor/object_id verification.
    const { data: existingEvent, error: readErr } = await ctx.supabaseAdmin
      .from("admin_events")
      .select("id,result,detail,type,actor,object_id")
      .eq("id", clientEventId)
      .limit(1);
    if (readErr) {
      throw new ApiError("Nie udało się odczytać zdarzenia moderacji.", 503, "event_log_failed");
    }

    const priorEvent = existingEvent?.[0];

    // R6: Verify the event belongs to this operation.
    if (priorEvent) {
      if (priorEvent.type !== "resetUser2fa" || priorEvent.actor !== actorId || priorEvent.object_id !== id) {
        throw new ApiError("Zdarzenie moderacji nie pasuje do tej operacji.", 400, "event_mismatch");
      }

      // R7: If RPC already succeeded (result='ok'), check factor deletion status.
      if (priorEvent.result === "ok") {
        const detail = priorEvent.detail ?? "";
        if (detail.includes("auth_mfa=retained")) return { ok: true, authMfa: "retained" };
        if (detail.includes("auth_mfa=cleared")) return { ok: true, authMfa: "cleared" };

        // RPC done but factor deletion was incomplete — resume without re-running RPC.
        const factorMatch = detail.match(/factor_ids=([^\s;]*)/);
        if (!factorMatch) {
          return { ok: true, authMfa: "incomplete" };
        }
        const resumeFactorIds = factorMatch[1] !== "none" && factorMatch[1] !== ""
          ? factorMatch[1].split(",").filter(Boolean)
          : [];
        if (resumeFactorIds.length === 0) {
          // R10: Persist cleared result before returning — otherwise an incomplete
          // detail blocks admin role grant even though all factors were deleted.
          const { error: clearErr } = await ctx.supabaseAdmin.from("admin_events").update({
            detail: "Administracyjny reset 2FA TNB; auth_mfa=cleared",
          }).eq("id", clientEventId).eq("result", "ok");
          if (clearErr) {
            throw new ApiError("Nie udało się zapisać wyniku resetu 2FA.", 503, "event_log_failed");
          }
          return { ok: true, authMfa: "cleared" };
        }

        // R5: Re-check roles under the lock before resuming deletion.
        const resumeRolesMap = await rolesFor(ctx, [id]);
        const resumeRoles = resumeRolesMap.get(id) ?? [];
        if (resumeRoles.includes("admin") || resumeRoles.includes("superadmin")) {
          // Account became admin after the original reset — keep TOTP.
          const { error: retErr } = await ctx.supabaseAdmin.from("admin_events").update({
            detail: "Administracyjny reset 2FA TNB; auth_mfa=retained",
          }).eq("id", clientEventId).eq("result", "ok");
          if (retErr) {
            throw new ApiError("Nie udało się zapisać wyniku resetu 2FA.", 503, "event_log_failed");
          }
          return { ok: true, authMfa: "retained" };
        }

        // R7: Fetch current factors to skip already-deleted ones.
        const { data: currentFactors, error: listErr } = await ctx.supabaseAdmin.auth.admin.mfa.listFactors({ userId: id });
        const existingFactorIds: Set<string> | null = listErr || !currentFactors?.factors
          ? null
          : new Set((currentFactors.factors as Array<{ id: string; factor_type: string }>)
              .filter((f) => f.factor_type === "totp")
              .map((f) => f.id));

        const failedDeletions: string[] = [];
        for (const factorId of resumeFactorIds) {
          // R7: Skip factors confirmed absent — already deleted in a prior attempt.
          if (existingFactorIds !== null && !existingFactorIds.has(factorId)) continue;
          let deleted = false;
          try {
            const { error: delError } = await ctx.supabaseAdmin.auth.admin.mfa.deleteFactor({ userId: id, factorId });
            deleted = !delError;
          } catch {
            deleted = false;
          }
          if (!deleted) {
            // R7: Re-check whether the factor still exists — a deleteFactor error
            // may mean the factor was already removed (e.g. lost response in a
            // prior attempt). Only count as failed if it truly still exists.
            let stillExists = true;
            try {
              const { data: recheck, error: reErr } = await ctx.supabaseAdmin.auth.admin.mfa.listFactors({ userId: id });
              if (!reErr && recheck?.factors) {
                stillExists = (recheck.factors as Array<{ id: string; factor_type: string }>)
                  .some((f) => f.id === factorId && f.factor_type === "totp");
              }
            } catch {
              /* Can't confirm — assume it still exists (safe default). */
            }
            if (stillExists) failedDeletions.push(factorId);
          }
        }
        const authMfaResult = failedDeletions.length > 0 ? "incomplete" : "cleared";
        const { error: finErr } = await ctx.supabaseAdmin.from("admin_events").update({
          detail: authMfaResult === "incomplete"
            ? `Administracyjny reset 2FA TNB; auth_mfa=incomplete; factor_ids=${resumeFactorIds.join(",")}; failed=${failedDeletions.join(",")}`
            : `Administracyjny reset 2FA TNB; auth_mfa=cleared`,
        }).eq("id", clientEventId).eq("result", "ok");
        if (finErr) {
          throw new ApiError("Nie udało się zapisać wyniku resetu 2FA.", 503, "event_log_failed");
        }
        return { ok: true, authMfa: authMfaResult };
      }
    }

    // Determine eventId and factor IDs from plan.
    // Initialize to clientEventId so TypeScript can prove it's always assigned —
    // the ok-branch returns early, and pending/failed/denied overrides below.
    let eventId: string = clientEventId;
    let totpFactorIds: string[] = [];
    let hasStoredPlan = false;

    // R8: Read factor_ids from priorEvent for pending, failed, AND denied —
    // a failed retry must reuse the original plan, not fetch a fresh factor list.
    if (priorEvent && (priorEvent.result === "pending" || priorEvent.result === "failed" || priorEvent.result === "denied")) {
      eventId = priorEvent.id;
      const detail = priorEvent.detail ?? "";
      const planMatch = detail.match(/factor_ids=([^\s;]*)/);
      if (planMatch) {
        hasStoredPlan = true;
        totpFactorIds = planMatch[1] !== "none" && planMatch[1] !== ""
          ? planMatch[1].split(",").filter(Boolean)
          : [];
      }
      // R8: Reset failed/denied back to pending WITHOUT overwriting detail (preserve plan).
      if (priorEvent.result === "failed" || priorEvent.result === "denied") {
        const { error: updErr } = await ctx.supabaseAdmin.from("admin_events").update({
          result: "pending",
          actor: actorId,
          object_id: id,
          type: "resetUser2fa",
        }).eq("id", clientEventId).in("result", ["failed", "denied"]);
        if (updErr) {
          throw new ApiError("Nie udało się zapisać zdarzenia moderacji.", 503, "event_log_failed");
        }
      }
      // R6: We now own this event and may settle it on failure.
      managedEventId = eventId;
    } else if (!priorEvent) {
      eventId = clientEventId;
      const { error: insErr } = await ctx.supabaseAdmin.from("admin_events").insert({
        id: clientEventId,
        type: "resetUser2fa",
        actor: actorId,
        object_kind: "user",
        object_id: id,
        result: "pending",
        detail: "Administracyjny reset 2FA TNB",
      });
      if (insErr) {
        throw new ApiError("Nie udało się zapisać zdarzenia moderacji.", 503, "event_log_failed");
      }
      managedEventId = eventId;
    }

    const target = await readAuthUser(ctx, id);

    // R5: Check roles UNDER the lock — if admin/superadmin, keep TOTP.
    const rolesMap = await rolesFor(ctx, [id]);
    const targetRoles = rolesMap.get(id) ?? [];
    const isAdminAccount = targetRoles.includes("admin") || targetRoles.includes("superadmin");

    // R8: Fetch factors only when we don't have a stored plan and account is not admin.
    if (!hasStoredPlan && !isAdminAccount) {
      const { data: factorsData, error: factorsError } = await ctx.supabaseAdmin.auth.admin.mfa.listFactors({ userId: id });
      if (factorsError || !factorsData?.factors) {
        throw new ApiError("Nie udało się odczytać czynników 2FA.", 503, "reset_2fa_failed");
      }
      totpFactorIds = (factorsData.factors as Array<{ id: string; factor_type: string }>)
        .filter((f) => f.factor_type === "totp")
        .map((f) => f.id);
    }

    // R8: Write the plan BEFORE RPC with .select("id").single() — abort if the
    // plan didn't persist, so RPC never runs without a known factor list.
    if (isAdminAccount) {
      const { error: planErr } = await ctx.supabaseAdmin.from("admin_events").update({
        detail: "Administracyjny reset 2FA TNB; auth_mfa=retained",
      }).eq("id", eventId).eq("result", "pending").select("id").single();
      if (planErr) {
        throw new ApiError("Nie udało się zapisać planu resetu 2FA.", 503, "event_log_failed");
      }
    } else {
      const planDetail = totpFactorIds.length > 0
        ? `Administracyjny reset 2FA TNB; auth_mfa=incomplete; factor_ids=${totpFactorIds.join(",")}`
        : `Administracyjny reset 2FA TNB; auth_mfa=incomplete; factor_ids=none`;
      const { error: planErr } = await ctx.supabaseAdmin.from("admin_events").update({
        detail: planDetail,
      }).eq("id", eventId).eq("result", "pending").select("id").single();
      if (planErr) {
        throw new ApiError("Nie udało się zapisać planu resetu 2FA.", 503, "event_log_failed");
      }
    }

    // Atomic RPC: resets TNB 2FA settings and settles admin_events to ok.
    const { error } = await ctx.supabaseAdmin.rpc("tnb_admin_reset_user_2fa", {
      _user_id: id,
      _event_id: eventId,
      _actor_id: actorId,
    });
    if (error) {
      throw new ApiError("Nie udało się zresetować weryfikacji dwuskładnikowej.", 503, "reset_2fa_failed");
    }

    // After RPC, delete only planned TOTP factors.
    let authMfaResult: "cleared" | "retained" | "incomplete" = "cleared";
    if (isAdminAccount) {
      authMfaResult = "retained";
    } else if (totpFactorIds.length > 0) {
      // R5: Write deleting status before deleteFactor.
      const { error: delStatusErr } = await ctx.supabaseAdmin.from("admin_events").update({
        detail: `Administracyjny reset 2FA TNB; auth_mfa=deleting; factor_ids=${totpFactorIds.join(",")}`,
      }).eq("id", eventId).eq("result", "ok");
      if (delStatusErr) {
        throw new ApiError("Nie udało się zapisać stanu usuwania 2FA.", 503, "event_log_failed");
      }
      const failedDeletions: string[] = [];
      for (const factorId of totpFactorIds) {
        let deleted = false;
        try {
          const { error: delError } = await ctx.supabaseAdmin.auth.admin.mfa.deleteFactor({ userId: id, factorId });
          deleted = !delError;
        } catch {
          deleted = false;
        }
        if (!deleted) {
          // R7: Re-check whether the factor still exists — a deleteFactor error
          // may mean the factor was already removed. Only count as failed if it
          // truly still exists.
          let stillExists = true;
          try {
            const { data: recheck, error: reErr } = await ctx.supabaseAdmin.auth.admin.mfa.listFactors({ userId: id });
            if (!reErr && recheck?.factors) {
              stillExists = (recheck.factors as Array<{ id: string; factor_type: string }>)
                .some((f) => f.id === factorId && f.factor_type === "totp");
            }
          } catch {
            /* Can't confirm — assume it still exists (safe default). */
          }
          if (stillExists) failedDeletions.push(factorId);
        }
      }
      if (failedDeletions.length > 0) {
        authMfaResult = "incomplete";
        // R7: Preserve factor_ids alongside failed.
        const { error: incErr } = await ctx.supabaseAdmin.from("admin_events").update({
          detail: `Administracyjny reset 2FA TNB; auth_mfa=incomplete; factor_ids=${totpFactorIds.join(",")}; failed=${failedDeletions.join(",")}`,
        }).eq("id", eventId).eq("result", "ok");
        if (incErr) {
          throw new ApiError("Nie udało się zapisać wyniku resetu 2FA.", 503, "event_log_failed");
        }
      } else {
        const { error: clrErr } = await ctx.supabaseAdmin.from("admin_events").update({
          detail: `Administracyjny reset 2FA TNB; auth_mfa=cleared`,
        }).eq("id", eventId).eq("result", "ok");
        if (clrErr) {
          throw new ApiError("Nie udało się zapisać wyniku resetu 2FA.", 503, "event_log_failed");
        }
      }
    } else {
      // No TOTP factors — fully cleared.
      const { error: clrErr } = await ctx.supabaseAdmin.from("admin_events").update({
        detail: `Administracyjny reset 2FA TNB; auth_mfa=cleared`,
      }).eq("id", eventId).eq("result", "ok");
      if (clrErr) {
        throw new ApiError("Nie udało się zapisać wyniku resetu 2FA.", 503, "event_log_failed");
      }
    }

    return { ok: true, authMfa: authMfaResult };
  } catch (error) {
    // R6: Only settle the event we actually own and set to pending.
    // A lock_busy or event_mismatch rejection leaves managedEventId null.
    if (managedEventId) {
      if (error instanceof ApiError && (error.status === 400 || error.status === 403 || error.status === 404)) {
        await settleModeration(ctx, managedEventId, "denied");
      } else {
        // settleModeration only updates WHERE result='pending', so it won't overwrite 'ok'.
        await settleModeration(ctx, managedEventId, "failed");
      }
    }
    throw error;
  } finally {
    await releaseAccountLock(ctx, lockHolder);
  }
}

async function unbanUser(ctx: Context, actorId: string, id: string): Promise<{ ok: true }> {
  await requireAdmin(ctx, actorId);
  await requireReady2fa(ctx, actorId);
  const eventId = await writePendingModeration(ctx, {
    type: "unbanUser",
    actor: actorId,
    objectId: id,
    detail: "Zdjęcie blokady lub zawieszenia",
  });
  try {
    const target = await readAuthUser(ctx, id);
    if (!accountIsBlocked(target)) {
      throw new ApiError("Konto nie jest zablokowane.", 400, "not_banned");
    }
    const { error, data } = await ctx.supabaseAdmin.auth.admin.updateUserById(id, { ban_duration: "none" });
    if (error || !data?.user || accountIsBlocked(data.user as AuthUser)) {
      throw new ApiError("Nie udało się odblokować konta.", 503, "auth_admin_error");
    }
    await settleModeration(ctx, eventId, "ok");
    return { ok: true };
  } catch (error) {
    if (error instanceof ApiError && (error.status === 400 || error.status === 403 || error.status === 404)) {
      await settleModeration(ctx, eventId, "denied");
    } else {
      await settleModeration(ctx, eventId, "failed");
    }
    throw error;
  }
}

async function handleRequest(req: Request, ctx: Context): Promise<Response> {
    if (req.method !== "POST") {
      return Response.json(
        { error: "method_not_allowed", message: "Dozwolona jest metoda POST." },
        { status: 405 },
      );
    }

    const actorId = ctx.userClaims?.id;
    if (!actorId) {
      return Response.json(
        { error: "unauthorized", message: "Wymagane jest zalogowanie." },
        { status: 401 },
      );
    }

    let body: unknown;
    try {
      body = await req.json();
    } catch {
      return Response.json(
        { error: "invalid_json", message: "Nieprawidłowe dane żądania." },
        { status: 400 },
      );
    }

    const parsed = RequestSchema.safeParse(body);
    if (!parsed.success) {
      return Response.json(
        { error: "validation_error", message: "Nieprawidłowe dane żądania." },
        { status: 400 },
      );
    }

    try {
      switch (parsed.data.action) {
        case "listUsers":
          return Response.json(await listUsers(ctx, actorId, parsed.data));
        case "getUserDetail":
          return Response.json(await getUserDetail(ctx, actorId, parsed.data.id));
        case "setUserRole":
          return Response.json(
            await setUserRole(ctx, actorId, parsed.data.id, parsed.data.role, parsed.data.grant),
          );
        case "get2faSettings":
          return await get2faSettings(ctx, actorId);
        case "set2faMethod":
          return await handleSet2faMethod(ctx, actorId, parsed.data.method, parsed.data.noticeVersion);
        case "send2faEmailCode":
          return await handleSend2faEmailCode(ctx, actorId, parsed.data.purpose);
        case "verify2faEmailCode":
          return await handleVerify2faEmailCode(ctx, actorId, parsed.data.purpose, parsed.data.challengeId, parsed.data.code);
        case "banUser":
          return Response.json(await banUser(ctx, actorId, parsed.data.id, parsed.data.reason));
        case "suspendUser":
          return Response.json(await suspendUser(ctx, actorId, parsed.data.id, parsed.data.until, parsed.data.reason));
        case "adminResetPassword":
          return Response.json(await adminResetPassword(ctx, actorId, parsed.data.id));
        case "resetUser2fa":
          return Response.json(await resetUser2fa(ctx, actorId, parsed.data.id, parsed.data.eventId));
        case "unbanUser":
          return Response.json(await unbanUser(ctx, actorId, parsed.data.id));
      }
    } catch (error) {
      if (error instanceof ApiError) {
        return Response.json(
          { error: error.code, message: error.message },
          { status: error.status },
        );
      }
      console.error("tnb-users request failed");
      return Response.json(
        { error: "internal_error", message: "Wystąpił błąd serwera." },
        { status: 500 },
      );
    }
}

Deno.serve(async (req: Request) => {
  const origin = req.headers.get("origin");
  const headers = corsHeaders(origin);
  if (req.method === "OPTIONS") return new Response(null, { status: 204, headers });
  if (origin && !allowedOrigins.has(origin)) {
    return Response.json(
      { error: "origin_not_allowed", message: "Niedozwolone źródło żądania." },
      { status: 403, headers },
    );
  }
  try {
    const ctx = await createRequestContext(req);
    return addCors(await handleRequest(req, ctx), headers);
  } catch (error) {
    if (error instanceof ApiError) {
      return Response.json({ error: error.code, message: error.message }, { status: error.status, headers });
    }
    console.error("tnb-users authentication/runtime failure");
    return Response.json(
      { error: "internal_error", message: "Wystąpił błąd serwera." },
      { status: 500, headers },
    );
  }
});
