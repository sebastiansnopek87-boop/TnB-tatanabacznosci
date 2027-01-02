import { useBrand, brandSrc } from "@/hooks/use-brand-settings";
import { createFileRoute, Link, Outlet, useNavigate, useRouterState } from "@tanstack/react-router";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { getAdminStatus } from "@/lib/api/admin";
import { Button } from "@/components/ui/button";
import { useEffect, useRef, useState } from "react";
import { ChevronDown, ArrowUpRight, ArrowUp, ArrowDown, SlidersHorizontal, Search, Star, PanelLeft, CalendarDays, MessagesSquare, PanelsTopLeft, CreditCard, LayoutDashboard, FileText, Mail, Settings, Menu, X, LogOut, Users } from "lucide-react";
import { errMsg } from "@/components/admin/format";
import { useAuth } from "@/hooks/use-auth";
import { adminGate, isAdminStatus, returnSearch } from "@/lib/access";
import { getMyPermissions } from "@/lib/api/team";
import { canSeeMenuLink } from "@/lib/team-permissions";

export const Route = createFileRoute("/_authenticated/admin")({
  head: () => ({
    meta: [
      { title: "Panel administratora — Tata Na Baczności" },
      { name: "description", content: "Panel administratora Tata Na Baczności." },
      { property: "og:title", content: "Panel administratora — Tata Na Baczności" },
      { property: "og:description", content: "Panel administratora." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
      { name: "robots", content: "noindex, nofollow" },
    ],
  }),
  component: AdminLayout,
});

function AdminLayout() {
  const navigate = useNavigate();
  const qc = useQueryClient();
  const auth = useAuth();
  const userId = auth.user?.id ?? null;
  // Invalidate the cached admin answer when the session changes — including a
  // token refresh after MFA verification — so the panel re-checks access.
  // The token itself is never placed in the cache key.
  useEffect(() => {
    const { data: sub } = supabase.auth.onAuthStateChange((event) => {
      if (event === "TOKEN_REFRESHED" || event === "SIGNED_IN" || event === "MFA_CHALLENGE_VERIFIED") {
        // Invalidate in the background — the panel stays mounted with existing data while the query refetches.
        qc.invalidateQueries({ queryKey: ["admin-status", userId], exact: true });
      }
    });
    return () => { void sub.subscription.unsubscribe(); };
  }, [qc, userId]);
  // The answer is kept per account, so one cached for a previous sign-in in this tab is never reused.
  const { data, error, refetch, isFetching } = useQuery({
    queryKey: ["admin-status", userId], queryFn: getAdminStatus, enabled: auth.status === "signed-in" && !!userId, retry: false,
  });
  const gate = adminGate({ auth: auth.status, userId, status: data, error });


  const pathname = useRouterState({ select: (r) => r.location.pathname });

  const leaving = useRef(false);
  async function signOut() {
    leaving.current = true;
    await qc.cancelQueries();
    qc.clear();
    await supabase.auth.signOut();
    navigate({ to: "/auth", replace: true });
  }

  // Session ended (expired, or signed out in another tab): drop cached admin data and ask to sign in again.
  useEffect(() => {
    if (gate !== "signed-out" || leaving.current) return;
    leaving.current = true;
    qc.clear();
    navigate({ to: "/auth", search: returnSearch(pathname), replace: true });
  }, [gate, navigate, qc, pathname]);

  // MFA required: redirect to /auth with admin flag, without signing out.
  useEffect(() => {
    if (gate !== "mfa-required" || leaving.current) return;
    navigate({ to: "/auth", search: { ...returnSearch(pathname), admin: true }, replace: true });
  }, [gate, navigate, pathname]);

  if (gate === "checking" || gate === "signed-out") return <div role="status" className="p-10 text-muted-foreground">Sprawdzanie uprawnień…</div>;
  if (gate === "mfa-required") return <div role="status" className="p-10 text-muted-foreground">Wymagane uwierzytelnienie dwuskładnikowe. Przekierowanie…</div>;
  if (gate === "error") {
    return (
      <div className="flex min-h-screen items-center justify-center bg-background px-5">
        <div role="alert" className="max-w-md space-y-4 text-center">
          <h1 className="font-display text-3xl font-semibold uppercase text-foreground">Nie udało się sprawdzić uprawnień</h1>
          <p className="text-sm text-muted-foreground">{error ? errMsg(error) : "Serwer zwrócił nieoczekiwaną odpowiedź."} Panel pozostaje zamknięty do czasu potwierdzenia uprawnień.</p>
          <div className="flex flex-wrap justify-center gap-3">
            <Button onClick={() => refetch()} disabled={isFetching}>{isFetching ? "Sprawdzanie…" : "Spróbuj ponownie"}</Button>
            <Button variant="outline" onClick={signOut}>Wyloguj</Button>
          </div>
        </div>
      </div>
    );
  }
  if (gate === "denied" || !isAdminStatus(data)) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-background px-5">
        <div className="max-w-md space-y-4 text-center">
          <h1 className="font-display text-3xl font-semibold uppercase text-foreground">Brak dostępu</h1>
          <p className="text-sm text-muted-foreground">To konto nie ma uprawnień administratora.</p>
          <div className="flex flex-wrap justify-center gap-3">
            <Button asChild variant="outline"><Link to="/moje-tnb">Przejdź do Moje TNB</Link></Button>
            <Button onClick={signOut}>Wyloguj</Button>
          </div>
        </div>
      </div>
    );
  }

  return <Workspace key={userId} account={userId!} email={data.email ?? ""} signOut={signOut}/>;
}

type Task = {to:string; hash:string; label:string; words:string};
const task = (slug:string,label:string,words="",hash=""):Task =>
  ({to:slug ? "/admin/"+slug : "/admin",label,words,hash});
const newsletter = { to: "/admin/subskrybenci", label: "Zapisy na otwarcie / Newsletter" };
const groups = [
  {name:"Pulpit",icon:LayoutDashboard,links:[task("","Przegląd platformy","statystyki aktywność liczby","pulpit"),task("centrum-kontroli","Centrum kontroli","diagnostyka błędy")]},
  {name:"Wygląd i marka",icon:PanelsTopLeft,links:[
    task("strony","Kreator stron","podstrony układ menu strona główna sekcje tekst czcionki zdjęcia"),
    task("ustawienia","Logo, nagłówek i kolory","marka favicon ikona","marka"),
    task("ustawienia","Efekty wizualne","kolory tło","efekty"),
    task("ustawienia","Animacja wejścia","mp4 logowanie","animacja"),
    task("ustawienia","Widoczność modułów","włącz ukryj dostęp","moduly"),
    task("ustawienia","Strona przedpremierowa","zapowiedź premiera","premiera"),
    task("ustawienia","Dane firmy i stopka","kontakt stopka nip regon","dane")]},
  {name:"Treści",icon:FileText,links:[
    task("artykuly","Artykuły","blog wpisy artykuł"),
    task("podcast","Głos TnB","podcast odcinki nagrania muzyka youtube audio wideo"),
    task("multimedia","Multimedia","pliki zdjęcia grafiki"),
    task("asystent-ai","Asystent redakcyjny AI","agent"),
    task("standardy","Standardy redakcyjne","reportaż")]},
  {name:"Produkty i sprzedaż",icon:CreditCard,links:[
    task("platnosci","Sprzedaż i rozliczenia","koszyk dokumenty faktury paragony"),
    task("platnosci","Zamówienia i wysyłka","pakowanie nadanie paczka","ostatnie-zamowienia"),
    task("platnosci","Produkty i magazyn","dodaj produkt biblioteka sklep ebook książka plik materiał","magazyn"),
    task("platnosci","Operatorzy i BLIK","payu przelewy24 telefon","operatorzy"),
    task("platnosci","Dostawy","kurier paczka inpost","dostawy"),
    task("platnosci","Dane sprzedawcy","nip regon rachunek","sprzedawca"),
    task("zamowienia","Archiwum zamówień materiałów","historia stare zamówienia")]},
  {name:"Społeczność",icon:MessagesSquare,links:[task("spolecznosc","Wpisy i moderacja","komentarze zgłoszenia"),task("zgloszenia-glos","Zgłoszenia Głosu TnB")]},
  {name:"Spotkania",icon:CalendarDays,links:[task("spotkania","Webinary i spotkania na żywo","piknik festyn warsztaty kalendarz wydarzenie"),task("rozmowy","Rozmowy 1:1 i Zoom","rezerwacje dostępność terminy pokój")]},
  {name:"Komunikacja",icon:Mail,links:[task("wiadomosci","Wiadomości kontaktowe"),{...newsletter,hash:"",words:"premiera subskrybenci"},task("szablony","Szablony wiadomości","email"),task("zdarzenia","Zdarzenia i reguły","automatyzacja"),task("powiadomienia","Historia wysyłek","powiadomienia"),task("ustawienia-email","Poczta SMTP","email")]},
  {name:"System",icon:Settings,links:[task("uzytkownicy","Konta i uprawnienia","role akceptacja profile użytkownik"),task("bezpieczenstwo","Centrum Bezpieczeństwa"),task("dziennik","Dziennik zdarzeń","historia zmian")]},
  {name:"Zespół",icon:Users,links:[task("zespol","Zespół i uprawnienia","role zadania zatwierdzenia uprawnienia")]}
];
const keyOf=(t:Task)=>t.to+(t.hash?"#"+t.hash:"");
const all=groups.flatMap(g=>g.links);
const findTask=(id:string)=>all.find(t=>keyOf(t)===id);
const normalize=(q:string)=>q.toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g,"").replace(/ł/g,"l");
function lookup(q:string){
  const words=normalize(q).split(/\s+/).filter(w=>w&&!["dodaj","edytuj","zmien","utworz","nowy","napisz","ustaw"].includes(w));
  return groups.flatMap(g=>g.links.filter(t=>words.every(w=>normalize([t.label,t.words,g.name].join(" ")).includes(w))));
}
const defaults=["artykuly","podcast","spotkania","strony"].map(s=>"/admin/"+s);
function preferences(key:string){
  const empty={small:false,opened:["Pulpit"],pins:defaults,recent:[] as string[],start:""};
  try{
    const p=JSON.parse(localStorage.getItem(key)||"null");
    if(!p)return empty;
    const valid=(v:unknown)=>Array.isArray(v)?Array.from(new Set<string>(v.filter(x=>typeof x==="string"&&findTask(x)))):[];
    return {small:p.small===true,opened:groups.filter(g=>Array.isArray(p.opened)&&p.opened.includes(g.name)).map(g=>g.name),
      pins:valid(p.pins),recent:valid(p.recent).slice(0,5),start:findTask(p.start)?String(p.start):""};
  }catch{return empty}
}
function Workspace({account,email,signOut}:{account:string;email:string;signOut:()=>void}){
  const storage="tnb.admin.nav.v1."+account;
  const [prefs,setPrefs]=useState(()=>preferences(storage));
  const [temporary,setTemporary]=useState(false);
  const [query,setQuery]=useState("");
  const modal=useRef<HTMLDialogElement>(null);
  const drawer=useRef<HTMLDialogElement>(null);
  const [custom,setCustom]=useState(false);
  const brand=useBrand();
  const logo=brandSrc(brand?.logo);
  const { data: teamPerms } = useQuery({ queryKey: ["team-perms-self"], queryFn: getMyPermissions, staleTime: 30000 });
  const isSuperadmin = teamPerms?.is_superadmin ?? false;
  const isAdminRole = teamPerms?.is_admin ?? false;
  const userPerms = teamPerms?.permissions ?? [];
  const [preview, setPreview] = useState<{ roleName: string; permissions: string[] } | null>(() => {
    try {
      const raw = sessionStorage.getItem("tnb.team.preview");
      if (!raw) return null;
      const parsed = JSON.parse(raw);
      if (parsed && typeof parsed.roleName === "string" && Array.isArray(parsed.permissions)) return parsed;
      return null;
    } catch { return null; }
  });
  function exitPreview() {
    sessionStorage.removeItem("tnb.team.preview");
    setPreview(null);
  }
  const effPerms = preview ? preview.permissions : userPerms;
  const effIsSuperadmin = preview ? false : isSuperadmin;
  const effIsAdmin = preview ? false : isAdminRole;
  const visibleGroups = groups.map((g) => ({
    ...g,
    links: g.links.filter((t) => {
      if (g.name === "Zespół") return effIsSuperadmin || effIsAdmin || effPerms.some((p) => p.startsWith("team."));
      return canSeeMenuLink(effPerms, t.to, t.hash, { isSuperadmin: effIsSuperadmin, isAdmin: effIsAdmin });
    }),
  })).filter((g) => g.links.length > 0);
  const navigate=useNavigate();
  const location=useRouterState({select:r=>r.location});
  const path=location.pathname.replace(/\/$/,"");
  const home=path==="/admin";
  const current=findTask(path+"#"+location.hash)||findTask(path)||(home?findTask("/admin#pulpit"):undefined);
  const active=visibleGroups.find(g=>current&&g.links.includes(current));
  const first=useRef(true);
  const close=()=>{modal.current?.close();drawer.current?.close()};
  function launch(settings=false){
    drawer.current?.close();
    setCustom(settings);setQuery("");modal.current?.showModal();
  }
  useEffect(()=>{
    try{localStorage.setItem(storage,JSON.stringify(prefs))}catch{setTemporary(true)}
  },[storage,prefs]);
  useEffect(()=>{
    const keydown=(e:KeyboardEvent)=>{
      if((e.ctrlKey||e.metaKey)&&e.key.toLowerCase()==="k"){
        e.preventDefault();launch();
      }
    };
    const screen=matchMedia("(min-width: 1024px)");
    const resized=()=>{if(screen.matches)drawer.current?.close()};
    screen.addEventListener("change",resized);
    document.addEventListener("keydown",keydown);
    return ()=>{document.removeEventListener("keydown",keydown);screen.removeEventListener("change",resized)};
  },[]);
  useEffect(()=>{
    close();
    if(first.current){
      first.current=false;
      const start=findTask(prefs.start);
      if(home&&start&&!location.hash&&!location.searchStr){
        void navigate({to:start.to,hash:start.hash,replace:true});
        return;
      }
    }
    if(!current||!active)return;
    const id=keyOf(current);
    setPrefs(p=>({...p,opened:[...new Set([...p.opened,active.name])],
      recent:id==="/admin#pulpit"?p.recent:[id,...p.recent.filter(x=>x!==id)].slice(0,5)}));
    if(!current.hash||!location.hash)return;
    function reveal(){
      const el=document.getElementById(location.hash);
      if(!el)return false;
      if(el instanceof HTMLDetailsElement)el.open=true;
      el.scrollIntoView({block:"start"});
      return true;
    }
    if(reveal())return;
    const observer=new MutationObserver(()=>{if(reveal())observer.disconnect()});
    observer.observe(document.body,{childList:true,subtree:true});
    const timer=setTimeout(()=>observer.disconnect(),15000);
    return ()=>{clearTimeout(timer);observer.disconnect()};
  },[location.href]);
  const control="inline-flex min-h-11 min-w-11 items-center justify-center gap-2 rounded-lg text-sm hover:bg-admin-hover focus-visible:ring-2 focus-visible:ring-gold";
  function pin(t:Task){
    const id=keyOf(t),yes=prefs.pins.includes(id);
    const title=(yes?"Odepnij: ":"Przypnij: ")+t.label;
    return <button type="button" className={control} title={title} aria-label={title} aria-pressed={yes}
      onClick={()=>setPrefs(p=>({...p,pins:yes?p.pins.filter(x=>x!==id):[...p.pins,id]}))}>
      <Star className={yes?"size-4 fill-gold text-gold":"size-4 text-muted-foreground"} aria-hidden/></button>;
  }
  function entry(t:Task){
    const selected=t===current;
    return <div key={keyOf(t)} className={"flex items-center rounded-lg "+(selected?"bg-admin-hover text-gold":"text-admin-label hover:bg-admin-hover")}>
      <Link to={t.to} hash={t.hash} onClick={close} aria-current={selected?"page":undefined}
        className="flex min-h-11 min-w-0 flex-1 items-center px-3 py-2 text-sm leading-snug">{t.label}</Link>{pin(t)}</div>;
  }
  function sidebar(small:boolean){
    return <div className="flex min-h-full flex-col gap-3 p-3">
      <Link to="/" aria-label="Tata na Baczności" className="flex items-center gap-3 px-1 py-2 text-gold max-lg:pr-9">
        {logo?<img alt="" src={logo} className="size-11 shrink-0 rounded-full object-cover"/>:<span className="font-display text-xl">TnB</span>}
        {!small&&<span className="font-display text-lg leading-tight">Tata na Baczności<span className="block font-sans text-xs text-muted-foreground">Panel administratora</span></span>}
      </Link>
      <nav aria-label="Menu panelu" className="flex-1 space-y-1">
        {visibleGroups.map(g=>{
          const open=prefs.opened.includes(g.name),Icon=g.icon;
          return <div key={g.name}>
            <button type="button" title={g.name} aria-label={g.name} aria-expanded={!small&&open}
              className={control+" w-full px-2 "+(g===active?"bg-admin-hover font-semibold text-gold":"")}
              onClick={()=>setPrefs(p=>({...p,small:false,opened:open&&!small?p.opened.filter(x=>x!==g.name):[...new Set([...p.opened,g.name])]}))}>
              <Icon className="size-5 shrink-0 text-gold" aria-hidden/>
              {!small&&<><span className="flex-1 text-left">{g.name}</span><ChevronDown className={"size-4 "+(open?"":"-rotate-90")} aria-hidden/></>}
            </button>
            {open&&!small&&<div className="ml-4 border-l border-gold/25 pl-1">{g.links.map(entry)}</div>}
          </div>
        })}
      </nav>
      <div className="border-t border-border pt-3">
        {!small&&<p className="truncate px-2 text-xs text-muted-foreground">{email}</p>}
        <button title="Wyloguj" aria-label="Wyloguj" className={control+" px-2"} onClick={signOut}><LogOut className="size-4"/>{!small&&"Wyloguj"}</button>
      </div>
    </div>;
  }
  const shortcuts=(ids:string[])=>ids.map(id=>{
    const t=findTask(id);
    return t?<Link key={id} to={t.to} hash={t.hash} className={control+" border border-border bg-card px-3 py-2"}>{t.label}<ArrowUpRight aria-hidden className="size-4 shrink-0 text-gold"/></Link>:null;
  });
  const results=lookup(query);
  const toggle=prefs.small?"Rozwiń pasek":"Zwiń pasek";
  return <div className="admin-panel min-h-screen bg-background text-foreground lg:flex">
    <aside className={"sticky top-0 hidden h-dvh shrink-0 overflow-y-auto border-r border-border bg-admin-sidebar lg:block "+(prefs.small?"w-20":"w-72")}>{sidebar(prefs.small)}</aside>
    <dialog ref={drawer} aria-label="Nawigacja" className="fixed inset-y-0 left-0 m-0 h-dvh max-h-dvh w-80 max-w-[92vw] overflow-y-auto bg-admin-sidebar text-foreground backdrop:bg-black/70">
      <button className={control+" absolute right-0 top-2"} aria-label="Ukryj menu panelu" onClick={close}><X/></button>{sidebar(false)}
    </dialog>
    <main className="min-w-0 flex-1">
      <div className="flex items-center gap-2 border-b border-border px-2 py-2 sm:px-5">
        <button aria-label="Pokaż menu panelu" className={control+" lg:hidden"} onClick={()=>drawer.current?.showModal()}><Menu/></button>
        <button aria-label={toggle} title={toggle} className={control.replace("inline-flex","hidden")+" lg:inline-flex"} onClick={()=>setPrefs(p=>({...p,small:!p.small}))}><PanelLeft/></button>
        <button className={control+" flex-1 border border-border bg-card px-2 text-muted-foreground sm:max-w-md"} onClick={()=>launch()}>
          <Search className="size-4"/><span className="flex-1 text-left">Co chcesz zrobić?</span><kbd className="hidden text-xs sm:block">Ctrl / ⌘ K</kbd>
        </button>
        <button className={control+" ml-auto px-2"} title="Dostosuj panel" aria-label="Dostosuj panel" onClick={()=>launch(true)}><SlidersHorizontal className="size-5 text-gold"/><span className="hidden md:inline">Dostosuj panel</span></button>
      </div>
      {temporary&&<p role="status" className="p-3 text-sm">Przeglądarka blokuje zapis preferencji. Zmiany dotyczą tej sesji.</p>}
        {preview&&<div className="flex items-center gap-3 border-b border-gold/40 bg-gold/10 px-4 py-2 text-sm">
          <Users className="size-4 text-gold"/>
          <span>Podgląd panelu jako: <strong>{preview.roleName}</strong> — widoczne są tylko narzędzia tej roli.</span>
          <Button size="sm" variant="outline" className="ml-auto" onClick={exitPreview}>Zakończ podgląd</Button>
        </div>}
      <div className="p-4 sm:p-6 xl:p-8">
        {home&&<section id="pulpit" className="mb-5 space-y-3">
          <div className="flex flex-wrap items-center gap-2"><h2 className="mr-2 font-semibold text-gold">Moje skróty</h2>{shortcuts(prefs.pins)}
            <button className={control+" px-2 text-muted-foreground"} onClick={()=>launch()}><Star className="size-4"/>Przypnij</button></div>
          {prefs.recent.length>0&&<details><summary className="cursor-pointer py-2 text-sm text-muted-foreground">Ostatnio używane</summary><div className="flex flex-wrap gap-2">{shortcuts(prefs.recent)}</div></details>}
        </section>}
        <Outlet/>
      </div>
    </main>
    <dialog ref={modal} aria-label="Narzędzia panelu" className="m-auto max-h-[85dvh] w-[min(94vw,36rem)] overflow-auto rounded-2xl border border-border bg-card p-4 text-foreground backdrop:bg-black/70">
      <div className="flex items-center justify-between"><h2 className="text-xl">{custom?"Dostosuj panel":"Znajdź narzędzie"}</h2><button aria-label="Zamknij" onClick={close} className={control}><X/></button></div>
      {custom?<div className="space-y-4">
        <label className="block text-sm">Widok po wejściu do panelu
          <select className="mt-2 block min-h-11 w-full rounded border border-border bg-background px-2 text-base" value={prefs.start} onChange={e=>setPrefs({...prefs,start:e.target.value})}>
            <option value="">Pulpit</option>{groups.map(g=><optgroup label={g.name} key={g.name}>{g.links.filter(t=>t.hash!=="pulpit").map(t=><option key={keyOf(t)} value={keyOf(t)}>{t.label}</option>)}</optgroup>)}
          </select>
        </label>
        <p className="text-sm text-muted-foreground">Preferencje zapisują się automatycznie dla Twojego konta w tej przeglądarce.</p>
        <h3>Kolejność skrótów</h3>
        {prefs.pins.map((id,i)=>{
          const t=findTask(id);if(!t)return null;
          return <div key={id} className="flex items-center border-b border-border"><span className="min-w-0 flex-1 text-sm">{t.label}</span>
            {[-1,1].map(d=><button key={d} disabled={!prefs.pins[i+d]} className={control+" disabled:opacity-30"} aria-label={(d<0?"Wyżej: ":"Niżej: ")+t.label}
              onClick={()=>{const pins=prefs.pins.slice();pins.splice(i,1);pins.splice(i+d,0,id);setPrefs({...prefs,pins})}}>{d<0?<ArrowUp/>:<ArrowDown/>}</button>)}{pin(t)}</div>;
        })}
        <button className={control+" text-gold"} onClick={()=>launch()}>Dodaj skróty</button>
        <button className={control+" ml-2"} onClick={()=>setPrefs({...prefs,recent:[]})}>Wyczyść ostatnie ({prefs.recent.length})</button>
      </div>:<>
        <input autoFocus aria-label="Szukaj w panelu" type="search" placeholder="Np. zmień logo, dodaj webinar, Zoom" className="my-3 min-h-12 w-full rounded-lg border border-border bg-background px-3 text-base" value={query} onChange={e=>setQuery(e.target.value)}/>
        <p className="mb-2 text-sm text-muted-foreground">Gwiazdka przypina narzędzie do pulpitu.</p>
        {results.length?results.map(entry):<p role="status">Brak wyników. Spróbuj krótszej nazwy.</p>}
      </>}
    </dialog>
  </div>;
}
