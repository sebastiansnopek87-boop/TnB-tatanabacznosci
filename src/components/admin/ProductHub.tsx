import { useLibraryTrash } from "@/components/admin/useLibraryTrash";
import { usePendingEdits } from "@/components/admin/usePendingEdits";
import { StockEditor } from "@/components/tnb/Basket";
import { ProductOffer } from "@/components/admin/ProductOffer";
import {inventory,type Settings,type Goods,type LocationInfo} from "@/lib/api/basket";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useEffect, useState } from "react";
import { toast } from "sonner";
import { adminLibraryCoverUrl, adminGetLibraryItem, adminListLibrary, adminRemoveLibraryFile, adminSaveLibraryItem, adminSetLibraryStatus, adminCreateLibraryUpload, adminFinalizeLibraryUpload, adminRetryWatermark, adminLibraryFileUrl } from "@/lib/api/library";
import { adminListLibraryRequests, adminEraseLibraryRequest } from "@/lib/api/library-delivery";
import { FREE_DELIVERY, type FreeDelivery } from "@/lib/library";
import { supabase } from "@/integrations/supabase/client";
import { ACCESS, DELIVERY, KINDS, STATUS, accessLabel, listCategories, slugify, type Access, type Delivery, type Kind, type Status } from "@/lib/library";
import { errMsg, fmtDate } from "@/components/admin/format";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { Badge } from "@/components/ui/badge";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";



type Form = LocationInfo & {subtitle:string;sales_description:string;audience:string;reader_value:string; id: string | null; title: string; slug: string; summary: string; category: string; kind: Kind; access: Access; status: Status; author_name: string; body: string; external_url: string; price: string; purchasable: boolean; payment_product_id: string; delivery_method: Delivery; free_delivery: FreeDelivery };
const EMPTY: Form = {sector:"library",activity:"business",subtitle:"",sales_description:"",audience:"",reader_value:"", id: null, title: "", slug: "", summary: "", category: "", kind: "pdf", access: "public", status: "draft", author_name: "Redakcja TNB", body: "", external_url: "", price: "", purchasable: false, payment_product_id: "", delivery_method: "email_link", free_delivery: "email" };

export function ProductHub({stock}:{stock?:Settings}) {
  const refresh=useQueryClient();
  const removeStock=useMutation({mutationFn:async(g:Goods)=>{
    if(!stock)throw new Error("Nie wczytano magazynu.");
    return inventory(stock.revision,stock.goods.filter(x=>x.id!==g.id),stock.placement);
  },onSuccess:async()=>{await Promise.all(["cart-settings","cart-catalog","library"].map(k=>refresh.invalidateQueries({queryKey:[k]})));toast.success("Usunięto produkt z oferty.")},onError:e=>toast.error(e.message)});
  const [selected,choose]=useState<Goods|null>(null);
  const [adding,start]=useState(false);
  const listFn = adminListLibrary;
  const statusFn = adminSetLibraryStatus;
  const qc = useQueryClient();
  const [input, setInput] = useState(""); const [q, setQ] = useState("");
  const [status, setStatus] = useState<"all" | Status>("all");
  const [category, setCategory] = useState<string | null>(null);
  const [access, setAccess] = useState<Access | null>(null);
  const [editing, setEditing] = useState<string | "new" | null>(null);
  const [tab, setTab] = useState<"items" | "history" | "trash">(()=>location.hash.startsWith("#odbior-")?"history":"items");
  useEffect(() => { const t = setTimeout(() => setQ(input), 300); return () => clearTimeout(t); }, [input]);

  const cats = useQuery({ queryKey: ["library-cats"], queryFn: listCategories });
  const trash=useLibraryTrash();
  const bin=tab==="trash";
  function switchTab(next:"items"|"trash"|"history"){
    setInput("");setQ("");setStatus("all");setCategory(null);setAccess(null);setTab(next);
  }
  const list = useQuery({queryKey:["admin-library",q,status,category,access,bin],queryFn:()=>listFn({data:{q,status,category,access,trash:bin}})});
  const setSt = useMutation({
    mutationFn: (v: { id: string; status: Status }) => statusFn({ data: v }),
    onSuccess: (_r, v) => { toast.success(`Status: ${STATUS[v.status]}`); qc.invalidateQueries({ queryKey: ["admin-library"] }); ["library","library-item","cart-settings","cart-catalog","library-preview-cover"].forEach(key=>qc.invalidateQueries({queryKey:[key]})); },
    onError: (e) => toast.error(errMsg(e)),
  });
  const catName = (s: string) => cats.data?.find((c) => c.slug === s)?.name ?? s;

  const tabs = (
    <div className="mb-6 flex flex-wrap gap-2">
      <Button size="sm" variant={tab === "items" ? "default" : "outline"} onClick={() => switchTab("items")}>Produkty</Button>
      <Button size="sm" variant={tab === "history" ? "default" : "outline"} onClick={() => switchTab("history")}>Historia udostępnień</Button>
      <Button size="sm" variant={bin?"default":"outline"} onClick={()=>switchTab("trash")}>Kosz</Button>
    </div>
  );
  if (!editing && tab === "history") return <div className="max-w-5xl">{tabs}<History items={list.data ?? []} /></div>;
  if(stock&&selected)return <StockEditor data={stock} selected={selected} close={()=>choose(null)}/>;
  if(adding)return <section className="space-y-4 rounded-xl border border-border p-4">
    <Button variant="outline" onClick={()=>start(false)}>← Wróć do katalogu</Button>
    <h2 className="font-display text-2xl">Nowy produkt</h2>
    <div className="grid gap-3 sm:grid-cols-2">
      <button className="rounded-xl border border-gold/40 p-5 text-left hover:bg-gold/10" onClick={()=>{start(false);setEditing("new")}}><b className="block text-gold">Cyfrowy</b>E-book, poradnik PDF lub materiał online</button>
      {stock?<button className="rounded-xl border border-gold/40 p-5 text-left hover:bg-gold/10" onClick={()=>{start(false);choose({id:crypto.randomUUID(),enabled:false,price:0,stock:0,name:"",sector:"shop",activity:"business"})}}><b className="block text-gold">Fizyczny</b>Książka, kubek, odzież lub gadżet</button>:<a href="/admin/platnosci#magazyn" className="text-gold underline">Magazyn produktów fizycznych</a>}
    </div>
  </section>;
  const physical=bin?[]:(stock?.goods??[]).filter(g=>(!q||[g.name,g.description].join(" ").toLowerCase().includes(q.toLowerCase()))&&(!access||access===(g.price?"premium":"public"))&&!category&&(status==="all"||status===(g.enabled?"published":"draft")));
  if (editing) return <Editor id={editing === "new" ? null : editing} cats={cats.data ?? []} onClose={() => setEditing(null)} onSaved={(id) => setEditing(id)} />;

  return (
    <div className="max-w-5xl">
      {tabs}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h1 className="font-display text-3xl font-semibold uppercase">{bin?"Kosz Biblioteki":"Produkty i magazyn"}</h1>
        {bin?<p className="text-sm text-muted-foreground">Przywrócone materiały wracają jako szkice. O publikacji decydujesz osobno.</p>:<Button onClick={()=>start(true)}>+ Dodaj produkt</Button>}
      </div>
      <div className="mt-6 grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        <Input placeholder="Szukaj po tytule, opisie, adresie…" value={input} onChange={(e) => setInput(e.target.value)} maxLength={100} />
        {!bin && <Select value={status} onValueChange={(v) => setStatus(v as never)}>
          <SelectTrigger><SelectValue /></SelectTrigger>
          <SelectContent><SelectItem value="all">Wszystkie statusy</SelectItem>{(Object.keys(STATUS) as Status[]).map((s) => <SelectItem key={s} value={s}>{STATUS[s]}</SelectItem>)}</SelectContent>
        </Select>}
        <Select value={category ?? "all"} onValueChange={(v) => setCategory(v === "all" ? null : v)}>
          <SelectTrigger><SelectValue /></SelectTrigger>
          <SelectContent><SelectItem value="all">Wszystkie kategorie</SelectItem>{cats.data?.map((c) => <SelectItem key={c.slug} value={c.slug}>{c.name}</SelectItem>)}</SelectContent>
        </Select>
        <Select value={access ?? "all"} onValueChange={(v) => setAccess(v === "all" ? null : (v as Access))}>
          <SelectTrigger><SelectValue /></SelectTrigger>
          <SelectContent><SelectItem value="all">Każdy dostęp</SelectItem>{(Object.keys(ACCESS) as Access[]).map((a) => <SelectItem key={a} value={a}>{ACCESS[a]}</SelectItem>)}</SelectContent>
        </Select>
      </div>

      <div className="mt-6 space-y-3">
        {physical.map(g=><div key={g.id} className="flex flex-wrap items-center gap-3 rounded-lg border border-border p-4">
          {g.imageUrl&&<img src={g.imageUrl} className="size-14 rounded object-contain" alt=""/>}
          <div className="min-w-0 flex-1"><b className="break-words">{g.name}</b>
            <p className="text-sm text-muted-foreground">{g.sector==="shop"?"Sklep":"Biblioteka"} · {["d34d94c1-3a39-4540-a991-58ca6082a104","d34d94c1-3a39-4540-a991-58ca6082a105"].includes(g.id)?"TXT":"Fizyczny · "+g.stock+" szt."} · {g.price?(g.price/100).toFixed(2)+" zł":"Bezpłatnie"} · {g.enabled?"W ofercie":"Szkic"}</p>
          </div>
          <Button variant="outline" onClick={()=>choose(g)}>Edytuj</Button>
          <Button variant="outline" className="text-red-400" disabled={removeStock.isPending} onClick={()=>{if(confirm("Usunąć „"+g.name+"” z magazynu? Historia zamówień pozostanie. Tej operacji nie można cofnąć."))removeStock.mutate(g)}}>Usuń</Button>
        </div>)}
        {list.isLoading ? <p className="text-sm text-muted-foreground">Ładowanie…</p>
          : list.error ? <p className="text-sm text-destructive">{errMsg(list.error)} <button className="underline" onClick={()=>list.refetch()}>Spróbuj ponownie</button></p>
          : !list.data?.length ? physical.length?null:<p className="border border-border/60 p-6 text-sm text-muted-foreground">{bin?"Kosz jest pusty.":<>Brak materiałów{q || status !== "all" || category || access ? " dla wybranych filtrów" : ". Dodaj pierwszy materiał"}.</>}</p>
          : list.data.map((r) => (
            <div key={r.id} className="flex flex-col gap-3 border border-border/60 p-4 sm:flex-row sm:items-center sm:justify-between">
              <div className="min-w-0">
                <p className="break-words font-medium text-foreground">{r.title}</p>
                <p className="mt-1 text-xs text-muted-foreground">{r.sector==="shop"?"Sklep":"Biblioteka"} · Cyfrowy · /{r.slug} · {catName(r.category)} · {KINDS[r.kind as Kind]} · zmieniono {fmtDate(r.updated_at)}</p>
                <div className="mt-2 flex flex-wrap gap-2">
                  <Badge variant={r.status === "published" ? "default" : "outline"}>{bin?"Usunięto "+fmtDate(r.deleted_at??r.updated_at):STATUS[r.status as Status]}</Badge>
                  <Badge variant="outline">{accessLabel({ access: r.access as Access, price_amount: r.price_amount })}</Badge>
                </div>
              </div>
              <div className="flex flex-wrap gap-2">
                {bin?<Button disabled={trash.busy} onClick={()=>trash.move(r.id,r.title,true)}>Przywróć jako szkic</Button>:<>
                <Button size="sm" variant="outline" onClick={() => setEditing(r.id)}>Edytuj</Button>
                {r.status !== "published" && <Button size="sm" disabled={setSt.isPending} onClick={() => setSt.mutate({ id: r.id, status: "published" })}>Opublikuj</Button>}
                {r.status === "published" && <Button size="sm" variant="outline" disabled={setSt.isPending} onClick={() => setSt.mutate({ id: r.id, status: "draft" })}>Cofnij do szkicu</Button>}
                {r.status !== "archived" && <Button size="sm" variant="outline" disabled={setSt.isPending} onClick={() => setSt.mutate({ id: r.id, status: "archived" })}>Archiwizuj</Button>}
                <Button size="sm" variant="outline" className="min-h-11 text-red-400" disabled={trash.busy||setSt.isPending} onClick={()=>trash.move(r.id,r.title)}>Usuń</Button>
                </>}
              </div>
            </div>
          ))}
      </div>
    </div>
  );
}

function Editor({ id, cats, onClose, onSaved }: { id: string | null; cats: { slug: string; name: string }[]; onClose: () => void; onSaved: (id: string) => void }) {
  const getFn = adminGetLibraryItem;
  const saveFn = adminSaveLibraryItem;
  const upFn = adminCreateLibraryUpload;
  const rmFn = adminRemoveLibraryFile;
  const retryFn = adminRetryWatermark;
  const urlFn = adminLibraryFileUrl;
  const [premarked, setPremarked] = useState(false);
  const qc = useQueryClient();
  const [dirty, setDirty] = useState(false);
  const [f, setF] = useState<Form>(EMPTY);
  const [slugTouched, setSlugTouched] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  type Errs = { title?: string; slug?: string; category?: string; author_name?: string; price?: string; external_url?: string; publish?: string };
  const [errors, setErrors] = useState<Errs>({});
  const [uploading, setUploading] = useState<"cover" | "file" | null>(null);
  const cur = useQuery({ queryKey: ["admin-library-item", id], queryFn: () => getFn({ data: { id: id! } }), enabled: !!id });
  const cover=useQuery({queryKey:["library-preview-cover",id,cur.data?.item.cover_url],queryFn:()=>adminLibraryCoverUrl({data:{id}}),enabled:!!id&&!!cur.data?.item.cover_url,staleTime:60000});

  useEffect(() => {
    if (dirty) return;
    if (!cur.data) return;
    const { item: i, content: c } = cur.data;
    setF({ id: i.id,sector:i.sector??"library",activity:i.activity??"business",subtitle:i.subtitle??"",sales_description:i.sales_description??"",audience:i.audience??"",reader_value:i.reader_value??"", title: i.title, slug: i.slug, summary: i.summary, category: i.category, kind: i.kind as Kind, access: i.access as Access, status: i.status as Status, author_name: i.author_name, body: c.body ?? "", external_url: c.external_url ?? "", price: i.price_amount != null ? String(i.price_amount / 100).replace(".", ",") : "", purchasable: !!i.purchasable, payment_product_id: i.payment_product_id ?? "", delivery_method: (i.delivery_method ?? "email_link") as Delivery, free_delivery: (i.free_delivery ?? "direct") as FreeDelivery });
    setSlugTouched(true);
  }, [cur.data]);

  const set = <K extends keyof Form>(k: K, v: Form[K]) => { setDirty(true); setF((p) => ({ ...p, [k]: v, ...(k === "title" && !slugTouched ? { slug: slugify(String(v)) } : {}) })); };

  function validate(status: Status): Errs {
    const e: Errs = {};
    if (f.title.trim().length < 2) e.title = "Wpisz tytuł (min. 2 znaki).";
    if (!/^[a-z0-9]+(-[a-z0-9]+)*$/.test(f.slug)) e.slug = "Adres może zawierać tylko małe litery bez polskich znaków, cyfry i łączniki.";
    if (!f.category) e.category = "Wybierz kategorię.";
    if (!f.author_name.trim()) e.author_name = "Podaj autora lub redaktora.";
    if (f.access === "premium" && f.purchasable) {
      if (!/^\d{1,6}([.,]\d{1,2})?$/.test(f.price) || Number(f.price.replace(",",".")) < 1 || Number(f.price.replace(",",".")) > 100000)
        e.price = "Wpisz cenę od 1 do 100 000 zł (np. 49,99).";
    }
    const needsUrl = f.kind === "link" || f.kind === "video" || f.kind === "audio";
    if (needsUrl && f.external_url && !/^https:\/\/\S+$/.test(f.external_url))
      e.external_url = "Adres musi zaczynać się od https://";
    if (status === "published") {
      const c = cur.data?.content;
      const fn = (c?.file_name ?? "").toLowerCase();
      const hasMatchingMediaFile = f.kind === "audio"
        ? !!(c?.file_path && /\.(mp3|m4a|wav)$/.test(fn))
        : f.kind === "video"
          ? !!(c?.file_path && /\.(mp4|webm)$/.test(fn))
          : !!c?.file_path;
      if (f.kind === "pdf" && (!c?.file_path || c?.watermark_status !== "ready"))
        e.publish = "Do publikacji PDF potrzebny jest gotowy plik. Zapisz szkic, dodaj plik i dokończ przetwarzanie.";
      if (f.kind === "link" && !f.external_url)
        e.publish = "Do publikacji linku podaj adres zewnętrzny (https://).";
      if ((f.kind === "video" || f.kind === "audio") && !f.external_url && !hasMatchingMediaFile)
        e.publish = "Do publikacji dodaj plik materiału (MP3/M4A/WAV dla audio, MP4/WEBM dla wideo) lub podaj adres zewnętrzny (https://).";
    }
    return e;
  }
  const save = useMutation({
    mutationFn: async (status: Status) => {
      const e = validate(status);
      if (Object.keys(e).length) { setErrors(e); throw new Error("Uzupełnij wymagane pola i popraw błędy."); }
      return saveFn({ data: { ...f, status } });
    },
    onSuccess: (r, st) => { setDirty(false); setErrors({});
      setErr(null); toast.success(st === "published" ? "Materiał opublikowany." : st === "draft" ? "Szkic zapisany." : "Zapisano.");
      qc.invalidateQueries({ queryKey: ["admin-library"] }); ["library","library-item","cart-settings","cart-catalog","library-preview-cover"].forEach(key=>qc.invalidateQueries({queryKey:[key]}));
      qc.invalidateQueries({ queryKey: ["admin-library-item", r.id] });
      setF((p) => ({ ...p, status: st, id: r.id })); onSaved(r.id);
    },
    onError: (e) => {
      const m = errMsg(e);
      try { const arr = JSON.parse(m); setErr(arr[0]?.message ?? m); } catch { setErr(m); }
    },
  });

  async function upload(target: "cover" | "file", file: File | undefined) {
    if (!file || !f.id) return;
    setUploading(target);
    try {
      const prepared = await upFn({ data: { id: f.id, target, name: file.name, type: file.type, size: file.size, premarked } });
      const { error: uploadError } = await supabase.storage.from("library-files").uploadToSignedUrl(prepared.path, prepared.token, file, { contentType: file.type, upsert: false });
      if (uploadError) throw new Error("Nie udało się przesłać pliku.");
      const r = await adminFinalizeLibraryUpload({ data: { id: f.id, target, path: prepared.path, name: file.name, type: file.type, premarked } });
      if (r.watermark?.status === "failed") toast.error(`Błąd przetwarzania: ${r.watermark.error}`);
      else toast.success(target === "cover" ? "Okładka zapisana." : r.watermark ? "PDF oznaczony znakiem wodnym TNB." : "Plik zapisany.");
      ["admin-library-item","library","library-item","cart-catalog","library-preview-cover"].forEach(key=>qc.invalidateQueries({queryKey:[key]})); qc.invalidateQueries({ queryKey: ["admin-library"] });
    } catch (e) { toast.error(errMsg(e)); } finally { setUploading(null); }
  }
  async function remove(target: "cover" | "file") {
    if (!f.id) return;
    try { await rmFn({ data: { id: f.id, target } }); toast.success("Usunięto."); ["admin-library-item","library","library-item","cart-catalog","library-preview-cover"].forEach(key=>qc.invalidateQueries({queryKey:[key]})); }
    catch (e) { toast.error(errMsg(e)); }
  }

  async function retry() {
    if (!f.id) return; setUploading("file");
    try { const r = await retryFn({ data: { id: f.id } }); if (r.status === "ready") toast.success("PDF oznaczony znakiem wodnym TNB."); else toast.error(`Błąd przetwarzania: ${r.error}`); }
    catch (e) { toast.error(errMsg(e)); } finally { setUploading(null); ["admin-library-item","library","library-item","cart-catalog","library-preview-cover"].forEach(key=>qc.invalidateQueries({queryKey:[key]})); }
  }
  async function openUrl(which: "final" | "original", download: boolean) {
    if (!f.id) return;
    try { const r = await urlFn({ data: { id: f.id, which, download } }); window.open(r.url, "_blank", "noopener"); } catch (e) { toast.error(errMsg(e)); }
  }

  const trash=useLibraryTrash(onClose);
  const working = trash.busy || save.isPending || !!uploading;
  usePendingEdits(dirty || working, "Materiał");
  if (id && cur.isLoading) return <p className="text-sm text-muted-foreground">Ładowanie materiału…</p>;
  if (id && cur.error && !cur.data) return <p className="text-sm text-destructive">{errMsg(cur.error)}</p>;
  const needsFile = f.kind !== "link";
  const c = cur.data?.content;
  const wm = (c?.watermark_status ?? "none") as string;
  const stale = !!(c?.pdf_generated_at && c?.body_updated_at && new Date(c.body_updated_at) > new Date(c.pdf_generated_at));
  const needsUrl = f.kind === "link" || f.kind === "video" || f.kind === "audio";

  return (
    <fieldset disabled={working} className="min-w-0 max-w-3xl">
      <button onClick={() => { if (!dirty || confirm("Porzucić niezapisane zmiany?")) onClose(); }} className="text-sm text-gold hover:underline">← Wróć do listy</button>
      <div className="mt-3 flex flex-wrap items-center gap-3">
        <h1 className="font-display text-3xl font-semibold uppercase">{f.id ? "Edycja materiału" : "Nowy materiał"}</h1>
        {f.id && <Badge variant="outline">{STATUS[f.status]}</Badge>}
      </div>

      <div className="mt-6 space-y-5">
        <ProductOffer digital value={f} mode={f.access} price={f.price} setPrice={value=>set("price",value)} priceError={errors.price}
          change={v=>{setDirty(true);setF(prev=>({...prev,...v}))}}
          setMode={mode=>{setDirty(true);setF(prev=>({...prev,access:mode as Access,purchasable:mode==="premium",price:mode==="premium"?prev.price:""}))}}/>
        <div><Label htmlFor="lt">Tytuł</Label><Input id="lt" value={f.title} onChange={(e) => set("title", e.target.value)} maxLength={200} aria-invalid={!!errors.title} aria-describedby={errors.title?"lt-err":undefined} />{errors.title&&<p id="lt-err" className="mt-1 text-sm text-destructive">{errors.title}</p>}</div>
        <div><Label htmlFor="ls">Adres (slug)</Label><Input id="ls" value={f.slug} onChange={(e) => { setSlugTouched(true); set("slug", e.target.value.toLowerCase()); }} maxLength={120} aria-invalid={!!errors.slug} aria-describedby={errors.slug?"ls-err":undefined} />
          <p className="mt-1 text-xs text-muted-foreground">/biblioteka/{f.slug || "…"}</p>{errors.slug&&<p id="ls-err" className="text-sm text-destructive">{errors.slug}</p>}</div>
        <div><Label htmlFor="lsum">Krótki opis (widoczny dla wszystkich)</Label><Textarea id="lsum" rows={3} value={f.summary} onChange={(e) => set("summary", e.target.value)} maxLength={600} /></div>
        <div><Label htmlFor="subtitle">Podtytuł</Label><Textarea id="subtitle" rows={1} value={f.subtitle} maxLength={200} onChange={e=>set("subtitle",e.target.value)} /></div>
        <div><Label htmlFor="sales_description">Pełny opis produktu</Label><Textarea id="sales_description" rows={6} value={f.sales_description} maxLength={6000} onChange={e=>set("sales_description",e.target.value)} /></div>
        <div><Label htmlFor="audience">Dla kogo jest ten materiał?</Label><Textarea id="audience" rows={2} value={f.audience} maxLength={1500} onChange={e=>set("audience",e.target.value)} /></div>
        <div><Label htmlFor="reader_value">Co zyska czytelnik?</Label><Textarea id="reader_value" rows={2} value={f.reader_value} maxLength={1500} onChange={e=>set("reader_value",e.target.value)} /></div>
        <div className="grid gap-4 sm:grid-cols-3">
          <div><Label>Kategoria</Label>
            <Select value={f.category} onValueChange={(v) => set("category", v)}><SelectTrigger aria-invalid={!!errors.category}><SelectValue placeholder="Wybierz" /></SelectTrigger>
              <SelectContent>{cats.map((c) => <SelectItem key={c.slug} value={c.slug}>{c.name}</SelectItem>)}</SelectContent></Select>{errors.category&&<p className="mt-1 text-sm text-destructive">{errors.category}</p>}</div>
          <div><Label>Typ</Label>
            <Select value={f.kind} onValueChange={(v) => set("kind", v as Kind)}><SelectTrigger><SelectValue /></SelectTrigger>
              <SelectContent>{(Object.keys(KINDS) as Kind[]).map((k) => <SelectItem key={k} value={k}>{KINDS[k]}</SelectItem>)}</SelectContent></Select></div>

        </div>
        {f.access === "premium" && (
          <div className="grid gap-4 border border-gold/40 p-4 sm:grid-cols-2">
            <div><Label>Sposób dostarczenia</Label>
              <Select value={f.delivery_method} onValueChange={(v) => set("delivery_method", v as Delivery)}><SelectTrigger><SelectValue /></SelectTrigger>
                <SelectContent>{(Object.keys(DELIVERY) as Delivery[]).map((d) => <SelectItem key={d} value={d}>{DELIVERY[d]}</SelectItem>)}</SelectContent></Select></div>
            <div><Label htmlFor="lpid">Identyfikator produktu u operatora płatności (opcjonalnie)</Label><Input id="lpid" value={f.payment_product_id} onChange={(e) => set("payment_product_id", e.target.value)} maxLength={120} /></div>
            <label className="flex items-center gap-2 self-end text-sm"><input type="checkbox" checked={f.purchasable} onChange={(e) => set("purchasable", e.target.checked)} /> Dostępny do zakupu</label>
          </div>
        )}
        {f.access !== "premium" && (
          <div><Label>Sposób udostępnienia</Label>
            <Select value={f.free_delivery} onValueChange={(v) => set("free_delivery", v as FreeDelivery)}><SelectTrigger><SelectValue /></SelectTrigger>
              <SelectContent>{(Object.keys(FREE_DELIVERY) as FreeDelivery[]).map((d) => <SelectItem key={d} value={d}>{FREE_DELIVERY[d]}</SelectItem>)}</SelectContent></Select>
            <p className="mt-1 text-xs text-muted-foreground">{f.free_delivery === "direct" ? "Przycisk „Pobierz PDF” bez podawania danych." : f.free_delivery === "form_download" ? "Formularz: imię, nazwisko, e-mail — potem pobranie od razu." : "Formularz: imię, nazwisko, e-mail — link do pobrania wysyłany e-mailem."} Dotyczy pliku PDF.</p></div>
        )}
        <div><Label htmlFor="la">Autor lub redaktor</Label><Input id="la" value={f.author_name} onChange={(e) => set("author_name", e.target.value)} maxLength={80} /></div>
        <div><Label htmlFor="lb">Treść (opcjonalna, gdy dodasz kompletny plik PDF)</Label>
          <Textarea id="lb" rows={14} value={f.body} onChange={(e) => set("body", e.target.value)} maxLength={100000} />
          <p className="mt-1 text-xs text-muted-foreground">Akapity oddziel pustą linią. Treść widzą tylko osoby z odpowiednim dostępem.</p></div>
        {(needsUrl) && (
          <div><Label htmlFor="lu">Adres zewnętrzny (https://)</Label><Input id="lu" value={f.external_url} onChange={(e) => set("external_url", e.target.value)} maxLength={2000} placeholder="https://" aria-invalid={!!errors.external_url} aria-describedby={errors.external_url?"lu-err":undefined} />{errors.external_url&&<p id="lu-err" className="mt-1 text-sm text-destructive">{errors.external_url}</p>}</div>
        )}

        <div className="space-y-4 border border-border/60 p-4">
          {!f.id ? <p className="text-sm text-muted-foreground">Uzupełnij tytuł i kategorię. Po zapisaniu szkicu dodasz okładkę i plik. <Button disabled={save.isPending||!!uploading} onClick={()=>save.mutate("draft")}>Zapisz szkic i dodaj pliki</Button></p> : (<>
            <div>
              <Label>Okładka (JPG, PNG, WEBP, maks. 5 MB)</Label>
              <p className="text-xs text-muted-foreground">{cur.data?.item.cover_url ? "Okładka dodana." : "Brak okładki."}</p>
              {cover.data?.url && <img className="my-3 max-h-64 max-w-full object-contain" src={cover.data.url} alt={f.title} />}
              {cover.isError && <button onClick={()=>cover.refetch()}>Ponów pobieranie okładki</button>}
              <div className="mt-2 flex flex-wrap gap-2">
                <Input type="file" accept="image/jpeg,image/png,image/webp" disabled={!!uploading} onChange={(e) => upload("cover", e.target.files?.[0])} className="max-w-xs" />
                {cur.data?.item.cover_url && <Button size="sm" variant="outline" onClick={() => remove("cover")}>Usuń okładkę</Button>}
              </div>
            </div>
            {needsFile && (
              <div>
                <Label>Plik materiału (PDF, MP3, M4A, WAV, MP4, WEBM, maks. 25 MB)</Label>
                <p className="text-xs text-muted-foreground">Nowy PDF jest automatycznie oznaczany znakiem wodnym TNB (małe logo w prawym dolnym rogu każdej strony). Udostępniana jest tylko oznaczona wersja.</p>
                <div className="mt-2 flex flex-wrap items-center gap-2 text-sm">
                  <span className="text-foreground/80">{c?.file_name ?? "Brak pliku."}</span>
                  {wm !== "none" && <Badge variant={wm === "failed" ? "destructive" : wm === "ready" ? "default" : "outline"}>{WM[wm]}</Badge>}
                  {wm === "ready" && c?.watermark_source === "premarked" && <Badge variant="outline">Znak dodany przy składzie</Badge>}
                </div>
                {wm === "failed" && <p className="mt-1 text-sm text-destructive">{c?.watermark_error} Plik nie jest udostępniany.</p>}
                {c?.pdf_generated_at && <p className="mt-1 text-xs text-muted-foreground">Wersja PDF z {fmtDate(c.pdf_generated_at)}{c.body_updated_at ? ` · treść zmieniona ${fmtDate(c.body_updated_at)}` : ""}</p>}
                {stale && <p className="mt-1 text-sm text-destructive">Uwaga: treść edytowalna zmieniła się po wygenerowaniu PDF — plik może być nieaktualny.</p>}
                <div className="mt-2 flex flex-wrap gap-2">
                  {c?.file_path && wm === "ready" && <Button size="sm" variant="outline" title="Wersja ze znakiem wodnym — tę otrzymują czytelnicy." onClick={() => openUrl("final", false)}>Podgląd PDF (wersja dla czytelników)</Button>}
                  {c?.file_path && <Button size="sm" variant="outline" onClick={() => openUrl("final", true)}>Pobierz do kontroli</Button>}
                  {c?.original_path && <Button size="sm" variant="outline" title="Plik źródłowy bez znaku wodnego. Dostępny tylko dla administratora, nigdy dla czytelników." onClick={() => openUrl("original", true)}>Oryginał bez znaku (tylko administrator)</Button>}
                  {wm === "failed" && c?.original_path && <Button size="sm" disabled={!!uploading} onClick={retry}>Ponów przetwarzanie</Button>}
                </div>
                <div className="mt-3 flex flex-wrap gap-2">
                  <Input type="file" accept=".pdf,.mp3,.m4a,.wav,.mp4,.webm" disabled={!!uploading} onChange={(e) => upload("file", e.target.files?.[0])} className="max-w-xs" />
                  {(c?.file_path || c?.original_path) && <Button size="sm" variant="outline" onClick={() => remove("file")}>Usuń plik</Button>}
                </div>
                <label className="mt-2 flex items-start gap-2 text-xs text-muted-foreground"><input type="checkbox" className="mt-0.5" checked={premarked} onChange={(e) => setPremarked(e.target.checked)} />Ten PDF ma już znak wodny TNB dodany przy składzie zgodnie ze standardem — nie dodawaj drugiego (decyzja zapisywana w Dzienniku zdarzeń).</label>
              </div>
            )}
            {uploading && <p className="text-xs text-muted-foreground">Przesyłanie…</p>}
          </>)}
        </div>

        {errors.publish && <p role="alert" className="text-sm text-destructive">{errors.publish}</p>}
        {err && <p role="alert" className="text-sm text-destructive">{err}</p>}
        <div className="flex flex-wrap gap-2">
          <Button variant="outline" disabled={save.isPending||!!uploading} onClick={() => save.mutate(f.status === "published" ? "published" : f.status === "archived" ? "archived" : "draft")}>
            {f.status === "published" ? "Zapisz zmiany" : f.status === "archived" ? "Zapisz (archiwalny)" : "Zapisz szkic"}
          </Button>
          {f.status !== "published" && <Button disabled={save.isPending||!!uploading} onClick={() => save.mutate("published")}>Zapisz i opublikuj</Button>}
          {f.status === "published" && <Button variant="outline" disabled={save.isPending||!!uploading} onClick={() => save.mutate("draft")}>Cofnij do szkicu</Button>}
          {f.id && f.status !== "archived" && <Button variant="outline" disabled={save.isPending||!!uploading} onClick={() => save.mutate("archived")}>Archiwizuj</Button>}
          {f.id && <Button variant="outline" className="min-h-11 text-red-400" disabled={working} onClick={()=>trash.move(f.id!,f.title)}>Usuń materiał</Button>}
          {f.id && (() => { const ps = cur.data?.item.slug ?? f.slug; return ps ? <Button size="sm" variant="outline" asChild><a href={`/biblioteka/${ps}?podglad=1`} target="_blank" rel="noopener">Podgląd karty</a></Button> : null; })()}
        </div>
      </div>
      {dirty && <p className="sticky bottom-0 border-t border-gold/40 bg-background py-2 text-sm text-gold" role="status">Niezapisane zmiany formularza</p>}
    </fieldset>
  );
}

const WM: Record<string, string> = { pending: "Oczekuje na przetworzenie", processing: "Przetwarzanie", ready: "Gotowy", failed: "Błąd przetwarzania", none: "—" };
const REQ_STATUS: Record<string, string> = {
  accepted: "Zgłoszenie przyjęte", pending_send: "Oczekuje na wysyłkę", simulated: "Wysyłka symulowana (test)", sent: "Wysłano",
  download_ready: "Pobranie udostępnione", downloaded: "Pobranie zrealizowane", send_failed: "Błąd wysyłki", expired: "Link wygasł", cancelled: "Zgłoszenie anulowane / dane usunięte",
};

function History({ items }: { items: { id: string; title: string }[] }) {
  const qc = useQueryClient();
  const [itemId, setItemId] = useState<string | null>(null);
  const [emailIn, setEmailIn] = useState(""); const [email, setEmail] = useState("");
  const [mode, setMode] = useState<FreeDelivery | null>(null);
  const [st, setSt] = useState<string | null>(null);
  const [open, setOpen] = useState<string | null>(()=>location.hash.startsWith("#odbior-")?location.hash.slice(8):null);
  useEffect(() => { const t = setTimeout(() => setEmail(emailIn), 300); return () => clearTimeout(t); }, [emailIn]);
  const q = useQuery({ queryKey: ["admin-lib-req", itemId, email, mode, st], queryFn: () => adminListLibraryRequests({ data: { itemId, email, mode, status: st } }) });
  const erase = async (id: string) => {
    if (!confirm("Usunąć dane osobowe z tego zgłoszenia? Zostanie tylko anonimowy wpis.")) return;
    try { await adminEraseLibraryRequest({ data: { id } }); toast.success("Dane usunięte."); qc.invalidateQueries({ queryKey: ["admin-lib-req"] }); } catch (e) { toast.error(errMsg(e)); }
  };
  return (
    <div>
      <h1 className="font-display text-3xl font-semibold uppercase">Historia udostępnień</h1>
      <p className="mt-2 text-sm text-muted-foreground">Pobrania, zgłoszenia i wysyłki bezpłatnych materiałów. Dane osobowe widzą tylko administratorzy; są usuwane po 12 miesiącach.</p>
      <div className="mt-6 grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        <Select value={itemId ?? "all"} onValueChange={(v) => setItemId(v === "all" ? null : v)}><SelectTrigger><SelectValue /></SelectTrigger>
          <SelectContent><SelectItem value="all">Wszystkie materiały</SelectItem>{items.map((i) => <SelectItem key={i.id} value={i.id}>{i.title}</SelectItem>)}</SelectContent></Select>
        <Input placeholder="Szukaj po adresie e-mail" value={emailIn} onChange={(e) => setEmailIn(e.target.value)} maxLength={100} />
        <Select value={mode ?? "all"} onValueChange={(v) => setMode(v === "all" ? null : (v as FreeDelivery))}><SelectTrigger><SelectValue /></SelectTrigger>
          <SelectContent><SelectItem value="all">Każdy sposób</SelectItem>{(Object.keys(FREE_DELIVERY) as FreeDelivery[]).map((m) => <SelectItem key={m} value={m}>{FREE_DELIVERY[m]}</SelectItem>)}</SelectContent></Select>
        <Select value={st ?? "all"} onValueChange={(v) => setSt(v === "all" ? null : v)}><SelectTrigger><SelectValue /></SelectTrigger>
          <SelectContent><SelectItem value="all">Każdy status</SelectItem>{Object.entries(REQ_STATUS).map(([k, v]) => <SelectItem key={k} value={k}>{v}</SelectItem>)}</SelectContent></Select>
      </div>
      <div className="mt-6 space-y-2">
        {q.isLoading ? <p className="text-sm text-muted-foreground">Ładowanie…</p>
          : q.error ? <p className="text-sm text-destructive">{errMsg(q.error)}</p>
          : !q.data?.length ? <p className="border border-border/60 p-6 text-sm text-muted-foreground">Brak zdarzeń.</p>
          : q.data.map((r) => (
            <div key={r.id} id={"odbior-"+r.id} ref={el=>{if(el && open===r.id && location.hash==="#odbior-"+r.id)el.scrollIntoView({block:"center"});}} className="border border-border/60 p-4">
              <button className="flex w-full flex-col gap-1 text-left sm:flex-row sm:items-center sm:justify-between" onClick={() => setOpen(open === r.id ? null : r.id)}>
                <span className="min-w-0 break-words"><span className="font-medium">{r.item_title}</span><span className="block text-xs text-muted-foreground">{fmtDate(r.created_at)} · {FREE_DELIVERY[r.mode as FreeDelivery]} · {r.email ?? (r.user_id ? "zalogowany użytkownik" : "anonimowo")}</span></span>
                <Badge variant={r.status === "send_failed" ? "destructive" : "outline"}>{REQ_STATUS[r.status] ?? r.status}</Badge>
              </button>
              {open === r.id && (
                <dl className="mt-3 grid gap-x-4 gap-y-1 break-words text-xs sm:grid-cols-[12rem_1fr]">
                  <dt className="text-muted-foreground">Identyfikator zdarzenia</dt><dd>{r.id}</dd>
                  <dt className="text-muted-foreground">Materiał</dt><dd>{r.item_id}</dd>
                  <dt className="text-muted-foreground">Imię i nazwisko</dt><dd>{[r.first_name, r.last_name].filter(Boolean).join(" ") || "—"}</dd>
                  <dt className="text-muted-foreground">Użytkownik</dt><dd>{r.user_id ?? "—"}</dd>
                  <dt className="text-muted-foreground">Wysyłka</dt><dd>{r.notification_status ?? "—"}</dd>
                  <dt className="text-muted-foreground">Pobrano</dt><dd>{r.downloaded_at ? `${fmtDate(r.downloaded_at)} (×${r.download_count})` : "—"}</dd>
                  <dt className="text-muted-foreground">Link ważny do</dt><dd>{r.token_expires_at ? fmtDate(r.token_expires_at) : "—"}</dd>
                  <dt className="text-muted-foreground">Zgoda</dt><dd>{r.consent_at ? `${fmtDate(r.consent_at)} · wersja ${r.privacy_version}` : "—"}</dd>
                  <dt className="text-muted-foreground">Usunięcie danych</dt><dd>{fmtDate(r.retention_until)}</dd>
                  {r.email && <dd className="sm:col-start-2"><Button size="sm" variant="outline" onClick={() => erase(r.id)}>Usuń dane osobowe</Button></dd>}
                </dl>
              )}
            </div>
          ))}
      </div>
    </div>
  );
}
