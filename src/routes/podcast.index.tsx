import { CookieSettings, useChoices, YoutubeConsent } from "@/components/tnb/CookieConsent";
import { createFileRoute, Link } from "@tanstack/react-router";
import { useQuery } from "@tanstack/react-query";
import { useEffect, useMemo, useState } from "react";
import { Music2, Clapperboard, Youtube, Instagram, MessagesSquare, Clock, Headphones, Lock, Search, ArrowRight } from "lucide-react";
import { FavoriteButton, EpisodePlayButton, PodcastArtwork, usePodcastPlayback } from "@/components/podcast/PodcastPlayback";
import microphone from "@/assets/tnb-podcast-mikrofon.jpg";
import { PageShell } from "@/components/tnb/PageShell";
import { ChannelsSection, StorySection } from "@/components/voice/VoiceSections";
import { listEpisodes } from "@/lib/api/podcast";
import { coverUrl, fmtDay, fmtDuration, type PublicEpisode } from "@/lib/podcast";
import { getPodcastLayout } from "@/lib/api/platform";
import { listVideos } from "@/lib/api/youtube";
import { listInstagram } from "@/lib/api/voice";
import { buildMedia, SOURCE_LABEL, type MediaItem } from "@/lib/voice-media";

const TITLE = "Głos TNB — historie, rozmowy i głosy ludzi w drodze";
const DESC = "Głos TNB: podcast, rozmowy, materiały wideo i miejsce, w którym możesz zgłosić własną historię. Bez udawania, bez gotowych recept.";

export const Route = createFileRoute("/podcast/")({
  head: () => ({
    meta: [
      { title: TITLE }, { name: "description", content: DESC },
      { property: "og:title", content: TITLE }, { property: "og:description", content: DESC },
      { property: "og:type", content: "website" }, { name: "twitter:card", content: "summary" },
    ],
  }),
  component: PodcastPage,
});

type Channel = "podcast" | "muzyka" | "manual" | "youtube" | "instagram" | "story";
const sections = [
  ["podcast","Podcasty", Headphones], ["muzyka","Muzyka", Music2],
  ["manual","Wideo",Clapperboard], ["youtube","YouTube",Youtube],
  ["instagram","Instagram",Instagram], ["story","Twoja historia", MessagesSquare],
] as const;

function PodcastPage() {
  const eps = useQuery({ queryKey: ["podcast"], queryFn: () => listEpisodes() });
  const vids = useQuery({ queryKey: ["voice-videos"], queryFn: () => listVideos() });
  const ig = useQuery({ queryKey: ["voice-instagram"], queryFn: () => listInstagram(), staleTime: 300_000 });
  const layout = useQuery({ queryKey: ["podcast-layout"], queryFn: () => getPodcastLayout() });
  const [channel, setChannel] = useState<Channel>("podcast");
  const [q,setQ] = useState("");
  const [video,setVideo] = useState<string | null>(null);
  const p = usePodcastPlayback();
  useEffect(()=>{ if(p.playing) setVideo(null); },[p.playing]);
  const all = useMemo(() => buildMedia([],vids.data ?? [],ig.data?.connected ? ig.data.items : []),[vids.data,ig.data]);
  const audio = eps.data ?? [];
  const tabs = sections.filter(([key]) => key === "podcast" || key === "story" ||
    (key === "muzyka" ? audio.some(e=>e.category==="muzyka") : all.some(m=>m.source===key)));
  const selected = vids.data?.find(v=>v.id===video && v.youtube_id);
  const list = all.filter(m=>m.source===channel && (m.title+" "+m.summary).toLocaleLowerCase("pl").includes(q.trim().toLocaleLowerCase("pl")));
  const watch = (id: string) => {
    p.pause();
    setVideo(id);
    requestAnimationFrame(()=>document.getElementById("ogladaj")?.scrollIntoView({block:"nearest"}));
  };
  return <PageShell>
    <div className="mx-auto max-w-6xl px-4 pb-14 pt-7 sm:px-8 sm:pt-12">
      <header className="flex items-center justify-between gap-4">
        <h1 className="font-display text-4xl font-semibold tracking-tight sm:text-5xl">Głos <span className="text-gold">TnB</span></h1>
        {p.episode && <button type="button" className="inline-flex min-h-11 items-center gap-2 text-sm text-gold" onClick={()=>p.setMode("full")}><Headphones size={18}/>Odtwarzacz</button>}
      </header>
      <nav aria-label="Wybierz rodzaj materiału" className="mt-5 flex flex-wrap gap-x-4 gap-y-1 border-b border-border/70 sm:gap-x-8">
        {tabs.map(([key,name,Icon])=><button type="button" key={key} aria-pressed={channel===key}
          className={"inline-flex min-h-12 items-center gap-1.5 border-b-2 text-sm font-medium transition-colors "+(channel===key?"border-gold text-gold":"border-transparent text-muted-foreground hover:text-foreground")}
          onClick={()=>{if(key!==channel){setVideo(null);setQ("");setChannel(key);}}}><Icon size={17}/>{name}</button>)}
      </nav>
      {channel==="podcast" || channel==="muzyka" ?
        <PodcastCatalogue key={channel} music={channel==="muzyka"} episodes={audio.filter(e=>(e.category==="muzyka")===(channel==="muzyka"))} loading={eps.isLoading} failed={eps.isError} retry={()=>void eps.refetch()} grid={layout.data==="grid"}/> :
        channel==="story" ? <StorySection/> :
        <section className="py-6">
          {selected && !p.playing && <div id="ogladaj" className="mb-6 scroll-mt-24">
            <YoutubeConsent><iframe title={selected.title} className="aspect-video w-full rounded-2xl bg-black" allow="autoplay; encrypted-media; picture-in-picture; fullscreen" allowFullScreen src={"https://www.youtube-nocookie.com/embed/"+selected.youtube_id+"?rel=0&autoplay=1"}/></YoutubeConsent>
            <button type="button" className="min-h-11 text-sm text-gold" onClick={()=>setVideo(null)}>Zamknij film</button>
          </div>}
          <label className="relative block max-w-sm"><Search size={17} className="absolute left-4 top-3.5 text-muted-foreground"/><input className="w-full rounded-full border border-border bg-card py-3 pl-11 pr-4 text-sm" aria-label="Szukaj materiału" placeholder="Szukaj w tej sekcji" value={q} onChange={event=>setQ(event.target.value)}/></label>
          {!list.length && <p className="py-8 text-muted-foreground">Brak pasujących materiałów.</p>}
          <div className="mt-6 grid gap-5 sm:grid-cols-2 lg:grid-cols-3">{list.map(m=><Card key={m.key} m={m} grid onWatch={watch}/>)}</div>
        </section>}
      {(vids.isError || ig.isError) && <button type="button" className="py-4 text-sm text-gold" onClick={()=>{if(vids.isError)void vids.refetch();if(ig.isError)void ig.refetch();}}>Nie udało się pobrać części kanałów. Spróbuj ponownie</button>}
      <details className="mt-8 border-t border-border/60"><summary className="cursor-pointer py-5 text-sm text-muted-foreground">Pozostałe kanały TnB</summary><ChannelsSection/></details>
    </div>
  </PageShell>;
}

function PodcastCatalogue({ music, episodes, loading, failed, retry, grid }: { music: boolean; episodes: PublicEpisode[] | undefined; loading: boolean; failed: boolean; retry: () => void; grid: boolean }) {
  const playback = usePodcastPlayback();
  const { progress } = useChoices();
  const [query, setQuery] = useState("");
  const [filter, setFilter] = useState<"all" | "continue" | "favorites">("all");
  const catalogue = episodes ?? [];
  const ordered = [...catalogue].sort((a,b) => (a.sort_order ?? 0)-(b.sort_order ?? 0) || (a.episode_number ?? 0)-(b.episode_number ?? 0));
  const playable = ordered.filter(e=>e.has_audio && e.access==="public");
  const featured = playable.find(e=>e.id===playback.episode?.id) ?? playable.find(e=>playback.savedPosition(e)>0) ?? playable.find(e=>e.featured) ?? playable[0] ?? ordered[0];
  const showHero = !query && filter==="all" && !!featured;
  const visible = ordered.filter(e=>!showHero || e.id!==featured?.id).filter((e) => (!query || (e.title + " " + e.summary + " " + e.category).toLocaleLowerCase("pl").includes(query.trim().toLocaleLowerCase("pl"))) && (filter === "all" || (filter === "favorites" ? playback.favorites.has(e.id) : playback.savedPosition(e) > 0)));
  return <section id="odcinki" className="scroll-mt-24" aria-labelledby="episodes-title">
    <h2 id="episodes-title" className="sr-only">{music ? "Muzyka" : "Podcasty"}</h2>
    {loading ? <p className="mt-5 text-muted-foreground">Wczytywanie odcinków…</p> : failed ? <div className="mt-5 rounded-xl border border-border p-5"><p role="status">Nie udało się pobrać odcinków.</p><button type="button" onClick={retry} className="mt-3 text-gold underline">Spróbuj ponownie</button></div> : !catalogue.length ? <p className="mt-5 rounded-xl border border-border p-5 text-muted-foreground">Nie ma jeszcze opublikowanych podcastów.</p> : <>
      {featured && showHero && <article className="relative isolate mt-5 overflow-hidden rounded-3xl bg-[#141414] text-[#fcf7ed] sm:mt-7">
        <img src={microphone} alt="" aria-hidden="true" className="absolute inset-0 -z-20 h-full w-full object-cover object-center opacity-55"/>
        <div className="absolute inset-0 -z-10 bg-gradient-to-r from-[#0f1010] via-[#131313]/90 to-[#171715]/40"/>
        <div className="grid grid-cols-[76px_1fr] items-center gap-x-4 gap-y-4 p-5 sm:grid-cols-[174px_1fr] sm:gap-x-7 sm:p-9 lg:p-12">
          <PodcastArtwork episode={featured} className="aspect-square w-full rounded-xl object-cover shadow-xl sm:row-span-2 sm:rounded-2xl"/>
          <div className="min-w-0 max-w-xl">
            <p className="mb-2 text-xs font-medium text-gold">{playback.savedPosition(featured)>0 ? "Wróć do słuchania" : music ? "Muzyka TnB" : featured.featured ? "Wyróżniony odcinek" : "Na początek"}{featured.duration_seconds ? "  ·  "+fmtDuration(featured.duration_seconds) : ""}</p>
            {featured.episode_number && <span className="sr-only">{music?"Utwór":"Odcinek"} {featured.episode_number}</span>}
            <h3 className="text-lg font-semibold leading-snug sm:text-3xl">{featured.title}</h3>
          </div>
          <div className="col-span-2 flex flex-wrap items-center gap-4 sm:col-span-1">
            {featured.access === "public" && featured.has_audio && <EpisodePlayButton episode={featured} catalogue={ordered} className="min-w-32"/>}
            <FavoriteButton episode={featured} />
            <Link to="/podcast/$slug" params={{ slug: featured.slug }} className="inline-flex min-h-11 items-center gap-2 text-sm hover:text-gold">Szczegóły <ArrowRight size={15}/></Link>
          </div>
        </div>
      </article>}
      <div className="mt-6 flex flex-wrap items-center gap-1.5 sm:gap-3">
        <Chip active={filter === "all"} onClick={() => setFilter("all")}>Wszystkie</Chip>
        <Chip active={filter === "continue"} onClick={() => setFilter("continue")}>Kontynuuj słuchanie</Chip>
        <Chip active={filter === "favorites"} onClick={() => setFilter("favorites")}>Ulubione</Chip>
        <label className="relative w-full sm:ml-auto sm:w-72"><Search className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" /><input value={query} onChange={(e) => setQuery(e.target.value)} aria-label={music?"Szukaj muzyki":"Szukaj podcastu"} placeholder={music?"Szukaj muzyki…":"Szukaj podcastu…"} className="w-full rounded-full border border-border bg-background py-3 pl-10 pr-4 text-sm focus:border-gold focus:outline-none" /></label>
      </div>
      {playback.storageError ? <p role="status" className="mt-3 text-sm text-gold">Przeglądarka blokuje zapis na urządzeniu.</p> :
        playback.localOnly && filter !== "all" && <p className="mt-3 text-xs text-muted-foreground">{progress ? "Ulubione i postęp są zapisywane tylko w tej przeglądarce." : <>Ulubione zostają w przeglądarce. Postęp pamiętamy do odświeżenia strony. <CookieSettings /></>}</p>}
      <div className={grid ? "mt-5 grid gap-4 sm:grid-cols-2 lg:grid-cols-3" : "mt-5 space-y-3"}>
        {!visible.length && !showHero && <p className="rounded-xl border border-border p-5 text-muted-foreground">{!query && filter === "favorites" ? "Naciśnij serce przy odcinku, żeby zapisać go tutaj." : !query && filter === "continue" ? "Nie masz jeszcze rozpoczętych odcinków." : "Brak odcinków spełniających te warunki."}</p>}
        {visible.map((e) => <article key={e.id} className={"rounded-xl border border-border/60 bg-card p-4 " + (grid ? "flex flex-col gap-3" : "flex flex-wrap items-center gap-3 sm:flex-nowrap")}>
          <PodcastArtwork episode={e} className={grid ? "aspect-square w-full rounded-lg object-cover" : "h-20 w-20 shrink-0 rounded-lg object-cover"} />
          <div className="min-w-0 flex-1 basis-[55%] sm:basis-0">
            <p className="flex flex-wrap items-center gap-2 text-xs text-muted-foreground">
              {e.episode_number && <span className="text-gold">{music?"Utwór":"Odcinek"} {e.episode_number}</span>}
              {e.duration_seconds && <span>{fmtDuration(e.duration_seconds)}</span>}
              {e.access !== "public" && <span className="inline-flex items-center gap-1"><Lock className="h-3 w-3" />{e.access === "members" ? "Dla zalogowanych" : "Premium"}</span>}
            </p>
            <Link to="/podcast/$slug" params={{ slug: e.slug }} className="mt-1 block font-semibold leading-snug hover:text-gold">{e.title}</Link>
            {e.summary && <p className="mt-1 line-clamp-2 text-sm text-muted-foreground">{e.summary}</p>}
            {playback.savedPosition(e) > 0 && <p className="mt-1 text-xs text-gold">Wysłuchano {fmtDuration(playback.savedPosition(e))}</p>}
            {!e.has_audio && !e.has_external && <p className="mt-1 text-xs text-muted-foreground">Nagranie obecnie niedostępne</p>}
          </div>
          <FavoriteButton episode={e} />
          {e.access === "public" && e.has_audio ? <EpisodePlayButton episode={e} catalogue={ordered} /> : <Link to="/podcast/$slug" params={{slug:e.slug}} className="inline-flex min-h-11 items-center gap-2 text-sm text-gold">Szczegóły <ArrowRight className="h-4 w-4" /></Link>}
        </article>)}
      </div>
    </>}
  </section>;
}

function Chip({ active, onClick, children }: { active: boolean; onClick: () => void; children: React.ReactNode }) {
  return (
    <button type="button" onClick={onClick} aria-pressed={active}
      className={`min-h-11 rounded-full border px-2 py-2 text-xs sm:px-3 sm:text-sm ${active ? "border-gold bg-gold text-primary-foreground" : "border-border text-foreground/80 hover:border-gold hover:text-gold"}`}>
      {children}
    </button>
  );
}

function Card({ m, big, grid, onWatch }: { m: MediaItem; big?: boolean; grid?: boolean; onWatch: (id: string) => void }) {
  const d = fmtDuration(m.duration);
  const choices = useChoices();
  const thumb = m.thumb && (m.source === "podcast" || (m.source === "instagram" ? choices.instagram : choices.youtube))
    ? <img src={m.thumb} alt="" loading="lazy" referrerPolicy="no-referrer" className="h-full w-full object-cover" />
    : <span className="flex h-full w-full items-center justify-center bg-surface-deep"><Headphones className="h-8 w-8 text-gold/60" /></span>;
  const body = (
    <>
      <span className={`block shrink-0 overflow-hidden border border-border/60 ${big ? "aspect-video w-full sm:w-[320px]" : grid ? "aspect-video w-full border-0 border-b" : "aspect-video w-28 sm:w-44"}`}>{thumb}</span>
      <span className={`flex min-w-0 flex-1 flex-col ${grid ? "p-4" : ""}`}>
        <span className="flex flex-wrap items-center gap-x-3 gap-y-1 text-[0.7rem] uppercase tracking-[0.12em] text-muted-foreground">
          <span className="text-gold">{m.source==="manual"?"Wideo":SOURCE_LABEL[m.source]}</span>
          {m.date && <span>{fmtDay(m.date)}</span>}
          {d && <span className="inline-flex items-center gap-1"><Clock className="h-3 w-3" />{d}</span>}
          {m.locked && <span className="inline-flex items-center gap-1"><Lock className="h-3 w-3" />Dostęp ograniczony</span>}
        </span>
        <span className={`mt-1.5 break-words font-display font-semibold uppercase leading-snug text-foreground group-hover:text-gold ${big ? "text-xl lg:text-2xl" : "text-base"}`}>{m.title}</span>
        {m.summary && <span className={`mt-1 text-[0.85rem] leading-relaxed text-foreground/75 ${big ? "line-clamp-4" : grid ? "line-clamp-2" : "hidden sm:line-clamp-2"}`}>{m.summary}</span>}
        <span className={`${grid ? "mt-auto pt-3" : "mt-3"} text-[0.72rem] uppercase tracking-[0.14em] text-gold`}>{m.cta} {m.action.kind === "external" ? "↗" : "→"}</span>
      </span>
    </>
  );
  const cls = `group flex overflow-hidden rounded-2xl border border-border/60 bg-card text-left hover:border-gold/60 ${grid ? "flex-col" : big ? "mt-4 flex-col gap-5 p-4 sm:flex-row lg:p-5" : "items-start gap-4 p-3 sm:p-4"}`;
  if (m.action.kind === "episode") return <Link to="/podcast/$slug" params={{ slug: m.action.slug }} className={cls}>{body}</Link>;
  if (m.action.kind === "external") return <a href={m.action.href} target="_blank" rel="noopener noreferrer" className={cls}>{body}</a>;
  const id = m.action.id;
  return <button type="button" onClick={() => onWatch(id)} className={`${cls} w-full`}>{body}</button>;
}

// kept for existing importers (episode detail page)
export function Cover({ e, className }: { e: PublicEpisode; className: string }) {
  const src = coverUrl(e);
  return src
    ? <img src={src} alt="" loading="lazy" className={`${className} border-b border-border/60 object-cover`} />
    : <div className={`${className} flex items-center justify-center border-b border-border/60 bg-surface-deep`}><Headphones className="h-10 w-10 text-gold/60" /></div>;
}
