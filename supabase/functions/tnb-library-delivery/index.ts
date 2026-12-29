import { ADAPTERS, forCart } from "../tnb-payments/providers.ts";
import { createClient } from "@supabase/supabase-js";
import { corsHeaders } from "npm:@supabase/supabase-js@2.117.2/cors";
import { z } from "zod";
import { EVENT_MAP, DEFAULT_TEMPLATES } from "./registry.ts";
import { render, maskSensitive, stripSensitive, type Vars } from "./render.ts";
import { sendSmtpMail, smtpConfig, smtpSender, loadSmtpFromVault } from "../_shared/smtp.ts";
import { createShipment as inpostCreateShipment, testConnection as inpostTest, type InPostConfig } from "../_shared/shipping-inpost.ts";
import { FREE_MATERIAL_TTL_HOURS, isBotSubmission, isFreeMaterialTokenExpired, resolveFreeMaterialMode } from "./delivery-policy.ts";
import { createFreeMaterialToken, hashFreeMaterialToken } from "./token.ts";
import { resolveLibraryFilePath } from "../_shared/library-file-access.ts";
import { roleCheck } from "../_shared/role-check.ts";

const CORS = new Headers({ ...corsHeaders, "Access-Control-Allow-Origin": "*", "Access-Control-Allow-Methods": "POST, OPTIONS", "Access-Control-Allow-Headers": "authorization, apikey, x-client-info, content-type, x-supabase-api-version", "Access-Control-Max-Age": "86400", "X-Content-Type-Options": "nosniff" });
const BUCKET = "library-files";
const FREE_CONSENT_TEXT = "Wyrażam zgodę na przetwarzanie moich danych (imię, nazwisko, adres e-mail) przez TATA NA BACZNOŚCI wyłącznie w celu udostępnienia wybranego bezpłatnego materiału. Dane są przechowywane do 12 miesięcy, potem usuwane. Zapoznałem się z Polityką prywatności.";
const PRIVACY_VERSION = "2026-10-01";
const EMAIL = /^[^\s@<>"]+@[^\s@<>]+\.[a-z]{2,}$/i;

class HttpError extends Error { constructor(public status: number, message: string) { super(message); } }
function json(body: unknown, status = 200) { return Response.json(body, { status, headers: CORS }); }
function envKey(...names: string[]): string | null {
  for (const name of names) {
    const raw = Deno.env.get(name);
    if (!raw) continue;
    try { const value = JSON.parse(raw); if (typeof value === "string") return value; if (value && typeof value.default === "string") return value.default; }
    catch { return raw; }
  }
  return null;
}
function db() {
  const url = Deno.env.get("SUPABASE_URL");
  const key = envKey("SUPABASE_SECRET_KEYS", "SUPABASE_SECRET_KEY", "SUPABASE_SERVICE_ROLE_KEY");
  if (!url || !key) throw new HttpError(503, "Usługa pobierania materiałów jest niedostępna.");
  return createClient(url, key, { auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false }, global: { fetch: (input, init) => {
    const headers = new Headers(typeof Request !== "undefined" && input instanceof Request ? input.headers : undefined);
    if (init?.headers) new Headers(init.headers).forEach((v, k) => headers.set(k, v));
    if ((key.startsWith("sb_publishable_") || key.startsWith("sb_secret_")) && headers.get("Authorization") === "Bearer " + key) headers.delete("Authorization");
    headers.set("apikey", key); return fetch(input, { ...init, headers });
  } } });
}
type Db = ReturnType<typeof db>;
type User = { id: string };
async function requireAdmin(s: Db, req: Request): Promise<User> {
  const token = (req.headers.get("authorization") ?? "").match(/^Bearer\s+(.+)$/i)?.[1];
  if (!token) throw new HttpError(401, "Sesja wygasła. Zaloguj się ponownie.");
  const { data, error } = await s.auth.getUser(token);
  if (error || !data.user) throw new HttpError(401, "Sesja wygasła. Zaloguj się ponownie.");
  const user = data.user;
  const { data: allowed, error: roleError } = await roleCheck(s, user.id, "admin");
  if (roleError || !allowed) {
    await logEvent(s, { type: "access_denied", actor: user.id, result: "denied" });
    throw new HttpError(403, "Brak uprawnień administratora.");
  }
  return { id: user.id };
}
async function logEvent(s: Db, e: { type: string; actor?: string | null; objectKind?: string | null; objectId?: string | null; result?: "ok" | "failed" | "denied"; detail?: string | null }) {
  try { await s.from("admin_events").insert({ type: e.type, actor: e.actor ?? null, object_kind: e.objectKind ?? null, object_id: e.objectId ?? null, result: e.result ?? "ok", detail: e.detail?.slice(0, 300) ?? null }); }
  catch (error) { console.error("library delivery event log failed", error); }
}
async function hashIp(ip: string | null) { return ip ? hashFreeMaterialToken("tnb:" + ip) : null; }
async function notificationContext(s: Db) {
  const [{ data: settings }, { data: platform }] = await Promise.all([
    s.from("email_settings").select("*").eq("id", 1).maybeSingle(),
    s.from("platform_settings").select("platform_name").eq("id", 1).maybeSingle()
  ]);
  return { settings, platform: platform?.platform_name || "Tata Na Baczności" };
}
async function dispatchFreeMaterial(s: Db, input: { to: string; firstName: string; title: string; summary: string; link: string; id: string; admin?: boolean; hours?: number; cart?: boolean; operation?:string; dispatch?:string; trackingNumber?:string; trackingUrl?:string; carrier?:string; invoiceNumber?:string; invoiceLink?:string; orderNumber?:string; pickupReady?:boolean }) {
  const key = input.cart ? (input.admin ? "order_admin_new" : input.operation==="paid"?"order_paid":input.operation==="shipped"?"order_shipped":input.operation==="invoice"?"order_invoice":input.operation==="pickup_ready"?"order_shipped":"order_created") : input.admin ? "library_free_admin" : "library_free_material", event = EVENT_MAP[input.cart ? key : "library_free_material"];
  if (!event || event.integration !== "integrated") return { status: "failed" as const, reason: "event_not_integrated" };
  const [{ settings, platform }, { data: rule }] = await Promise.all([
    notificationContext(s), s.from("notification_rules").select("enabled").eq("event_key", key).maybeSingle()
  ]);
  await loadSmtpFromVault(() => s.rpc("tnb_smtp_get_config"));
  if (input.admin) input.to = settings?.notification_recipient || "";
  const smtp = smtpConfig();
  const mode = settings?.delivery_mode === "live" && smtp.configured ? "live" : "test";
  const base = { kind: key, related_id: input.id, template_key: key, idempotency_key: input.cart ? "cart-"+key+"-"+input.id+"-"+input.dispatch : (input.admin ? "library-free-admin-" : "library-free-") + input.id };
  const insert = async (row: Record<string, unknown>) => {
    const { data, error } = await s.from("email_notification_log").insert({ ...base, mode, ...row }).select("id").single();
    if (error) { if (error.code === "23505") return null; throw error; }
    return data.id as string;
  };
  if (rule?.enabled === false) {
    const id = await insert({ status: "skipped", reason: "notification_disabled", recipient: null });
    return id ? { status: "skipped" as const, id, reason: "notification_disabled" } : { status: "duplicate" as const };
  }
  if (!EMAIL.test(input.to)) {
    const id = await insert({ status: "skipped", reason: "recipient_not_configured", recipient: null });
    return id ? { status: "skipped" as const, id, reason: "recipient_not_configured" } : { status: "duplicate" as const };
  }
  const def = DEFAULT_TEMPLATES.library_free_material;
  if (!def) return { status: "failed" as const, reason: "template_not_found" };
  const { data: custom } = await s.from("email_templates").select("subject,html,text_body").eq("key", key).maybeSingle();
  const tpl = input.cart ? {
    subject:"TnB · {{tytul_materialu}}", required:["tytul_materialu","opis_materialu"],
    html:"<h2>{{tytul_materialu}}</h2><p>{{opis_materialu}}</p>"+(input.admin?'<p>Sprawdź zakładkę Sprzedaż i płatności.</p>':'<p><a href="{{link_do_materialu}}">Otwórz zamówienie</a> · link ważny przez 7 dni</p>'),
    text:"{{tytul_materialu}}. {{opis_materialu}}"+(input.admin?"":" Otwórz zamówienie w ciągu 7 dni {{link_do_materialu}}")
  } : input.admin ? { subject: "Bezpłatny odbiór · {{tytul_materialu}}", required: ["tytul_materialu"], html: "<h2>Bezpłatny odbiór</h2><p>{{tytul_materialu}}</p><p>Kwota 0 zł. Szczegóły znajdziesz w historii zgłoszeń Biblioteki.</p>", text: "Bezpłatny odbiór · {{tytul_materialu}} · 0 zł. Sprawdź historię zgłoszeń Biblioteki." } : { key, required: def.required, subject: custom?.subject ?? def.subject, html: custom?.html ?? def.html, text: custom?.text_body ?? def.text };
  const vars: Vars = {
    imie: input.firstName, tytul_materialu: input.title, opis_materialu: input.summary || input.title,
    waznosc_linku: (input.hours ?? FREE_MATERIAL_TTL_HOURS.email) + " godziny", link_do_materialu: input.link, nazwa_platformy: platform,
    ...(input.trackingNumber ? { numer_paczki: input.trackingNumber, link_sledzenia: input.trackingUrl || "", przewoznik: input.carrier || "InPost" } : {}),
    ...(input.invoiceNumber ? { numer_faktury: input.invoiceNumber, link_do_faktury: input.invoiceLink || "", numer_zamowienia: input.orderNumber || "" } : {})
  };
  if (input.admin) { for (const k of Object.keys(vars)) if (k !== "tytul_materialu" && k !== "nazwa_platformy" && !(input.cart && k === "opis_materialu")) delete vars[k]; }
  const rendered = render(tpl, vars, tpl.required);
  if (!rendered.ok) {
    const id = await insert({ status: "failed", reason: "missing_variables:" + rendered.missing.join(","), recipient: input.to, payload: stripSensitive(vars), retryable: true });
    return id ? { status: "failed" as const, id, reason: "missing_variables" } : { status: "duplicate" as const };
  }
  const id = await insert({ status: "sending", recipient: input.to, payload: stripSensitive(vars), retryable: !rendered.usesSensitive });
  if (!id) return { status: "duplicate" as const };
  if (mode === "test") {
    const safe = render(tpl, maskSensitive(vars), tpl.required);
    await s.from("email_notification_log").update({
      status: "simulated", reason: null, attempts: 1, mode: "test", updated_at: new Date().toISOString(),
      rendered_subject: safe.ok ? safe.subject : null, rendered_html: safe.ok ? safe.html : null, rendered_text: safe.ok ? safe.text : null
    }).eq("id", id);
    return { status: "simulated" as const, id };
  }
  try {
    const from = `${settings?.sender_name ?? "Tata Na Baczności"} <${smtpSender()}>`;
    const sent = await sendSmtpMail({ to: input.to, from, replyTo: settings?.reply_to ?? null, subject: rendered.subject, html: rendered.html, text: rendered.text });
    await s.from("email_notification_log").update({ status: "sent", reason: null, attempts: 1, mode: "live", provider_message_id: sent.messageId, updated_at: new Date().toISOString() }).eq("id", id);
    return { status: "sent" as const, id };
  } catch (error) {
    const reason = error instanceof Error ? error.message.slice(0, 300) : "smtp_delivery_failed";
    await s.from("email_notification_log").update({ status: "failed", reason, attempts: 1, mode: "live", updated_at: new Date().toISOString() }).eq("id", id);
    return { status: "failed" as const, id, reason: "smtp_delivery_failed" };
  }
}

const Name = (message: string, max = 60) => z.string().trim().min(1, message).max(max).regex(/^[\p{L}][\p{L}\s'.-]*$/u, "Pole zawiera niedozwolone znaki.");
async function member(s: Db, req: Request) {
  const jwt = req.headers.get("authorization")?.match(/^Bearer (.+)$/i)?.[1];
  if (!jwt || jwt === Deno.env.get("SUPABASE_ANON_KEY") || jwt.startsWith("sb_publishable_")) return null;
  const { data } = await s.auth.getUser(jwt);
  return data.user;
}

const shipOption = z.object({
  id: z.string().regex(/^[a-z0-9-]{1,48}$/i), name: z.string().trim().min(2).max(65),
  fee: z.number().int().min(0).max(100000), enabled: z.boolean(), point: z.boolean(), pickup:z.boolean().optional()
});
function cleanNumber(v:string){return v.replace(/[\s-]/g,"").replace(/^PL/i,"")}
function cleanPhone(v:string){return v.replace(/[\s-]/g,"").replace(/^\+48/,"")}
function sellerIssues(m:{name:string;address:string;email:string;nip:string;account:string;terms:string},phone:string){
 const errors:Record<string,string>={};
 const n=cleanNumber(m.nip),a=cleanNumber(m.account);
 if(m.name.trim().length<4)errors["name"]="Podaj imię i nazwisko lub nazwę firmy (min. 4 znaki).";
 if(m.address.trim().length<8)errors["address"]="Podaj pełny adres z numerem budynku, kodem i miejscowością (min. 8 znaków).";
 if(!/^[^\s@<>"]+@[^\s@<>]+\.[a-z]{2,}$/i.test(m.email.trim()))errors["email"]="Podaj poprawny e-mail z nazwą i domeną.";
 if(!m.terms.trim())errors["terms"]="Wpisz wersję lub datę opublikowanego regulaminu.";
 if(m.nip.trim()&&!/^\d{10}$/.test(n))errors["nip"]="NIP musi zawierać 10 cyfr. Jeśli Cię nie dotyczy, pozostaw pole puste.";
 else if(n&&(/^0+$/.test(n)||[6,5,7,2,3,4,5,6,7].reduce((s,w,i)=>s+w*Number(n[i]),0)%11!==Number(n[9])))errors["nip"]="NIP ma błędną cyfrę kontrolną. Porównaj wszystkie 10 cyfr z dokumentem.";
 if(!/^\d{26}$/.test(a))errors["account"]="Rachunek musi zawierać 26 cyfr. Wpisano "+a.replace(/\D/g,"").length+" cyfr. Dopuszczalny jest prefiks PL.";
 else if(BigInt(a.slice(2)+"2521"+a.slice(0,2))%BigInt(97)!==BigInt(1))errors["account"]="Nie zgadza się suma kontrolna rachunku. Skopiuj cały numer z bankowości.";
 if(phone.trim()&&!/^\d{9}$/.test(cleanPhone(phone)))errors["blik"]="Wpisz 9 cyfr telefonu BLIK lub wyczyść pole, aby wyłączyć tę metodę.";
 for(const [k,v] of Object.entries(m))if(/(?:\btest\b|fikcyjn|example\.)/i.test(v))errors[k]="Zastąp dane przykładowe rzeczywistymi.";
 return errors;
}
const merchantInput=z.object({
 name:z.string().trim().max(120), address:z.string().trim().max(180), email:z.string().trim().max(254),
 account:z.string().transform(cleanNumber).pipe(z.string().max(26)), nip:z.string().transform(cleanNumber).pipe(z.string().max(10)),
 terms:z.string().trim().max(60)
});
const examples:Record<string,string>={
 "d34d94c1-3a39-4540-a991-58ca6082a104":`Tata na Baczności • 7 rozmów z dzieckiem
Wybierz jedno pytanie na spacer. Najpierw sam odpowiedz na nie w dwóch zdaniach. Daj dziecku czas i prawo do pominięcia pytania.
1. Kiedy ostatnio śmialiśmy się tak mocno, że bolały nas brzuchy? Co zrobimy znowu?
2. Gdybyś przez godzinę mógł mnie czegoś uczyć, co by to było?
3. Po czym poznajesz, że naprawdę cię słucham?
4. Czy jest coś, co robię za ciebie, a chcesz spróbować samodzielnie?
5. Co ostatnio było trudne i jak mogę ci wtedy pomóc?
6. Co moglibyśmy zmienić w naszych porankach, żeby mniej się spieszyć?
7. Jaką jedną rzecz zrobimy tylko we dwoje w przyszłym tygodniu?
Zapiszcie wybrany dzień i godzinę. To tata pilnuje terminu.`,
 "d34d94c1-3a39-4540-a991-58ca6082a105":"TnB • Nasz tydzień\nWspólny cel: ______\nTym razem odpuszczamy: ______\n"+["Poniedziałek","Wtorek","Środa","Czwartek","Piątek","Sobota","Niedziela"].map(d=>d+"\nKto i o której odbiera dzieci: _____\nPosiłek i zakupy: _____\n15 minut razem bez ekranu: _____\nCzas dla siebie: _____\n").join("\n")+"\nNa koniec tygodnia • Co powtórzymy? _____ Co zmienimy? _____"
};
const processor=z.enum(["payu","p24"]);
const keys=z.object({pos:z.string().regex(/^\d{1,20}$/),client:z.string().regex(/^\d{1,20}$/),a:z.string().trim().min(4).max(255),b:z.string().trim().min(4).max(255)});
type Processor=z.infer<typeof processor>;
function adapter(g:Processor,x:z.infer<typeof keys>){
 const p=forCart({id:g,environment:"live",enabled:true,is_default:false,merchant_id:x.client,pos_id:x.pos,client_id:x.client},
 g==="payu"?{PAYU_CLIENT_SECRET:x.a,PAYU_SECOND_KEY:x.b}:{P24_API_KEY:x.a,P24_CRC:x.b});
 return {p,api:ADAPTERS[g]};
}
async function account(s:Db,g:Processor,k:string){
 const {data}=await s.rpc("tnb_gateway_get",{k,g});
 if(!data)throw new HttpError(503,"Brak konfiguracji operatora.");
 return adapter(g,keys.parse(data));
}
async function confirmOnline(s:Db,req:Request,url:URL){
 const g=processor.parse(url.searchParams.get("gateway")),id=z.string().uuid().parse(url.searchParams.get("order"));
 const {data:o}=await s.from("tnb_cart_orders").select("gateway_key,gateway_ref,total,stage,gateway_event").eq("id",id).eq("payment",g).eq("is_test",false).maybeSingle();
 if(!o?.gateway_ref)return json({},503);
 const raw=await req.text();
 if(raw.length>65536)return json({},413);
 const {api,p}=await account(s,g,o.gateway_key);
 const n=await api.notice(p,raw,req.headers);
 if(!n||n.orderId!==id||n.providerRef!==o.gateway_ref||n.currency!=="PLN"||n.amount!==o.total)return json({},400);
 if(n.outcome==="pending"||o.gateway_event===n.eventId)return api.ack();
 const paid=n.outcome==="paid";
 const token=createFreeMaterialToken();
 const {data}=await s.from("tnb_cart_orders").update({stage:paid?"paid":"cancelled",operator_id:null,bank_ref:paid?n.eventId:null,gateway_event:n.eventId,paid_on:paid?new Date().toISOString():null,token_hash:await hashFreeMaterialToken(token),token_until:new Date(Date.now()+604800000).toISOString(),mail_status:paid?"pending":"skipped",payment_url:null})
 .eq("id",id).eq("stage","pending").eq("gateway_ref",n.providerRef).select(officeFields).maybeSingle();
 if(!data)return json({},503);
 if(paid)await sendOrder(s,data as unknown as Sale,token,"paid");
 // Automatyczne zlecenie wysyłki InPost dla opłaconych zamówień fizycznych (nieblokujące).
 if(paid){
  const sale=data as unknown as Sale;
  const inpost=await autoInpostShip(s,sale.id,"TNB-"+sale.receipt_no,sale.email,sale.buyer,sale.delivery,sale.seller).catch(()=>null);
  if(inpost?.trackingNumber)await sendShippedNotice(s,sale,token,inpost.trackingNumber,inpost.trackingUrl,"InPost").catch(()=>null);
  // Sprawdź, czy trigger tnb_book_payment wystawił fakturę automatycznie (billing konsumencki).
  const {data:inv}=await s.from("tnb_consumer_invoices").select("serial_no,year_pl").eq("order_id",sale.id).maybeSingle();
  if(inv){
   const invoiceNumber=`TNB/K/${inv.year_pl}/${inv.serial_no}`;
   const invoiceLink="https://tatanabacznosci.pl/biblioteka#odbior="+token+"&faktura=1";
   await sendInvoiceNotice(s,sale,token,invoiceNumber,invoiceLink).catch(()=>null);
  }
 }
 return api.ack();
}
const steps=["Pakowanie","Oczekuje na nadanie","Odebrano od nadawcy","W drodze","W doręczeniu","Doręczono"];
const placement=z.object({sector:z.enum(["library","shop"]),activity:z.enum(["business","paid"])});
const stockInput=z.object({description:z.string().trim().max(3000).default(""),image:z.string().regex(/^products\/[0-9a-f-]{36}\/[0-9a-f-]{36}\.jpg$/).or(z.literal("")).default(""),sector:placement.shape.sector.default("library"),activity:placement.shape.activity.default("business"),id:z.string().uuid(),name:z.string().trim().min(2).max(120),price:z.number().int().min(0).max(10000000).refine(n=>n===0||n>=100),stock:z.number().int().min(0).max(100000),enabled:z.boolean()});

const fields="billing,id,lines,total,created_at,mail_status,stage,receipt_no,paid_on,seller,payment,parcel,documents,payment_url";
const officeFields=fields+",buyer,email,delivery,bank_ref,rules";
type Sale={payment:string;parcel:{label:string;carrier?:string;number?:string}[];id:string;stage:string;receipt_no:number;buyer:string;email:string;seller:z.infer<typeof merchantInput>;total:number;lines:Array<Goods&{qty:number}>;delivery:{method:string;fee:number}|null};
async function sendOrder(s:Db,o:Sale,token:string,dispatch:string) {
 const ref="TNB-"+o.receipt_no;
 const state:Record<string,string>={pending:["payu","p24"].includes(o.payment)?"Oczekujemy na płatność online":"Oczekujemy na przelew",paid:o.payment==="free"?"Zamówienie bezpłatne":"Wpłata potwierdzona",shipped:"Przesyłka nadana",cancelled:"Zamówienie anulowane",refunded:"Zwrot potwierdzony"};
 const last=o.parcel?.at(-1);
 const pay=o.stage!=="pending"?"":o.payment==="blik"?" Przelew BLIK na telefon "+o.seller.account+". Tytuł "+ref:o.payment!=="bank"?" Płatność online przez "+o.payment+".":o.stage==="pending"?" Przelew na rachunek "+o.seller.account+". Tytuł przelewu "+ref+".":"";
 const title=ref+" · "+(dispatch==="first"?"Przyjęto zamówienie":o.stage==="shipped"?"Przesyłka nadana":state[o.stage])+(last?.number?" · "+last.carrier+" "+last.number:"");
 const summary=(dispatch==="first"?state[o.stage]+". ":"")+o.lines.map(l=>l.qty+" × "+l.name).join(", ")+(o.delivery?" · "+o.delivery.method+" "+(o.delivery.fee/100).toFixed(2)+" zł":"")+" · Razem "+(o.total/100).toFixed(2)+" zł. "+o.seller.name+", "+o.seller.address+", "+o.seller.email+"."+pay;
 const send=(admin:boolean)=>dispatchFreeMaterial(s,{admin,cart:true,id:o.id,to:o.email,firstName:o.buyer,operation:o.stage,dispatch,
   title,summary,link:"https://tatanabacznosci.pl/biblioteka#odbior="+token}).catch(()=>({status:"failed"}));
 const [buyer,office]=await Promise.all([send(false),send(true)]);
 await s.from("tnb_cart_orders").update({mail_status:buyer.status+" / "+office.status}).eq("id",o.id).eq("stage",o.stage);
 return {ref,name:o.seller.name,account:o.seller.account,mailed:buyer.status==="sent",total:o.total};
}

// Automatyczne zlecenie wysyłki InPost po opłaceniu zamówienia z produktami fizycznymi.
// Zwraca numer śledzenia zapisany w parcel, albo null gdy nie skonfigurowano, błąd lub odbiór osobisty.
async function autoInpostShip(s:Db,orderId:string,orderNumber:string,email:string,buyer:string,delivery:{method:string;fee:number;street?:string;city?:string;code?:string;point?:string;pickup?:boolean;phone?:string}|null,seller:{name:string}){
 if(!delivery||delivery.pickup||/^odbiór osobisty/i.test(delivery.method))return null;
 const {data:cfg}=await s.from("tnb_cart_settings").select("inpost").eq("id",true).maybeSingle();
 const inpostKey=cfg?.inpost?.key;
 if(!inpostKey)return null;
 const {data:cred}=await s.rpc("tnb_inpost_get",{k:inpostKey});
 if(!cred?.token||!cred?.organization)return null;
 const config:InPostConfig={token:cred.token,organization:cred.organization};
 const parts=(buyer||"").trim().split(/\s+/);
 const firstName=parts[0]||"Klient";
 const lastName=parts.slice(1).join(" ")||"TNB";
 if(!delivery.phone)return null;
 const result=await inpostCreateShipment(config,{
   orderId,orderNumber,email,phone:delivery.phone,firstName,lastName,
   street:delivery.street||"",city:delivery.city||"",code:(delivery.code||"").replace("-",""),
   point:delivery.point||null,pickup:false
 }).catch(()=>({ok:false,reason:"network_error"}as const));
 if(!result.ok)return null;
 const {data:o}=await s.from("tnb_cart_orders").select("parcel,stage").eq("id",orderId).eq("is_test",false).maybeSingle();
 if(!o||o.stage!=="paid")return null;
 const now=new Date().toISOString();
 const parcel=[...(o.parcel||[]),{at:now,label:"Nadanie",carrier:"InPost",number:result.trackingNumber}];
 await s.from("tnb_cart_orders").update({parcel}).eq("id",orderId).eq("stage","paid");
 return {trackingNumber:result.trackingNumber,trackingUrl:result.trackingUrl,shipmentId:result.shipmentId,labelUrl:result.labelUrl};
}

// Powiadomienie o nadaniu paczki (order_shipped) — wysyłane po automatycznym lub ręcznym nadaniu.
async function sendShippedNotice(s:Db,o:Sale,token:string,trackingNumber:string,trackingUrl:string,carrier:string){
 const ref="TNB-"+o.receipt_no;
 const title=ref+" · Przesyłka nadana · "+carrier+" "+trackingNumber;
 const summary="Zamówienie "+ref+" zostało nadane przez "+carrier+". Numer paczki: "+trackingNumber+".";
 const send=(admin:boolean)=>dispatchFreeMaterial(s,{admin,cart:true,id:o.id,to:o.email,firstName:o.buyer,operation:"shipped",dispatch:"shipped",
   title,summary,link:"https://tatanabacznosci.pl/biblioteka#odbior="+token,
   trackingNumber,trackingUrl,carrier,orderNumber:ref}).catch(()=>({status:"failed"}));
 const [buyer,office]=await Promise.all([send(false),send(true)]);
 await s.from("tnb_cart_orders").update({mail_status:buyer.status+" / "+office.status}).eq("id",o.id);
 return {mailed:buyer.status==="sent"};
}

// Powiadomienie o wystawieniu faktury (order_invoice) — wysyłane po wygenerowaniu dokumentu.
async function sendInvoiceNotice(s:Db,o:Sale,token:string,invoiceNumber:string,invoiceLink:string){
 const ref="TNB-"+o.receipt_no;
 const title=ref+" · Faktura "+invoiceNumber;
 const summary="Wystawiliśmy fakturę "+invoiceNumber+" do zamówienia "+ref+". Dokument pobierzesz w panelu zamówienia.";
 const send=(admin:boolean)=>dispatchFreeMaterial(s,{admin,cart:true,id:o.id,to:o.email,firstName:o.buyer,operation:"invoice",dispatch:"invoice",
   title,summary,link:"https://tatanabacznosci.pl/biblioteka#odbior="+token,
   invoiceNumber,invoiceLink,orderNumber:ref}).catch(()=>({status:"failed"}));
 const [buyer,office]=await Promise.all([send(false),send(true)]);
 await s.from("tnb_cart_orders").update({mail_status:buyer.status+" / "+office.status}).eq("id",o.id);
 return {mailed:buyer.status==="sent"};
}
const cartInput = z.discriminatedUnion("op", [
  z.object({op:z.literal("productImage"),id:z.string().uuid(),image:z.string().min(20).max(2100000)}),
  z.object({op:z.literal("inventory"),goods:z.array(stockInput).max(200),placement:z.record(z.string().uuid(),placement),revision:z.number().int()}),
 z.object({op:z.literal("gateway"),g:processor,revision:z.number().int(),credentials:keys.nullable()}),
 z.object({op:z.literal("ledger"),month:z.string().regex(/^20\d\d-(0[1-9]|1[012])$/)}),
 z.object({op:z.literal("inpost"),id:z.string().uuid()}),
 z.object({op:z.literal("inpostConfig"),token:z.string().trim().min(10).max(500),organization:z.string().trim().min(1).max(60),revision:z.number().int(),test:z.boolean().optional()}),
 z.object({op:z.literal("opinions"),episode:z.string().uuid()}),
 z.object({op:z.literal("opinionAdmin"),state:z.enum(["pending","published","hidden"])}),
 z.object({op:z.literal("opinionSet"),id:z.string().uuid(),state:z.enum(["published","hidden","delete"])}),
 z.object({op:z.literal("opinionAdd"),episode:z.string().uuid(),signature:z.string().trim().min(2).max(50),body:z.string().trim().min(2).max(1500),stars:z.number().int().min(1).max(5).nullable(),name:z.string().trim().max(120),email:z.string().trim().toLowerCase().max(254),createAccount:z.boolean(),website:z.literal("")}),
 z.object({op:z.literal("taxSetup"),enabled:z.boolean(),revision:z.number().int(),basis:z.string().trim().max(200),rates:z.record(z.string().regex(/^[a-zA-Z0-9_-]{1,80}$/),z.enum(["23","8","5","0","zw",""]))}),
 z.object({op:z.literal("invoice"),id:z.string().uuid(),buyer:z.string().trim().min(3).max(120),address:z.string().trim().min(8).max(180),sale:z.string().regex(/^\d{4}-\d{2}-\d{2}$/),rates:z.array(z.enum(["23","8","5","0","zw"])).min(1).max(31),basis:z.string().trim().max(200),consumer:z.literal(true)}),
 z.object({op:z.literal("document"),id:z.string().uuid(),type:z.enum(["Faktura","Paragon","Korekta"]),number:z.string().trim().min(1).max(90)}),
 z.object({op:z.literal("parcel"),id:z.string().uuid(),index:z.number().int().min(0).max(5),carrier:z.string().trim().max(48),number:z.string().trim().max(80)}),
  z.object({op:z.literal("merchant"),merchant:merchantInput,blik:z.string().transform(cleanPhone).pipe(z.string().regex(/^(?:[0-9]{9})?$/)),revision:z.number().int(),active:z.boolean(),ack:z.boolean()}),
  z.object({op:z.literal("settle"),id:z.string().uuid(),expected:z.string(),action:z.enum(["paid","shipped","refunded","cancelled","resend"]),bank:z.string().trim().max(120),total:z.number().int()}),
  z.object({ op:z.literal("file"),token:z.string().max(60).optional(), order:z.string().uuid(), item:z.string().uuid() }),
  z.object({ op: z.literal("catalog") }),
  z.object({ op: z.literal("manage"), record:z.string().uuid().optional() }),
  z.object({ op: z.literal("configure"), revision: z.number().int(), methods: z.array(shipOption).max(30) }),
  z.object({ op: z.literal("mine") }),
  z.object({ op: z.literal("receipt"), token: z.string().regex(/^[A-Za-z0-9_-]{43}$/) }),
  z.object({ op: z.literal("checkout"),createAccount:z.boolean().default(false),billing:z.object({kind:z.enum(["consumer","company","receipt"]),name:z.string().trim().max(120),address:z.string().trim().max(180),nip:z.string().transform(cleanNumber)}).nullable().optional(),payment:z.enum(["bank","blik","p24","payu","free"]).default("bank"), instant:z.boolean(), request: z.string().uuid(), buyer: z.string().trim().min(2).max(100),
    email: z.string().trim().toLowerCase().email().max(254), accept: z.literal(true),
    lines: z.array(z.object({id:z.string().min(1).max(80), qty:z.number().int().min(1).max(20), price:z.number().int().nonnegative()})).min(1).max(30),
    revision: z.number().int(), total: z.number().int().nonnegative(),
    address: z.object({method:z.string(), street:z.string().trim().max(130), city:z.string().trim().max(80),
      code:z.string().max(6), point:z.string().trim().max(120), phone:z.string().trim().max(20).optional()}).nullable()
  })
]);
type Goods = {access?:string;description?:string;image?:string;slug?:string;imageUrl?:string;sector?:string;activity?:string;extra?:boolean;id:string; name:string; price:number; physical:boolean; stock:number; sample:boolean};
async function cart(s:Db, req:Request, raw:unknown) {
  const cmd = cartInput.parse(raw);
  const u = await member(s,req);
  if (cmd.op === "mine" || cmd.op === "receipt") {
    let q = s.from("tnb_cart_orders").select(fields).eq("is_test",false).order("created_at",{ascending:false});
    if (cmd.op === "mine") {
      if (!u) throw new HttpError(401,"Zaloguj się.");
      if(u.email_confirmed_at&&u.email)await s.from("tnb_cart_orders").update({user_id:u.id}).eq("account_requested",true).eq("is_test",false).is("user_id",null).eq("email",u.email.toLowerCase());
      q=q.eq("user_id",u.id);
    } else q=q.eq("token_hash",await hashFreeMaterialToken(cmd.token)).gt("token_until",new Date().toISOString());
    const {data,error}=await q.limit(100);
    if(error) throw new HttpError(503,"Błąd odczytu zamówień.");
    return {orders:data};
  }
  if(cmd.op==="opinions"||cmd.op==="opinionAdd"){
   const {data:episode}=await s.from("podcast_episodes").select("id,published_at").eq("id",cmd.episode).eq("status","published").is("deleted_at",null).maybeSingle();
   if(!episode||episode.published_at&&Date.parse(episode.published_at)>Date.now())throw new HttpError(404,"Odcinek niedostępny.");
   const opinions=s.from("tnb_episode_opinions");
   if(cmd.op==="opinions"){
    const {data,error}=await opinions.select("id,signature,body,stars,created_at").eq("episode_id",cmd.episode).eq("state","published").order("created_at",{ascending:false}).limit(100);
    if(error)throw new HttpError(503,"Nie udało się odczytać opinii.");
    return {items:data};
   }
   if(!u&&(!EMAIL.test(cmd.email)||!/^\p{L}[\p{L}.’'-]*(?:\s+\p{L}[\p{L}.’'-]*)+$/u.test(cmd.name)))throw new HttpError(400,"Podaj imię i nazwisko oraz poprawny e-mail.");
   if(/@|https?:|\d{7}/i.test(cmd.signature))throw new HttpError(400,"W podpisie użyj imienia lub pseudonimu.");
   const ip=await hashIp(req.headers.get("cf-connecting-ip")||req.headers.get("x-forwarded-for")?.split(",")[0]||"guest");
   const recent=()=>s.from("tnb_episode_opinions").select("id",{count:"exact",head:true}).gte("created_at",new Date(Date.now()-3600000).toISOString());
   for(const check of [recent().eq("ip_hash",ip),u?recent().eq("user_id",u.id):recent().eq("guest_email",cmd.email)]){
    const r=await check;
    if(r.error||(r.count??0)>=5)throw new HttpError(429,"Nie można teraz przesłać kolejnej opinii. Spróbuj za godzinę.");
   }
   const {error}=await opinions.insert({episode_id:cmd.episode,user_id:u?.id??null,guest_name:u?null:cmd.name,guest_email:u?null:cmd.email,ip_hash:ip,signature:cmd.signature,stars:cmd.stars,body:cmd.body,account_requested:!u&&cmd.createAccount});
   if(error)throw new HttpError(503,"Nie zapisano opinii. Spróbuj ponownie.");
   if(!u&&cmd.createAccount)await invite(s,cmd.email).catch(()=>console.error("Opinion invite failed"));
   return {ok:true};
  }
  if(cmd.op==="opinionAdmin"||cmd.op==="opinionSet"){
   if(!u||!(await roleCheck(s,u.id,"admin")).data)throw new HttpError(403,"Brak uprawnień do moderacji.");
   const t=s.from("tnb_episode_opinions");
   if(cmd.op==="opinionAdmin"){
    const {data,error}=await t.select("id,signature,body,stars,created_at,podcast_episodes(title)").eq("state",cmd.state).order("created_at",{ascending:false}).limit(200);
    if(error)throw new HttpError(503,"Nie odczytano opinii.");
    return {items:data};
   }
   const {error}=await (cmd.state==="delete"?t.delete():t.update({state:cmd.state})).eq("id",cmd.id).select("id").single();
   if(error)throw new HttpError(409,"Nie zapisano zmiany. Odśwież listę.");
   return {ok:true};
  }
  const admin = u && (await roleCheck(s,u.id,"admin")).data && (await roleCheck(s,u.id,"superadmin")).data;
  if(cmd.op==="productImage"||cmd.op==="inventory"){
    if(!u||!admin)throw new HttpError(403,"Brak uprawnień.");
    if(cmd.op==="productImage"){
      if(!/^[A-Za-z0-9+/]+=*$/.test(cmd.image)||cmd.image.length%4!==0)throw new HttpError(400,"Błędny format zdjęcia.");
      const bytes=Uint8Array.from(atob(cmd.image),c=>c.charCodeAt(0));
      if(bytes[0]!==255||bytes[1]!==216||bytes[2]!==255||bytes.at(-2)!==255||bytes.at(-1)!==217)throw new HttpError(400,"Nieprawidłowy JPEG.");
      const image="products/"+cmd.id+"/"+crypto.randomUUID()+".jpg";
      const bucket=s.storage.from(BUCKET);
      const {error}=await bucket.upload(image,bytes,{contentType:"image/jpeg",upsert:false});
      if(error)throw new HttpError(503,"Zdjęcie nie zostało zapisane. Spróbuj ponownie.");
      const {data}=await bucket.createSignedUrl(image,3600);
      if(!data)throw new HttpError(503,"Nie można pobrać podglądu.");
      return {image,imageUrl:data.signedUrl};
    }
    if(new Set(cmd.goods.map(g=>g.id)).size!==cmd.goods.length||cmd.goods.some(g=>(examples[g.id]&&g.price===0)||g.image&&!g.image.startsWith("products/"+g.id+"/")))throw new HttpError(400,"Sprawdź identyfikatory i zdjęcia produktów.");
    const {data,error}=await s.from("tnb_cart_settings").update({goods:cmd.goods,revision:cmd.revision+1})
      .eq("id",true).eq("revision",cmd.revision).select("revision").maybeSingle();
    if(error||!data)throw new HttpError(409,"Zapis nie powiódł się. Sprawdź aktualny stan magazynu przed ponowieniem.");
    await logEvent(s,{type:"cart_inventory",actor:u.id,objectKind:"payment",objectId:String(u.id),result:"ok"});
    return data;
  }
  async function pictures<T extends {image?:string}>(items:T[]){
    const paths=items.flatMap(p=>p.image?[p.image]:[]);
    if(!paths.length)return items;
    const {data}=await s.storage.from(BUCKET).createSignedUrls(paths,3600);
    const urls=new Map(data?.map(r=>[r.path,r.signedUrl]));
    return items.map(p=>p.image?{...p,imageUrl:urls.get(p.image)}:p);
  }
  if(cmd.op==="ledger"){
   if(!admin||!u)throw new HttpError(403,"Brak uprawnień do ewidencji.");
   const {data,error}=await s.rpc("tnb_sales_month",{period_pl:cmd.month});
   if(error||!Array.isArray(data))throw new HttpError(503,"Nie odczytano ewidencji sprzedaży.");
   return {entries:data};
  }
  if(cmd.op==="inpostConfig"){
   if(!admin||!u)throw new HttpError(403,"Brak uprawnień.");
   const config:InPostConfig={token:cmd.token,organization:cmd.organization};
   const test=cmd.test!==false;
   if(test){
    const t=await inpostTest(config).catch(()=>({ok:false,detail:"Brak odpowiedzi."}));
    if(!t.ok)throw new HttpError(409,"InPost nie potwierdził dostępu: "+t.detail);
   }
   const {error}=await s.rpc("tnb_inpost_save",{p_token:cmd.token,p_organization:cmd.organization,p_rev:cmd.revision});
   if(error)throw new HttpError(409,"Nie zapisano. Odśwież panel i sprawdź wersję.");
   return {ok:true};
  }
  if(cmd.op==="inpost"){
   if(!admin||!u)throw new HttpError(403,"Brak uprawnień.");
   // Ręczne zlecenie InPost z panelu admin (parcel) dla danego zamówienia.
   const {data:o}=await s.from("tnb_cart_orders").select("parcel,stage,delivery,buyer,email,receipt_no,seller").eq("id",cmd.id).eq("is_test",false).maybeSingle();
   if(!o||o.stage!=="paid")throw new HttpError(409,"Zamówienie nie jest opłacone.");
   const {data:cfg}=await s.from("tnb_cart_settings").select("inpost").eq("id",true).maybeSingle();
   const inpostKey=cfg?.inpost?.key;
   if(!inpostKey)throw new HttpError(409,"InPost nie skonfigurowany. Ustaw token w panelu.");
   const {data:cred}=await s.rpc("tnb_inpost_get",{k:inpostKey});
   if(!cred?.token||!cred?.organization)throw new HttpError(503,"Nie odczytano danych InPost z Vault.");
   const config:InPostConfig={token:cred.token,organization:cred.organization};
   const d=o.delivery as {pickup?:boolean;method:string;street?:string;city?:string;code?:string;point?:string;phone?:string};
   if(!d.phone)throw new HttpError(409,"W zamówieniu brakuje telefonu odbiorcy — InPost go wymaga. Uzupełnij i ponów.");
   const result=await inpostCreateShipment(config,{
     orderId:cmd.id,orderNumber:"TNB-"+o.receipt_no,email:o.email,
     phone:d.phone,firstName:(o.buyer||"Klient").split(" ")[0],
     lastName:(o.buyer||"").split(" ").slice(1).join(" ")||"TNB",
     street:d.street||"",city:d.city||"",code:(d.code||"").replace("-",""),
     point:d.point||null,pickup:d.pickup??/^odbiór osobisty/i.test(d.method||"")
   }).catch(()=>({ok:false,reason:"network_error"}as const));
   if(!result.ok)throw new HttpError(503,"InPost nie utworzył przesyłki: "+result.reason);
   const now=new Date().toISOString();
   const parcel=[...(o.parcel||[]),{at:now,label:"Nadanie",carrier:"InPost",number:result.trackingNumber}];
   const token=createFreeMaterialToken();
   const {data:updated}=await s.from("tnb_cart_orders").update({parcel,operator_id:u.id,token_hash:await hashFreeMaterialToken(token),token_until:new Date(Date.now()+604800000).toISOString(),mail_status:"pending"})
    .eq("id",cmd.id).eq("stage","paid").select(officeFields).maybeSingle();
   if(!updated)throw new HttpError(409,"Nie zapisano. Sprawdź status zamówienia.");
   const sale=updated as unknown as Sale;
   await sendShippedNotice(s,sale,token,result.trackingNumber,result.trackingUrl,"InPost");
   return {ok:true,trackingNumber:result.trackingNumber,trackingUrl:result.trackingUrl};
  }
  if(cmd.op==="taxSetup"){
   if(!admin||!u)throw new HttpError(403,"Brak uprawnień do konfiguracji faktur.");
   if(cmd.enabled&&!Object.values(cmd.rates).some(Boolean))throw new HttpError(400,"Wybierz stawki VAT produktów.");
   if(cmd.enabled&&Object.values(cmd.rates).includes("zw")&&!cmd.basis)throw new HttpError(400,"Wpisz podstawę zwolnienia z VAT.");
   const {data,error}=await s.from("tnb_cart_settings").update({billing_config:{enabled:cmd.enabled,rates:cmd.rates,basis:cmd.basis,approvedBy:u.id},revision:cmd.revision+1}).eq("id",true).eq("revision",cmd.revision).select("revision").maybeSingle();
   if(error||!data)throw new HttpError(409,"Nie zapisano stawek. Odśwież ustawienia i sprawdź wersję.");
   return data;
  }
  if(cmd.op==="invoice"){
   if(!admin||!u)throw new HttpError(403,"Wystawienie faktury wymaga uprawnień superadministratora.");
   const {data:o,error}=await s.from("tnb_cart_orders").select("billing,total,lines,seller,delivery,documents,created_at,stage,paid_on").eq("id",cmd.id).eq("is_test",false).single();
   if(error||!o)throw new HttpError(409,"Nie odczytano zamówienia. Odśwież listę.");
   if(o.billing?.kind==="company")throw new HttpError(409,"Zamówienie firmowe wymaga faktury dla firmy.");
   const {total,lines,seller,delivery,documents}=o;
   if(!["paid","shipped"].includes(o.stage)||!o.paid_on||total<=0)throw new HttpError(409,"Fakturę możesz wystawić po potwierdzeniu wpłaty.");
   const pl=(date:Date)=>date.toLocaleDateString("sv-SE",{timeZone:"Europe/Warsaw"});
   const day=new Date(cmd.sale+"T12:00:00Z");
   if(!Number.isFinite(day.getTime())||pl(day)!==cmd.sale||cmd.sale>pl(new Date())||cmd.sale<pl(new Date(o.created_at)))throw new HttpError(400,"Data sprzedaży musi przypadać między dniem zamówienia a dzisiaj.");
   if(!seller?.nip||!seller.address||!seller.name||sellerIssues(seller,"")["nip"])throw new HttpError(409,"W zamówieniu brakuje prawidłowych danych sprzedawcy z NIP.");
   if(cmd.rates.includes("zw")&&!cmd.basis)throw new HttpError(400,"Wpisz podstawę zwolnienia z VAT.");
   const items=[...lines,...(delivery?.fee?[{name:"Dostawa · "+delivery.method,qty:1,price:delivery.fee}]:[])];
   if(items.length!==cmd.rates.length)throw new HttpError(400,"Wybierz stawkę VAT dla każdej pozycji i płatnej dostawy.");
   const rows=items.map(({name,qty,price},i)=>{
    const gross=qty*price,rate=cmd.rates[i],vat=rate==="zw"?0:Math.round(gross*Number(rate)/(100+Number(rate)));
    return {name,qty,price,gross,rate,vat,net:gross-vat};
   });
   if(rows.reduce((sum,r)=>sum+r.gross,0)!==total)throw new HttpError(409,"Suma pozycji nie zgadza się z wpłatą.");
   const payload={seller:{name:seller.name,address:seller.address,nip:seller.nip},buyer:cmd.buyer,address:cmd.address,sale:cmd.sale,rows,total,basis:cmd.basis};
   const result=await s.rpc("tnb_issue_consumer",{p_admin:u.id,p_order:cmd.id,p_payload:payload,p_expected:{total,lines,seller,delivery,documents}});
   if(result.error)throw new HttpError(503,"Brak potwierdzenia wystawienia. Sprawdź dokumenty zamówienia przed ponowieniem.");
   if(!result.data)throw new HttpError(409,"Zamówienie zmieniło się lub ma już fakturę. Odśwież listę.");
   // Powiadomienie o fakturze (order_invoice) — wysyłane po wystawieniu dokumentu.
   const token=createFreeMaterialToken();
   const {data:invOrder}=await s.from("tnb_cart_orders").select(officeFields).eq("id",cmd.id).eq("is_test",false).maybeSingle();
   if(invOrder){
    await s.from("tnb_cart_orders").update({token_hash:await hashFreeMaterialToken(token),token_until:new Date(Date.now()+604800000).toISOString(),mail_status:"pending"}).eq("id",cmd.id);
    const sale=invOrder as unknown as Sale;
    const invoiceNumber=result.data as string;
    const invoiceLink="https://tatanabacznosci.pl/biblioteka#odbior="+token+"&faktura=1";
    await sendInvoiceNotice(s,sale,token,invoiceNumber,invoiceLink).catch(()=>null);
   }
   return {ok:true};
  }
  if(cmd.op==="gateway"||cmd.op==="parcel"||cmd.op==="document"){
   if(!admin||!u)throw new HttpError(403,"Brak uprawnień.");
   if(cmd.op==="gateway"){
    if(cmd.credentials){
      const {p,api}=adapter(cmd.g,cmd.credentials);
      const ok=await api.test(p).catch(()=>null);
      if(!ok?.ok) throw new HttpError(409,"Operator nie potwierdził dostępu. Sprawdź dane produkcyjne.");
      const {error}=await s.rpc("tnb_gateway_save",{g:cmd.g,credentials:cmd.credentials,rev:cmd.revision});
      if(error)throw new HttpError(409,"Nie zapisano. Odśwież panel.");
    }else{
      const {data:c}=await s.from("tnb_cart_settings").select("gateways").eq("id",true).single();
      if(!c)throw new HttpError(409,"Błąd ustawień.");
      delete c.gateways[cmd.g];
      const {error}=await s.from("tnb_cart_settings").update({gateways:c.gateways,revision:cmd.revision+1}).eq("id",true).eq("revision",cmd.revision).select("revision").single();
      if(error)throw new HttpError(409,"Odśwież panel.");
    }
    await logEvent(s,{type:"cart_gateway",actor:u.id,objectKind:"payment",objectId:cmd.g,result:"ok"});
    return {ok:true};
   }
   const {data:o}=await s.from("tnb_cart_orders").select("stage,parcel,delivery,documents").eq("id",cmd.id).eq("is_test",false).single();
   if(!o||!["paid","shipped","refunded"].includes(o.stage))throw new HttpError(409,"Sprawdź wpłatę.");
   const at=new Date().toISOString();
   if(cmd.op==="document"){
    if(o.documents.some((d:{type:string;number:string})=>d.type===cmd.type&&(cmd.type!=="Korekta"||d.number===cmd.number)))throw new HttpError(409,"Ten dokument jest już przypisany do zamówienia.");
    const {error}=await s.from("tnb_cart_orders").update({documents:[...o.documents,{type:cmd.type,number:cmd.number,at}]}).eq("id",cmd.id).eq("documents",JSON.stringify(o.documents)).select("id").single();
    if(error)throw new HttpError(409,"Nie zapisano dokumentu.");
    await logEvent(s,{type:"cart_document",actor:u.id,objectKind:"payment",objectId:cmd.id,result:"ok"});
    return {ok:true};
   }
   const pickup=o.delivery?.pickup??/^odbiór osobisty/i.test(o.delivery?.method||"");
   const phases=pickup?["Przygotowanie","Gotowe do odbioru","Odebrano osobiście"]:steps;
   const notify=!pickup&&cmd.index===2;
   if(!o.delivery||o.stage==="refunded"||cmd.index!==o.parcel.length||!phases[cmd.index])throw new HttpError(409,"Odśwież status przesyłki.");
   const {carrier,number}=notify?cmd:o.parcel.at(-1)??{};
   if(notify&&(!carrier||!number))throw new HttpError(400,"Podaj przewoźnika i numer.");
   const token=createFreeMaterialToken();
   const {data}=await s.from("tnb_cart_orders").update({operator_id:u.id,parcel:[...o.parcel,{at,label:phases[cmd.index],carrier,number}],...(notify?{stage:"shipped",token_hash:await hashFreeMaterialToken(token),token_until:new Date(Date.now()+604800000).toISOString(),mail_status:"pending"}:{})})
    .eq("id",cmd.id).eq("stage",o.stage).eq("parcel",JSON.stringify(o.parcel)).select(officeFields).single();
   if(!data)throw new HttpError(409,"Nie zapisano zmiany.");
   return notify?sendOrder(s,data as unknown as Sale,token,"shipped"):{ok:true};
  }
  if(cmd.op==="file"){
    let query=s.from("tnb_cart_orders").select("lines").eq("id",cmd.order).eq("is_test",false).in("stage",["paid","shipped"]);
    if(cmd.token)query=query.eq("token_hash",await hashFreeMaterialToken(cmd.token)).gt("token_until",new Date().toISOString());
    else if(u)query=query.eq("user_id",u.id);
    else throw new HttpError(401,"Zaloguj się lub otwórz link z wiadomości.");
    const {data:order}=await query.maybeSingle();
    if(!order?.lines?.some((l:Goods)=>!l.physical&&l.id===cmd.item)) throw new HttpError(403,"Brak pozycji.");
    if(examples[cmd.item])return {text:examples[cmd.item]};
    const {data:file}=await s.from("library_item_content").select("file_path,file_name").eq("item_id",cmd.item).eq("watermark_status","ready").maybeSingle();
    if(!file?.file_path?.startsWith("files/"+cmd.item+"/")) throw new HttpError(404,"Brak pliku.");
    const {data:signed}=await s.storage.from(BUCKET).createSignedUrl(file.file_path,300,{download:file.file_name||"TnB.pdf"});
    if(!signed) throw new HttpError(503,"Plik niedostępny.");
    return {url:signed.signedUrl};
  }
  if(cmd.op==="merchant"||cmd.op==="settle"){
    if(!admin||!u)throw new HttpError(403,"Brak uprawnień.");
    if(cmd.op==="merchant"){
      const problems=sellerIssues(cmd.merchant,cmd.blik);
      if(cmd.active&&!cmd.ack)problems["ack"]="Potwierdź dane do sprzedaży.";
      if(cmd.active&&Object.keys(problems).length)throw new HttpError(400,Object.values(problems).join(" "));
      if(cmd.active){
        const {settings}=await notificationContext(s);
        await loadSmtpFromVault(()=>s.rpc("tnb_smtp_get_config"));
        if(!smtpConfig().configured)throw new HttpError(409,"Uzupełnij konfigurację SMTP w ustawieniach poczty.");
        if(settings?.delivery_mode!=="live")throw new HttpError(409,"Włącz rzeczywistą wysyłkę wiadomości w ustawieniach poczty.");
        if(!EMAIL.test(settings.notification_recipient||""))throw new HttpError(409,"Podaj poprawny adres odbiorcy powiadomień administratora.");
      }
      const {data,error}=await s.from("tnb_cart_settings").update({blik:cmd.blik,merchant:cmd.merchant,sales_open:cmd.active,revision:cmd.revision+1})
        .eq("id",true).eq("revision",cmd.revision).select("revision").maybeSingle();
      if(error)throw new HttpError(503,"Baza nie potwierdziła zapisu danych sprzedawcy. Odśwież i sprawdź stan przed ponowieniem.");
      if(!data)throw new HttpError(409,"Ustawienia zmieniły się podczas edycji. Odśwież dane i porównaj zmiany.");
      return data;
    }
    const transition:Record<string,string[]>={paid:["pending"],cancelled:["pending"],shipped:["paid"],refunded:["paid","shipped"]};
    if(cmd.action!=="resend"&&!transition[cmd.action]?.includes(cmd.expected))throw new HttpError(409,"Nieprawidłowa zmiana statusu.");
    if(cmd.action==="paid"&&cmd.bank.length<4)throw new HttpError(400,"Podaj numer operacji z banku.");
    const token=createFreeMaterialToken();
    const update={operator_id:u.id,...(cmd.action==="paid"||cmd.action==="resend"?{token_hash:await hashFreeMaterialToken(token),token_until:new Date(Date.now()+604800000).toISOString(),mail_status:"pending"}:{}),
      ...(cmd.action==="resend"?{}:{stage:cmd.action}),...(cmd.action==="paid"?{paid_on:new Date().toISOString(),bank_ref:cmd.bank}:{})};
    let order=s.from("tnb_cart_orders").update(update).eq("id",cmd.id).eq("total",cmd.total).eq("is_test",false).eq("stage",cmd.expected);
    if(cmd.action==="shipped")throw new HttpError(409,"Zmień status paczki.");
    if(cmd.action==="paid")order=order.in("payment",["bank","blik"]);
    if(cmd.action==="cancelled")order=order.is("gateway_ref",null);
    const {data,error}=await order.select(officeFields).maybeSingle();
    if(error||!data)throw new HttpError(409,"Nie zapisano. Sprawdź status, kwotę i unikalny numer operacji.");
    if(cmd.action==="paid"){
      const result=await sendOrder(s,data as unknown as Sale,token,"paid");
      // Automatyczne zlecenie InPost dla opłaconych zamówień fizycznych (nieblokujące).
      const sale=data as unknown as Sale;
      const inpost=await autoInpostShip(s,sale.id,"TNB-"+sale.receipt_no,sale.email,sale.buyer,sale.delivery,sale.seller).catch(()=>null);
      if(inpost?.trackingNumber)await sendShippedNotice(s,sale,token,inpost.trackingNumber,inpost.trackingUrl,"InPost").catch(()=>null);
      // Sprawdź, czy trigger tnb_book_payment wystawił fakturę automatycznie.
      const {data:inv}=await s.from("tnb_consumer_invoices").select("serial_no,year_pl").eq("order_id",sale.id).maybeSingle();
      if(inv){
       const invoiceNumber=`TNB/K/${inv.year_pl}/${inv.serial_no}`;
       const invoiceLink="https://tatanabacznosci.pl/biblioteka#odbior="+token+"&faktura=1";
       await sendInvoiceNotice(s,sale,token,invoiceNumber,invoiceLink).catch(()=>null);
      }
      return result;
    }
    return cmd.action==="resend"?sendOrder(s,data as unknown as Sale,token,crypto.randomUUID()):{ok:true};
  }
  if (cmd.op==="configure" || cmd.op==="manage") {
    if(!admin) throw new HttpError(403,"Brak uprawnień.");
    if(cmd.op==="configure") {
      if(cmd.methods.some(m=>m.point&&(m.pickup??m.id==="pickup")))throw new HttpError(400,"Odbiór osobisty nie wymaga numeru punktu. Wyłącz jedną z tych opcji.");
      if(new Set(cmd.methods.map(m=>m.id)).size!==cmd.methods.length) throw new HttpError(400,"Powtórzona metoda.");
      const {data,error}=await s.from("tnb_cart_settings").update({methods:cmd.methods,revision:cmd.revision+1})
        .eq("id",true).eq("revision",cmd.revision).select("revision").maybeSingle();
      if(error||!data) throw new HttpError(409,"Odśwież ustawienia przed ponownym zapisem.");
      return data;
    }
  }
  const {data:cfg}=await s.from("tnb_cart_settings").select("methods,revision,merchant,goods,sales_open,blik,gateways,inpost,placement,billing_config").eq("id",true).single();
  if(!cfg) throw new HttpError(503,"Nie można odczytać dostaw.");
  if(cmd.op==="manage"){
    let query=s.from("tnb_cart_orders").select(officeFields).eq("is_test",false).order("created_at",{ascending:false});
    if(cmd.record) query=query.eq("id",cmd.record);
    const {data,error}=await query.limit(200);
    const {data:totals,error:problem}=await s.rpc("tnb_transfer_totals");
    if(error||problem)throw new HttpError(503,"Nie można wczytać rozliczeń.");
    const {data:books}=await s.from("library_items").select("id,title").eq("status","published").eq("access","premium").eq("purchasable",true);
    return {...cfg,goods:await pictures(z.array(stockInput).parse(cfg.goods)),gateways:Object.keys(cfg.gateways),books:books??[],orders:data,totals};
  }
  const methods=z.array(shipOption).parse(cfg.methods).filter(m=>m.enabled);
  const products: Goods[]=[];
  for(const p of z.array(stockInput).parse(cfg.goods)) if(p.enabled)products.push({...p,extra:true,physical:!examples[p.id],sample:false});
  const {data:books,error}=await s.from("library_items").select("id,title,price_amount,status,slug,summary,cover_url,updated_at,sector,activity,access,purchasable")
    .eq("status","published");
  if(error) throw new HttpError(503,"Błąd katalogu.");
  for(const p of books ?? []) if(p.status==="published" && !p.slug.startsWith("tnb-test-") && ((p.access==="premium"&&p.purchasable&&p.price_amount>=100)||(cmd.op==="catalog"&&p.sector==="shop"&&p.access!=="premium")))
    products.push({sector:p.sector??"library",activity:p.activity??"business",access:p.access,id:p.id,name:p.title,slug:p.slug,description:p.summary,imageUrl:p.cover_url?Deno.env.get("SUPABASE_URL")+"/functions/v1/tnb-assets?kind=library&id="+p.id+"&v="+encodeURIComponent(p.updated_at):"",price:p.price_amount??0,physical:false,stock:1,sample:p.status==="draft"});
  if(cmd.op==="catalog") return {products:await pictures(products),methods,options:["bank",...(cfg.blik?["blik"]:[]),...Object.keys(cfg.gateways??{})],revision:cfg.revision,active:cfg.sales_open,seller:cfg.sales_open?{...cfg.merchant,account:""}:null};
  if(cmd.op!=="checkout") throw new HttpError(400,"Brak operacji.");
  if(!cfg.sales_open||!cfg.merchant||cfg.revision!==cmd.revision)throw new HttpError(409,"Sprzedaż niedostępna lub zmieniono ofertę. Odśwież koszyk.");
  if(new Set(cmd.lines.map(l=>l.id)).size!==cmd.lines.length) throw new HttpError(400,"Powtórzona pozycja.");
  const lines=cmd.lines.map(l=>{
    const p=products.find(x=>x.id===l.id);
    if(!p||p.price!==l.price||p.stock<l.qty) throw new HttpError(409,"Cena lub dostępność uległa zmianie. Odśwież koszyk.");
    const line={...p,qty:l.qty}; delete line.image;delete line.imageUrl;delete line.description;delete line.slug;return line;
  });
  if(cmd.payment==="blik"&&!cfg.blik)throw new HttpError(409,"BLIK niedostępny.");
  const online=cmd.payment==="payu"||cmd.payment==="p24"?cmd.payment:null;
  if(online&&!cfg.gateways[online])throw new HttpError(409,"Operator niedostępny.");
  if(lines.some(l=>!l.physical)&&!cmd.instant)throw new HttpError(400,"Potwierdź zgodę.");
  const ebooks=lines.filter(l=>!l.physical&&!examples[l.id]);
  if(ebooks.length){
    if(!cmd.instant)throw new HttpError(400,"Potwierdź zgodę na dostarczenie pliku.");
    const {data:files}=await s.from("library_item_content").select("item_id,file_path").in("item_id",ebooks.map(l=>l.id)).eq("watermark_status","ready");
    if(!ebooks.every(l=>files?.some(f=>f.item_id===l.id&&f.file_path?.startsWith("files/"+l.id+"/"))))throw new HttpError(409,"Plik jest chwilowo niedostępny.");
  }
  const physical=lines.some(l=>l.physical);
  const method=methods.find(m=>m.id===cmd.address?.method);
  if(physical && (!cmd.address || !method || cfg.revision!==cmd.revision || (method.point && !cmd.address.point)))
    throw new HttpError(409,"Sprawdź adres i aktualną metodę dostawy.");
  const pickup=method?.pickup??method?.id==="pickup";
  if(physical&&!pickup&&cmd.address){
    if(cmd.address.street.length<3)throw new HttpError(400,"Uzupełnij ulicę i numer budynku.");
    if(!/^\d{2}-\d{3}$/.test(cmd.address.code))throw new HttpError(400,"Kod pocztowy wpisz w formacie 00-000.");
    if(cmd.address.city.length<2)throw new HttpError(400,"Uzupełnij miejscowość.");
  }
  const delivery=physical && method ? {...(pickup?{street:"",code:"",city:"",point:"",phone:""}:cmd.address),pickup,method:method.name,fee:method.fee} : null;
  const total=lines.reduce((v,l)=>v+l.price*l.qty,0)+(delivery?.fee??0);
  if((total===0)!==(cmd.payment==="free")||total===0&&lines.some(l=>!l.physical)||cmd.total!==total || total>100000000) throw new HttpError(409,"Sprawdź sumę koszyka.");
  const billing=total>0?cmd.billing??null:null;
  if(billing&&billing.kind!=="receipt"){
   if(billing.name.length<3)throw new HttpError(400,"Podaj pełną nazwę nabywcy do faktury.");
   if(billing.address.length<8)throw new HttpError(400,"Uzupełnij adres nabywcy do faktury.");
   if(billing.kind==="company"&&(!billing.nip||sellerIssues({...cfg.merchant,nip:billing.nip},"")["nip"]))throw new HttpError(400,"Sprawdź NIP firmy i jego cyfrę kontrolną.");
   if(billing.kind==="consumer"&&billing.nip)throw new HttpError(400,"Dla faktury z NIP wybierz firmę.");
  }
  const ip=await hashIp(req.headers.get("cf-connecting-ip") || req.headers.get("x-forwarded-for")?.split(",")[0] || null);
  const recent=()=>s.from("tnb_cart_orders").select("id",{count:"exact",head:true}).gte("created_at",new Date(Date.now()-3600000).toISOString());
  for(const check of [recent().eq("email",cmd.email),...(ip?[recent().eq("ip_hash",ip)]:[])]){
    const r=await check;
    if(r.error || (r.count??0)>=10) throw new HttpError(429,"Limit prób. Spróbuj później.");
  }
  const token=createFreeMaterialToken();
  const {data:o,error:err}=await s.from("tnb_cart_orders").insert({request_id:cmd.request,account_requested:!u&&cmd.createAccount,user_id:u?.id??null,
    email:cmd.email,buyer:cmd.buyer,delivery,total,lines,ip_hash:ip,token_hash:await hashFreeMaterialToken(token),
    token_until:new Date(Date.now()+604800000).toISOString(),payment:cmd.payment,gateway_key:online?cfg.gateways[online]:null,is_test:false,stage:"pending",seller:cfg.merchant,config_version:cfg.revision,
    billing,rules:{billing:cfg.billing_config,terms:cfg.merchant.terms,accepted:true,instant:cmd.instant,at:new Date().toISOString()}}).select(officeFields).single();
  if(err||!o) throw new HttpError(409,"Sprawdź poprzednie potwierdzenie i dostępność produktów. Nie ponowiono zamówienia.");
  const sale=o as unknown as Sale;
  let redirect="";
  if(online){
   const {p,api}=await account(s,online,cfg.gateways[online]);
   const start=await api.create(p,{orderId:sale.id,orderNumber:"TNB-"+sale.receipt_no,amount:total,currency:"PLN",email:cmd.email,name:cmd.buyer,description:"TnB • "+sale.receipt_no,customerIp:req.headers.get("x-forwarded-for")?.split(",")[0]?.trim()||"",returnUrl:"https://tatanabacznosci.pl/biblioteka#powrot-z-platnosci",notifyUrl:Deno.env.get("SUPABASE_URL")+"/functions/v1/tnb-library-delivery?gateway="+online+"&order="+sale.id}).catch(()=>null);
   if(start?.ok&&/^https:\/\/secure\.(payu\.com|przelewy24\.pl)\//i.test(start.redirectUrl)){
     const {error}=await s.from("tnb_cart_orders").update({gateway_ref:start.providerRef,payment_url:start.redirectUrl}).eq("id",sale.id).select("id").single();
     if(!error)redirect=start.redirectUrl;
   }
  }
  const [result]=await Promise.all([sendOrder(s,sale,token,"first"),!u&&cmd.createAccount?invite(s,cmd.email).catch(()=>console.error("Checkout invitation failed")):null]);
  return {...result,accountRequested:!u&&cmd.createAccount,redirect,payment:cmd.payment};
}

async function invite(s:Db, email:string) {
  const {error}=await s.auth.admin.inviteUserByEmail(email,{redirectTo:"https://tatanabacznosci.pl/reset-password"});
  if(error && !["email_exists","user_already_exists"].includes(error.code??"")) console.error("Library invite unavailable",error.status);
}
const RequestSchema = z.discriminatedUnion("action", [
  z.object({ action: z.literal("myFreeMaterials") }),
  z.object({ action: z.literal("myFreeFile"), data: z.object({ id: z.string().uuid() }) }),
  z.object({ action: z.literal("requestFreeMaterial"), data: z.object({
    slug: z.string().max(120),
    firstName: Name("Podaj imię."),
    lastName: Name("Podaj nazwisko.", 80),
    email: z.string().trim().toLowerCase().email("Podaj poprawny adres e-mail.").max(254),
    consent: z.literal(true, { errorMap: () => ({ message: "Zaakceptuj informację o przetwarzaniu danych." }) }),
    createAccount: z.boolean().default(false),
    website: z.string().max(0).optional().default(""),
    elapsedMs: z.number().int().nonnegative()
  }) }),
  z.object({ action: z.literal("redeemFreeMaterial"), data: z.object({ token: z.string().min(20).max(100) }) }),
  z.object({ action: z.literal("adminListLibraryRequests"), data: z.object({
    itemId: z.string().uuid().nullable().default(null),
    email: z.string().trim().max(100).default(""),
    mode: z.enum(["direct", "form_download", "email"]).nullable().default(null),
    status: z.string().max(20).nullable().default(null)
  }) }),
  z.object({ action: z.literal("adminEraseLibraryRequest"), data: z.object({ id: z.string().uuid() }) })
]);
async function handle(s: Db, req: Request, raw: unknown) {
  if(raw && typeof raw==="object" && "action" in raw && raw.action==="basket" && "data" in raw) return cart(s,req,raw.data);
  const input = RequestSchema.parse(raw);
  if (input.action === "myFreeMaterials" || input.action === "myFreeFile") {
    const user = await member(s, req);
    if (!user) throw new HttpError(401, "Zaloguj się ponownie.");
    const base = () => s.from("library_requests").select("item_id,created_at")
      .neq("status", "cancelled").order("created_at", { ascending: false });
    const mine = await base().eq("user_id", user.id);
    const guest = user.email_confirmed_at && user.email
      ? await base().is("user_id", null).eq("email", user.email.toLowerCase()).or("downloaded_at.not.is.null,account_requested.eq.true") : null;
    if (mine.error || guest?.error) throw new HttpError(500, "Błąd odczytu kolekcji.");
    const ids = [...new Set([...(mine.data ?? []), ...(guest?.data ?? [])].map(r => r.item_id))];
    if (!ids.length && input.action === "myFreeMaterials") return [];
    if (input.action === "myFreeFile" && !ids.includes(input.data.id)) throw new HttpError(403, "Brak dostępu.");
    const { data: items, error } = await s.from("library_items").select("id,title")
      .eq("status", "published").eq("access", "public").in("id", ids);
    if (error) throw new HttpError(500, "Błąd odczytu materiałów.");
    if (input.action === "myFreeMaterials") return items ?? [];
    const id = input.data.id;
    if (!items?.some(i => i.id === id)) throw new HttpError(404, "Materiał niedostępny.");
    const { data: file } = await s.from("library_item_content").select("file_path,file_name")
      .eq("item_id", id).eq("watermark_status", "ready").maybeSingle();
    if (!file?.file_path) throw new HttpError(404, "Brak pliku.");
    const { data: signed } = await s.storage.from(BUCKET).createSignedUrl(file.file_path, 300, { download: file.file_name || "TnB.pdf" });
    if (!signed) throw new HttpError(503, "Plik niedostępny.");
    return { url: signed.signedUrl };
  }
  if (input.action === "requestFreeMaterial") {
    const data = input.data;
    const { data: item } = await s.from("library_items").select("id,title,summary,access,status,free_delivery").eq("slug", data.slug).maybeSingle();
    const mode = resolveFreeMaterialMode(item);
    if (!item || !mode) throw new HttpError(400, "Ten materiał nie jest dostępny przez formularz.");
    if (isBotSubmission(data.website, data.elapsedMs)) {
      if (mode === "email") return { mode };
      throw new HttpError(400, "Spróbuj ponownie za chwilę.");
    }
    const { data: content } = await s.from("library_item_content").select("file_path").eq("item_id", item.id).maybeSingle();
    if (!content?.file_path) throw new HttpError(409, "Materiał jest chwilowo niedostępny.");
    const ip = req.headers.get("cf-connecting-ip") ?? req.headers.get("x-forwarded-for")?.split(",")[0]?.trim() ?? null;
    const ipHash = await hashIp(ip);
    if (ipHash) {
      const { count, error } = await s.from("library_requests").select("id", { count: "exact", head: true }).eq("ip_hash", ipHash).gte("created_at", new Date(Date.now() - 60 * 60_000).toISOString());
      if (error) throw new HttpError(500, "Nie udało się przyjąć zgłoszenia.");
      if ((count ?? 0) >= 10) throw new HttpError(429, "Wysłano zbyt wiele zgłoszeń. Spróbuj ponownie później.");
    }
    const since = new Date(Date.now() - 10 * 60_000).toISOString();
    const user = await member(s, req);
    const previous = s.from("library_requests").select("id,notification_status").neq("status", "cancelled").eq("item_id", item.id).eq("email", data.email).eq("mode", mode).gte("created_at", since).limit(1);
    const { data: recent } = await (user ? previous.eq("user_id", user.id) : previous.is("user_id", null)).maybeSingle();
    const token = createFreeMaterialToken(), expires = new Date(Date.now() + FREE_MATERIAL_TTL_HOURS[mode] * 3600_000).toISOString();
    if (recent) {
      if (!user && data.createAccount) {
        const {data:claimed}=await s.from("library_requests").update({account_requested:true}).eq("id",recent.id).eq("account_requested",false).select("id").maybeSingle();
        if(claimed) await invite(s,data.email).catch(()=>console.error("Invite unavailable"));
      }
      if (mode === "email") return { mode };
      const { error } = await s.from("library_requests").update({ browser_token_hash: await hashFreeMaterialToken(token), updated_at: new Date().toISOString() }).eq("id", recent.id);
      if (error) throw new HttpError(500, "Nie udało się odświeżyć linku pobierania.");
      return { mode, token, mailed: recent.notification_status === "sent", linked: !!user };
    }
    const now = new Date().toISOString();
    const mailToken = mode === "email" ? token : createFreeMaterialToken();
    const { data: row, error } = await s.from("library_requests").insert({
      item_id: item.id, item_title: item.title, mode, status: mode === "email" ? "pending_send" : "download_ready",
      first_name: data.firstName, last_name: data.lastName, email: data.email, consent_text: FREE_CONSENT_TEXT,
      account_requested: !user && data.createAccount, user_id: user?.id ?? null, browser_token_hash: mode === "form_download" ? await hashFreeMaterialToken(token) : null,
      privacy_version: PRIVACY_VERSION, consent_at: now, token_hash: await hashFreeMaterialToken(mailToken), token_expires_at: expires, ip_hash: ipHash
    }).select("id").single();
    if (error || !row) throw new HttpError(500, "Nie udało się przyjąć zgłoszenia. Spróbuj ponownie.");
    const origin = (Deno.env.get("PUBLIC_SITE_URL") || "https://tatanabacznosci.pl").replace(/\/+$/, "");
    const payload = {
      id: row.id, to: data.email, firstName: data.firstName, title: item.title, summary: item.summary || item.title,
      link: origin + "/biblioteka/pobierz?t=" + mailToken, hours: FREE_MATERIAL_TTL_HOURS[mode]
    };
    const send = (admin: boolean) => dispatchFreeMaterial(s, { ...payload, admin }).catch(() =>
      ({ status: "failed" as const, id: undefined, reason: "dispatch_failed" }));
    const [result, admin] = await Promise.all([send(false), send(true), !user && data.createAccount ? invite(s,data.email).catch(()=>console.error("Invite unavailable")) : null]);
    if (admin.status === "failed") console.error("library admin notice failed", row.id);
    const status = result.status === "sent" ? "sent" : result.status === "simulated" ? "simulated" : result.status === "duplicate" ? "pending_send" : "send_failed";
    await s.from("library_requests").update({
      status: mode === "form_download" ? "download_ready" : status, notification_log_id: result.id ?? null, notification_status: result.status + (result.reason ? ":" + result.reason : ""),
      updated_at: new Date().toISOString()
    }).eq("id", row.id);
    if (mode === "form_download") return { mode, token, mailed: result.status === "sent", linked: !!user };
    return { mode };
  }
  if (input.action === "redeemFreeMaterial") {
    const hash = await hashFreeMaterialToken(input.data.token);
    const { data: request } = await s.from("library_requests").select("id,item_id,token_expires_at,download_count,status")
      .or("token_hash.eq." + hash + ",browser_token_hash.eq." + hash).maybeSingle();
    if (!request || request.status === "cancelled") return { status: "invalid" as const };
    if (isFreeMaterialTokenExpired(request.token_expires_at)) {
      if (request.status !== "downloaded") await s.from("library_requests").update({ status: "expired", updated_at: new Date().toISOString() }).eq("id", request.id);
      return { status: "expired" as const };
    }
    const [{ data: item }, { data: content }] = await Promise.all([
      s.from("library_items").select("title,status,access").eq("id", request.item_id).maybeSingle(),
      s.from("library_item_content").select("file_path,file_name").eq("item_id", request.item_id).maybeSingle()
    ]);
    const publicFilePath = resolveLibraryFilePath(content, "public");
    if (!item || item.status !== "published" || item.access !== "public" || !publicFilePath) return { status: "unavailable" as const };
    const { data: signed, error } = await s.storage.from(BUCKET).createSignedUrl(publicFilePath, 300, { download: content?.file_name ?? "material.pdf" });
    if (error || !signed) return { status: "unavailable" as const };
    const now = new Date().toISOString();
    await s.from("library_requests").update({ status: "downloaded", downloaded_at: now, download_count: request.download_count + 1, updated_at: now }).eq("id", request.id);
    return { status: "ok" as const, url: signed.signedUrl, title: item.title };
  }
  const actor = await requireAdmin(s, req);
  if (input.action === "adminListLibraryRequests") {
    const { error: cleanupError } = await s.from("library_requests").delete().lt("retention_until", new Date().toISOString());
    if (cleanupError) throw new HttpError(500, "Nie udało się wykonać retencji danych.");
    let query = s.from("library_requests").select("id,item_id,item_title,mode,status,user_id,first_name,last_name,email,consent_text,privacy_version,consent_at,token_expires_at,downloaded_at,download_count,notification_status,retention_until,created_at,updated_at")
      .order("created_at", { ascending: false }).limit(300);
    if (input.data.itemId) query = query.eq("item_id", input.data.itemId);
    if (input.data.mode) query = query.eq("mode", input.data.mode);
    if (input.data.status) query = query.eq("status", input.data.status);
    const email = input.data.email.replace(/[%,()*\\]/g, "");
    if (email.length >= 2) query = query.ilike("email", "%" + email + "%");
    const { data, error } = await query;
    if (error) throw new HttpError(500, "Nie udało się pobrać historii.");
    return data ?? [];
  }
  if (input.action === "adminEraseLibraryRequest") {
    const { error } = await s.from("library_requests").update({
      first_name: null, last_name: null, email: null, ip_hash: null, browser_token_hash: null, token_hash: null, status: "cancelled", updated_at: new Date().toISOString()
    }).eq("id", input.data.id);
    await logEvent(s, { type: "library_request_erased", actor: actor.id, objectKind: "library_request", objectId: input.data.id, result: error ? "failed" : "ok" });
    if (error) throw new HttpError(500, "Nie udało się usunąć danych.");
    return { ok: true as const };
  }
  throw new HttpError(400, "Nieznana operacja.");
}
Deno.serve(async (req: Request) => {
  if (req.method === "OPTIONS") return new Response(null, { status: 204, headers: CORS });
  if (req.method !== "POST") return json({ message: "Niedozwolona metoda." }, 405);
  try {
    const url=new URL(req.url);if(url.searchParams.has("gateway"))return await confirmOnline(db(),req,url);
    const s = db(), body = await req.json().catch(() => null);
    return json(await handle(s, req, body));
  } catch (error) {
    const status = error instanceof HttpError ? error.status : error instanceof z.ZodError ? 400 : 500;
    const labels:Record<string,string>={buyer:"Imię i nazwisko (min. 3 znaki dla faktury)",rates:"Stawka VAT",sale:"Data sprzedaży",basis:"Podstawa zwolnienia",consumer:"Potwierdzenie sprzedaży konsumenckiej",email:"Adres e-mail",street:"Ulica i numer",city:"Miejscowość",code:"Kod pocztowy (00-000)",phone:"Telefon odbiorcy",point:"Punkt odbioru",qty:"Liczba sztuk (1–20)",price:"Cena w groszach",name:"Nazwa",stock:"Liczba dostępnych sztuk",fee:"Koszt dostawy",blik:"Telefon BLIK (9 cyfr)",nip:"NIP (10 cyfr)",account:"Rachunek (26 cyfr)",number:"Numer dokumentu lub przesyłki",terms:"Wersja regulaminu",address:"Adres",credentials:"Dane operatora",methods:"Dostawy",goods:"Produkty",revision:"Wersja ustawień",lines:"Pozycje",merchant:"Sprzedawca",accept:"Akceptacja regulaminu",token:"Token InPost API",organization:"ID organizacji InPost"};
    const message = error instanceof z.ZodError ? error.issues.slice(0,6).map(i=>i.path.map(p=>typeof p==="number"?String(p+1):labels[String(p)]||String(p)).join(" · ")+" — "+(i.code==="too_big"?"przekroczono limit "+String(i.maximum):i.code==="too_small"?"wymagane minimum "+String(i.minimum):"uzupełnij lub popraw format")+".").join(" ") : error instanceof Error ? error.message : "Wystąpił błąd serwera.";
    if (status >= 500) console.error("tnb-library-delivery:", message);
    return json({ message }, status);
  }
});
