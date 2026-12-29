import { Moderation } from "@/components/community/Moderation";
import { Social } from "@/components/community/Social";
import { DiscussionLists } from "@/components/community/DiscussionTools";
import { useWriteAccess } from "@/components/community/WriteAccess";
import { createFileRoute, Link } from "@tanstack/react-router";
import { useInfiniteQuery, useQueryClient } from "@tanstack/react-query";
import { useEffect, useState, type FormEvent } from "react";
import { toast } from "sonner";
import { PageShell } from "@/components/tnb/PageShell";
import { JoinDialog } from "@/components/community/JoinDialog";
import { PostCard, SectorSelect, VisibilitySelect } from "@/components/community/PostCard";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";
import { PAGE, POST_MAX, SECTORS, SORT_LABEL, createPost, listPosts, useUid, type Sector, type Sort, type Visibility } from "@/lib/community";
import { CommunityCode, CommunitySidebar } from "@/components/community/CommunitySidebar";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";

export const Route = createFileRoute("/spolecznosc/")({
  head: () => ({
    meta: [
      { title: "Rozmowy społeczności — Tata Na Baczności" },
      { name: "description", content: "Społeczność Tata Na Baczności: wymiana doświadczeń, rozmowa i wzajemne wsparcie ojców. Przeczytaj publiczne wpisy i dołącz." },
      { property: "og:title", content: "Rozmowy społeczności — Tata Na Baczności" },
      { property: "og:description", content: "Miejsce wymiany doświadczeń, rozmowy i wzajemnego wsparcia ojców." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary_large_image" },
    ],
  }),
  component: Community,
});

function Community() {
  const qc = useQueryClient();
  const { uid, ready } = useUid();
  const signedIn = !!uid;
  const write = useWriteAccess(uid);
  const [tab, setTab] = useState<"all" | "mine">("all");
  const [question, setQuestion] = useState("");
  const [body, setBody] = useState("");
  const [vis, setVis] = useState<Visibility>("community");
  const [sector, setSector] = useState<Sector>("ogolne");
  const [compose,openComposer]=useState(()=>location.hash==="#new-post");
  const [join, setJoin] = useState(false);
  const [sort, setSort] = useState<Sort>("newest");
  const [filter, setFilter] = useState<Sector | null>(null);
  const [author, setAuthor] = useState<string | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  // "Rozpocznij rozmowę" on the home page links here with #new-post — focus the existing form.
  useEffect(() => {
    if (!ready || !signedIn || !compose) return;
    const el = (document.getElementById("new-post") ?? document.getElementById("write-access")) as HTMLTextAreaElement | null;
    el?.scrollIntoView({ block: "center" }); el?.focus({ preventScroll: true });
  }, [ready, signedIn,compose]);
  const feed = useInfiniteQuery({
    queryKey: ["community", signedIn ? tab : "public", uid, sort, filter, author],
    queryFn: ({ pageParam }) => listPosts(pageParam, signedIn && tab === "mine", signedIn, sort, filter, author),
    initialPageParam: 0,
    enabled: ready,
    getNextPageParam: (last, all) => (last.length === PAGE ? all.length : undefined),
  });
  const refresh = () => qc.invalidateQueries({ queryKey: ["community"] });
  const posts = feed.data?.pages.flat() ?? [];

  async function submit(e: FormEvent) {
    e.preventDefault();
    if (busy) return;
    setBusy(true); setErr(null);
    try { if(question.trim() && question.trim().length<3) throw new Error("Pytanie musi zawierać co najmniej 3 znaki."); await createPost(body, vis, sector, question); setQuestion(""); setBody(""); setVis("community"); setSector(filter??"ogolne"); openComposer(false); toast.success("Post został opublikowany."); refresh(); }
    catch (x) { setErr(x instanceof Error ? x.message : "Wystąpił błąd."); }
    finally { setBusy(false); }
  }

  return (
    <PageShell>
      <div className="mx-auto max-w-4xl px-4 py-4 sm:px-7 lg:py-7">
        <header className="mb-3 flex flex-wrap items-center justify-between gap-2">
         <h1 className="font-display text-3xl font-semibold sm:text-4xl">Rozmowy <span className="text-gold">TnB</span></h1>
         <Button type="button" disabled={!ready} className="min-h-11 rounded-xl" onClick={()=>{if(!signedIn){setJoin(true);return}openComposer(!compose)}}>{compose&&signedIn?"Zwiń formularz":"+ Nowy wątek"}</Button>
        </header>
        <JoinDialog open={join} onOpenChange={setJoin} message="Aby rozpocząć rozmowę, zaloguj się lub dołącz do społeczności TnB."/>
        <CommunitySidebar signedIn={signedIn} sector={filter}
         onSector={k=>{setFilter(k);setAuthor(null);if(!body)setSector(k??"ogolne")}}
         onAuthor={a=>{setAuthor(a);setFilter(null);setTab("all")}}/>
        {ready&&signedIn&&compose&&<section aria-label="Nowy wątek" className="mt-3 rounded-xl border border-gold/30 bg-card p-4">
          {!write.allowed ? write.notice : (
              <form onSubmit={submit} className="text-left">
                <label htmlFor="new-post" className="eyebrow text-gold">Nowy post</label>
                <Textarea id="new-post" value={body} onChange={(e) => setBody(e.target.value)} rows={4} maxLength={POST_MAX}
                  placeholder="Co chcesz powiedzieć innym ojcom?" className="mt-3 bg-background/60" />
                <details className="mt-4"><summary className="cursor-pointer text-sm text-gold">Dodaj ankietę Tak / Nie</summary>
                  <label className="mt-2 block text-sm">Pytanie do ankiety<input className="mt-2 block w-full rounded border border-border bg-background p-3" maxLength={180} value={question} onChange={event=>setQuestion(event.target.value)} /></label>
                  <p className="mt-1 text-xs text-muted-foreground">Puste pole oznacza brak ankiety. Po publikacji pytania nie można zmienić. Ankieta jest dostępna po otwarciu rozmowy przez członków.</p>
                </details>
                <div className="mt-3 flex flex-col gap-3 sm:flex-row">
                  <div><label htmlFor="new-post-sector" className="mb-1.5 block text-xs text-muted-foreground">Temat</label><SectorSelect id="new-post-sector" value={sector} onChange={setSector} /></div>
                  <div><label htmlFor="new-post-vis" className="mb-1.5 block text-xs text-muted-foreground">Widoczność</label><VisibilitySelect id="new-post-vis" value={vis} onChange={setVis} /></div>
                </div>
                <div className="mt-3 flex flex-wrap items-center justify-between gap-3">
                  <span className="text-xs text-muted-foreground">{body.trim().length} / {POST_MAX}</span>
                  <Button type="submit" disabled={busy} className="uppercase tracking-[0.15em]">{busy ? "Publikowanie…" : "Opublikuj"}</Button>
                </div>
                {err && <p role="alert" className="mt-3 text-sm text-destructive">{err}</p>}
              </form>
            )}
          </section>}
        <div id="feed" className="mt-2 flex scroll-mt-24 flex-wrap items-center justify-between gap-1 border-b border-border/60 pb-2">
          <div>
            {!signedIn&&<h2 className="text-sm text-gold">Publiczne wpisy</h2>}
            {signedIn && (
              <div className="flex gap-1" role="tablist">
                {(["all", "mine"] as const).map((t) => (
                  <button key={t} role="tab" aria-selected={tab === t} onClick={() => setTab(t)}
                    className={`min-h-11 border-b-2 px-2 text-sm ${tab === t ? "border-gold text-gold" : "border-transparent text-muted-foreground hover:text-foreground"}`}>
                    {t === "all" ? "Wszystkie" : "Moje"}
                  </button>
                ))}
              </div>
            )}
          </div>
          <Select value={sort} onValueChange={(v) => setSort(v as Sort)}>
            <SelectTrigger className="h-11 w-36" aria-label="Sortowanie"><SelectValue /></SelectTrigger>
            <SelectContent>{(Object.keys(SORT_LABEL) as Sort[]).map((k) => <SelectItem key={k} value={k}>{SORT_LABEL[k]}</SelectItem>)}</SelectContent>
          </Select>
        </div>

        {(filter || author) && (
          <p className="mt-4 flex flex-wrap items-center gap-2 text-sm text-muted-foreground">
            {filter ? <>Temat · <span className="text-gold">{SECTORS[filter]}</span></> : <>Wpisy: <span className="text-gold">{author==="::followed"?"Obserwowane osoby":author}</span></>}
            <button type="button" className="text-gold underline" onClick={() => { setFilter(null); setAuthor(null); }}>Pokaż wszystkie</button>
          </p>
        )}
        <div className="mt-3 space-y-4">
          {(!ready || feed.isLoading) && <p className="text-sm text-muted-foreground">Wczytywanie postów…</p>}
          {feed.error && (
            <div role="alert" className="border-l-2 border-destructive bg-destructive/10 px-4 py-3 text-sm">
              {(feed.error as Error).message} <button className="ml-2 text-gold underline" onClick={() => feed.refetch()}>Spróbuj ponownie</button>
            </div>
          )}
          {ready && !feed.isLoading && !feed.error && posts.length === 0 && (
            <p className="border border-dashed border-border/60 px-5 py-10 text-center text-sm text-muted-foreground">
              {!signedIn ? "Nie ma jeszcze publicznych wpisów. Dołącz, aby czytać rozmowy społeczności." : tab === "all" ? "Nie ma jeszcze żadnych postów. Napisz pierwszy." : "Nie opublikowałeś jeszcze żadnego posta."}
            </p>
          )}
          {posts.map((p) => <PostCard canEdit={write.allowed} key={`${p.id}-${p.updated_at}-${p.visibility}-${p.sector}-${p.reactions}-${p.reacted}-${p.comments}`} post={p} uid={uid} onChanged={refresh} />)}
          {!feed.hasNextPage && posts.length > 0 && <p className="pt-2 text-center text-xs uppercase tracking-[0.2em] text-muted-foreground">To już wszystkie wpisy</p>}
          {feed.hasNextPage && (
            <Button variant="outline" className="w-full" disabled={feed.isFetchingNextPage} onClick={() => feed.fetchNextPage()}>
              {feed.isFetchingNextPage ? "Wczytywanie…" : "Pokaż starsze posty"}
            </Button>
          )}
        </div>
        <div className="mt-6 border-t border-border/60 pt-3">
          <details className="py-2"><summary className="cursor-pointer text-gold">Zasady rozmów</summary><CommunityCode/></details>
          {uid&&<details className="py-2"><summary className="cursor-pointer text-gold">Moje narzędzia społeczności</summary>
        {uid && <Moderation key={"mod"+uid} uid={uid}/>}
        {uid && <Social key={"profile"+uid} uid={uid} show={g=>{setFilter(g);setSector(g??"ogolne");setAuthor(g?null:"::followed");setTab("all");document.getElementById("feed")?.scrollIntoView();}}/>}
        {uid && <DiscussionLists key={uid} uid={uid} />}
          </details>}
          <Link className="inline-block py-3 text-sm text-gold" to="/artykuly">Artykuły Sebastiana →</Link>
        </div>
      </div>
    </PageShell>
  );
}
