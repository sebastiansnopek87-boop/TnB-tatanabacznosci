import { createFileRoute, Link } from "@tanstack/react-router";
import { useQuery } from "@tanstack/react-query";
import { useMemo, useState } from "react";
import { Clock, Headphones, Lock, Search, ArrowRight } from "lucide-react";
import { FavoriteButton, EpisodePlayButton, PodcastArtwork, usePodcastPlayback } from "@/components/podcast/PodcastPlayback";
import microphone from "@/assets/tnb-podcast-mikrofon.jpg";
import { PageShell } from "@/components/tnb/PageShell";
import { ChannelsSection, InstagramSection, StorySection, WatchSection } from "@/components/voice/VoiceSections";
import { listEpisodes } from "@/lib/api/podcast";
import { coverUrl, fmtDay, fmtDuration, type PublicEpisode } from "@/lib/podcast";
import { getPodcastLayout } from "@/lib/api/platform";
import { listVideos } from "@/lib/api/youtube";
import { listInstagram } from "@/lib/api/voice";
import { buildMedia, SOURCE_LABEL, type MediaItem, type MediaSource } from "@/lib/voice-media";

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

const ORDER: MediaSource[] = ["youtube", "manual", "instagram"];

function PodcastPage() {
  const eps = useQuery({ queryKey: ["podcast"], queryFn: () => listEpisodes() });
  const vids = useQuery({ queryKey: ["voice-videos"], queryFn: () => listVideos() });
  const ig = useQuery({ queryKey: ["voice-instagram"], queryFn: () => listInstagram(), staleTime: 300_000 });
  const layout = useQuery({ queryKey: ["podcast-layout"], queryFn: () => getPodcastLayout() });
  const [q, setQ] = useState("");
  const [src, setSrc] = useState<MediaSource | null>(null);
  const [video, setVideo] = useState<{ id: string; n: number } | null>(null);

  const all = useMemo(() => buildMedia([], vids.data ?? [], ig.data?.connected ? ig.data.items : []), [vids.data, ig.data]);
  const sources = ORDER.filter((s) => all.some((m) => m.source === s)); // only real, non-empty sources get a filter
  const latest = all[0];
  const filtering = q.trim().length > 0 || !!src;
  const list = useMemo(() => {
    const s = q.trim().toLowerCase();
    return all.filter((m) => (filtering || m.key !== latest?.key) && (!src || m.source === src)
      && (!s || m.title.toLowerCase().includes(s) || m.summary.toLowerCase().includes(s)));
  }, [all, q, src, filtering, latest?.key]);
  const loading = vids.isLoading;
  const watch = (id: string) => { setVideo((v) => ({ id, n: (v?.n ?? 0) + 1 })); requestAnimationFrame(() => document.getElementById("ogladaj")?.scrollIntoView({ behavior: "smooth", block: "start" })); };

  return (
    <PageShell>
      <section className="relative overflow-hidden border-b border-border/60 bg-surface-deep">
        <img src={microphone} alt="" className="absolute inset-y-0 right-0 h-full w-full object-cover opacity-25 sm:w-2/3" />
        <div className="absolute inset-0 bg-gradient-to-r from-background via-background/90 to-background/25" />
        <div className="relative mx-auto max-w-6xl px-5 py-14 sm:px-8 lg:py-20">
          <p className="flex items-center gap-2 text-sm text-gold"><Headphones className="h-5 w-5" /> Podcast Tata Na Baczności</p>
          <h1 className="mt-3 font-display text-5xl font-semibold uppercase leading-none text-foreground sm:text-6xl">Głos TnB</h1>
          <p className="mt-5 max-w-xl text-lg leading-relaxed text-foreground/85">Historie, rozmowy i głosy ludzi, którzy są w drodze.</p>
          <a href="#odcinki" className="mt-7 inline-flex min-h-11 items-center gap-2 rounded-full bg-gold px-6 py-3 text-sm font-semibold text-primary-foreground">Przeglądaj odcinki <ArrowRight className="h-4 w-4" /></a>
        </div>
      </section>
      <PodcastCatalogue episodes={eps.data} loading={eps.isLoading} failed={eps.isError} retry={() => void eps.refetch()} grid={layout.data === "grid"} />
      <div className="px-5 py-12 lg:px-14">
        {loading ? <p className="text-sm text-muted-foreground">Ładowanie materiałów…</p>
          : vids.error && !all.length ? <p className="text-sm text-destructive">Nie udało się pobrać materiałów. Odśwież stronę.</p>
          : !all.length ? (
            <div className="max-w-2xl border border-gold/40 bg-surface-deep p-8">
              <Headphones className="h-6 w-6 text-gold" />
              <p className="mt-4 font-display text-2xl font-semibold uppercase text-foreground">Brak dodatkowych materiałów</p>
              <p className="mt-3 text-[0.95rem] leading-[1.75] text-foreground/80">Materiały wideo i społecznościowe pojawią się po publikacji.</p>
            </div>
          ) : (<>
            {latest && !filtering && (
              <section aria-labelledby="latest">
                <p id="latest" className="eyebrow text-gold">Najnowszy materiał wideo lub społecznościowy</p>
                <Card m={latest} big onWatch={watch} />
              </section>
            )}

            <section className={latest && !filtering ? "mt-14" : ""} aria-labelledby="all-media">
              <div className="flex flex-col gap-4 lg:flex-row lg:items-center lg:justify-between">
                <h2 id="all-media" className="font-display text-2xl font-semibold uppercase text-foreground">{filtering ? "Wyniki" : "Więcej z Głosu TnB"}</h2>
                <label className="relative block w-full lg:w-80">
                  <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
                  <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Szukaj materiału…" aria-label="Szukaj materiału"
                    className="w-full border border-border bg-surface-deep py-2.5 pl-9 pr-3 text-sm text-foreground placeholder:text-muted-foreground focus:border-gold focus:outline-none" />
                </label>
              </div>
              {sources.length > 1 && (
                <div className="mt-5 flex flex-wrap gap-2" role="group" aria-label="Filtruj według źródła">
                  <Chip active={!src} onClick={() => setSrc(null)}>Wszystkie</Chip>
                  {sources.map((s) => <Chip key={s} active={src === s} onClick={() => setSrc(s)}>{SOURCE_LABEL[s]}</Chip>)}
                </div>
              )}
              {!list.length ? (
                <p className="mt-8 border border-border/60 p-6 text-sm text-muted-foreground">{filtering ? "Brak materiałów pasujących do wyszukiwania." : "To na razie jedyny opublikowany materiał."}</p>
              ) : layout.data === "grid" ? (
                <div className="mt-8 grid gap-5 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4">{list.map((m) => <Card key={m.key} m={m} grid onWatch={watch} />)}</div>
              ) : (
                <div className="mt-8 flex flex-col gap-3">{list.map((m) => <Card key={m.key} m={m} onWatch={watch} />)}</div>
              )}
            </section>
          </>)}
      </div>

      <WatchSection selected={video?.id ?? null} {...(video?.n !== undefined ? { autoplay: video.n } : {})} />
      <InstagramSection />
      <ChannelsSection />
      <StorySection />
    </PageShell>
  );
}

function PodcastCatalogue({ episodes, loading, failed, retry, grid }: { episodes: PublicEpisode[] | undefined; loading: boolean; failed: boolean; retry: () => void; grid: boolean }) {
  const playback = usePodcastPlayback();
  const [query, setQuery] = useState("");
  const [filter, setFilter] = useState<"all" | "continue" | "favorites">("all");
  const catalogue = episodes ?? [];
  const ordered = [...catalogue].sort((a,b) => (a.sort_order ?? 0)-(b.sort_order ?? 0) || (a.episode_number ?? 0)-(b.episode_number ?? 0));
  const featured = catalogue.find((e) => e.featured) ?? ordered[0];
  const visible = ordered.filter((e) => (!query || (e.title + " " + e.summary + " " + e.category).toLocaleLowerCase("pl").includes(query.trim().toLocaleLowerCase("pl"))) && (filter === "all" || (filter === "favorites" ? playback.favorites.has(e.id) : playback.savedPosition(e) > 0)));
  return <section id="odcinki" className="mx-auto max-w-6xl scroll-mt-24 px-5 py-10 sm:px-8 lg:py-14" aria-labelledby="episodes-title">
    <h2 id="episodes-title" className="font-display text-3xl font-semibold text-foreground">Podcasty</h2>
    {loading ? <p className="mt-5 text-muted-foreground">Wczytywanie odcinków…</p> : failed ? <div className="mt-5 rounded-xl border border-border p-5"><p role="status">Nie udało się pobrać odcinków.</p><button type="button" onClick={retry} className="mt-3 text-gold underline">Spróbuj ponownie</button></div> : !catalogue.length ? <p className="mt-5 rounded-xl border border-border p-5 text-muted-foreground">Nie ma jeszcze opublikowanych podcastów.</p> : <>
      {featured && !query && filter === "all" && <div className="mt-6 grid gap-5 rounded-2xl border border-gold/30 bg-surface-deep p-5 sm:grid-cols-[180px_1fr] sm:items-center sm:p-7">
        <PodcastArtwork episode={featured} className="mx-auto aspect-square w-40 rounded-xl object-cover sm:w-full" />
        <div className="min-w-0">
          <p className="text-sm text-gold">{featured.featured ? "Wyróżniony odcinek" : "Odcinek podcastu"}</p>
          <h3 className="mt-2 text-2xl font-semibold leading-snug text-foreground">{featured.title}</h3>
          <p className="mt-2 line-clamp-3 text-sm leading-relaxed text-muted-foreground">{featured.summary}</p>
          <div className="mt-5 flex flex-wrap items-center gap-3">
            {featured.access === "public" && featured.has_audio && <EpisodePlayButton episode={featured} catalogue={ordered} />}
            <Link to="/podcast/$slug" params={{ slug: featured.slug }} className="inline-flex min-h-11 items-center gap-2 rounded-full border border-border px-4 text-sm hover:border-gold">Szczegóły <ArrowRight className="h-4 w-4" /></Link>
          </div>
        </div>
      </div>}
      <div className="mt-8 flex flex-wrap items-center gap-3">
        <Chip active={filter === "all"} onClick={() => setFilter("all")}>Wszystkie</Chip>
        <Chip active={filter === "continue"} onClick={() => setFilter("continue")}>Kontynuuj słuchanie</Chip>
        <Chip active={filter === "favorites"} onClick={() => setFilter("favorites")}>Ulubione</Chip>
        <label className="relative w-full sm:ml-auto sm:w-72"><Search className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" /><input value={query} onChange={(e) => setQuery(e.target.value)} aria-label="Szukaj podcastu" placeholder="Szukaj podcastu…" className="w-full rounded-full border border-border bg-background py-3 pl-10 pr-4 text-sm focus:border-gold focus:outline-none" /></label>
      </div>
      {playback.storageError ? <p role="status" className="mt-3 text-sm text-gold">Przeglądarka blokuje zapis na urządzeniu.</p> :
        playback.localOnly && filter !== "all" && <p className="mt-3 text-xs text-muted-foreground">Ulubione i postęp są zapisywane tylko w tej przeglądarce.</p>}
      <div className={grid ? "mt-5 grid gap-4 sm:grid-cols-2 lg:grid-cols-3" : "mt-5 space-y-3"}>
        {!visible.length && <p className="rounded-xl border border-border p-5 text-muted-foreground">{!query && filter === "favorites" ? "Naciśnij serce przy odcinku, żeby zapisać go tutaj." : !query && filter === "continue" ? "Nie masz jeszcze rozpoczętych odcinków." : "Brak odcinków spełniających te warunki."}</p>}
        {visible.map((e) => <article key={e.id} className={"rounded-xl border border-border/60 bg-card p-4 " + (grid ? "flex flex-col gap-3" : "flex flex-wrap items-center gap-3 sm:flex-nowrap")}>
          <PodcastArtwork episode={e} className={grid ? "aspect-square w-full rounded-lg object-cover" : "h-20 w-20 shrink-0 rounded-lg object-cover"} />
          <div className="min-w-0 flex-1 basis-[55%] sm:basis-0">
            <p className="flex flex-wrap items-center gap-2 text-xs text-muted-foreground">
              {e.episode_number && <span className="text-gold">Odcinek {e.episode_number}</span>}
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
      className={`border px-3 py-1.5 text-xs uppercase tracking-[0.1em] ${active ? "border-gold bg-gold text-primary-foreground" : "border-border text-foreground/80 hover:border-gold hover:text-gold"}`}>
      {children}
    </button>
  );
}

function Card({ m, big, grid, onWatch }: { m: MediaItem; big?: boolean; grid?: boolean; onWatch: (id: string) => void }) {
  const d = fmtDuration(m.duration);
  const thumb = m.thumb
    ? <img src={m.thumb} alt="" loading="lazy" referrerPolicy="no-referrer" className="h-full w-full object-cover" />
    : <span className="flex h-full w-full items-center justify-center bg-surface-deep"><Headphones className="h-8 w-8 text-gold/60" /></span>;
  const body = (
    <>
      <span className={`block shrink-0 overflow-hidden border border-border/60 ${big ? "aspect-video w-full sm:w-[320px]" : grid ? "aspect-video w-full border-0 border-b" : "aspect-video w-28 sm:w-44"}`}>{thumb}</span>
      <span className={`flex min-w-0 flex-1 flex-col ${grid ? "p-4" : ""}`}>
        <span className="flex flex-wrap items-center gap-x-3 gap-y-1 text-[0.7rem] uppercase tracking-[0.12em] text-muted-foreground">
          <span className="text-gold">{SOURCE_LABEL[m.source]}</span>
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
  const cls = `group flex border border-border/60 bg-card text-left hover:border-gold/60 ${grid ? "flex-col" : big ? "mt-4 flex-col gap-5 p-4 sm:flex-row lg:p-5" : "items-start gap-4 p-3 sm:p-4"}`;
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

