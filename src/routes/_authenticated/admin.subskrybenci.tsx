import { createFileRoute } from "@tanstack/react-router";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useState } from "react";
import type { SupabaseClient } from "@supabase/supabase-js";
import { supabase } from "@/integrations/supabase/client";
import { getDashboard, listSubscribers } from "@/lib/api/admin";
import { fmtDate, SUB_STATUS , errMsg } from "@/components/admin/format";
import { bySource, sourceLabel, summarize, type SubscriberSource } from "@/lib/subscribers";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Badge } from "@/components/ui/badge";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";

export const Route = createFileRoute("/_authenticated/admin/subskrybenci")({ component: Subscribers });

type St = "all" | "pending" | "active" | "unsubscribed";
type Filters = { status: St; source: SubscriberSource; q: string; from: string; to: string };
const LIST_LIMIT = 5000;

function csvCell(v: unknown) {
  const s = v == null ? "" : String(v);
  const safe = /^[=+\-@\t\r]/.test(s) ? `'${s}` : s; // CSV formula-injection guard
  return `"${safe.replace(/"/g, '""')}"`;
}

type WaitlistRow = {id:string;first_name:string;email:string;status:"pending"|"active"|"unsubscribed";created_at:string;confirmed_at:string|null;launch_state:"waiting"|"sending"|"sent"|"failed";launch_sent_at:string|null};
const WAITLIST_SEND: Record<WaitlistRow["launch_state"],string> = {waiting:"Oczekuje na premierę",sending:"W trakcie / do sprawdzenia",sent:"Przyjęte przez SMTP",failed:"Błąd wysyłki — do sprawdzenia"};
function PrelaunchSubscribers() {
  const [page,setPage] = useState(0);
  const size=50;
  const client=useQueryClient();
  const [publishing,setPublishing]=useState(false);
  const [publishError,setPublishError]=useState("");
  const release=useQuery({queryKey:["admin-prelaunch-release"],queryFn:async()=>{
    const {data,error}=await (supabase as unknown as SupabaseClient).from("prelaunch_release").select("opened_at").eq("id",1).single();
    if(error||!data) throw new Error("Nie udało się odczytać statusu premiery.");
    return data.opened_at as string|null;
  }});
  async function publish(){
    if(publishing||release.isError||release.isPending||release.data) return;
    if(!window.confirm("Czy na pewno uruchomić oficjalną premierę? Strona stanie się dostępna, a system wyśle jednorazowe powiadomienia do osób z potwierdzoną zgodą. To nie jest tryb testowy.")) return;
    setPublishing(true);setPublishError("");
    try {
      const {data,error}=await (supabase as unknown as SupabaseClient).rpc("tnb_publish_prelaunch",{p_confirm:true});
      if(error||data!==true) throw new Error("Nie udało się uruchomić premiery.");
      await Promise.all([release.refetch(),query.refetch(),client.invalidateQueries({queryKey:["platform-settings-public"]})]);
    } catch {setPublishError("Nie udało się potwierdzić publikacji. Odśwież status przed ponowną próbą.");await release.refetch();}
    finally {setPublishing(false);}
  }
  const query=useQuery({queryKey:["admin-prelaunch-subs",page],queryFn:async()=>{
    // Column-based grants and role-checked RLS are enforced server-side. No tokens.
    const {data,error,count}=await (supabase as unknown as SupabaseClient).from("prelaunch_subscribers")
      .select("id,first_name,email,status,created_at,confirmed_at,launch_state,launch_sent_at",{count:"exact"})
      .order("created_at",{ascending:false}).order("id",{ascending:false}).range(page*size,(page+1)*size-1);
    if(error) throw new Error("Nie udało się pobrać listy premierowej.");
    return {rows:(data??[]) as WaitlistRow[],count:count??0};
  }});
  function download() {
    const rows=query.data?.rows;
    if(!rows?.length) return;
    const cols=["first_name","email","status","created_at","confirmed_at","launch_state","launch_sent_at"] as const;
    const blob=new Blob(["\uFEFF"+[cols.join(","),...rows.map(r=>cols.map(c=>csvCell(r[c])).join(","))].join("\r\n")],{type:"text/csv;charset=utf-8"});
    const a=document.createElement("a");a.href=URL.createObjectURL(blob);a.download=`premiera-strona-${page+1}.csv`;a.click();URL.revokeObjectURL(a.href);
  }
  return <section className="mt-6 border border-border p-4">
    <h2 className="font-display text-xl font-semibold">Lista oczekujących na premierę</h2>
    <p className="mt-2 text-sm text-muted-foreground">Wiadomość otrzymają osoby, które potwierdziły zapis i nie wycofały zgody. Newsletter ma osobną listę. Wysyłka rozpocznie się wyłącznie po świadomym uruchomieniu oficjalnej premiery z tego panelu. Zwykła zmiana trybu konserwacji nie wysyła wiadomości.</p>
    <div className="mt-4 border border-border p-3 space-y-2">
      {release.isPending?<p>Sprawdzanie statusu premiery…</p>:release.isError?<p role="alert">Nie udało się sprawdzić statusu premiery.</p>:release.data?<p role="status">Oficjalna premiera: {fmtDate(release.data)}. Kolejka powiadomień jest uruchomiona.</p>:<><p>Oficjalna premiera jeszcze nie została uruchomiona.</p><Button type="button" disabled={publishing||!query.data||query.isError} onClick={publish}>{publishing?"Uruchamianie…":"Uruchom premierę i powiadom zapisanych"}</Button></>}
      {publishError&&<p role="alert" className="text-destructive">{publishError}</p>}
    </div>
    <div className="mt-3 flex flex-wrap items-center gap-3"><span>Zapisy: {query.data?.count??"—"}</span><Button variant="outline" type="button" onClick={()=>query.refetch()} disabled={query.isFetching}>Odśwież</Button><Button type="button" onClick={download} disabled={!query.data?.rows.length}>Eksportuj widoczne CSV</Button></div>
    {query.isLoading && <p className="mt-3">Ładowanie…</p>}
    {query.error && <p role="alert" className="mt-3 text-destructive">Nie udało się pobrać listy premierowej.</p>}
    {query.data?.count===0 && <p className="mt-3">Brak zapisów.</p>}
    {!!query.data?.rows.length && <div className="mt-4 overflow-x-auto"><table className="w-full text-sm"><thead><tr className="text-left"><th className="p-2">Imię</th><th className="p-2">E-mail</th><th className="p-2">Status zgody</th><th className="p-2">Potwierdzenie</th><th className="p-2">Powiadomienie</th></tr></thead><tbody>
      {query.data.rows.map(r=><tr key={r.id} className="border-t border-border"><td className="p-2">{r.first_name}</td><td className="p-2">{r.email}</td><td className="p-2">{SUB_STATUS[r.status]}</td><td className="p-2">{fmtDate(r.confirmed_at)}</td><td className="p-2">{r.status==="unsubscribed"&&r.launch_state!=="sent"?"Nie wysyłamy":WAITLIST_SEND[r.launch_state]} {r.launch_sent_at&&fmtDate(r.launch_sent_at)}</td></tr>)}
    </tbody></table></div>}
    <div className="mt-4 flex gap-2"><Button variant="outline" disabled={page===0} onClick={()=>setPage(p=>p-1)}>Poprzednia</Button><Button variant="outline" disabled={(page+1)*size>=(query.data?.count??0)} onClick={()=>setPage(p=>p+1)}>Następna</Button></div>
  </section>;
}
function Subscribers() {
  const [showWaitlist,setShowWaitlist]=useState(true);
  const list = listSubscribers;
  const [draft, setDraft] = useState<Filters>({ status: "all", source: "all", q: "", from: "", to: "" });
  const [f, setF] = useState<Filters>(draft);
  const [openId, setOpenId] = useState<string | null>(null);
  const { data: rows, isLoading, error, refetch, isFetching } = useQuery({ queryKey: ["admin-subs", f], queryFn: () => list({ data: f }) });
  // The source filter is applied here as well, so an older backend that ignores it cannot mislabel rows.
  const data = rows && bySource(rows, f.source);
  const sum = data && summarize(data);
  const dash = getDashboard;
  const counts = useQuery({ queryKey: ["admin-dashboard"], queryFn: () => dash() });
  const open = data?.find((r) => r.id === openId);

  function exportCsv() {
    if (!data?.length) return;
    const cols = ["first_name", "email", "status", "source", "opt_in_method", "consent_version", "consent_given_at", "confirmed_at", "unsubscribed_at", "subscribe_count", "created_at"] as const;
    const lines = [cols.join(","), ...data.map((r) => cols.map((c) => csvCell(c === "status" ? SUB_STATUS[r.status] : r[c])).join(","))];
    const blob = new Blob(["\uFEFF" + lines.join("\r\n")], { type: "text/csv;charset=utf-8" });
    const a = document.createElement("a");
    a.href = URL.createObjectURL(blob);
    a.download = `subskrybenci-${new Date().toISOString().slice(0, 10)}.csv`;
    a.click();
    URL.revokeObjectURL(a.href);
  }

  return (
    <div>
      <h1 className="font-display text-3xl font-semibold uppercase">Zapisy na otwarcie i newsletter</h1>
      <p className="mt-3 max-w-3xl text-sm text-muted-foreground">
        Lista premierowa i newsletter mają odrębne zgody. Poniżej znajduje się dotychczasowa historia newslettera.
      </p>
      <Button className="mt-4" variant="outline" type="button" onClick={()=>setShowWaitlist(v=>!v)}>{showWaitlist?"Ukryj listę premierową":"Pokaż listę premierową"}</Button>
      {showWaitlist && <PrelaunchSubscribers />}
      {counts.data && (
        <p className="mt-3 text-sm text-muted-foreground">
          Wszystkie zapisy w bazie: {counts.data.active + counts.data.pending + counts.data.unsub} · Aktywni: <span className="text-gold">{counts.data.active}</span> · Oczekujący: {counts.data.pending} · Wypisani: {counts.data.unsub}
        </p>
      )}
      <form className="mt-6 flex flex-wrap items-end gap-3" onSubmit={(e) => { e.preventDefault(); setF(draft); }}>
        <div className="space-y-1"><Label>Status</Label>
          <Select value={draft.status} onValueChange={(v) => setDraft({ ...draft, status: v as St })}>
            <SelectTrigger className="w-40" aria-label="Status"><SelectValue /></SelectTrigger>
            <SelectContent>
              <SelectItem value="all">Wszystkie</SelectItem>
              <SelectItem value="active">Aktywny</SelectItem>
              <SelectItem value="pending">Oczekuje</SelectItem>
              <SelectItem value="unsubscribed">Wypisany</SelectItem>
            </SelectContent>
          </Select>
        </div>
        <div className="space-y-1"><Label>Źródło</Label>
          <Select value={draft.source} onValueChange={(v) => setDraft({ ...draft, source: v as SubscriberSource })}>
            <SelectTrigger className="w-52" aria-label="Źródło"><SelectValue /></SelectTrigger>
            <SelectContent>
              <SelectItem value="all">Wszystkie źródła</SelectItem>
              <SelectItem value="prelaunch">{sourceLabel("prelaunch")}</SelectItem>
              <SelectItem value="homepage">{sourceLabel("homepage")}</SelectItem>
            </SelectContent>
          </Select>
        </div>
        <div className="space-y-1"><Label htmlFor="sq">E-mail</Label><Input id="sq" value={draft.q} onChange={(e) => setDraft({ ...draft, q: e.target.value })} className="w-56" /></div>
        <div className="space-y-1"><Label htmlFor="sf">Zapis od</Label><Input id="sf" type="date" value={draft.from} onChange={(e) => setDraft({ ...draft, from: e.target.value })} /></div>
        <div className="space-y-1"><Label htmlFor="st">Zapis do</Label><Input id="st" type="date" value={draft.to} onChange={(e) => setDraft({ ...draft, to: e.target.value })} /></div>
        <Button type="submit" variant="outline">Filtruj</Button>
        <Button type="button" onClick={exportCsv} disabled={!data?.length}>Eksportuj CSV ({data?.length ?? 0})</Button>
      </form>
      {error && (
        <div role="alert" className="mt-4 flex flex-wrap items-center gap-3 text-sm text-destructive">
          <span>Nie udało się wczytać zapisów: {errMsg(error)}</span>
          <Button type="button" size="sm" variant="outline" disabled={isFetching} onClick={() => refetch()}>Spróbuj ponownie</Button>
        </div>
      )}
      {sum && !error && (
        <p className="mt-4 text-sm" data-testid="subscriber-summary">
          Wyświetlono: <b className="text-gold">{sum.total}</b> · Aktywni: {sum.active} · Oczekują na potwierdzenie: {sum.pending} · Wypisani: {sum.unsubscribed} · Ze strony przedpremierowej: {sum.prelaunch}
          {rows && rows.length >= LIST_LIMIT && <span className="text-destructive"> · Lista pokazuje najnowsze {LIST_LIMIT} zapisów; zawęź filtry, aby zobaczyć starsze.</span>}
        </p>
      )}
      <div className="mt-6 overflow-x-auto border border-border/60">
        <table className="w-full text-sm">
          <thead className="text-left text-muted-foreground"><tr className="border-b border-border/60">
            <th className="p-3">Imię</th><th className="p-3">E-mail</th><th className="p-3">Status</th><th className="p-3">Źródło</th><th className="p-3">Zapis</th><th className="p-3">Potwierdzenie</th><th className="p-3"></th>
          </tr></thead>
          <tbody>
            {isLoading && <tr><td className="p-3 text-muted-foreground" colSpan={7}>Ładowanie…</td></tr>}
            {!error && data?.length === 0 && <tr><td className="p-3 text-muted-foreground" colSpan={7}>Brak zapisów dla wybranych filtrów.</td></tr>}
            {data?.map((r) => (
              <tr key={r.id} className="border-b border-border/40">
                <td className="p-3">{r.first_name || "—"}</td>
                <td className="p-3">{r.email}</td>
                <td className="p-3"><Badge variant={r.status === "active" ? "default" : "outline"}>{SUB_STATUS[r.status]}</Badge></td>
                <td className="p-3">{sourceLabel(r.source)}</td>
                <td className="p-3">{fmtDate(r.created_at)}</td>
                <td className="p-3">{fmtDate(r.confirmed_at)}</td>
                <td className="p-3"><Button size="sm" variant="ghost" onClick={() => setOpenId(r.id)}>Szczegóły</Button></td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <Dialog open={!!open} onOpenChange={(o) => !o && setOpenId(null)}>
        <DialogContent>
          <DialogHeader><DialogTitle>{open?.email}</DialogTitle></DialogHeader>
          {open && (
            <dl className="grid grid-cols-[auto_1fr] gap-x-4 gap-y-2 text-sm">
              <dt className="text-muted-foreground">Imię</dt><dd>{open.first_name || "—"}</dd>
              <dt className="text-muted-foreground">Status</dt><dd>{SUB_STATUS[open.status]}</dd>
              <dt className="text-muted-foreground">Źródło</dt><dd>{sourceLabel(open.source)}</dd>
              <dt className="text-muted-foreground">Metoda zapisu</dt><dd>{open.opt_in_method === "double" ? "Z potwierdzeniem e-mail" : "Jednoetapowa"}</dd>
              <dt className="text-muted-foreground">Pierwszy zapis</dt><dd>{fmtDate(open.created_at)}</dd>
              <dt className="text-muted-foreground">Zgoda udzielona</dt><dd>{fmtDate(open.consent_given_at)}</dd>
              <dt className="text-muted-foreground">Wersja zgody</dt><dd>{open.consent_version}</dd>
              <dt className="text-muted-foreground">Potwierdzono</dt><dd>{fmtDate(open.confirmed_at)}</dd>
              <dt className="text-muted-foreground">Wypisano</dt><dd>{fmtDate(open.unsubscribed_at)}</dd>
              <dt className="text-muted-foreground">Liczba zapisów</dt><dd>{open.subscribe_count}</dd>
              <dt className="text-muted-foreground">Ostatnia zmiana</dt><dd>{fmtDate(open.updated_at)}</dd>
              <dt className="text-muted-foreground">Treść zgody</dt><dd className="italic">{open.consent_text}</dd>
            </dl>
          )}
        </DialogContent>
      </Dialog>
    </div>
  );
}
