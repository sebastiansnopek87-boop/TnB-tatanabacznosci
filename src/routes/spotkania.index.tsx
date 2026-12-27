import { createFileRoute, Link } from "@tanstack/react-router";
import { useQuery } from "@tanstack/react-query";
import { CalendarDays, MapPin, Video, MessageCircle } from "lucide-react";
import { PageHeading, PageShell } from "@/components/tnb/PageShell";
import { listMeetings } from "@/lib/api/meetings";
import { MeetingBadges } from "@/components/meetings/MeetingBadges";
import { fmtWhen, isPast, meetingImage, regState, type PublicMeeting } from "@/lib/meetings";

const TITLE = "Spotkania TNB — Tata Na Baczności";
const DESC = "Spotkania online, spotkania na żywo i rozmowy 1:1 — miejsce na rozmowę i wspólnie spędzony czas ojców ze społeczności TNB.";

export const Route = createFileRoute("/spotkania/")({
  validateSearch: (s: Record<string,unknown>): {forma?: "live"|"online"} =>
    s["forma"]==="live" || s["forma"]==="online" ? {forma:s["forma"]} : {},
  head: () => ({
    meta: [
      { title: TITLE }, { name: "description", content: DESC },
      { property: "og:title", content: TITLE }, { property: "og:description", content: DESC },
      { property: "og:type", content: "website" }, { name: "twitter:card", content: "summary" },
    ],
  }),
  component: Meetings,
});

const filters = [
  {kind:undefined, title:"Wszystkie", icon:CalendarDays},
  {kind:"live", title:"Na żywo", icon:MapPin},
  {kind:"online", title:"Webinary", icon:Video},
] as const;

function Meetings() {
  const {forma} = Route.useSearch();
  const live = forma==="live";
  const q = useQuery({ queryKey: ["meetings"], queryFn: () => listMeetings() });
  const events = (q.data ?? []).filter(m=>!forma || m.kind===forma);
  const upcoming = events.filter((m) => !isPast(m) && !m.cancelled);
  const cancelled = events.filter((m) => !isPast(m) && m.cancelled);
  const past = events.filter(isPast).reverse();

  return (
    <PageShell>
      <PageHeading eyebrow={forma?"Spotkania TnB":""}
        title={live?"Spotkajmy się na żywo":forma?"Webinary online":"Spotkania TNB"}
        intro={live?"Warsztaty, pikniki rodzinne, festyny i inne inicjatywy Tata na Baczności. Wybierz wydarzenie, żeby poznać miejsce, program i zasady udziału.":forma?"Spotkania online z Sebastianem i zaproszonymi gośćmi na Zoomie.":"Wybierz wydarzenie w swojej okolicy, dołącz do webinaru lub umów bezpłatną rozmowę z Sebastianem."} />
      <div className="mx-auto max-w-[1200px] space-y-7 px-4 pt-5 pb-12 lg:px-14">
        <nav aria-label="Forma spotkania" className="grid grid-cols-2 gap-2 sm:flex sm:flex-wrap">
          {filters.map(({kind,title,icon:Icon})=>(
            <Link key={title} to="/spotkania" search={kind?{forma:kind}:{}} activeOptions={{exact:true}}
              className={`inline-flex min-h-11 items-center justify-center gap-2 border px-2 py-2 text-sm sm:px-5 ${forma===kind?"border-gold bg-gold text-primary-foreground":"border-gold/40 text-gold hover:bg-gold/10"}`}>
              <Icon size={16} aria-hidden />{title}
            </Link>
          ))}
          <Link to="/spotkania/rozmowa-1-1" className="inline-flex min-h-11 items-center justify-center gap-2 border border-gold/40 px-2 text-sm text-gold hover:bg-gold/10 sm:ml-auto sm:px-5"><MessageCircle size={16}/>Rozmowa 1:1</Link>
        </nav>
        <section>
          <h2 className="font-display text-2xl font-semibold uppercase text-foreground">{live?"Najbliższe wydarzenia":forma?"Najbliższe webinary":"Nadchodzące spotkania"}</h2>
          <div className="mt-6">
            {q.isLoading ? <p className="text-sm text-muted-foreground">Ładowanie spotkań…</p>
              : q.error ? <p className="text-sm text-destructive">Nie udało się wczytać spotkań. Odśwież stronę.</p>
              : !upcoming.length ? (
                <div className="border border-gold/40 bg-surface-deep p-8 text-center">
                  <p className="font-display text-2xl font-semibold uppercase text-foreground">{live?"Nie ma jeszcze nowych terminów":forma?"Brak zaplanowanych webinarów":"Brak zaplanowanych spotkań"}</p>
                  <p className="mt-3 text-sm text-foreground/70">{live?"Gdy ogłosimy kolejne wydarzenie, tutaj znajdziesz datę, miejsce i szczegóły zapisów.":"Nowe terminy pojawią się tutaj, gdy tylko je ogłosimy."}</p>
                </div>
              ) : (["online","live"] as const).map(kind=>upcoming.some(m=>m.kind===kind)&&<div className="mt-6" key={kind}>{!forma && <h3 className="mb-3 text-xl text-gold">{kind==="online"?"Webinary na Zoomie":"Spotkania stacjonarne"}</h3>}<div className="grid gap-6 sm:grid-cols-2 lg:grid-cols-3">{upcoming.filter(m=>m.kind===kind).map(m=><MeetingCard key={m.id} m={m}/>)}</div></div>)}
          </div>
        </section>

        {cancelled.length > 0 && (
          <section>
            <h2 className="font-display text-3xl font-semibold uppercase text-foreground">Odwołane</h2>
            <div className="mt-6 grid gap-6 opacity-80 sm:grid-cols-2 lg:grid-cols-3">{cancelled.map((m) => <MeetingCard key={m.id} m={m} />)}</div>
          </section>
        )}

        {past.length > 0 && (
          <section>
            <h2 className="font-display text-3xl font-semibold uppercase text-foreground">Minione spotkania</h2>
            <div className="mt-6 grid gap-6 opacity-80 sm:grid-cols-2 lg:grid-cols-3">{past.map((m) => <MeetingCard key={m.id} m={m} />)}</div>
          </section>
        )}
      </div>
    </PageShell>
  );
}

function MeetingCard({ m }: { m: PublicMeeting }) {
  const img = meetingImage(m);
  const st = regState(m);
  return (
    <article className="flex min-w-0 flex-col border border-border/60 bg-card transition-colors hover:border-gold/50">
      {img && <img src={img} alt="" loading="lazy" className="aspect-[16/9] w-full object-cover" />}
      <div className="flex flex-1 flex-col p-5">
        <MeetingBadges m={m} />
        <h3 className="mt-3 break-words font-display text-xl font-semibold leading-tight text-foreground">{m.title}</h3>
        <p className="mt-2 flex items-center gap-2 text-xs text-foreground/70"><CalendarDays className="h-3.5 w-3.5 shrink-0 text-gold" />{fmtWhen(m.starts_at)}</p>
        <p className="mt-1 flex items-center gap-2 text-xs text-foreground/70">{m.kind === "online" ? <><Video className="h-3.5 w-3.5 shrink-0 text-gold" />Online — bez wychodzenia z domu</> : <><MapPin className="h-3.5 w-3.5 shrink-0 text-gold" /><span className="break-words">{[...new Set([m.location,m.venue_name].filter(Boolean))].join(" · ") || "Spotkanie stacjonarne"}</span></>}</p>
        {m.summary && <p className="mt-3 line-clamp-4 break-words text-sm leading-[1.7] text-foreground/75">{m.summary}</p>}
        <div className="mt-auto pt-5">
          <p className={`text-xs ${st.canRegister ? "text-gold" : "text-muted-foreground"}`}>{st.label}</p>
          <Link to="/spotkania/$slug" params={{ slug: m.slug }} className="mt-4 block bg-gold px-4 py-2.5 text-center text-[0.7rem] uppercase tracking-[0.14em] text-primary-foreground hover:bg-gold-bright">
            {st.canRegister ? (m.kind === "online" ? "Zapisz się na webinar" : "Zapisz się na wydarzenie") : m.has_recording ? "Szczegóły i nagranie" : "Szczegóły"}
          </Link>
        </div>
      </div>
    </article>
  );
}
