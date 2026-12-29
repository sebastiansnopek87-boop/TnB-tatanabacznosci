import { catalog } from "@/lib/api/basket";
import {useAuth} from "@/hooks/use-auth";
import { ExtraProducts, AddProduct } from "@/components/tnb/Basket";
import { createFileRoute, Link, useNavigate } from "@tanstack/react-router";
import { zodValidator, fallback } from "@tanstack/zod-adapter";
import { z } from "zod";
import { useQuery } from "@tanstack/react-query";
import { useEffect, useState } from "react";
import { Search, Lock, Crown } from "lucide-react";
import { AiRecommender } from "@/components/library/AiRecommender";
import { PageShell } from "@/components/tnb/PageShell";
import { ACCESS_FILTER, KINDS, accessLabel, coverSrc, fmtDay, listCategories, listLibrary, type Access, type Kind, type LibraryItem } from "@/lib/library";

const searchSchema = z.object({
  q: fallback(z.string(), "").default(""),
  kategoria: fallback(z.string(), "").default(""),
  format: fallback(z.string(), "").default(""),
  dostep: fallback(z.string(), "").default(""),
  sort: fallback(z.string(), "").default(""),
});

const TITLE = "Biblioteka TNB — Tata Na Baczności";
const DESC = "Miejsce, w którym gromadzimy wiedzę, doświadczenia i materiały, do których warto wracać.";

export const Route = createFileRoute("/biblioteka/")({
  validateSearch: zodValidator(searchSchema),
  head: () => ({
    meta: [
      { title: TITLE }, { name: "description", content: DESC },
      { property: "og:title", content: TITLE }, { property: "og:description", content: DESC },
      { property: "og:type", content: "website" }, { name: "twitter:card", content: "summary" },
    ],
  }),
  component: Library,
});

function Library() {
  const {user}=useAuth();
  const [returned,showReturn]=useState(()=>location.hash==="#powrot-z-platnosci");
  useEffect(()=>{if(returned)window.history.replaceState(window.history.state,"",location.pathname+location.search)},[returned]);
  const shop=useQuery({queryKey:["cart-catalog",user?.id],queryFn:catalog});
  const sp = Route.useSearch();
  const navigate = useNavigate({ from: "/biblioteka/" });
  const access = (sp.dostep in ACCESS_FILTER ? sp.dostep : null) as Access | null;
  const kind = (sp.format in KINDS ? sp.format : null) as Kind | null;
  const category = sp.kategoria || null;
  const sort = sp.sort === "az" ? "az" : "newest";
  const [input, setInput] = useState(sp.q);
  const q = sp.q.slice(0, 80);
  type Patch = Partial<{ q: string; kategoria: string; format: string; dostep: string; sort: string }>;
  const set = (p: Patch) => navigate({ search: (prev: typeof sp) => ({ ...prev, ...p }), replace: true });
  const setCategory = (v: string | null) => set({ kategoria: v ?? "" });
  const setAccess = (v: Access | null) => set({ dostep: v ?? "" });
  useEffect(() => { const t = setTimeout(() => { if (input !== sp.q) set({ q: input }); }, 300); return () => clearTimeout(t); }, [input]); // eslint-disable-line react-hooks/exhaustive-deps

  const cats = useQuery({ queryKey: ["library-cats"], queryFn: listCategories });
  const list = useQuery({ queryKey: ["library", q, category, access, kind, sort], queryFn: () => listLibrary({ q, category, access, kind, sort }) });
  const catName = (s: string) => cats.data?.find((c) => c.slug === s)?.name ?? s;
  const hasGoods=!category&&!kind&&shop.data?.products.some(p=>p.sector!=="shop"&&(p.physical||p.extra)&&(!access||(p.price?"premium":"public")===access)&&[p.name,p.description].join(" ").toLowerCase().includes(q.trim().toLowerCase()));
  const [panel,show]=useState<"filters"|"help"|null>(null);
  const applied=[category&&catName(category),access&&ACCESS_FILTER[access],kind&&KINDS[kind],sort==="az"&&"A–Z"].filter(Boolean);
  const filtered = !!(q.trim().length >= 2 || category || access || kind);

  return (
    <PageShell>
      {returned&&<section role="status" className="mx-auto my-6 max-w-2xl space-y-3 rounded-xl border border-gold/40 bg-card p-6">
        <h1 className="font-display text-3xl text-gold">Powrót z płatności</h1>
        <p>Potwierdzenie od operatora może zająć chwilę. Sprawdź najnowszą wiadomość od TnB. Po zaksięgowaniu wpłaty otrzymasz e-mail z dostępem do zamówienia.</p>
        <p>Nie płać ponownie za to samo zamówienie. Jeśli pieniądze zeszły z konta i brakuje potwierdzenia, podaj nam numer zamówienia w wiadomości.</p>
        <div className="flex flex-wrap gap-4 text-gold underline">{user&&<a href="/moje-tnb#zamowienia">Moje zamówienia</a>}<a href="/kontakt">Kontakt</a><button onClick={()=>showReturn(false)}>Zamknij</button></div>
      </section>}
      <div className="mx-auto max-w-[1200px] px-4 pt-4 pb-10 lg:px-14 lg:pt-6">
        <header className="mb-3 flex flex-wrap items-center justify-between gap-2">
          <h1 className="font-display text-3xl font-semibold sm:text-4xl">Biblioteka <span className="text-gold">TNB</span></h1>
          <a className="py-2 text-sm text-gold" href="/sklep">Sklep TnB →</a>
        </header>
        <div className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-2 sm:grid-cols-[minmax(0,1fr)_auto_auto]">
          <label className="relative block min-w-0">
            <span className="sr-only">Szukaj materiałów</span>
            <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
            <input value={input} onChange={(e) => setInput(e.target.value)} maxLength={80} placeholder="Szukaj materiałów…"
              className="w-full rounded-xl border border-border/60 bg-card py-3 pl-10 pr-3 text-base text-foreground placeholder:text-muted-foreground focus:border-gold focus:outline-none" />
          </label>
          <button type="button" className="min-h-12 rounded-xl border border-gold/40 px-3 text-sm text-gold" aria-expanded={panel==="filters"} aria-controls="library-filters" onClick={()=>show(panel==="filters"?null:"filters")}>Filtry{applied.length?" ("+applied.length+")":""} {panel==="filters"?"−":"+"}</button>
          <button type="button" className="col-span-2 min-h-11 text-left text-sm text-gold sm:col-span-1 sm:px-3" aria-controls="library-helper" aria-expanded={panel==="help"} onClick={()=>show(panel==="help"?null:"help")}>Pomóż mi wybrać {panel==="help"?"−":"+"}</button>
        </div>
        <div id="library-helper" hidden={panel!=="help"}><AiRecommender /></div>
        <div id="library-filters" hidden={panel!=="filters"} className="my-2 rounded-xl border border-gold/20 bg-card p-4">
          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4 [&_select]:rounded-lg [&_select]:text-base">
            <label><span className="eyebrow mb-2 block text-muted-foreground">Kategoria</span>
             <select className="min-h-11 w-full border border-border bg-background px-2" value={category??""} onChange={e=>setCategory(e.target.value)}>
              <option value="">Wszystkie kategorie</option>{cats.data?.map(c=><option key={c.slug} value={c.slug}>{c.name}</option>)}
             </select>
            </label>
            <label><span className="eyebrow mb-2 block text-muted-foreground">Dostępność</span>
             <select className="min-h-11 w-full border border-border bg-background px-2" value={access??""} onChange={e=>setAccess((e.target.value||null) as Access|null)}>
              <option value="">Wszystkie</option>{(Object.keys(ACCESS_FILTER) as Access[]).map(a=><option key={a} value={a}>{ACCESS_FILTER[a]}</option>)}
             </select>
            </label>
            <label className="block">
              <span className="eyebrow mb-2 block text-muted-foreground">Format</span>
              <select value={kind ?? ""} onChange={(e) => set({ format: e.target.value })} className="w-full border border-border/60 bg-background px-3 py-2.5 text-sm text-foreground focus:border-gold focus:outline-none">
                <option value="">Każdy format</option>
                {(Object.keys(KINDS) as Kind[]).map((k) => <option key={k} value={k}>{KINDS[k]}</option>)}
              </select>
            </label>
            <label className="block">
              <span className="eyebrow mb-2 block text-muted-foreground">Sortowanie</span>
              <select value={sort} onChange={(e) => set({ sort: e.target.value === "az" ? "az" : "" })} className="w-full border border-border/60 bg-background px-3 py-2.5 text-sm text-foreground focus:border-gold focus:outline-none">
                <option value="newest">Najnowsze</option>
                <option value="az">Alfabetycznie</option>
              </select>
            </label>
          </div>
        </div>

        {(applied.length>0||input)&&<div className="flex flex-wrap items-center gap-x-3 text-sm text-muted-foreground"><span>{applied.join(" · ")}</span><button className="min-h-11 text-gold underline" onClick={()=>{setInput("");void set({q:"",kategoria:"",format:"",dostep:"",sort:""})}}>Wyczyść wszystko</button></div>}
        {hasGoods&&<div className="mt-2"><ExtraProducts digitalOnly={false} access={access??""} search={q}/></div>}
        <div className="mt-3">
          {list.isLoading ? (
            <p className="text-sm text-muted-foreground">Ładowanie materiałów…</p>
          ) : list.error ? (
            <div className="border border-destructive/50 p-5 text-sm text-foreground/80">
              Nie udało się wczytać biblioteki. <button className="text-gold underline" onClick={() => list.refetch()}>Spróbuj ponownie</button>
            </div>
          ) : !list.data?.length ? hasGoods?null:(
            <div className="border border-gold/40 bg-surface-deep p-8 text-center">
              <p className="font-display text-2xl font-semibold uppercase text-foreground">{filtered ? "Brak wyników" : "Biblioteka jest jeszcze pusta"}</p>
              <p className="mt-3 text-sm text-foreground/70">
                {filtered ? "Nie znaleźliśmy materiałów dla wybranych filtrów. Zmień wyszukiwanie lub filtry." : "Pierwsze materiały pojawią się tutaj wkrótce."}
              </p>
            </div>
          ) : (
            <div className="divide-y divide-border/60 border-y border-border/60">
              {list.data.filter(it=>!shop.data?.products.some(p=>p.sector==="shop"&&p.id===it.id)).map((it) => <ItemCard key={it.id} it={it} cat={catName(it.category)} />)}
            </div>
          )}
        </div>
      </div>
    </PageShell>
  );
}

// CTA label reflects only data the catalogue actually has (access + free delivery mode).
function ctaLabel(it: LibraryItem) {
  if (it.access === "public" && (it.free_delivery === "form_download" || it.free_delivery === "email")) return "Odbierz bezpłatny materiał";
  return "Zobacz szczegóły";
}

function ItemCard({ it, cat }: { it: LibraryItem; cat: string }) {
  const img = coverSrc(it);
  return (
    <article className="grid min-w-0 gap-6 py-8 sm:grid-cols-[minmax(0,200px)_minmax(0,1fr)] sm:gap-8 lg:grid-cols-[minmax(0,240px)_minmax(0,1fr)] lg:gap-12 lg:py-10">
      <Link to="/biblioteka/$slug" params={{ slug: it.slug }} aria-hidden tabIndex={-1}
        className="mx-auto block w-full max-w-[240px] self-start border border-gold/30 bg-surface-deep p-2 transition-colors hover:border-gold/70 sm:mx-0 sm:max-w-none">
        {img ? (
          <img src={img} alt="" loading="lazy" className="block h-auto max-h-[360px] w-full object-contain" />
        ) : (
          <div className="flex aspect-[3/4] w-full flex-col items-center justify-center gap-3 border border-gold/20 px-4 text-center">
            <span className="h-px w-10 bg-gold/60" />
            <span className="font-display text-lg font-semibold uppercase leading-tight tracking-[0.08em] text-gold">Biblioteka<br />TNB</span>
            <span className="h-px w-10 bg-gold/60" />
            <span className="eyebrow text-[0.6rem] text-muted-foreground">{KINDS[it.kind]}</span>
          </div>
        )}
      </Link>
      <div className="flex min-w-0 flex-col">
        <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-[0.68rem] uppercase tracking-[0.14em]">
          <span className="text-gold">{cat}</span>
          <span className="inline-flex items-center gap-1 text-muted-foreground">
            {it.access === "premium" ? <Crown className="h-3.5 w-3.5 text-gold" /> : it.access === "members" ? <Lock className="h-3.5 w-3.5" /> : null}
            <span className={it.access === "premium" ? "text-gold" : ""}>{accessLabel(it)}</span>
          </span>
        </div>
        <h2 className="mt-3 break-words font-display text-2xl font-semibold leading-tight text-foreground lg:text-[1.9rem]">{it.title}</h2>
        <p className="mt-2 text-sm text-foreground/70">
          {it.author_name && <span>{it.author_name}</span>}
          {it.author_name && <span className="mx-2 text-gold/60">·</span>}
          <span>{KINDS[it.kind]}</span>
        </p>
        {it.summary && <p className="mt-4 max-w-2xl break-words text-[0.95rem] leading-[1.75] text-foreground/80">{it.summary}</p>}
        <p className="mt-4 text-xs text-muted-foreground">Opublikowano: {fmtDay(it.published_at)}</p>
        <div className="mt-6">
          <Link to="/biblioteka/$slug" params={{ slug: it.slug }}
            className="block w-full bg-gold px-6 py-3 text-center text-[0.7rem] uppercase tracking-[0.14em] text-primary-foreground hover:bg-gold-bright sm:inline-block sm:w-auto">
            {it.access === "premium" ? "Zobacz szczegóły" : ctaLabel(it)}
          </Link>
          {it.access==="premium" && it.purchasable && !!it.price_amount && <AddProduct product={{id:it.id,name:it.title,price:it.price_amount,stock:1,physical:false,sample:false}} />}
        </div>
      </div>
    </article>
  );
}
