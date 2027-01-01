import { createClient } from "@supabase/supabase-js";
import { corsHeaders as sdkCorsHeaders } from "npm:@supabase/supabase-js@2.117.2/cors";
import { z } from "zod";
import { DEFAULT_TEMPLATES, EVENT_MAP } from "./registry.ts";
import { render, maskSensitive, stripSensitive, type Vars } from "./render.ts";
import { layout, emailTextFooter } from "../_shared/email-layout.ts";
import { sendSmtpMail, smtpConfig, smtpSender, loadSmtpFromVault } from "../_shared/smtp.ts";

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
  // Which public form the address came from; stored on first sign-up only.
  source: z.enum(["homepage", "prelaunch"]).optional().default("homepage"),
});
const SAVE_FAILED = "Nie udało się zapisać adresu.";
// ILIKE treats "_" and "%" as wildcards; an address must only ever match itself.
const exactPattern = (value: string) => value.replace(/[\\%_]/g, (c) => "\\" + c);
const unsubscribeSchema = z.union([
  z.object({ token: z.string().uuid(), scope: z.literal("prelaunch").optional() }),
  z.object({
    email: z.string().trim().toLowerCase().email("Podaj poprawny adres e-mail").max(255),
    website: z.string().max(0).optional().default(""),
  }),
]);
const actionSchema = z.discriminatedUnion("action", [
  z.object({ action: z.literal("subscribe"), data: subscribeSchema }),
  z.object({ action: z.literal("unsubscribe"), data: unsubscribeSchema }),
  z.object({ action: z.literal("confirm"), data: z.object({ token: z.string().uuid(), scope: z.literal("prelaunch").optional() }) }),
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
  return createClient(url, key, { auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false }, global: { fetch: (input, init) => {
    const headers = new Headers(typeof Request !== "undefined" && input instanceof Request ? input.headers : undefined);
    if (init?.headers) new Headers(init.headers).forEach((value,k) => headers.set(k,value));
    if (key.startsWith("sb_secret_") && headers.get("Authorization") === "Bearer " + key) headers.delete("Authorization");
    headers.set("apikey",key); return fetch(input,{...init,headers});
  } } });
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
    await loadSmtpFromVault(() => db.rpc("tnb_smtp_get_config"));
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
    const from = `${settings?.sender_name ?? "Tata Na Baczności"} <${smtpSender()}>`;
    try {
      const sent = await sendSmtpMail({ to, from, replyTo: settings?.reply_to ?? null, subject: rendered.subject, html: rendered.html, text: rendered.text });
      await db.from("email_notification_log").update({ status: "sent", mode: "live", attempts: 1, reason: null, provider_message_id: sent.messageId, updated_at: now }).eq("id", log.id);
    } catch (error) {
      const reason = error instanceof Error ? error.message.slice(0, 300) : "smtp_delivery_failed";
      await db.from("email_notification_log").update({ status: "failed", mode: "live", attempts: 1, reason, updated_at: now }).eq("id", log.id);
    }
  } catch (error) { console.error("newsletter admin notification", error); }
}

// Separate waitlist: no newsletter membership is created or modified.
const SITE = "https://tatanabacznosci.pl";
const waitlistLink = (path: string, token: string) => SITE + "/newsletter/" + path + "?scope=prelaunch&token=" + encodeURIComponent(token);
const safeName = (value: string) => value.replace(/[&<>"']/g, (char) => ({ "&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;" })[char]!);
async function prelaunchMailSettings(db: Db) {
  const { data: settings, error } = await db.from("email_settings").select("delivery_mode,sender_name,reply_to").eq("id",1).maybeSingle();
  if (error || settings?.delivery_mode !== "live") throw new Error("Wysyłka SMTP nie jest dostępna.");
  await loadSmtpFromVault(() => db.rpc("tnb_smtp_get_config"));
  if (!smtpConfig().configured) throw new Error("Wysyłka SMTP nie jest dostępna.");
  return { from: `${settings.sender_name ?? "Tata Na Baczności"} <${smtpSender()}>`, replyTo: settings.reply_to ?? null };
}
type WaitlistRecipient = { id: string; email: string; first_name: string; unsubscribe_token: string; confirm_token?: string };
async function deliverWaitlist(db: Db, row: WaitlistRecipient, settings: { from: string; replyTo: string | null }, kind: "prelaunch_confirmation" | "prelaunch_opened") {
  const confirmation = kind === "prelaunch_confirmation";
  const cancel = waitlistLink("wypisz", row.unsubscribe_token);
  const link = confirmation ? waitlistLink("potwierdz", row.confirm_token!) : SITE;
  const subject = confirmation ? "Potwierdź zapis na premierę Tata Na Baczności" : "Tata Na Baczności jest już dostępne";
  const paragraph = confirmation ? "Otrzymaliśmy prośbę o powiadomienie Cię o uruchomieniu platformy Tata Na Baczności. Potwierdź adres e-mail, aby znaleźć się na liście oczekujących." : "Platforma Tata Na Baczności została uruchomiona. Możesz już odwiedzić stronę i poznać dostępne materiały oraz społeczność.";
  const action = confirmation ? "Potwierdź zapis" : "Otwórz Tata Na Baczności";
  const note = confirmation ? "Jeśli nie zgłaszałeś się na premierę, zignoruj tę wiadomość. Link do potwierdzenia jest ważny 7 dni." : "Otrzymujesz tę jednorazową wiadomość, ponieważ potwierdziłeś zapis na listę przedpremierową. Nie zapisaliśmy Cię automatycznie do newslettera.";
  const html = layout(`<h1>${subject}</h1><p>Dzień dobry, ${safeName(row.first_name)}!</p><p>${paragraph}</p><p><a class="btn" href="${link.replace(/&/g,"&amp;")}">${action}</a></p><p>${note}</p><p><a href="${cancel.replace(/&/g,"&amp;")}">Zrezygnuj z powiadomienia o premierze</a></p>`, "Tata Na Baczności", subject);
  const text = emailTextFooter(`Dzień dobry, ${row.first_name}!\n\n${paragraph}\n${action}: ${link}\n\n${note}\nRezygnacja: ${cancel}`);
  const { data: log, error: logError } = await db.from("email_notification_log").insert({
    kind, related_id: row.id, template_key: kind, idempotency_key: confirmation ? "prelaunch-confirm-" + crypto.randomUUID() : "prelaunch-open-" + row.id,
    mode: "live", status: "sending", recipient: row.email, attempts: 1, retryable: false, payload: {},
  }).select("id").single();
  if (logError || !log) throw new Error("Nie udało się przygotować wiadomości potwierdzającej.");
  let sent;
  try {
    sent = await sendSmtpMail({ to: row.email, ...settings, subject, html, text });
  } catch {
    await db.from("email_notification_log").update({ status:"failed",reason:"smtp_delivery_failed",updated_at:new Date().toISOString() }).eq("id",log.id);
    throw new Error("Nie udało się wysłać wiadomości potwierdzającej. Spróbuj ponownie później.");
  }
  // An SMTP acceptance is not evidence that the recipient actually opened the mail.
  const { error } = await db.from("email_notification_log").update({ status:"sent",provider_message_id:sent.messageId,updated_at:new Date().toISOString() }).eq("id",log.id);
  if (error) console.error("prelaunch notification log update failed");
}
async function subscribePrelaunch(db: Db, req: Request, data: z.infer<typeof subscribeSchema>) {
  if (data.website || data.elapsedMs < 1500) throw new Error("Zapis odrzucony przez filtr antyspamowy.");
  if (data.first_name.length < 2) throw new Error("Podaj imię.");
  const ip = req.headers.get("cf-connecting-ip") ?? req.headers.get("x-forwarded-for")?.split(",")[0]?.trim();
  const { data: result, error } = await db.rpc("tnb_prelaunch_subscribe",{p_email:data.email,p_first_name:data.first_name,p_ip_hash:await hashIp(ip)});
  if (error) throw new Error(SAVE_FAILED);
  if (result?.result === "closed") throw new Error("Lista przedpremierowa jest zamknięta.");
  if (result?.result === "rate_limit") throw new Error("Zbyt wiele prób. Spróbuj ponownie później.");
  if (result?.result === "pending") return { status:"pending" as const };
  if (result?.result !== "send") throw new Error(SAVE_FAILED);
  const settings = await prelaunchMailSettings(db);
  await deliverWaitlist(db,{id:result.id,email:data.email,first_name:data.first_name,confirm_token:result.confirm_token,unsubscribe_token:result.unsubscribe_token},settings,"prelaunch_confirmation");
  return { status:"pending" as const };
}
async function confirmPrelaunch(db: Db, token: string) {
  const { data: row, error } = await db.from("prelaunch_subscribers").select("id,status,confirmation_requested_at").eq("confirm_token",token).maybeSingle();
  if (error || !row || row.status === "unsubscribed") throw new Error("Link jest nieprawidłowy.");
  if (row.status === "active") return { ok:true as const };
  if (Date.now()-Date.parse(row.confirmation_requested_at)>7*86400000) throw new Error("Link wygasł. Zapisz się ponownie.");
  const { data: updated,error: updateError } = await db.from("prelaunch_subscribers").update({status:"active",confirmed_at:new Date().toISOString()}).eq("id",row.id).eq("confirm_token",token).eq("status","pending").select("id");
  if (updateError || !updated?.length) throw new Error("Nie udało się potwierdzić zapisu.");
  return { ok:true as const };
}
async function unsubscribePrelaunch(db: Db, token: string) {
  const { error } = await db.from("prelaunch_subscribers").update({status:"unsubscribed",unsubscribed_at:new Date().toISOString(),confirm_token:null}).eq("unsubscribe_token",token).neq("status","unsubscribed");
  if (error) throw new Error("Nie udało się wycofać zgody.");
  return { ok:true as const };
}
async function processPrelaunch(db: Db, req: Request) {
  const token = (req.headers.get("authorization") ?? "").match(/^Bearer (.+)$/i)?.[1];
  if (!token) return json({message:"Brak uprawnień."},401);
  const { data: authorized, error: authError } = await db.rpc("tnb_prelaunch_cron_authorized",{p_secret:token});
  if (authError || authorized !== true) return json({message:"Brak uprawnień."},403);
  const { data: platform } = await db.from("platform_settings").select("maintenance_enabled").eq("id",1).maybeSingle();
  if (!platform || platform.maintenance_enabled) return json({processed:0});
  const settings = await prelaunchMailSettings(db);
  // One worker can process up to three independent recipients; claims are atomic.
  const results = await Promise.all(Array.from({length:3},async () => {
    const { data: claimed,error } = await db.rpc("tnb_prelaunch_claim");
    if (error) throw new Error("Nie udało się pobrać kolejki premiery.");
    const row = claimed?.[0] as WaitlistRecipient | undefined;
    if (!row) return "empty";
    // Re-check the consent and closing flag immediately before contacting SMTP.
    const [{data: fresh},{data: state}] = await Promise.all([
      db.from("prelaunch_subscribers").select("status").eq("id",row.id).maybeSingle(),
      db.from("platform_settings").select("maintenance_enabled").eq("id",1).maybeSingle(),
    ]);
    if (fresh?.status !== "active" || !state || state.maintenance_enabled) {
      await db.from("prelaunch_subscribers").update({launch_state:"waiting",launch_attempted_at:null}).eq("id",row.id).eq("launch_state","sending");
      return "skipped";
    }
    try {
      await deliverWaitlist(db,row,settings,"prelaunch_opened");
      await db.from("prelaunch_subscribers").update({launch_state:"sent",launch_sent_at:new Date().toISOString()}).eq("id",row.id).eq("launch_state","sending");
      return "sent";
    } catch {
      await db.from("prelaunch_subscribers").update({launch_state:"failed"}).eq("id",row.id).eq("launch_state","sending");
      return "failed";
    }
  }));
  return json({processed:results.filter(x=>x==="sent").length,failed:results.filter(x=>x==="failed").length});
}

async function subscribe(db: Db, req: Request, data: z.infer<typeof subscribeSchema>) {
  if (data.source === "prelaunch") return subscribePrelaunch(db,req,data);
  if (data.website || data.elapsedMs < 1500) throw new Error("Zapis odrzucony przez filtr antyspamowy.");
  const ip = req.headers.get("cf-connecting-ip") ?? req.headers.get("x-forwarded-for")?.split(",")[0]?.trim();
  const ipHash = await hashIp(ip);
  const ua = (req.headers.get("user-agent") ?? "").slice(0, 300);
  if (ipHash) {
    const since = new Date(Date.now() - 3600000).toISOString();
    const { count } = await db.from("newsletter_subscribers").select("id", { count: "exact", head: true }).eq("ip_hash", ipHash).gte("updated_at", since);
    if ((count ?? 0) >= 5) throw new Error("Zbyt wiele prób. Spróbuj ponownie później.");
  }
  const { data: settings } = await db.from("email_settings").select("delivery_mode,sender_name,reply_to,newsletter_double_opt_in").eq("id", 1).maybeSingle();
  const double = !!settings?.newsletter_double_opt_in;
  const now = new Date().toISOString();
  const consent = {
    consent_text: CONSENT_TEXT, consent_version: CONSENT_VERSION, consent_given_at: now,
    opt_in_method: double ? "double" : "single", ip_hash: ipHash, user_agent: ua, updated_at: now,
  };
  const find = async () => {
    const { data: rows, error } = await db.from("newsletter_subscribers")
      .select("id,status,subscribe_count,confirm_token").ilike("email", exactPattern(data.email)).limit(1);
    if (error) { console.error("newsletter lookup", error.message); throw new Error(SAVE_FAILED); }
    return rows?.[0] ?? null;
  };
  let existing = await find();
  if (existing?.status === "active") return { status: "already" as const };
  if (double) {
    await loadSmtpFromVault(() => db.rpc("tnb_smtp_get_config"));
    if (settings?.delivery_mode !== "live" || !smtpConfig().configured) throw new Error("Potwierdzanie zapisu wymaga aktywnej i skonfigurowanej wysyłki SMTP.");
  }
  const status = double ? "pending" : "active";
  let id = "";
  const confirmToken = crypto.randomUUID();
  let effectiveToken = confirmToken;
  if (!existing) {
    const { data: row, error } = await db.from("newsletter_subscribers").insert({
      ...consent, first_name: data.first_name || null, email: data.email, status, source: data.source, confirmed_at: double ? null : now,
      confirm_token: double ? confirmToken : null,
    }).select("id").single();
    if (error?.code === "23505") {
      // The same address was stored by a parallel request: answer from the stored row.
      existing = await find();
      if (!existing) { console.error("newsletter insert", error.message); throw new Error(SAVE_FAILED); }
      if (existing.status === "active") return { status: "already" as const };
    } else if (error || !row?.id) { console.error("newsletter insert", error?.message); throw new Error(SAVE_FAILED); }
    else id = row.id;
  }
  if (existing) {
    if (existing.status === "pending" && existing.confirm_token) effectiveToken = existing.confirm_token;
    // Optymistyczna kontrola współbieżności: aktualizuj tylko gdy status i confirm_token
    // w bazie nadal są takie same jak odczytane — równoległe ponowienie nie nadpisze tokenu.
    let updateQuery = db.from("newsletter_subscribers").update({
      ...consent, first_name: data.first_name || null, status, unsubscribed_at: null, confirmed_at: double ? null : now,
      confirm_token: double ? effectiveToken : null, subscribe_count: existing.subscribe_count + 1,
    }).eq("id", existing.id).eq("status", existing.status);
    if (existing.confirm_token) updateQuery = updateQuery.eq("confirm_token", existing.confirm_token);
    else updateQuery = updateQuery.is("confirm_token", null);
    const { data: updated, error } = await updateQuery.select("id");
    if (error || !updated?.length) { console.error("newsletter update", error?.message ?? "no row changed"); throw new Error(SAVE_FAILED); }
    id = existing.id;
  }
  await notifyAdmin(db, id, now);
  if (!double) return { status: existing ? "resubscribed" as const : "subscribed" as const };
  const to = data.email;
  const from = `${settings?.sender_name ?? "Tata Na Baczności"} <${smtpSender()}>`;
  const link = (Deno.env.get("PUBLIC_SITE_URL") || "https://tatanabacznosci.pl").replace(/\/+$/, "") + "/newsletter/potwierdz?token=" + effectiveToken;
  const { data: log, error: logError } = await db.from("email_notification_log").insert({
    kind: "newsletter_confirmation", related_id: id, template_key: "newsletter_confirmation",
    idempotency_key: "newsletter-confirm-" + crypto.randomUUID(), mode: "live", recipient: to,
    payload: {}, retryable: false, status: "sending",
  }).select("id").single();
  if (logError || !log) throw new Error("Nie udało się przygotować wiadomości potwierdzającej.");
  const logId = log.id;
  try {
    const sent = await sendSmtpMail({
      to, from, replyTo: settings?.reply_to ?? null,
      subject: "Potwierdź zapis do newslettera Tata Na Baczności",
      html: layout(`<h1>Potwierdź zapis do newslettera</h1><p>Dzień dobry,</p><p>Otrzymaliśmy prośbę o zapis do newslettera Tata Na Baczności. Aby otrzymywać kolejne wiadomości, potwierdź swój adres e-mail.</p><p><a class="btn" href="${link}">Potwierdź zapis</a></p><p>Jeśli to nie Ty, zignoruj tę wiadomość.</p>`, "Tata Na Baczności", "Potwierdź zapis do newslettera"),
      text: emailTextFooter(`Dzień dobry,\n\nOtrzymaliśmy prośbę o zapis do newslettera Tata Na Baczności.\nPotwierdź zapis: ${link}\n\nJeśli to nie Ty, zignoruj tę wiadomość.`),
    });
    await db.from("email_notification_log").update({ status: "sent", provider_message_id: sent.messageId, attempts: 1, updated_at: new Date().toISOString() }).eq("id", logId);
  } catch (error) {
    const reason = error instanceof Error ? error.message.slice(0, 300) : "smtp_delivery_failed";
    await db.from("email_notification_log").update({ status: "failed", reason, attempts: 1, updated_at: new Date().toISOString() }).eq("id", logId);
    throw new Error("Nie udało się wysłać wiadomości potwierdzającej. Spróbuj ponownie później.");
  }
  return { status: "pending" as const };
}
async function confirm(db: Db, token: string) {
  const now = new Date().toISOString();
  const { data: row, error: lookupError } = await db.from("newsletter_subscribers").select("id,status").eq("confirm_token", token).maybeSingle();
  if (lookupError) throw new Error("Nie udało się potwierdzić zapisu. Spróbuj ponownie.");
  if (!row || row.status === "unsubscribed") throw new Error("Link jest nieprawidłowy lub wygasł.");
  if (row.status === "active") return { ok: true as const };
  if (row.status !== "pending") throw new Error("Link jest nieprawidłowy lub wygasł.");
  const { data: updated, error } = await db.from("newsletter_subscribers").update({ status: "active", confirmed_at: now, updated_at: now }).eq("id", row.id).eq("status", "pending").eq("confirm_token", token).select("id");
  if (error || !updated?.length) throw new Error("Nie udało się potwierdzić zapisu. Spróbuj ponownie.");
  return { ok: true as const };
}
async function unsubscribe(db: Db, data: z.infer<typeof unsubscribeSchema>) {
  if ("website" in data && data.website) throw new Error("Odrzucono.");
  const now = new Date().toISOString();
  const query = db.from("newsletter_subscribers").update({ status: "unsubscribed", unsubscribed_at: now, updated_at: now }).neq("status", "unsubscribed");
  const { error } = "token" in data ? await query.eq("unsubscribe_token", data.token) : await query.ilike("email", exactPattern(data.email));
  if (error) { console.error("unsubscribe", error.message); throw new Error("Nie udało się wypisać adresu."); }
  return { ok: true as const };
}
Deno.serve(async (req: Request) => {
  if (req.method === "OPTIONS") return new Response(null, { status: 204, headers: CORS });
  if (req.method !== "POST") return json({ message: "Niedozwolona metoda." }, 405);
  try {
    const oneClick = new URL(req.url).searchParams.get("one_click");
    if (oneClick !== null) {
      const token = z.string().uuid().safeParse(oneClick);
      const form = await req.formData().catch(() => null);
      if (!token.success || form?.get("List-Unsubscribe") !== "One-Click") return json({ message: "Nieprawidłowe żądanie." }, 400);
      return json(await unsubscribe(supabaseClient(), { token: token.data }));
    }
    const body = await req.json().catch(() => null);
    if (body?.action === "processPrelaunch") return await processPrelaunch(supabaseClient(),req);
    const parsed = actionSchema.safeParse(body);
    if (!parsed.success) return json({ message: "Nieprawidłowe żądanie." }, 400);
    const db = supabaseClient();
    if (parsed.data.action === "subscribe") return json(await subscribe(db, req, parsed.data.data));
    if (parsed.data.action === "confirm") return json(await (parsed.data.data.scope === "prelaunch" ? confirmPrelaunch(db, parsed.data.data.token) : confirm(db, parsed.data.data.token)));
    if ("token" in parsed.data.data && parsed.data.data.scope === "prelaunch") return json(await unsubscribePrelaunch(db,parsed.data.data.token));
    return json(await unsubscribe(db, parsed.data.data));
  } catch (error) {
    const status = error instanceof Error && error.message === "Zapis odrzucony przez filtr antyspamowy." ? 400 : 400;
    const message = error instanceof Error ? error.message : "Wystąpił błąd serwera.";
    return json({ message }, status);
  }
});
