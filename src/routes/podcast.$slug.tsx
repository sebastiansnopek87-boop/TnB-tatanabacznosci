import { Opinions } from "@/components/tnb/EpisodeOpinions";
import { createFileRoute, Link } from "@tanstack/react-router";
import { useQuery } from "@tanstack/react-query";
import { Clock, ExternalLink, Headphones, Lock } from "lucide-react";
import { PageLoadError } from "@/components/pages/PageLoadError";
import { PageShell } from "@/components/tnb/PageShell";
import { EpisodePlayButton, PodcastArtwork } from "@/components/podcast/PodcastPlayback";
import { playableSource } from "@/lib/podcast-playback";
import { EpisodeNavigation } from "@/components/podcast/EpisodeNavigation";
import { useAuth } from "@/hooks/use-auth";
import { getEpisode, getEpisodeMedia, listEpisodes } from "@/lib/api/podcast";
import { listCategories } from "@/lib/library";
import { EP_ACCESS, fmtDay, fmtDuration, type EpisodeDetail, type PublicEpisode } from "@/lib/podcast";

export const Route = createFileRoute("/podcast/$slug")({
  loader: async ({ params }) => {
    const [episode, catalogue] = await Promise.all([
      getEpisode({ data: { slug: params.slug } }),
      listEpisodes().then((episodes) => ({ episodes, unavailable: false })).catch(() => ({ episodes: [], unavailable: true })),
    ]);
    return { episode, ...catalogue };
  },
  head: ({ loaderData }) => {
    const e = loaderData?.episode;
    if (!e) return { meta: [{ title: "Odcinek niedostępny — Głos TNB" }, { name: "description", content: "Ten odcinek Głosu TNB nie jest dostępny." }, { property: "og:title", content: "Odcinek niedostępny — Głos TNB" }, { property: "og:description", content: "Ten odcinek Głosu TNB nie jest dostępny." }, { property: "og:type", content: "article" }, { name: "twitter:card", content: "summary" }, { name: "robots", content: "noindex" }] };
    const t = `${e.title} — Głos TNB`;
    const d = e.summary || "Odcinek podcastu Tata Na Baczności.";
    return { meta: [
      { title: t }, { name: "description", content: d }, { property: "og:title", content: t }, { property: "og:description", content: d },
      { property: "og:type", content: "article" }, { name: "twitter:card", content: e.has_cover ? "summary_large_image" : "summary" },
    ] };
  },
  component: EpisodePage,
  errorComponent: EpisodeLoadError,
});

function EpisodeLoadError({ reset }: { reset: () => void }) {
  return <PageLoadError eyebrow="Głos TNB" title="Nie udało się wczytać odcinka" what="tego odcinka" reset={reset} back={{ to: "/podcast", label: "Wróć do Głosu TNB" }} />;
}

const paras = (s: string) => s.split(/\n\s*\n/).map((p) => p.trim()).filter(Boolean);

function EpisodePage() {
  const { episode: e, episodes, unavailable } = Route.useLoaderData();
  const cats = useQuery({ queryKey: ["library-categories"], queryFn: listCategories });
  if (!e) return (
    <PageShell>
      <div className="mx-auto max-w-2xl px-5 py-24 text-center">
        <h1 className="font-display text-3xl font-semibold uppercase text-foreground">Nie znaleziono odcinka</h1>
        <p className="mt-4 text-sm text-foreground/70">Ten odcinek nie istnieje lub nie jest już dostępny.</p>
        <Link to="/podcast" className="mt-6 inline-block text-gold underline">Wróć do Głosu TNB</Link>
      </div>
    </PageShell>
  );
  const d = fmtDuration(e.duration_seconds);
  return (
    <PageShell>
      <article className="mx-auto max-w-[900px] px-5 py-12 lg:py-16">
        <Link to="/podcast" className="text-xs uppercase tracking-[0.14em] text-foreground/60 hover:text-gold">← Głos TNB</Link>
        <div className="mt-6 grid gap-6 sm:grid-cols-[180px_1fr] sm:items-end">
          <PodcastArtwork episode={e} className="aspect-square w-40 rounded-2xl border border-border/60 object-cover sm:w-full" />
          <div className="min-w-0">
            <div className="flex flex-wrap gap-x-3 gap-y-1 text-[0.7rem] uppercase tracking-[0.12em] text-muted-foreground">
              <span className="text-gold">{cats.data?.find((c) => c.slug === e.category)?.name ?? e.category}</span>
              <span>{fmtDay(e.published_at)}</span>
              {d && <span className="inline-flex items-center gap-1"><Clock className="h-3 w-3" />{d}</span>}
              <span className="inline-flex items-center gap-1">{e.access !== "public" && <Lock className="h-3 w-3" />}{EP_ACCESS[e.access as keyof typeof EP_ACCESS]}</span>
            </div>
            <h1 className="mt-3 break-words font-display text-[2rem] font-semibold uppercase leading-tight text-foreground sm:text-[2.6rem]">{e.episode_number ? `${String(e.episode_number).padStart(2, "0")}. ` : ""}{e.title}</h1>
            {e.subtitle && <p className="mt-2 text-[1.05rem] italic text-foreground/75">{e.subtitle}</p>}
          </div>
        </div>
        <div className="mt-8">
          <p className="mb-3 inline-flex items-center gap-2 text-xs uppercase text-gold"><Headphones className="h-3 w-3" />{e.category==="muzyka"?"Utwór":"Bieżący odcinek"}</p>
          <Media key={e.id} e={e} episodes={episodes} />
        </div>
        {e.summary && <p className="mt-8 text-[1.05rem] leading-[1.75] text-foreground/90">{e.summary}</p>}
        <div className="mt-6 space-y-4 text-[0.95rem] leading-[1.8] text-foreground/80">
          {paras(e.description).map((p, i) => <p key={i} className="whitespace-pre-line break-words">{p}</p>)}
        </div>
        {e.category!=="muzyka"&&<Opinions key={e.id} episode={e.id}/>}
        <EpisodeNavigation current={e} episodes={episodes.filter((item: PublicEpisode)=>(item.category==="muzyka")===(e.category==="muzyka"))} unavailable={unavailable} />
      </article>
    </PageShell>
  );
}

function Media({ e, episodes }: { e: EpisodeDetail; episodes: PublicEpisode[] }) {
  const auth = useAuth();
  const uid = auth.status === "loading" ? undefined : auth.user?.id ?? null;
  const m = useQuery({
    queryKey: ["podcast-media", e.id, uid], enabled: uid !== undefined,
    queryFn: () => getEpisodeMedia({ data: { id: e.id } }), staleTime: 60 * 60 * 1000,
  });

  if (!m.data) return <div className="rounded-xl border border-border/60 bg-surface-deep p-5 text-sm text-muted-foreground">
    {m.error ? <><p role="status">Nie udało się wczytać nagrania.</p><button type="button" className="mt-3 text-gold underline" onClick={() => void m.refetch()}>Spróbuj ponownie</button></> : "Wczytywanie nagrania…"}
  </div>;
  if (!m.data.allowed) {
    const back = `/podcast/${e.slug}`;
    return (
      <div className="border border-gold/40 bg-surface-deep p-6">
        <p className="flex items-center gap-2 text-gold"><Lock className="h-4 w-4" /><span className="eyebrow">{m.data.reason === "login" && e.access === "members" ? "Dla zalogowanych" : "Premium"}</span></p>
        {m.data.reason === "login" ? (
          <>
            <p className="mt-3 text-[0.95rem] leading-[1.75] text-foreground/85">
              {e.access === "members"
                ? "Ten odcinek jest dostępny dla członków społeczności TNB. Zaloguj się lub dołącz do nas, aby go wysłuchać."
                : "To odcinek premium. Zaloguj się na konto z dostępem do materiałów premium, aby go wysłuchać."}
            </p>
            <div className="mt-5 flex flex-wrap gap-3">
              <Link to="/auth" search={{ powrot: back }} className="bg-gold px-6 py-3 text-[0.72rem] uppercase tracking-[0.14em] text-primary-foreground hover:bg-gold-bright">Zaloguj się</Link>
              <Link to="/auth" search={{ tryb: "rejestracja", powrot: back }} className="border border-gold/60 px-6 py-3 text-[0.72rem] uppercase tracking-[0.14em] text-gold hover:bg-gold/10">Dołącz do TNB</Link>
            </div>
          </>
        ) : (
          <>
            <p className="mt-3 text-[0.95rem] leading-[1.75] text-foreground/85">
              To odcinek premium. Twoje konto nie ma jeszcze dostępu do materiałów premium. Napisz do nas, a wyjaśnimy, jak go uzyskać.
            </p>
            <div className="mt-5 flex flex-wrap gap-3">
              <Link to="/materialy-premium" className="bg-gold px-6 py-3 text-[0.72rem] uppercase tracking-[0.14em] text-primary-foreground hover:bg-gold-bright">Premium w Bibliotece</Link>
              <Link to="/kontakt" className="border border-gold/60 px-6 py-3 text-[0.72rem] uppercase tracking-[0.14em] text-gold hover:bg-gold/10">Kontakt</Link>
            </div>
          </>
        )}
      </div>
    );
  }
  const { external } = m.data;
  const playable = playableSource(m.data);
  if (!playable && !external) return <div className="border border-border/60 bg-surface-deep p-5 text-sm text-muted-foreground">Nagranie tego odcinka jest obecnie niedostępne.</div>;
  return (
    <div className="space-y-4">
      {playable && <div className="rounded-2xl border border-gold/40 bg-surface-deep p-5 sm:p-6">
        <EpisodePlayButton episode={e} catalogue={episodes.filter((item: PublicEpisode)=>(item.category==="muzyka")===(e.category==="muzyka"))} />
        <p className="mt-3 text-sm text-muted-foreground">Możesz przejść do innych sekcji TnB bez przerywania odtwarzania.</p>
      </div>}
      {external && (
        <a href={external} target="_blank" rel="noopener noreferrer"
          className="inline-flex items-center gap-2 border border-gold/60 px-5 py-3 text-[0.72rem] uppercase tracking-[0.14em] text-gold hover:bg-gold/10">
          <ExternalLink className="h-4 w-4" /> Posłuchaj w serwisie zewnętrznym
        </a>
      )}
    </div>
  );
}

