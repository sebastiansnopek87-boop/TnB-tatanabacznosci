import { createClient } from "@supabase/supabase-js";
import { z } from "zod";
import { corsHeaders as supabaseCorsHeaders } from "npm:@supabase/supabase-js@2.117.2/cors";
import { readAdminMfaState } from "../_shared/admin-mfa.ts";
import { smtpConfig, smtpSender, sendSmtpMail } from "../_shared/smtp.ts";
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
  const smtpState = smtpConfig();
  if (!smtpState.configured) throw new ApiError("Wysyłka e-mail jest teraz niedostępna.", 503, "smtp_not_configured");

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
    throw new ApiError("Nie udało się wysłać kodu e-mail. Spróbuj ponownie.", 503, "smtp_send_failed");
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

async function rolesFor(ctx: Context, ids: string[]): Promise<Map<string, string[]>> {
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
      rolesFor(ctx, ids),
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
      rolesFor(ctx, ids),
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
    rolesFor(ctx, [targetId]),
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
