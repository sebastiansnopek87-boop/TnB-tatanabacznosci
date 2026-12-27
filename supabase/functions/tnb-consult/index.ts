import { createClient } from "@supabase/supabase-js";
import { corsHeaders } from "npm:@supabase/supabase-js@2.117.2/cors";
import { z } from "zod";
import { EVENT_MAP, DEFAULT_TEMPLATES } from "./registry.ts";
import { render, maskSensitive, stripSensitive, type Vars } from "./render.ts";
import { sendSmtpMail, smtpConfig, smtpSender, loadSmtpFromVault } from "../_shared/smtp.ts";
import { roleCheck } from "../_shared/role-check.ts";

const CORS = new Headers({ ...corsHeaders, "Access-Control-Allow-Origin": "*", "Access-Control-Allow-Methods": "POST, OPTIONS", "Access-Control-Allow-Headers": "authorization, apikey, x-client-info, content-type, x-supabase-api-version", "Access-Control-Max-Age": "86400", "X-Content-Type-Options": "nosniff" });
const TZ = "Europe/Warsaw";
const SLOT_MINUTES = 30, MIN_NOTICE_HOURS = 2, HORIZON_DAYS = 60, CANCEL_LIMIT_HOURS = 2;
const CANCEL_REASONS = ["Nie mogę uczestniczyć w wybranym terminie.", "Zmieniły się moje plany.", "Problem techniczny lub organizacyjny.", "Potrzebuję innego terminu.", "Inny powód"] as const;
const CONSENT = "Zapoznałem(-am) się z informacją o przetwarzaniu danych. Moje dane i opis rozmowy służą wyłącznie organizacji i przygotowaniu rozmowy 1:1 i nie są publicznie widoczne.";
const EMAIL = /^[^\s@<>"]+@[^\s@<>]+\.[a-z]{2,}$/i;

class HttpError extends Error { constructor(public status: number, message: string) { super(message); } }
function json(body: unknown, status = 200) { return Response.json(body, { status, headers: CORS }); }
function envKey(...names: string[]): string | null {
  for (const name of names) {
    const raw = Deno.env.get(name);
    if (!raw) continue;
    try { const v = JSON.parse(raw); if (typeof v === "string") return v; if (v && typeof v.default === "string") return v.default; }
    catch { return raw; }
  }
  return null;
}
function db() {
  const url = Deno.env.get("SUPABASE_URL");
  const key = envKey("SUPABASE_SECRET_KEYS", "SUPABASE_SECRET_KEY", "SUPABASE_SERVICE_ROLE_KEY");
  if (!url || !key) throw new HttpError(503, "Usługa konsultacji nie jest skonfigurowana.");
  return createClient(url, key, { auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false }, global: { fetch: (input, init) => {
    const headers = new Headers(typeof Request !== "undefined" && input instanceof Request ? input.headers : undefined);
    if (init?.headers) new Headers(init.headers).forEach((v, k) => headers.set(k, v));
    if ((key.startsWith("sb_publishable_") || key.startsWith("sb_secret_")) && headers.get("Authorization") === "Bearer " + key) headers.delete("Authorization");
    headers.set("apikey", key); return fetch(input, { ...init, headers });
  } } });
}
type Db = ReturnType<typeof db>;
async function userFromRequest(s: Db, req: Request) {
  const token = (req.headers.get("authorization") ?? "").match(/^Bearer\s+(.+)$/i)?.[1];
  if (!token) return null;
  const { data, error } = await s.auth.getUser(token);
  return !error && data.user ? data.user : null;
}
async function requireUser(s: Db, req: Request) {
  const user = await userFromRequest(s, req);
  if (!user) throw new HttpError(401, "Sesja wygasła. Zaloguj się ponownie.");
  return user;
}
async function requireAdmin(s: Db, req: Request) {
  const user = await requireUser(s, req);
  const { data, error } = await roleCheck(s, user.id, "admin");
  if (error || !data) {
    await logAdminEvent(s, { type: "access_denied", actor: user.id, objectKind: "consultation", result: "denied" });
    throw new HttpError(403, "Brak uprawnień administratora.");
  }
  return user;
}
async function logAdminEvent(s: Db, e: { type: string; actor?: string | null; objectKind?: string | null; objectId?: string | null; result?: "ok" | "failed" | "denied"; detail?: string | null }) {
  try { await s.from("admin_events").insert({ type: e.type, actor: e.actor ?? null, object_kind: e.objectKind ?? null, object_id: e.objectId ?? null, result: e.result ?? "ok", detail: e.detail?.slice(0, 300) ?? null }); }
  catch (e) { console.error("consult admin event log failed", e); }
}
async function logEvent(s: Db, id: string, type: string, detail: string | null, actor: string | null = null) {
  await s.from("consult_booking_events").insert({ booking_id: id, type, detail, actor });
}

const parts = (d: Date) => {
  const f = new Intl.DateTimeFormat("en-GB", { timeZone: TZ, year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit", second: "2-digit", hour12: false });
  const o: Record<string, number> = {};
  for (const p of f.formatToParts(d)) if (p.type !== "literal") o[p.type] = Number(p.value);
  return { y: o.year!, m: o.month!, d: o.day!, h: (o.hour ?? 0) % 24, mi: o.minute!, s: o.second! };
};
const offsetMs = (d: Date) => { const p = parts(d); return Date.UTC(p.y, p.m - 1, p.d, p.h, p.mi, p.s) - Math.floor(d.getTime() / 1000) * 1000; };
function warsawToUtc(ymd: string, hm: string) {
  const [y, m, d] = ymd.split("-").map(Number), [h, mi] = hm.split(":").map(Number);
  const guess = Date.UTC(y!, m! - 1, d!, h!, mi!);
  let t = guess - offsetMs(new Date(guess));
  t = guess - offsetMs(new Date(t));
  return new Date(t);
}
const warsawYmd = (d: Date) => { const p = parts(d); return p.y + "-" + String(p.m).padStart(2, "0") + "-" + String(p.d).padStart(2, "0"); };
const isoWeekday = (ymd: string) => { const [y, m, d] = ymd.split("-").map(Number); const w = new Date(Date.UTC(y!, m! - 1, d!)).getUTCDay(); return w === 0 ? 7 : w; };
const addDays = (ymd: string, n: number) => { const [y, m, d] = ymd.split("-").map(Number); return new Date(Date.UTC(y!, m! - 1, d! + n)).toISOString().slice(0, 10); };
const cap = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);
const fmtDate = (iso: string) => cap(new Date(iso).toLocaleDateString("pl-PL", { weekday: "long", day: "numeric", month: "long", year: "numeric", timeZone: TZ }));
const fmtHm = (iso: string) => new Date(iso).toLocaleTimeString("pl-PL", { hour: "2-digit", minute: "2-digit", timeZone: TZ });
const canUserCancel = (startsAt: string, now = Date.now()) => new Date(startsAt).getTime() - now >= CANCEL_LIMIT_HOURS * 3600_000;

async function computeSlots(s: Db, now = new Date()) {
  const today = warsawYmd(now), last = addDays(today, HORIZON_DAYS);
  const [{ data: av }, { data: blocked }, { data: booked },events,policy] = await Promise.all([
    s.from("consult_availability").select("weekday, start_time, end_time").eq("active", true),
    s.from("consult_blocked_dates").select("day").gte("day", today).lte("day", last),
    s.from("consult_bookings").select("starts_at, ends_at").eq("status", "booked").gte("ends_at", new Date(+now-7200000).toISOString()),
    s.from("meetings").select("starts_at,ends_at").eq("kind","online").eq("status","published").is("cancelled_at",null).or("ends_at.gt."+new Date(+now-7200000).toISOString()+",ends_at.is.null"),
    s.from("consult_settings").select("buffer_minutes").eq("id",1).single()
  ]);
  const blockedSet = new Set((blocked ?? []).map((b: { day: string }) => b.day));
  const taken = (booked ?? []).map((b: { starts_at: string; ends_at: string }) => [new Date(b.starts_at).getTime(), new Date(b.ends_at).getTime()] as const);
  if(events.error||policy.error)throw new HttpError(503,"Nie można sprawdzić kalendarza Zoom.");
  const gap=policy.data.buffer_minutes*60000;
  for(const m of events.data??[])taken.push([Date.parse(m.starts_at),m.ends_at?Date.parse(m.ends_at):Date.parse(m.starts_at)+3600000]);
  const minStart = now.getTime() + MIN_NOTICE_HOURS * 3600_000;
  const out: { date: string; slots: string[] }[] = [];
  for (let i = 0; i <= HORIZON_DAYS; i++) {
    const day = addDays(today, i);
    if (blockedSet.has(day)) continue;
    const wd = isoWeekday(day), set = new Set<string>();
    for (const a of (av ?? []).filter((x: { weekday: number; start_time: string; end_time: string }) => x.weekday === wd)) {
      const [sh, sm] = a.start_time.split(":").map(Number), [eh, em] = a.end_time.split(":").map(Number);
      for (let m = sh! * 60 + sm!; m + SLOT_MINUTES <= eh! * 60 + em!; m += SLOT_MINUTES) {
        const start = warsawToUtc(day, String(Math.floor(m / 60)) + ":" + String(m % 60));
        const t = start.getTime(), e = t + SLOT_MINUTES * 60_000;
        if (t < minStart || warsawYmd(start) !== day || taken.some(([bs, be]) => t < be+gap && e+gap > bs)) continue;
        set.add(start.toISOString());
      }
    }
    if (set.size) out.push({ date: day, slots: [...set].sort() });
  }
  return out;
}

async function notificationContext(s: Db) {
  const [{ data: settings }, { data: platform }] = await Promise.all([
    s.from("email_settings").select("*").eq("id", 1).maybeSingle(),
    s.from("platform_settings").select("platform_name").eq("id", 1).maybeSingle()
  ]);
  return { settings, platform: platform?.platform_name || "Tata Na Baczności" };
}
async function dispatch(s: Db, input: { event: string; to?: string | null; vars: Vars; idempotencyKey: string; relatedId?: string | null }) {
  try {
    const event = EVENT_MAP[input.event];
    if (!event) return { status: "failed" as const, reason: "unknown_event" };
    const { settings, platform } = await notificationContext(s);
    await loadSmtpFromVault(() => s.rpc("tnb_smtp_get_config"));
    const smtp = smtpConfig();
    const mode = settings?.delivery_mode === "live" && smtp.configured ? "live" : "test";
    const base = { kind: input.event, related_id: input.relatedId ?? null, template_key: input.event, idempotency_key: input.idempotencyKey };
    const put = async (row: Record<string, unknown>) => {
      const { data, error } = await s.from("email_notification_log").insert({ ...base, mode, ...row }).select("id").single();
      if (error) { if (error.code === "23505") return null; throw error; }
      return data.id as string;
    };
    const enabled = event.integration === "integrated" && (await s.from("notification_rules").select("enabled").eq("event_key", input.event).maybeSingle()).data?.enabled !== false;
    if (!enabled) {
      const id = await put({ status: "skipped", reason: "notification_disabled", recipient: null });
      return id ? { status: "skipped" as const, id, reason: "notification_disabled" } : { status: "duplicate" as const };
    }
    const recipient = (event.recipient === "admin" ? settings?.notification_recipient : input.to)?.trim() ?? "";
    if (!EMAIL.test(recipient)) {
      const id = await put({ status: "skipped", reason: "recipient_not_configured", recipient: recipient || null });
      return id ? { status: "skipped" as const, id, reason: "recipient_not_configured" } : { status: "duplicate" as const };
    }
    const def = DEFAULT_TEMPLATES[input.event];
    if (!def) return { status: "failed" as const, reason: "template_not_found" };
    const { data: custom } = await s.from("email_templates").select("subject, html, text_body").eq("key", input.event).maybeSingle();
    const tpl = { key: input.event, required: def.required, subject: custom?.subject ?? def.subject, html: custom?.html ?? def.html, text: custom?.text_body ?? def.text };
    const vars: Vars = { ...input.vars, nazwa_platformy: platform };
    const r = render(tpl, vars, tpl.required);
    if (!r.ok) {
      const id = await put({ status: "failed", reason: "missing_variables:" + r.missing.join(","), recipient, payload: stripSensitive(input.vars), retryable: true });
      return id ? { status: "failed" as const, id, reason: "missing_variables" } : { status: "duplicate" as const };
    }
    const id = await put({ status: "sending", recipient, payload: stripSensitive(input.vars), retryable: !r.usesSensitive });
    if (!id) return { status: "duplicate" as const };
    if (mode === "test") {
      const safe = render(tpl, maskSensitive(vars), tpl.required);
      await s.from("email_notification_log").update({ status: "simulated", reason: null, attempts: 1, mode: "test", updated_at: new Date().toISOString(), rendered_subject: safe.ok ? safe.subject : null, rendered_html: safe.ok ? safe.html : null, rendered_text: safe.ok ? safe.text : null }).eq("id", id);
      return { status: "simulated" as const, id };
    }
    try {
      const from = `${settings?.sender_name ?? "Tata Na Baczności"} <${smtpSender()}>`;
      const sent = await sendSmtpMail({ to: recipient, from, replyTo: settings?.reply_to ?? null, subject: r.subject, html: r.html, text: r.text });
      await s.from("email_notification_log").update({ status: "sent", reason: null, attempts: 1, mode: "live", provider_message_id: sent.messageId, updated_at: new Date().toISOString() }).eq("id", id);
      return { status: "sent" as const, id };
    } catch (error) {
      const reason = error instanceof Error ? error.message.slice(0, 300) : "smtp_delivery_failed";
      await s.from("email_notification_log").update({ status: "failed", reason, attempts: 1, mode: "live", updated_at: new Date().toISOString() }).eq("id", id);
      return { status: "failed" as const, id, reason: "smtp_delivery_failed" };
    }
  } catch (e) { console.error("consult notification failed", e instanceof Error ? e.message : e); return { status: "failed" as const, reason: "internal_error" }; }
}
type BookingMail = "admin_move" | "move" | "changed" | "waiting" | "confirmation" | "reminder" | "cancelled_user" | "cancelled_admin" | "admin_new" | "admin_cancelled";
type BookingMailRow = { id: string; booking_number: string; first_name: string; email: string; starts_at: string; meeting_link: string | null; access_token: string; user_id: string | null };
async function sendBookingMail(s: Db, kind: BookingMail, b: BookingMailRow, key?: string) {
  if (!b.email && !kind.startsWith("admin_")) return {ok:false,reason:"no_email"};
  const event = ({ changed:"booking_link_changed", waiting:"booking_link_pending", confirmation: "booking_created", reminder: "booking_reminder", cancelled_user: "booking_cancelled", cancelled_admin: "booking_cancelled", admin_new: "consult_request_admin", admin_cancelled:"booking_cancel_admin", admin_move:"booking_move_admin",move:"booking_rescheduled" } as Record<string, string | null>)[kind];
  if (!event) return { ok: false, reason: "event_not_integrated" };
  const origin = (Deno.env.get("PUBLIC_SITE_URL") || "https://tatanabacznosci.pl").replace(/\/+$/, "");
  const base = { imie: b.first_name || "Nie podano", data_spotkania: fmtDate(b.starts_at), godzina_spotkania: fmtHm(b.starts_at) };
  const vars = kind.startsWith("admin_") ? { ...base, email: b.email || "Nie podano", link_do_panelu: origin + "/admin/rozmowy" }
    : kind === "reminder" || kind === "changed" ? { ...base, link_do_spotkania: b.meeting_link || "" }
    : base;
  const r = await dispatch(s, { event, to: b.email, vars, idempotencyKey: key ?? (kind + "-" + b.id), relatedId: b.id });
  return r.status === "sent" ? { ok: true } : { ok: false, reason: r.status === "simulated" ? "simulated" : r.reason ?? r.status };
}
const optionalText = (limit:number) => z.string().trim().max(limit).default("");
const dateYmd = z.string().regex(/^\d{4}-\d{2}-\d{2}$/);
const timeHm = z.string().regex(/^([01]\d|2[0-3]):[0-5]\d(:00)?$/, "Godzina w formacie GG:MM.");
const RequestSchema = z.discriminatedUnion("action", [
  z.object({action:z.literal("moveCall"),data:z.object({id:z.string().uuid(),previous:z.string().datetime({offset:true}),startsAt:z.string().datetime()})}),
  z.object({action:z.literal("adminSaveZoom"),data:z.object({previous:z.string().max(500),link:z.string().trim().max(500).regex(/^https:\/\/(?:[a-z0-9-]+\.)*zoom\.us\/j\/\d{9,11}\/?(?:\?pwd=[A-Za-z0-9_.~%+-]+)?$/i,"Wklej link uczestnika Zoom z numerem spotkania i opcjonalnym hasłem.")})}),
  z.object({ action: z.literal("processReminders") }),
  z.object({ action: z.literal("getConsultSlots") }),
  z.object({ action: z.literal("createConsultBooking"), data: z.object({
    startsAt: z.string().datetime(), first_name: optionalText(60), last_name: optionalText(80),
    email: z.string().trim().toLowerCase().max(254).refine(v=>!v || EMAIL.test(v),"Podaj poprawny adres e-mail.").default(""),
    phone: z.string().trim().max(20).regex(/^$|^\+?[0-9 ()-]{7,20}$/,"Podaj poprawny numer telefonu.").default(""),
    topic: optionalText(150), reason: optionalText(2000), question: optionalText(2000),
    consent: z.literal(true, { errorMap: () => ({ message: "Potwierdź zapoznanie się z informacją o przetwarzaniu danych." }) }),
    website: z.string().max(200).default(""), elapsedMs: z.number().int().min(0).default(0)
  }) }),
  z.object({ action: z.literal("getBookingByToken"), data: z.object({ token: z.string().uuid() }) }),
  z.object({ action: z.literal("listMyBookings") }),
  z.object({ action: z.literal("cancelMyBooking"), data: z.object({ id: z.string().uuid(), reason: z.enum(CANCEL_REASONS), other: z.string().trim().max(400).default("") }).refine(v => v.reason !== "Inny powód" || v.other.length >= 3, { message: "Wpisz krótkie wyjaśnienie.", path: ["other"] }) }),
  z.object({ action: z.literal("adminListBookings"), data: z.object({ from: dateYmd.nullable(), to: dateYmd.nullable(), status: z.string().max(30).nullable() }) }),
  z.object({ action: z.literal("adminGetBooking"), data: z.object({ id: z.string().uuid() }) }),
  z.object({ action: z.literal("adminUpdateBooking"), data: z.object({ id: z.string().uuid(), action: z.enum(["cancel","completed","no_show","set_link"]), link: z.string().trim().max(500).refine(v => v === "" || /^https:\/\/\S+$/.test(v), "Link musi zaczynać się od https://").default(""), reason: z.string().trim().max(400).default("") }) }),
  z.object({ action: z.literal("adminGetAvailability") }),
  z.object({ action: z.literal("adminSaveAvailability"), data: z.object({ intervals: z.array(z.object({ weekday:z.number().int().min(1).max(7), start_time:timeHm, end_time:timeHm, active:z.boolean() })).max(70), defaultLink:z.string().trim().max(500).refine(v=>v==="" || /^https:\/\/\S+$/.test(v),"Link musi zaczynać się od https://") }) }),
  z.object({ action: z.literal("adminBlockDate"), data: z.object({ day: dateYmd, reason:z.string().trim().max(200).default(""), remove:z.boolean().default(false) }) })
]);
const ADMIN_ACTIONS = new Set(["adminSaveZoom","adminListBookings","adminGetBooking","adminUpdateBooking","adminGetAvailability","adminSaveAvailability","adminBlockDate"]);
const AUTH_ACTIONS = new Set(["moveCall","listMyBookings","cancelMyBooking"]);

async function requireCron(s: Db, req: Request) {
  const token = (req.headers.get("authorization") ?? "").match(/^Bearer ([^\s,]+)$/)?.[1] ?? "";
  if (!token) throw new HttpError(401, "Unauthorized");
  // Primary secret is stored in Supabase Vault; environment secrets remain valid during rotation.
// eslint-disable-next-line @typescript-eslint/no-explicit-any -- legacy Supabase result typing; replace with generated database types.
  const { data: vaultSecret, error: vaultError } = await (s as any).rpc("get_tnb_cron_secret");
  const secrets = [
    ...(typeof vaultSecret === "string" && vaultSecret ? [vaultSecret] : []),
    ...["LOVABLE_CRON_SECRET", "TNB_CRON_SECRET", "LOVABLE_CRON_SECRET_PREVIOUS", "TNB_CRON_SECRET_PREVIOUS"]
      .map((name) => envKey(name)).filter((value): value is string => !!value),
  ];
  if (!secrets.length) {
    if (vaultError) console.error("Cron secret lookup failed:", vaultError.code ?? "unknown");
    throw new HttpError(503, "Zadanie cykliczne nie jest skonfigurowane.");
  }
  const digest = async (value: string) => new Uint8Array(await crypto.subtle.digest("SHA-256", new TextEncoder().encode(value)));
  const provided = await digest(token);
  let matched = false;
  for (const secret of secrets) {
    const expected = await digest(secret);
    let diff = token.length ^ secret.length;
    for (let i = 0; i < expected.length; i++) diff |= provided[i]! ^ expected[i]!;
    matched = matched || diff === 0;
  }
  if (!matched) throw new HttpError(401, "Unauthorized");
}
// A notice UUID belongs to a single edit. A subsequent edit invalidates older work.
// Only a logged failure gets a new attempt key. Concurrent runs share the same key.
async function processReminders(s: Db, now = new Date()) {
  const cutoff = new Date(now.getTime()+3600000).toISOString();
  const {data,error}=await s.from("consult_bookings")
    .select("id, booking_number, first_name, email, starts_at, meeting_link, access_token, user_id, link_notice, link_attempts, reminder_status, reminder_attempts")
    .eq("status","booked").neq("email","").gt("ends_at",now.toISOString())
    .or("link_notice.not.is.null,and(reminder_status.eq.pending,starts_at.gt."+now.toISOString()+",starts_at.lte."+cutoff+")")
    .order("starts_at").limit(30);
  if(error) throw new HttpError(500,"Nie udało się sprawdzić przypomnień.");
  let sent=0,skipped=0;
  for(const row of data ?? []) {
    const changed=!!row.link_notice;
    const due=row.reminder_status==="pending" && Date.parse(row.starts_at)<=now.getTime()+3600000;
    const attempt=changed ? row.link_attempts : row.reminder_attempts;
    const key=(changed ? "zoom-change-"+row.link_notice : "zoom-hour-"+row.id)+"-"+attempt;
    const match=()=> {
      const current=s.from("consult_bookings").select("id").eq("id",row.id).eq("status","booked");
      return changed ? current.eq("link_notice",row.link_notice).eq("link_attempts",attempt)
        : current.is("link_notice",null).eq("reminder_status","pending").eq("reminder_attempts",attempt);
    };
    if(!(await match().maybeSingle()).data) continue;
    const result=await sendBookingMail(s,!row.meeting_link?"waiting":changed?"changed":"reminder",row,key);
    let ok=result.ok, reason=result.reason;
    if(reason==="duplicate"){
      const {data:prior}=await s.from("email_notification_log").select("status").eq("idempotency_key",key).maybeSingle();
      if(!prior || prior.status==="sending" || prior.status==="pending") continue;
      ok=["sent","delivered"].includes(prior.status);
      reason=prior.status==="failed"?"smtp_delivery_failed":prior.status;
    }
    const retry=!ok && attempt<2 && (reason==="smtp_delivery_failed" || reason==="internal_error");
    const patch:Record<string,unknown>={};
    if(changed){
      patch["link_attempts"]=attempt+1;
      if(!retry) patch["link_notice"]=null;
    } else patch["reminder_attempts"]=attempt+1;
    if(due && !retry){
      patch["reminder_status"]=ok?"sent":"failed";
      patch["reminder_error"]=ok?null:reason;
      patch["reminder_at"]=now.toISOString();
    }
    let update=s.from("consult_bookings").update(patch).eq("id",row.id).eq("status","booked");
    update=changed?update.eq("link_notice",row.link_notice).eq("link_attempts",attempt)
      :update.is("link_notice",null).eq("reminder_status","pending").eq("reminder_attempts",attempt);
    const saved=await update.select("id").maybeSingle();
    if(!saved.data) continue;
    await logEvent(s,row.id,ok?"reminder_sent":"reminder_skipped", (changed?"Aktualizacja linku":"Przypomnienie")+(ok?"":": "+reason));
    if(ok) sent++; else skipped++;
  }
  return {checked:data?.length??0,sent,skipped};
}

type DueRoom = { id:string; email:string; access_token:string; starts_at:string; room_notice:string|null; room_attempts:number; due:boolean; direct_link:string|null };
async function processRooms(s:Db) {
  const {data,error}=await s.rpc("tnb_due_rooms");
  if(error) throw new HttpError(500,"Nie udało się sprawdzić wydarzeń.");
  const origin=(Deno.env.get("PUBLIC_SITE_URL") || "https://tatanabacznosci.pl").replace(/\/+$/, "");
  let sent=0;
  const pending=(data??[]) as DueRoom[];
  async function deliver(row:DueRoom){
    const {data:reg}=await s.from("meeting_registrations").select("room_notice,status,meetings(starts_at,cancelled_at,status,online_link)").eq("id",row.id).maybeSingle();
    const m=(Array.isArray(reg?.meetings)?reg?.meetings[0]:reg?.meetings);
    if(!m||m.cancelled_at||m.status!=="published"||reg?.status!=="approved"||reg.room_notice!==row.room_notice||Date.parse(m.starts_at)!==Date.parse(row.starts_at)||row.direct_link&&m.online_link!==row.direct_link)return;
    const event=row.room_notice?"meeting_room_changed":"meeting_reminder";
    const key=[event,row.id,row.room_notice || Date.parse(row.starts_at),row.room_attempts].join("-");
    const result=await dispatch(s,{event,to:row.email,relatedId:row.id,idempotencyKey:key,
      vars:{data_spotkania:fmtDate(row.starts_at),godzina_spotkania:fmtHm(row.starts_at),
        link_do_spotkania:row.direct_link || origin+"/spotkania/zgloszenie/"+row.access_token}});
    let status:string=result.status;
    if(status==="duplicate"){
      const {data:prior}=await s.from("email_notification_log").select("status").eq("idempotency_key",key).maybeSingle();
      if(!prior || prior.status==="sending" || prior.status==="pending") return;
      status=prior.status;
    }
    const retry=status==="failed" && row.room_attempts<2;
    const patch=retry ? {room_attempts:row.room_attempts+1} :
      {room_attempts:0,room_notice:null,...(row.due?{reminded_start:row.starts_at}:{})};
    const q=s.from("meeting_registrations").update(patch).eq("id",row.id).eq("status","approved").eq("room_attempts",row.room_attempts);
    const saved=await (row.room_notice?q.eq("room_notice",row.room_notice):q.is("room_notice",null));
    if(saved.error) throw new HttpError(500,"Błąd zapisu powiadomienia.");
    if(status==="sent") sent++;
  }
  while(pending.length)await Promise.all(pending.splice(0,5).map(deliver));
  return {checked:data?.length??0,sent};
}

type Task={id:string;event:string;ref:string;slot:string;attempts:number};
async function runTasks(s:Db){
 const {data,error}=await s.rpc("tnb_claim_mail");
 if(error)throw new HttpError(500,"Błąd kolejki.");
 const queue=(data??[]) as Task[], count=queue.length;
 async function deliver(t:Task){
   const report=t.event==="meeting_report", call=t.event==="call_day";
   const read=async()=>{
     if(report)return {meeting_id:t.ref,email:"",status:"approved",starts_at:t.slot};
     const q=call?await s.from("consult_bookings").select("email,status,starts_at").eq("id",t.ref).maybeSingle():
       await s.from("meeting_registrations").select("email,status,meeting_id").eq("id",t.ref).maybeSingle();
     if(q.error)throw q.error;
     return q.data as {email:string;status:string;meeting_id?:string;starts_at?:string}|null;
   };
   const r=await read();
   const event=call?"booking_day":t.event==="event_day"?"meeting_day":t.event;
   const cancelled=event==="meeting_cancelled";
   const m=call?null:await s.from("meetings").select("title,starts_at,status,cancelled_at,remind_day").eq("id",r?.meeting_id??t.ref).maybeSingle();
   if(m?.error)throw m.error;
   const active=r && (report||r.email) && (call?r.status==="booked":cancelled?!!m?.data?.cancelled_at:
     !m?.data?.cancelled_at&&m?.data?.status==="published"&&["approved","pending"].includes(r.status)&&(event!=="meeting_day"||m.data.remind_day));
   let state="obsolete";
   if(active && Date.parse(m?.data?.starts_at??r?.starts_at??"")===Date.parse(t.slot)&&(cancelled||Date.parse(t.slot)>Date.now())){
     let total=0;
     if(report){
       const result=await s.from("meeting_registrations").select("id",{count:"exact",head:true}).eq("meeting_id",t.ref).eq("status","approved");
       if(result.error)throw result.error;
       total=result.count??0;
     }
     const key="task-"+t.id+"-"+t.attempts;
     const res=await dispatch(s,{event,to:r?.email,relatedId:t.ref,idempotencyKey:key,vars:{
       imie:"Uczestniku",tytul_materialu:m?.data?.title||"Rozmowa 1:1",opis_materialu:String(total),data_spotkania:fmtDate(t.slot),godzina_spotkania:fmtHm(t.slot),
       link_do_panelu:"https://tatanabacznosci.pl/admin/spotkania"}});
     state=res.status;
     if(state==="duplicate"){
       const prior=await s.from("email_notification_log").select("status").eq("idempotency_key",key).maybeSingle();
       if(!prior.data||["pending","sending"].includes(prior.data.status))return;
       state=prior.data.status;
     }
     if(state==="failed"&&t.attempts<2)state="waiting";
   }
   await s.from("tnb_mail_tasks").update({state,attempts:t.attempts+1,available:new Date(Date.now()+60000).toISOString()}).eq("id",t.id).eq("attempts",t.attempts);
 }
 while(queue.length)await Promise.all(queue.splice(0,5).map(deliver));
 return count;
}
async function handle(s: Db, req: Request, raw: unknown) {
  const input = RequestSchema.parse(raw);
  if (input.action === "processReminders") {
    await requireCron(s, req);
    await s.from("consult_guest_limits").delete().lte("expires_at",new Date().toISOString());
    const calls=await processReminders(s);
    const events=await processRooms(s);
    return {...calls,events,tasks:await runTasks(s)};
  }
  const actor = ADMIN_ACTIONS.has(input.action) ? await requireAdmin(s, req) : AUTH_ACTIONS.has(input.action) ? await requireUser(s, req) : null;
  switch (input.action) {
    case "adminSaveZoom": {
      const {link,previous}=input.data;
      const change=s.from("consult_settings").update({default_meeting_link:link,updated_at:new Date().toISOString()}).eq("id",1);
      const {data,error}=await (previous?change.eq("default_meeting_link",previous):change.is("default_meeting_link",null)).select("id").maybeSingle();
      if(error||!data)throw new HttpError(409,"Odśwież ustawienia i sprawdź obecny link.");
      await logAdminEvent(s,{type:"availability_saved",actor:actor!.id,objectKind:"availability",detail:"Wspólny pokój Zoom"});
      return {ok:true};
    }
    case "moveCall": {
      const {id,previous,startsAt}=input.data;
      const start=new Date(startsAt);
      if(!canUserCancel(previous)||!(await computeSlots(s)).some(d=>d.slots.includes(start.toISOString())))
        throw new HttpError(409,"Zmiana jest możliwa do dwóch godzin przed rozmową na dostępny termin.");
      const {data:b,error}=await s.from("consult_bookings").update({starts_at:start.toISOString(),ends_at:new Date(+start+SLOT_MINUTES*60000).toISOString(),
        reminder_status:"pending",reminder_attempts:0,reminder_at:null,reminder_error:null})
        .eq("user_id",actor!.id).eq("id",id).eq("status","booked").eq("starts_at",previous)
        .select("id, booking_number, first_name, email, starts_at, meeting_link, access_token, user_id").maybeSingle();
      if(error||!b)throw new HttpError(409,"Nie udało się zmienić terminu. Odśwież kalendarz.");
      await logEvent(s,id,"rescheduled","Zmiana terminu z "+fmtDate(previous)+" "+fmtHm(previous),actor!.id);
      const revision=crypto.randomUUID();
      const confirmation=await sendBookingMail(s,"move",b,"move-"+revision);
      await sendBookingMail(s,"admin_move",b,"move-admin-"+revision);
      return {ok:true,mail:confirmation.ok};
    }
    case "getConsultSlots": return await computeSlots(s);
    case "createConsultBooking": {
      const d = input.data;
      if (d.website || d.elapsedMs < 3000) throw new HttpError(400, "Nie udało się wysłać formularza. Spróbuj ponownie.");
      const user = await userFromRequest(s,req);
      const identities: [string,string][] = [];
      if (user) identities.push(["user_id",user.id]);
      if (d.email) identities.push(["email",d.email]);
      for (const [field,value] of identities) {
        const hourAgo = new Date(Date.now()-3600000).toISOString();
        const { count } = await s.from("consult_bookings").select("id",{count:"exact",head:true}).eq(field,value).gte("created_at",hourAgo);
        if ((count ?? 0) >= 3) throw new HttpError(429,"Zbyt wiele rezerwacji. Spróbuj ponownie później.");
        const { count: active } = await s.from("consult_bookings").select("id",{count:"exact",head:true}).eq(field,value).eq("status","booked").gt("starts_at",new Date().toISOString());
        if ((active ?? 0) >= 2) throw new HttpError(409,"Masz już zaplanowane rozmowy. Kolejną możesz zarezerwować po ich odbyciu lub anulowaniu.");
      }
      const start = new Date(d.startsAt);
      const valid = (await computeSlots(s)).some(day => day.slots.includes(start.toISOString()));
      if (!valid) throw new HttpError(409,"Ten termin jest już niedostępny. Wybierz inny.");
      if (!d.email && !user) {
        const address = req.headers.get("x-forwarded-for")?.split(",")[0]?.trim() || req.headers.get("x-real-ip") || "unknown";
        const encode = (v:string)=>new TextEncoder().encode(v);
        const secret = envKey("SUPABASE_SECRET_KEYS","SUPABASE_SECRET_KEY","SUPABASE_SERVICE_ROLE_KEY");
        if (!secret) throw new HttpError(503,"Spróbuj ponownie później.");
        const key = await crypto.subtle.importKey("raw",encode(secret),{name:"HMAC",hash:"SHA-256"},false,["sign"]);
        const digest = await crypto.subtle.sign("HMAC",key,encode("consult-guest:"+address));
        const bucket = Array.from(new Uint8Array(digest),byte=>byte.toString(16).padStart(2,"0")).join("");
        const limit = await s.rpc("consume_consult_guest_limit",{p_bucket:bucket});
        if (limit.error) throw new HttpError(503,"Nie udało się sprawdzić limitu. Spróbuj ponownie.");
        if (!limit.data) throw new HttpError(429,"Zbyt wiele prób rezerwacji. Spróbuj za godzinę.");
      }
      const { data: settings } = await s.from("consult_settings").select("default_meeting_link").eq("id",1).maybeSingle();
      const { data: b, error } = await s.from("consult_bookings").insert({
        starts_at:start.toISOString(), ends_at:new Date(start.getTime()+SLOT_MINUTES*60000).toISOString(), user_id:user?.id ?? null,
        first_name:d.first_name,last_name:d.last_name,email:d.email,phone:d.phone || null,topic:d.topic,reason:d.reason,question:d.question,
        ...(!d.email ? {reminder_status:"not_needed"} : {}),consent_text:CONSENT,meeting_link:settings?.default_meeting_link ?? null
      }).select("id, booking_number, first_name, email, starts_at, meeting_link, access_token, user_id").single();
      if (error) throw new HttpError(error.code==="23P01"?409:500,error.code==="23P01"?"Ten termin został przed chwilą zarezerwowany przez kogoś innego. Wybierz inny.":"Nie udało się zapisać rezerwacji.");
      await logEvent(s,b.id,"created",user?"Rezerwacja z konta użytkownika.":"Rezerwacja bez konta.",user?.id ?? null);
      const mail = await sendBookingMail(s,"confirmation",b);
      await s.from("consult_bookings").update({confirmation_status:mail.ok?"sent":"skipped",confirmation_error:mail.ok?null:mail.reason}).eq("id",b.id);
      await logEvent(s,b.id,mail.ok?"confirmation_sent":"confirmation_skipped",mail.ok?null:mail.reason ?? null);
      await sendBookingMail(s,"admin_new",b);
      return { token:b.access_token };
    }
    case "getBookingByToken": {
      const { data: b } = await s.from("consult_bookings").select("booking_number, starts_at, ends_at, status, confirmation_status, email, meeting_link, first_name, user_id").eq("access_token",input.data.token).maybeSingle();
      if (!b) return null;
      return { number:b.booking_number,starts_at:b.starts_at,ends_at:b.ends_at,status:b.status,confirmation:b.email ? b.confirmation_status : "no_email",link:b.status==="booked"?b.meeting_link:null,first_name:b.first_name,account:!!b.user_id };
    }
    case "listMyBookings": {
      const { data,error } = await s.from("consult_bookings").select("id, booking_number, starts_at, ends_at, topic, status, meeting_link, cancelled_at, cancel_reason").eq("user_id",actor!.id).order("starts_at",{ascending:false}).limit(50);
      if (error) throw new HttpError(500,"Nie udało się pobrać spotkań.");
      return (data ?? []).map((b: { id: string; booking_number: string; starts_at: string; ends_at: string; topic: string; status: string; meeting_link: string | null; cancelled_at: string | null; cancel_reason: string | null })=>({...b,meeting_link:b.status==="booked"?b.meeting_link:null}));
    }
    case "cancelMyBooking": {
      const d=input.data;
      const { data: own } = await s.from("consult_bookings").select("id,status,starts_at").eq("id",d.id).eq("user_id",actor!.id).maybeSingle();
      if (!own) throw new HttpError(404,"Nie znaleziono rezerwacji.");
      if (own.status!=="booked") throw new HttpError(409,"Tej rezerwacji nie można już anulować.");
      if (!canUserCancel(own.starts_at)) throw new HttpError(409,"Do rozmowy zostało mniej niż 2 godziny. Termin możesz odwołać wyłącznie przez kontakt z organizatorem.");
      const reason=d.reason==="Inny powód"?"Inny powód: "+d.other:d.reason, now=new Date().toISOString();
      const { data:b,error } = await s.from("consult_bookings").update({status:"cancelled_user",cancelled_at:now,cancel_reason:reason,cancelled_by:actor!.id,status_changed_by:actor!.id,status_changed_at:now,reminder_status:"not_needed"})
        .eq("id",d.id).eq("status","booked").select("id,booking_number,first_name,email,starts_at,meeting_link,access_token,user_id").maybeSingle();
      if (error || !b) throw new HttpError(409,"Nie udało się anulować rezerwacji.");
      await logEvent(s,b.id,"cancelled_user",reason,actor!.id);
      await sendBookingMail(s,"cancelled_user",b); await sendBookingMail(s,"admin_cancelled",b);
      return {ok:true};
    }
    case "adminListBookings": {
      const d=input.data; let q=s.from("consult_bookings").select("id, booking_number, starts_at, first_name, last_name, email, phone, topic, reason, status, confirmation_status, reminder_status, cancel_reason, meeting_link").order("starts_at",{ascending:true}).limit(500);
      if(d.from) q=q.gte("starts_at",warsawToUtc(d.from,"00:00").toISOString());
      if(d.to) q=q.lt("starts_at",warsawToUtc(addDays(d.to,1),"00:00").toISOString());
      if(d.status) q=q.eq("status",d.status);
      const {data,error}=await q; if(error) throw new HttpError(500,"Nie udało się pobrać rezerwacji."); return data ?? [];
    }
    case "adminGetBooking": {
      const {data:b}=await s.from("consult_bookings").select("*").eq("id",input.data.id).maybeSingle();
      if(!b) throw new HttpError(404,"Nie znaleziono rezerwacji.");
      const {data:ev}=await s.from("consult_booking_events").select("type,detail,created_at").eq("booking_id",input.data.id).order("created_at");
      return {booking:b,events:ev ?? []};
    }
    case "adminUpdateBooking": {
      const d=input.data, now=new Date().toISOString(), cols="id, booking_number, first_name, email, starts_at, meeting_link, access_token, user_id, status, ends_at, updated_at, reminder_status";
      const {data:cur}=await s.from("consult_bookings").select(cols).eq("id",d.id).maybeSingle();
      if(!cur) throw new HttpError(404,"Nie znaleziono rezerwacji.");
      if(d.action==="set_link")throw new HttpError(409,"Zmień wspólny adres w ustawieniach Zoom.");
      if(cur.status!=="booked") throw new HttpError(409,"Ta rezerwacja ma już status końcowy.");
      const status=d.action==="cancel"?"cancelled_admin":d.action;
      const patch: { status: string; status_changed_by: string; status_changed_at: string; cancelled_at?: string; cancelled_by?: string; cancel_reason?: string; reminder_status?: string }={status,status_changed_by:actor!.id,status_changed_at:now};
      if(status==="cancelled_admin") Object.assign(patch,{cancelled_at:now,cancelled_by:actor!.id,cancel_reason:d.reason || "Anulowane przez organizatora",reminder_status:"not_needed"});
      const {error}=await s.from("consult_bookings").update(patch).eq("id",d.id).eq("status","booked");
      await logAdminEvent(s,{type:"booking_"+status,actor:actor!.id,objectKind:"booking",objectId:d.id,result:error?"failed":"ok",detail:cur.booking_number});
      if(error) throw new HttpError(500,"Nie udało się zmienić statusu.");
      await logEvent(s,d.id,status,d.reason || null,actor!.id);
      if(status==="cancelled_admin"){await sendBookingMail(s,"cancelled_admin",cur);await sendBookingMail(s,"admin_cancelled",cur);}
      return {ok:true};
    }
    case "adminGetAvailability": {
      const [{data:av},{data:bl},{data:st}]=await Promise.all([
        s.from("consult_availability").select("id,weekday,start_time,end_time,active").order("weekday").order("start_time"),
        s.from("consult_blocked_dates").select("day,reason").gte("day",new Date().toISOString().slice(0,10)).order("day"),
        s.from("consult_settings").select("default_meeting_link").eq("id",1).maybeSingle()
      ]);
      return {intervals:av ?? [],blocked:bl ?? [],defaultLink:st?.default_meeting_link ?? ""};
    }
    case "adminSaveAvailability": {
      const d=input.data, norm=d.intervals.map(i=>({...i,start_time:i.start_time.slice(0,5),end_time:i.end_time.slice(0,5)}));
      for(const i of norm) if(i.end_time<=i.start_time) throw new HttpError(400,"Godzina zakończenia musi być późniejsza niż rozpoczęcia.");
      for(const a of norm) for(const b of norm) if(a!==b && a.weekday===b.weekday && a.start_time<b.end_time && b.start_time<a.end_time) throw new HttpError(400,"Przedziały w jednym dniu nie mogą na siebie nachodzić.");
      const del=await s.from("consult_availability").delete().not("id","is",null);
      if(del.error) throw new HttpError(500,"Nie udało się zapisać dostępności.");
      if(norm.length){const ins=await s.from("consult_availability").insert(norm);if(ins.error)throw new HttpError(500,"Nie udało się zapisać dostępności.");}
      await logAdminEvent(s,{type:"availability_saved",actor:actor!.id,objectKind:"availability",result:"ok"});
      return {ok:true};
    }
    case "adminBlockDate": {
      const d=input.data;
      const r=d.remove?await s.from("consult_blocked_dates").delete().eq("day",d.day):await s.from("consult_blocked_dates").upsert({day:d.day,reason:d.reason});
      await logAdminEvent(s,{type:d.remove?"date_unblocked":"date_blocked",actor:actor!.id,objectKind:"availability",result:r.error?"failed":"ok",detail:d.day});
      if(r.error)throw new HttpError(500,"Nie udało się zapisać blokady.");
      return {ok:true};
    }
  }
}
Deno.serve(async (req: Request) => {
  if (req.method === "OPTIONS") return new Response(null,{status:204,headers:CORS});
  if (req.method !== "POST") return json({message:"Niedozwolona metoda."},405);
  try { const s=db(), body=await req.json().catch(()=>null); return json(await handle(s,req,body)); }
  catch(e){const status=e instanceof HttpError?e.status:e instanceof z.ZodError?400:500;const message=e instanceof Error?e.message:"Wystąpił błąd serwera.";if(status>=500)console.error("tnb-consult:",message);return json({message},status);}
});
