import { createClient } from "@supabase/supabase-js";
import { corsHeaders as sdkCorsHeaders } from "npm:@supabase/supabase-js@2.117.2/cors";
import { z } from "zod";
import { DEFAULT_TEMPLATES, EVENT_MAP } from "./registry.ts";
import { render, maskSensitive, stripSensitive, type Vars } from "./render.ts";
import { sendSmtpMail, smtpConfig } from "../_shared/smtp.ts";

const CORS = new Headers({
  ...sdkCorsHeaders,
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
  "Access-Control-Allow-Headers": "authorization, apikey, x-client-info, content-type, x-supabase-api-version",
  "Access-Control-Max-Age": "86400",
  "X-Content-Type-Options": "nosniff",
});
const CONSENT_VERSION = "2026-09-28";
const CONSENT_TEXT = "Wyrażam zgodę na otrzymywanie newslettera Tata Na Baczności na podany adres e-mail. Zgodę mogę wycofać w każdej chwili.";
const subscribeSchema = z.object({
  first_name: z.string().trim().max(100, "Imię jest za długie").optional().default(""),
  email: z.string().trim().toLowerCase().email("Podaj poprawny adres e-mail").max(255, "Adres jest za długi"),
  consent: z.boolean().refine((value) => value, "Zaznacz zgodę na otrzymywanie newslettera"),
  website: z.string().max(0).optional().default(""),
  elapsedMs: z.number().int().nonnegative(),
});
const unsubscribeSchema = z.union([
  z.object({ token: z.string().uuid() }),
  z.object({
    email: z.string().trim().toLowerCase().email("Podaj poprawny adres e-mail").max(255),
    website: z.string().max(0).optional().default(""),
  }),
]);
const prelaunchSignupSchema = z.object({
  first_name: z.string().trim().min(2).max(100),
  email: z.string().trim().toLowerCase().email().max(255),
  consent: z.boolean().refine((value) => value),
  website: z.string().max(0).optional().default(""),
  elapsedMs: z.number().int().min(1500),
});
const prelaunchAdminFilter = z.object({
  status: z.enum(["all", "active", "withdrawn", "notified"]).default("all"),
  offset: z.number().int().min(0).max(1000000).default(0),
  limit: z.number().int().min(1).max(100).default(50),
  search: z.string().trim().max(100).default(""),
});
const actionSchema = z.discriminatedUnion("action", [
  z.object({ action: z.literal("subscribe"), data: subscribeSchema }),
  z.object({ action: z.literal("unsubscribe"), data: unsubscribeSchema }),
  z.object({ action: z.literal("confirm"), data: z.object({ token: z.string().uuid() }) }),
  z.object({ action: z.literal("prelaunchSignup"), data: prelaunchSignupSchema }),
  z.object({ action: z.literal("prelaunchUnsubscribe"), data: z.object({ token: z.string().uuid() }) }),
  z.object({ action: z.literal("adminListPrelaunch"), data: prelaunchAdminFilter }),
]);

function secret(...names: string[]): string | null {
  for (const name of names) {
    const raw = Deno.env.get(name);
    if (!raw) continue;
    try {
      const value = JSON.parse(raw);
      if (typeof value === "string") return value;
      if (value && typeof value.default === "string") return value.default;
    } catch { return raw; }
  }
  return null;
}
function supabaseClient() {
  const url = Deno.env.get("SUPABASE_URL");
  const key = secret("SUPABASE_SECRET_KEYS", "SUPABASE_SECRET_KEY", "SUPABASE_SERVICE_ROLE_KEY");
  if (!url || !key) throw new Error("Backend newslettera nie jest skonfigurowany.");
  return createClient(url, key, { auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false } });
}
type Db = ReturnType<typeof supabaseClient>;
function json(body: unknown, status = 200) { return Response.json(body, { status, headers: CORS }); }
async function hashIp(ip: string | null | undefined) {
  if (!ip) return null;
  const value = await crypto.subtle.digest("SHA-256", new TextEncoder().encode("tnb:" + ip));
  return Array.from(new Uint8Array(value)).map((b) => b.toString(16).padStart(2, "0")).join("");
}
async function notifyAdmin(db: Db, id: string, now: string) {
  try {
    const def = EVENT_MAP["newsletter_signup"];
    if (!def || def.integration !== "integrated") return;
    const [{ data: settings }, { data: platform }] = await Promise.all([
      db.from("email_settings").select("*").eq("id", 1).maybeSingle(),
      db.from("platform_settings").select("platform_name").eq("id", 1).maybeSingle(),
    ]);
    const smtp = smtpConfig();
    const mode = settings?.delivery_mode === "live" && smtp.configured ? "live" : "test";
    if (settings?.newsletter_notifications_enabled === false) return;
    const { data: rule } = await db.from("notification_rules").select("enabled").eq("event_key", "newsletter_signup").maybeSingle();
    if (rule?.enabled === false) return;
    const to = settings?.notification_recipient;
    if (typeof to !== "string" || !/^[^\s@<>"]+@[^\s@<>]+\.[a-z]{2,}$/i.test(to)) return;
    const template = DEFAULT_TEMPLATES["newsletter_signup"];
    if (!template) return;
    const vars: Vars = { link_do_panelu: settings?.admin_inbox_url || "https://tatanabacznosci.pl/admin/subskrybenci", nazwa_platformy: platform?.platform_name || "Tata Na Baczności" };
    const rendered = render(template, vars, template.required);
    if (!rendered.ok) return;
    const { data: log, error } = await db.from("email_notification_log").insert({
      kind: "newsletter_signup", related_id: id, template_key: "newsletter_signup",
      idempotency_key: "newsletter_signup-" + id, mode, recipient: to,
      payload: stripSensitive(vars), retryable: !rendered.usesSensitive, status: "sending",
    }).select("id").single();
    if (error) {
      if (error.code !== "23505") console.error("newsletter notification log", error.message);
      return;
    }
    if (mode === "test") {
      const safe = render(template, maskSensitive(vars), template.required);
      await db.from("email_notification_log").update({
        status: "simulated", mode: "test", attempts: 1, reason: null, updated_at: now,
        rendered_subject: safe.ok ? safe.subject : null,
        rendered_html: safe.ok ? safe.html : null,
        rendered_text: safe.ok ? safe.text : null,
      }).eq("id", log.id);
      return;
    }
    const from = `${settings?.sender_name ?? "Tata Na Baczności"} <${settings?.sender_local_part ?? "kontakt"}@${settings?.sender_domain ?? "tatanabacznosci.pl"}>`;
    try {
      const sent = await sendSmtpMail({ to, from, replyTo: settings?.reply_to ?? null, subject: rendered.subject, html: rendered.html, text: rendered.text });
      await db.from("email_notification_log").update({ status: "sent", mode: "live", attempts: 1, reason: null, provider_message_id: sent.messageId, updated_at: now }).eq("id", log.id);
    } catch (error) {
      const reason = error instanceof Error ? error.message.slice(0, 300) : "smtp_delivery_failed";
      await db.from("email_notification_log").update({ status: "failed", mode: "live", attempts: 1, reason, updated_at: now }).eq("id", log.id);
    }
  } catch (error) { console.error("newsletter admin notification", error); }
}

async function subscribe(db: Db, req: Request, data: z.infer<typeof subscribeSchema>) {
  if (data.website || data.elapsedMs < 1500) throw new Error("Zapis odrzucony przez filtr antyspamowy.");
  const ip = req.headers.get("cf-connecting-ip") ?? req.headers.get("x-forwarded-for")?.split(",")[0]?.trim();
  const ipHash = await hashIp(ip);
  const ua = (req.headers.get("user-agent") ?? "").slice(0, 300);
  if (ipHash) {
    const since = new Date(Date.now() - 3600000).toISOString();
    const { count } = await db.from("newsletter_subscribers").select("id", { count: "exact", head: true }).eq("ip_hash", ipHash).gte("updated_at", since);
    if ((count ?? 0) >= 5) throw new Error("Zbyt wiele prób. Spróbuj ponownie później.");
  }
  const { data: settings } = await db.from("email_settings").select("newsletter_double_opt_in,delivery_mode,sender_name,sender_local_part,sender_domain,reply_to").eq("id", 1).maybeSingle();
  const double = !!settings?.newsletter_double_opt_in;
  if (double && (settings?.delivery_mode !== "live" || !smtpConfig().configured)) throw new Error("Potwierdzanie zapisu wymaga aktywnej i skonfigurowanej wysyłki SMTP.");
  const now = new Date().toISOString();
  const status = double ? "pending" : "active";
  const consent = {
    consent_text: CONSENT_TEXT, consent_version: CONSENT_VERSION, consent_given_at: now,
    opt_in_method: double ? "double" : "single", ip_hash: ipHash, user_agent: ua, updated_at: now,
  };
  const { data: existing } = await db.from("newsletter_subscribers")
    .select("id,status,subscribe_count").ilike("email", data.email).maybeSingle();
  if (existing?.status === "active") return { status: "already" as const };
  let id: string;
  const confirmToken = crypto.randomUUID();
  if (existing) {
    const { error } = await db.from("newsletter_subscribers").update({
      ...consent, first_name: data.first_name || null, status, unsubscribed_at: null, confirmed_at: double ? null : now,
      confirm_token: confirmToken, subscribe_count: existing.subscribe_count + 1,
    }).eq("id", existing.id);
    if (error) { console.error("newsletter update", error.message); throw new Error("Nie udało się zapisać adresu."); }
    id = existing.id;
  } else {
    const { data: row, error } = await db.from("newsletter_subscribers").insert({
      ...consent, first_name: data.first_name || null, email: data.email, status, source: "homepage", confirmed_at: double ? null : now,
      confirm_token: confirmToken,
    }).select("id").single();
    if (error || !row) { console.error("newsletter insert", error?.message); throw new Error("Nie udało się zapisać adresu."); }
    id = row.id;
  }
  await notifyAdmin(db, id, now);
  if (double) {
    const to = data.email;
    const from = `${settings?.sender_name ?? "Tata Na Baczności"} <${settings?.sender_local_part ?? "kontakt"}@${settings?.sender_domain ?? "tatanabacznosci.pl"}>`;
    const link = (Deno.env.get("PUBLIC_SITE_URL") || "https://tatanabacznosci.pl").replace(/\/+$/, "") + "/newsletter/potwierdz?token=" + confirmToken;
    const { data: log, error: logError } = await db.from("email_notification_log").insert({
      kind: "newsletter_confirmation", related_id: id, template_key: "newsletter_confirmation",
      idempotency_key: "newsletter-confirm-" + confirmToken, mode: "live", recipient: to,
      payload: {}, retryable: false, status: "sending",
    }).select("id").single();
    if (logError || !log) throw new Error("Nie udało się przygotować wiadomości potwierdzającej.");
    try {
      const sent = await sendSmtpMail({
        to, from, replyTo: settings?.reply_to ?? null,
        subject: "Potwierdź zapis do newslettera Tata Na Baczności",
        html: `<p>Dzień dobry,</p><p>Otrzymaliśmy prośbę o zapis do newslettera Tata Na Baczności.</p><p><a href="${link}">Potwierdź zapis do newslettera</a></p><p>Jeśli to nie Ty, zignoruj tę wiadomość.</p>`,
        text: `Dzień dobry,\n\nOtrzymaliśmy prośbę o zapis do newslettera Tata Na Baczności.\nPotwierdź zapis: ${link}\n\nJeśli to nie Ty, zignoruj tę wiadomość.`,
      });
      await db.from("email_notification_log").update({ status: "sent", provider_message_id: sent.messageId, attempts: 1, updated_at: new Date().toISOString() }).eq("id", log.id);
    } catch (error) {
      const reason = error instanceof Error ? error.message.slice(0, 300) : "smtp_delivery_failed";
      await db.from("email_notification_log").update({ status: "failed", reason, attempts: 1, updated_at: new Date().toISOString() }).eq("id", log.id);
      throw new Error("Nie udało się wysłać wiadomości potwierdzającej. Spróbuj ponownie później.");
    }
  }
  return { status: double ? "pending" as const : existing ? "resubscribed" as const : "subscribed" as const };
}
async function confirm(db: Db, token: string) {
  const now = new Date().toISOString();
  const { data: row } = await db.from("newsletter_subscribers").select("id,status").eq("confirm_token", token).maybeSingle();
  if (row?.status === "pending") {
    await db.from("newsletter_subscribers").update({ status: "active", confirmed_at: now, confirm_token: null, updated_at: now }).eq("id", row.id).eq("status", "pending");
  }
  return { ok: true as const };
}
async function unsubscribe(db: Db, data: z.infer<typeof unsubscribeSchema>) {
  if ("website" in data && data.website) throw new Error("Odrzucono.");
  const now = new Date().toISOString();
  const query = db.from("newsletter_subscribers").update({ status: "unsubscribed", unsubscribed_at: now, updated_at: now }).neq("status", "unsubscribed");
  const { error } = "token" in data ? await query.eq("unsubscribe_token", data.token) : await query.ilike("email", data.email);
  if (error) { console.error("unsubscribe", error.message); throw new Error("Nie udało się wypisać adresu."); }
  return { ok: true as const };
}
class HttpError extends Error {
  constructor(public status: number, message: string) { super(message); }
}

const PRELAUNCH_CONSENT_VERSION = "2026-11-22";
const PRELAUNCH_CONSENT_TEXT = "Wyrażam zgodę na przetwarzanie mojego imienia i adresu e-mail w celu otrzymania jednorazowej informacji o uruchomieniu platformy Tata Na Baczności. Zapis nie oznacza subskrypcji newslettera. Zgodę mogę wycofać w każdej chwili.";

async function hashPrelaunchIp(ip: string | null): Promise<string | null> {
  if (!ip) return null;
  const secret = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY") ?? Deno.env.get("SUPABASE_SECRET_KEY") ?? "";
  if (!secret) throw new HttpError(503, "Usługa zapisu jest chwilowo niedostępna.");
  const key = await crypto.subtle.importKey("raw", new TextEncoder().encode(secret), { name: "HMAC", hash: "SHA-256" }, false, ["sign"]);
  const signature = await crypto.subtle.sign("HMAC", key, new TextEncoder().encode("tnb-prelaunch-ip:" + ip));
  return Array.from(new Uint8Array(signature), (byte) => byte.toString(16).padStart(2, "0")).join("");
}

async function hashPrelaunchToken(token: string): Promise<string> {
  const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(token));
  return Array.from(new Uint8Array(digest), (byte) => byte.toString(16).padStart(2, "0")).join("");
}

async function prelaunchSignup(db: Db, req: Request, data: z.infer<typeof prelaunchSignupSchema>) {
  if (data.website || data.elapsedMs < 1500) throw new HttpError(400, "Zapis odrzucony przez filtr antyspamowy.");
  const ip = req.headers.get("cf-connecting-ip") ?? req.headers.get("x-forwarded-for")?.split(",")[0]?.trim();
  const ipHash = await hashPrelaunchIp(ip ?? null);
  const ua = (req.headers.get("user-agent") ?? "").slice(0, 300);
  if (ipHash) {
    const since = new Date(Date.now() - 3600000).toISOString();
    const { count, error } = await db.from("prelaunch_signups").select("id", { count: "exact", head: true }).eq("ip_hash", ipHash).gte("consent_given_at", since);
    if (error) throw new HttpError(503, "Nie udało się sprawdzić limitu zapisów.");
    if ((count ?? 0) >= 5) throw new HttpError(429, "Zbyt wiele prób. Spróbuj ponownie później.");
  }

  const now = new Date().toISOString();
  const { data: existing, error: lookupError } = await db.from("prelaunch_signups")
    .select("id,status").eq("email", data.email).maybeSingle();
  if (lookupError) throw new HttpError(503, "Nie udało się sprawdzić wcześniejszego zapisu.");

  if (existing && (existing.status === "active" || existing.status === "notified")) {
    return { status: "already" as const };
  }

  const unsubscribeToken = crypto.randomUUID();
  const unsubscribeTokenHash = await hashPrelaunchToken(unsubscribeToken);
  const record = {
    first_name: data.first_name,
    email: data.email,
    status: "active",
    consent_text: PRELAUNCH_CONSENT_TEXT,
    consent_version: PRELAUNCH_CONSENT_VERSION,
    consent_given_at: now,
    ip_hash: ipHash,
    user_agent: ua,
    source: "prelaunch",
    withdraw_token_hash: unsubscribeTokenHash,
    withdrawn_at: null,
    notified_at: null,
    updated_at: now,
  };

  if (existing) {
    const { error } = await db.from("prelaunch_signups").update(record).eq("id", existing.id);
    if (error) throw new HttpError(503, "Nie udało się wznowić zapisu.");
    return { status: "reactivated" as const, unsubscribeToken };
  }

  const { error } = await db.from("prelaunch_signups").insert(record);
  if (error) {
    if (error.code === "23505") return { status: "already" as const };
    console.error("prelaunch signup", error.message);
    throw new HttpError(503, "Nie udało się zapisać adresu.");
  }
  return { status: "subscribed" as const, unsubscribeToken };
}

async function prelaunchUnsubscribe(db: Db, token: string) {
  const now = new Date().toISOString();
  const tokenHash = await hashPrelaunchToken(token);
  const { error } = await db.from("prelaunch_signups")
    .update({ status: "withdrawn", withdrawn_at: now, withdraw_token_hash: null, updated_at: now })
    .eq("withdraw_token_hash", tokenHash).in("status", ["active", "notified"]);
  if (error) throw new HttpError(503, "Nie udało się wycofać zgody.");
  return { ok: true as const };
}

async function requirePrelaunchAdmin(db: Db, req: Request) {
  const match = (req.headers.get("authorization") ?? "").match(/^Bearer\s+(.+)$/i);
  if (!match) throw new HttpError(401, "Sesja wygasła. Zaloguj się ponownie.");
  const { data, error } = await db.auth.getUser(match[1]);
  if (error || !data.user) throw new HttpError(401, "Sesja wygasła. Zaloguj się ponownie.");
  const { data: role, error: roleError } = await db.from("user_roles")
    .select("id").eq("user_id", data.user.id).eq("role", "admin").maybeSingle();
  if (roleError || !role) throw new HttpError(403, "Brak uprawnień administratora.");
  return data.user;
}

async function adminListPrelaunch(db: Db, req: Request, filter: z.infer<typeof prelaunchAdminFilter>) {
  const user = await requirePrelaunchAdmin(db, req);
  let query = db.from("prelaunch_signups")
    .select("id,first_name,email,status,consent_version,consent_given_at,created_at,withdrawn_at,notified_at", { count: "exact" })
    .order("consent_given_at", { ascending: false })
    .range(filter.offset, filter.offset + filter.limit - 1);
  if (filter.status !== "all") query = query.eq("status", filter.status);
  const term = filter.search.replace(/[\\%_]/g, "\\async function adminListPrelaunch(db: Db, req: Request, status: z.infer<typeof prelaunchAdminFilter>["status"]) {
  const user = await requirePrelaunchAdmin(db, req);
  let query = db.from("prelaunch_signups")
    .select("id,first_name,email,status,consent_version,consent_given_at,created_at,withdrawn_at,notified_at", { count: "exact" })
    .order("consent_given_at", { ascending: false }).limit(1000);
  if (status !== "all") query = query.eq("status", status);
  const [{ data: rows, error, count }, active, withdrawn, notified] = await Promise.all([
    query,
    db.from("prelaunch_signups").select("id", { count: "exact", head: true }).eq("status", "active"),
    db.from("prelaunch_signups").select("id", { count: "exact", head: true }).eq("status", "withdrawn"),
    db.from("prelaunch_signups").select("id", { count: "exact", head: true }).eq("status", "notified"),
  ]);
  if (error || active.error || withdrawn.error || notified.error) throw new HttpError(503, "Nie udało się pobrać listy przedpremierowej.");
  await db.from("admin_events").insert({
    type: "prelaunch_list_viewed", actor: user.id, object_kind: "prelaunch", result: "ok",
    detail: "Odczyt listy osób oczekujących",
  });
  return { rows: rows ?? [], total: count ?? 0, counts: { active: active.count ?? 0, withdrawn: withdrawn.count ?? 0, notified: notified.count ?? 0 } };
}");
  if (term) query = query.or(`first_name.ilike.%${term}%,email.ilike.%${term}%`);
  const [{ data: rows, error, count }, active, withdrawn, notified] = await Promise.all([
    query,
    db.from("prelaunch_signups").select("id", { count: "exact", head: true }).eq("status", "active"),
    db.from("prelaunch_signups").select("id", { count: "exact", head: true }).eq("status", "withdrawn"),
    db.from("prelaunch_signups").select("id", { count: "exact", head: true }).eq("status", "notified"),
  ]);
  if (error || active.error || withdrawn.error || notified.error) throw new HttpError(503, "Nie udało się pobrać listy przedpremierowej.");
  await db.from("admin_events").insert({
    type: "prelaunch_list_viewed", actor: user.id, object_kind: "prelaunch", result: "ok",
    detail: "Odczyt listy osób oczekujących",
  });
  return { rows: rows ?? [], total: count ?? 0, counts: { active: active.count ?? 0, withdrawn: withdrawn.count ?? 0, notified: notified.count ?? 0 }, offset: filter.offset, limit: filter.limit };
}

Deno.serve(async (req: Request) => {
  if (req.method === "OPTIONS") return new Response(null, { status: 204, headers: CORS });
  if (req.method !== "POST") return json({ message: "Niedozwolona metoda." }, 405);
  try {
    const parsed = actionSchema.safeParse(await req.json().catch(() => null));
    if (!parsed.success) return json({ message: "Nieprawidłowe żądanie." }, 400);
    const db = supabaseClient();
    if (parsed.data.action === "subscribe") return json(await subscribe(db, req, parsed.data.data));
    if (parsed.data.action === "confirm") return json(await confirm(db, parsed.data.data.token));
    if (parsed.data.action === "prelaunchSignup") return json(await prelaunchSignup(db, req, parsed.data.data));
    if (parsed.data.action === "prelaunchUnsubscribe") return json(await prelaunchUnsubscribe(db, parsed.data.data.token));
    if (parsed.data.action === "adminListPrelaunch") return json(await adminListPrelaunch(db, req, parsed.data.data));
    return json(await unsubscribe(db, parsed.data.data));
  } catch (error) {
    const status = error instanceof HttpError ? error.status : 400;
    const message = error instanceof Error ? error.message : "Wystąpił błąd serwera.";
    return json({ message }, status);
  }
});
