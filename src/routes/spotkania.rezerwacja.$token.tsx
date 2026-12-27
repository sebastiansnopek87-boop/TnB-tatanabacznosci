import { useMemo, useState } from "react";
import { createFileRoute, Link } from "@tanstack/react-router";
import { useQuery } from "@tanstack/react-query";
import { CheckCircle2 } from "lucide-react";
import { PageShell } from "@/components/tnb/PageShell";
import { getBookingByToken } from "@/lib/api/consult";
import { BOOKING_STATUS, fmtDate, fmtHm, type BookingStatus } from "@/lib/consult";

export const Route = createFileRoute("/spotkania/rezerwacja/$token")({
  head: () => ({ meta: [
    { title: "Rezerwacja rozmowy 1:1 — Tata Na Baczności" }, { name: "description", content: "Potwierdzenie rezerwacji rozmowy 1:1." },
    { property: "og:title", content: "Rezerwacja rozmowy 1:1" }, { property: "og:description", content: "Potwierdzenie rezerwacji rozmowy 1:1." },
    { name: "robots", content: "noindex, nofollow" },
  ] }),
  component: Confirmation,
});

// Fold ASCII URLs and IDs at the iCalendar line boundary. Never export contact or topic.
function CalendarFile({start,end,number,address}:{start:string;end:string;number:string;address:string}) {
  const [include,setInclude] = useState(false);
  const href = useMemo(() => {
    const utc = (d:Date) => d.toISOString().replace(/[-:]/g,"").split(".")[0]+"Z";
    const now = new Date();
    const lines = [
      "BEGIN:VCALENDAR","VERSION:2.0","PRODID:-//TnB//Rozmowy 1.0//PL",
      "BEGIN:VEVENT","UID:"+number.replace(/[^A-Za-z0-9-]/g,"")+"@tatanabacznosci.pl",
      "DTSTAMP:"+utc(now),"DTSTART:"+utc(new Date(start)),"DTEND:"+utc(new Date(end)),
      "CLASS:PRIVATE","SUMMARY:Rozmowa 1:1 z Sebastianem",
      ...(include ? ["URL:"+address,"DESCRIPTION:Prywatna rezerwacja: "+address] : []),
    ];
    for (const hours of [24,1]) {
      if (Date.parse(start)-now.getTime()>hours*3600000)
        lines.push("BEGIN:VALARM","TRIGGER:-PT"+hours+"H","ACTION:DISPLAY","DESCRIPTION:Rozmowa 1:1","END:VALARM");
    }
    lines.push("END:VEVENT","END:VCALENDAR","");
    const ics=lines.map(line=>line.replace(/(.{72})(?=.)/g,"$1\r\n ")).join("\r\n");
    return "data:text/calendar;charset=utf-8,"+encodeURIComponent(ics);
  },[start,end,number,address,include]);
  return <div className="space-y-2 border-t border-border pt-3">
    <a className="inline-block rounded-md border border-gold/60 px-4 py-2 text-gold" href={href} download="Rozmowa-TnB.ics">Dodaj do kalendarza (.ics)</a>
    <label className="flex items-start gap-2 text-sm"><input className="mt-1 shrink-0" type="checkbox" checked={include} onChange={e=>setInclude(e.target.checked)}/>Dołącz prywatny adres rezerwacji. Wybierz tylko dla swojego kalendarza.</label>
    <p className="text-xs text-muted-foreground">Plik do importu w kalendarzu Apple, Google lub Outlook. Zmiany terminu i anulowanie nie aktualizują wpisu automatycznie.</p>
  </div>;
}

function Confirmation() {
  const [copied,setCopied]=useState(false);
  const { token } = Route.useParams();
  const ok = /^[0-9a-f-]{36}$/i.test(token);
  const address = window.location.origin + window.location.pathname;
  const q = useQuery({
    queryKey: ["consult-booking", token], queryFn: () => getBookingByToken({ data: { token } }),
    enabled: ok, refetchOnWindowFocus:"always", refetchOnReconnect:"always", retry:1,
    refetchInterval: query => {
      const row = query.state.data;
      if (!row || row.status !== "booked" || Date.parse(row.ends_at) <= Date.now()) return false;
      return Date.parse(row.starts_at)-Date.now() <= 3600000 ? 30000 : 120000;
    },
  });
  const b = q.data;
  return (
    <PageShell>
      <div className="mx-auto max-w-2xl px-5 py-4">
        {q.isLoading ? <p className="text-sm text-muted-foreground">Wczytywanie…</p> : q.isError && !b ? (
          <div role="alert">Nie udało się sprawdzić rezerwacji. <button className="text-gold underline" onClick={()=>q.refetch()}>Spróbuj ponownie</button></div>
        ) : !b ? (
          <div className="text-center">
            <h1 className="font-display text-3xl font-semibold uppercase text-foreground">Nie znaleziono rezerwacji</h1>
            <Link to="/spotkania" className="mt-6 inline-block text-gold underline">Wróć do spotkań</Link>
          </div>
        ) : (
          <>
            {b.status === "booked" && <CheckCircle2 className="h-10 w-10 text-gold" />}
            <p className="eyebrow mt-4 text-gold">Rozmowa 1:1 · {b.number}</p>
            <h1 className="mt-3 font-display text-[2.2rem] font-semibold uppercase leading-tight text-foreground">
              {b.status === "booked" ? "Rezerwacja potwierdzona" : BOOKING_STATUS[b.status as BookingStatus]}
            </h1>
            {b.status==="booked" && <div className="mt-3 space-y-2 rounded-lg border border-gold/30 bg-card p-4 text-sm leading-relaxed">
              <h2 className="font-display text-xl text-gold">Co dalej?</h2>
              <p>{fmtDate(b.starts_at)} · {fmtHm(b.starts_at)}–{fmtHm(b.ends_at)} czasu polskiego · Zoom</p>
              {b.confirmation !== "no_email" && <p>Godzinę przed rozmową wysyłamy przypomnienie z linkiem Zoom. Jeśli link będzie gotowy później lub ulegnie zmianie, wyślemy osobny e-mail. Sprawdź też folder Spam.</p>}
              {b.account ? <p>Nawet jeśli e-mail nie dotrze, aktualny link znajdziesz w <Link className="text-gold underline" to="/moje-tnb">Moje TnB → Mój kalendarz</Link>.</p> : <p>Rezerwacja bez konta. Zachowaj prywatny adres poniżej, żeby wrócić po aktualny link Zoom.</p>}
              <p>Dodaj termin do kalendarza i kilka minut przed rozmową sprawdź mikrofon.</p>
            </div>}
            {b.status==="booked" && <div className="mt-4 flex flex-wrap items-center gap-3 text-sm">
              <div role="status" className="min-w-0 flex-1">
                {q.isError ? <p>Nie udało się odświeżyć statusu. Sprawdź połączenie.</p> :
                  b.link && b.link.startsWith("https://") ?
                    <a href={b.link} target="_blank" rel="noopener noreferrer" className="inline-block rounded-md bg-gold px-4 py-3 font-semibold text-primary-foreground">Dołącz do rozmowy</a>
                  : <p>Link do rozmowy pojawi się tutaj, gdy organizator go doda. Przed spotkaniem wróć na tę stronę.</p>}
              </div>
              <button type="button" className="py-2 text-gold underline" disabled={q.isFetching} onClick={()=>q.refetch()}>{q.isFetching ? "Sprawdzam…" : "Odśwież status"}</button>
            </div>}
            <dl className="mt-4 grid gap-2 border border-border/60 bg-card p-5 text-sm sm:grid-cols-2">
              <div><dt className="text-xs uppercase tracking-[0.12em] text-muted-foreground">Numer rezerwacji</dt><dd className="mt-1 text-foreground">{b.number}</dd></div>
              <div><dt className="text-xs uppercase tracking-[0.12em] text-muted-foreground">Status</dt><dd className="mt-1 text-foreground">{BOOKING_STATUS[b.status as BookingStatus]}</dd></div>
              <div><dt className="text-xs uppercase tracking-[0.12em] text-muted-foreground">Data</dt><dd className="mt-1 text-foreground">{fmtDate(b.starts_at)}</dd></div>
              <div><dt className="text-xs uppercase tracking-[0.12em] text-muted-foreground">Godzina</dt><dd className="mt-1 text-foreground">{fmtHm(b.starts_at)}–{fmtHm(b.ends_at)} (30 minut)</dd></div>
              <div className="sm:col-span-2"><dt className="text-xs uppercase tracking-[0.12em] text-muted-foreground">Koszt</dt><dd className="mt-1 text-foreground">Rozmowa jest bezpłatna.</dd></div>
            </dl>
            {b.status === "booked" && (
              <div className="mt-6 space-y-4 text-[0.95rem] leading-[1.75] text-foreground/85">
                <div className="space-y-2 rounded-md border border-gold/40 p-3">
                  <p>Zachowaj prywatny adres tej strony. Każdy, kto go zna, może zobaczyć szczegóły rezerwacji. Nie udostępniaj go innym.</p>
                  <input aria-label="Prywatny adres rezerwacji" readOnly className="w-full bg-background p-2 text-sm" value={address} onFocus={e=>e.target.select()} />
                  <button className="text-gold underline" onClick={async e=>{
                    const field=e.currentTarget.previousElementSibling as HTMLInputElement;
                    try { await navigator.clipboard.writeText(field.value); setCopied(true); }
                    catch { field.focus(); field.select(); }
                  }}>{copied ? "Skopiowano adres" : "Kopiuj prywatny adres"}</button>
                </div>
                {b.confirmation === "no_email" ? <p>Rezerwacja bez e-maila. Nie wyślemy potwierdzenia ani przypomnienia.</p> : b.confirmation === "sent"
                  ? <p>Wysłaliśmy potwierdzenie na Twój adres e-mail.</p>
                  : <p className="border border-gold/40 bg-surface-deep p-4">Rezerwacja została zapisana, ale potwierdzenie e-mail nie mogło zostać wysłane. Zachowaj numer rezerwacji lub zapisz adres tej strony.</p>}
                <CalendarFile key={token} start={b.starts_at} end={b.ends_at} number={b.number} address={address}/>
                {b.account
                  ? <p>Rezerwację, link i możliwość anulowania znajdziesz w sekcji <Link to="/moje-tnb" className="text-gold underline">Moje TNB</Link>.</p>
                  : <p>Zmiana lub anulowanie rezerwacji wymaga kontaktu z organizatorem przez <Link to="/kontakt" className="text-gold underline">formularz kontaktowy</Link>.</p>}
              </div>
            )}
          </>
        )}
      </div>
    </PageShell>
  );
}
