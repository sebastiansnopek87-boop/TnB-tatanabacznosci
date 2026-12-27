import { createClient } from "@supabase/supabase-js";
import { corsHeaders } from "npm:@supabase/supabase-js@2.117.2/cors";
import { z } from "zod";

const CORS = new Headers({ ...corsHeaders, "Access-Control-Allow-Origin": "*", "Access-Control-Allow-Methods": "POST, OPTIONS", "Access-Control-Allow-Headers": "authorization, apikey, x-client-info, content-type, x-supabase-api-version", "Access-Control-Max-Age": "86400", "X-Content-Type-Options": "nosniff" });
const RequestSchema = z.object({ action: z.literal("recommendLibrary"), data: z.object({ need: z.string().trim().min(10, "Opisz potrzebę w co najmniej 10 znakach.").max(600) }) });

type CatalogItem = { slug: string; title: string; summary: string; category: string; kind: string; access: string; excerpt: string };
type Recommendation = { article:boolean; slug: string; title: string; reason: string };
type CatalogRow = { slug: string; title: string; summary: string; category: string; kind: string; access: string; library_item_content: { body?: string } | { body?: string }[] | null };

class HttpError extends Error { constructor(public status: number, message: string) { super(message); } }
function json(body: unknown, status = 200) { return Response.json(body, { status, headers: CORS }); }
function secret(...names: string[]): string | null {
  for (const name of names) {
    const raw = Deno.env.get(name);
    if (!raw) continue;
    try { const v = JSON.parse(raw); if (typeof v === "string") return v; if (v && typeof v.default === "string") return v.default; }
    catch { return raw; }
  }
  return null;
}
function db() {
  const url = Deno.env.get("SUPABASE_URL"), key = secret("SUPABASE_SECRET_KEYS", "SUPABASE_SECRET_KEY", "SUPABASE_SERVICE_ROLE_KEY");
  if (!url || !key) throw new HttpError(503, "Nie udało się połączyć z Biblioteką.");
  return createClient(url, key, { auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false } });
}
async function loadCatalog(): Promise<CatalogItem[]> {
  const { data, error } = await db().from("library_items")
    .select("slug,title,summary,category,kind,access,library_item_content(body)")
    .eq("status", "published").order("published_at", { ascending: false }).limit(150);
  if (error) throw new HttpError(500, "Nie udało się wczytać Biblioteki.");
  return ((data ?? []) as unknown as CatalogRow[]).map((row) => {
    const content = row.library_item_content;
    const body = (Array.isArray(content) ? content[0]?.body : content?.body) ?? "";
    const plain = body.replace(/<[^>]+>/g, " ").replace(/\s+/g, " ").trim();
    return {
      slug: row.slug, title: row.title, summary: row.summary ?? "", category: row.category ?? "",
      kind: row.kind, access: row.access, excerpt: row.access === "premium" ? "" : plain.slice(0, 1200)
    };
  });
}
// Translate Polish word families to topic phrases for the English embedding model.
// Only public catalogue metadata can appear in the response.
const concepts:[RegExp,string][]=[
 [/^(syn|cork|dziec|dziek|nastolat|wychow|szkol|rodzic)/,"parenting children"],
 [/^(tata|tato|ojc|ojcz|rodzin)/,"father family"],
 [/^(malzen|zon|mez|partner|zwiaz|relac|blisk)/,"marriage couple relationship"],
 [/^(sluzb|wojsk|zolnier|mundur|cywil)/,"military veteran"],
 [/^(siln|sil[aey]|tward|emoc|placz|bol|slab|lek|zlos|agres|stres|smut|uczuc)/,"emotions strength feelings"],
 [/^(rozmaw|rozmow|kontakt|milcz|sluch|klot|komunik|mow)/,"listening communication"],
 [/^(zmecz|wyczerp|odpocz|niezniszcz|samot|wypal|presj|przeciaz)/,"burnout exhaustion support"],
 [/^(odwag|rozwoj|wybor|decyz|oczekiw|granice)/,"personal growth confidence"],
 [/^(prac|czas|nieobecn|obecn)/,"work life balance"]
];
const words=(s:string)=>s.toLowerCase().replaceAll("ł","l").normalize("NFD").replace(/[\u0300-\u036f]/g,"").split(/[^a-z]+/).filter(w=>w.length>=3&&!["dla","jak","nie","sie","jest","mam","lat","pod","ale","oraz","czy","tak","juz","moj","cos","pomoc","szukam","mnie","chce","moje","moim","potrzebuje"].includes(w));
const topics=(ws:string[])=>concepts.filter(([re])=>ws.some(w=>re.test(w))).map(([,label])=>label);
type Model={run:(modelInput:string,opts:{mean_pool:boolean;normalize:boolean})=>Promise<number[]>};
const runtime=globalThis as unknown as {Supabase?:{ai:{Session:new(name:string)=>Model}}};
let session:Model|undefined;
const cache=new Map<string,number[]>();
async function vector(terms:string[]){
 const phrase=terms.join(", ");
 if(!runtime.Supabase || !phrase)return [];
 if(!cache.has(phrase)){
  session??=new runtime.Supabase.ai.Session("gte-small");
  const v=await session.run(phrase,{mean_pool:true,normalize:true});
  if(cache.size>=128)cache.clear();
  cache.set(phrase,Array.from(v));
 }
 return cache.get(phrase)!;
}
async function recommend(need:string){
 const catalog=await loadCatalog();
 const {data}=await db().from("articles").select("slug,title,excerpt,category").eq("status","published").is("deleted_at",null)
  .lte("published_at",new Date().toISOString()).order("published_at",{ascending:false}).limit(150);
 const docs=[...catalog.map(c=>({...c,article:false})),...(data??[]).map((a:{slug:string;title:string;excerpt:string|null;category:string})=>({...a,article:true,summary:a.excerpt??"",excerpt:""}))];
 const query=words(need), intent=topics(query);
 const minor=/\b(?:[1-9]|1[0-7])\s*(?:lat|rok|lata)\b/i.test(need);
 const ranked=docs.filter(d=>!minor||!/(dorosł|zanim zostanę ojcem)/i.test(d.title)).map(d=>{
   const title=words(d.title), meta=words([d.title,d.category,d.summary].join(" ")), tags=topics(meta);
   const detail=words(d.excerpt);
   const score=intent.reduce((n,t)=>n+(topics(title).includes(t)?5:tags.includes(t)?3:0),0)+
    [...new Set(query)].reduce((n,w)=>n+(title.some(v=>v.startsWith(w.slice(0,5)))?6:meta.includes(w)?2:detail.includes(w)?1:0),0);
   return {d,score,tags};
 }).filter(x=>x.score>0).sort((a,b)=>b.score-a.score).slice(0,5);
 let semantic=false;
 try{
  const v=await vector(intent);
  if(v.length)for(const x of ranked){
   const z=await vector(x.tags);
   if(z.length===v.length){x.score+=4*(z.reduce((sum,n,i)=>sum+n*v[i]!,0)-0.75);semantic=true;}
  }
 }catch{ /* Lexical results stay available if inference is unavailable. */ }
 const items:Recommendation[]=ranked.sort((a,b)=>b.score-a.score).slice(0,3).map(({d})=>({
  article:d.article,slug:d.slug,title:d.title,reason:d.summary.length>180?d.summary.slice(0,177).trim()+"…":d.summary
 }));
 return {items,semantic};
}
Deno.serve(async (req: Request) => {
  if (req.method === "OPTIONS") return new Response(null, { status: 204, headers: CORS });
  if (req.method !== "POST") return json({ message: "Niedozwolona metoda." }, 405);
  try {
    const parsed = RequestSchema.safeParse(await req.json().catch(() => null));
    if (!parsed.success) return json({ message: "Opisz potrzebę w co najmniej 10 znakach." }, 400);
    return json({ ok: true, ...await recommend(parsed.data.data.need) });
  } catch (error) {
    const status = error instanceof HttpError ? error.status : 500;
    const message = error instanceof Error ? error.message : "Nie udało się dobrać materiałów. Spróbuj ponownie.";
    return json({ ok: false, error: message }, status >= 500 ? 200 : status);
  }
});
