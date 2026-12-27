import { createFileRoute, Link, useNavigate } from "@tanstack/react-router";
import { useQuery } from "@tanstack/react-query";
import { useEffect, useMemo, useRef, useState } from "react";
import { CalendarDays, ChevronLeft, ChevronRight, Clock, Lock, UserRound, Wallet } from "lucide-react";
import { PageShell } from "@/components/tnb/PageShell";
import { Button } from "@/components/ui/button";
import { useAuth } from "@/hooks/use-auth";
import { createConsultBooking, getConsultSlots } from "@/lib/api/consult";
import { fmtDate, fmtHm, warsawYmd } from "@/lib/consult";

const TITLE = "Rozmowa 1:1 — Spotkania TNB";
const DESC = "Bezpłatna, poufna rozmowa jeden na jeden z Sebastianem. 30 minut, w terminie wybranym z kalendarza.";

export const Route = createFileRoute("/spotkania/rozmowa-1-1")({
  head: () => ({
    meta: [
      { title: TITLE }, { name: "description", content: DESC },
      { property: "og:title", content: TITLE }, { property: "og:description", content: DESC },
      { property: "og:type", content: "website" }, { name: "twitter:card", content: "summary" },
    ],
  }),
  component: BookingPage,
});

const INTRO = [
  "Czasem wystarczy rozmowa. Bez oceniania, bez pouczania, bez gotowych recept na życie. Nie jestem coachem i nie zamierzam nikogo ustawiać do pionu. Jestem człowiekiem, który przeszedł swoją drogę i wie, że czasem warto po prostu zostać wysłuchanym.",
  "To bezpłatne, indywidualne spotkanie 1:1. Możesz porozmawiać o tym, co Cię obciąża, zadać pytanie, podzielić się doświadczeniem albo po prostu uporządkować myśli. Rozmowa pozostaje między nami. Twoja prywatność i wzajemny szacunek są podstawą tego spotkania.",
];
const FACTS = [
  { icon: Clock, t: "Czas rozmowy: 30 minut" },
  { icon: Wallet, t: "Koszt: bezpłatnie" },
  { icon: UserRound, t: "Forma: indywidualna rozmowa 1:1" },
  { icon: Lock, t: "Wymagana wcześniejsza rezerwacja" },
  { icon: CalendarDays, t: "Termin wybierasz z dostępnego kalendarza" },
];

type Form = { first_name: string; last_name: string; email: string; phone: string; topic: string; reason: string; question: string; consent: boolean; website: string };
const EMPTY: Form = { first_name: "", last_name: "", email: "", phone: "", topic: "", reason: "", question: "", consent: false, website: "" };

const WEEKDAY_SHORT = ["Pon", "Wt", "Śr", "Czw", "Pt", "Sob", "Niedz"];
const monthKey = (ymd: string) => ymd.slice(0, 7);
const shiftMonth = (key: string, amount: number) => {
  const [year, month] = key.split("-").map(Number);
  const shifted = new Date(Date.UTC(year ?? 0, (month ?? 1) - 1 + amount, 1));
  return `${shifted.getUTCFullYear()}-${String(shifted.getUTCMonth() + 1).padStart(2, "0")}`;
};
const monthTitle = (key: string) => {
  const [year, month] = key.split("-").map(Number);
  const label = new Date(Date.UTC(year ?? 0, (month ?? 1) - 1, 1)).toLocaleDateString("pl-PL", { month: "long", year: "numeric", timeZone: "UTC" });
  return label.charAt(0).toUpperCase() + label.slice(1);
};
const monthGrid = (key: string) => {
  const [year, month] = key.split("-").map(Number);
  const first = new Date(Date.UTC(year ?? 0, (month ?? 1) - 1, 1));
  const mondayOffset = (first.getUTCDay() + 6) % 7;
  return Array.from({ length: Math.ceil((mondayOffset + new Date(Date.UTC(first.getUTCFullYear(), first.getUTCMonth()+1, 0)).getUTCDate()) / 7) * 7 }, (_, index) => {
    const date = new Date(Date.UTC(first.getUTCFullYear(), first.getUTCMonth(), 1 - mondayOffset + index));
    return { date: date.toISOString().slice(0, 10), number: date.getUTCDate(), inMonth: date.getUTCMonth() === first.getUTCMonth() };
  });
};

function BookingPage() {
  const navigate = useNavigate();
  const slots = useQuery({ queryKey: ["consult-slots"], queryFn: () => getConsultSlots(), refetchInterval: 60_000 });
  const [day, setDay] = useState<string | null>(null);
  const [slot, setSlot] = useState<string | null>(null);
  const today = warsawYmd(new Date());
  const [visibleMonth, setVisibleMonth] = useState(() => monthKey(today));
  const [step, setStep] = useState<"pick" | "form">("pick");
  const [f, setF] = useState<Form>(EMPTY);
  const [err, setErr] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const opened = useRef(Date.now());

  const { user } = useAuth();
  const panel = useRef<HTMLDivElement>(null);
  const previous = useRef(step);
  useEffect(() => {
    if (previous.current === step) return;
    previous.current = step;
    panel.current?.focus({preventScroll:true});
    if (window.innerWidth < 768 || (panel.current?.getBoundingClientRect().top ?? 0) < 86)
      panel.current?.scrollIntoView({block:"start"});
  }, [step]);
  const fillProfile = () => {
    if (!user) return;
    const m = user.user_metadata;
    setF(old => ({ ...old, first_name: old.first_name || String(m["first_name"] ?? "").slice(0,60),
      last_name: old.last_name || String(m["last_name"] ?? "").slice(0,80), email: old.email || user.email || "",
      phone: old.phone || (m["phone"] ? [m["phone_prefix"],m["phone"]].filter(Boolean).join(" ").slice(0,20) : "") }));
  };

  const days = slots.data ?? [];
  const availableByDay = useMemo(() => new Map(days.map((available) => [available.date, available.slots])), [days]);
  const calendarDays = useMemo(() => monthGrid(visibleMonth), [visibleMonth]);
  const firstMonth = monthKey(today);
  const lastAvailableDay = days.at(-1);
  const lastMonth = lastAvailableDay ? monthKey(lastAvailableDay.date) : firstMonth;
  const daySlots = useMemo(() => days.find((d) => d.date === day)?.slots ?? [], [days, day]);
  useEffect(() => { if (slot && slots.data && !slots.data.some((d) => d.slots.includes(slot))) { setSlot(null); if (step !== "pick") setStep("pick"); setErr("Wybrany termin właśnie przestał być dostępny. Wybierz inny."); } }, [slots.data]); // eslint-disable-line react-hooks/exhaustive-deps
  const set = <K extends keyof Form>(k: K, v: Form[K]) => setF((p) => ({ ...p, [k]: v }));

  function validate(): string | null {
    if (f.email.trim() && !/^\S+@\S+\.\S+$/.test(f.email.trim())) return "Podaj poprawny adres e-mail.";
    if (f.phone.trim() && !/^\+?[0-9 ()-]{7,20}$/.test(f.phone.trim())) return "Podaj poprawny numer telefonu.";
    if (!f.consent) return "Potwierdź zapoznanie się z informacją o przetwarzaniu danych.";
    return null;
  }

  async function submit() {
    if (!slot || busy || !f.consent) return;
    setBusy(true); setErr(null);
    try {
      const r = await createConsultBooking({ data: { startsAt: slot, ...f, consent: true, elapsedMs: Date.now() - opened.current } });
      navigate({ to: "/spotkania/rezerwacja/$token", params: { token: r.token } });
    } catch (e) {
      setErr(e instanceof Error ? e.message : "Nie udało się zapisać rezerwacji.");
      slots.refetch();
      setBusy(false);
    }
  }

  const description = (<>
        <div className="mt-3 max-w-2xl space-y-3 text-[0.96rem] leading-relaxed text-foreground/85">{INTRO.map((p, i) => <p key={i}>{p}</p>)}</div>
        <ul className="mt-4 grid gap-2 border-t border-border pt-3">
          {FACTS.map(({ icon: I, t }) => <li key={t} className="flex items-center gap-3  text-sm text-foreground"><I className="h-4 w-4 shrink-0 text-gold" />{t}</li>)}
        </ul>
  </>);
  const input = "min-w-0 w-full border border-border bg-surface-deep px-3 py-1.5 text-base sm:text-sm rounded-md text-foreground placeholder:text-muted-foreground focus:border-gold focus:outline-none";
  return (
    <PageShell>
      <div className="mx-auto grid max-w-[1220px] gap-3 px-3 py-3 sm:px-5 md:grid-cols-[minmax(0,0.87fr)_minmax(0,1.15fr)] md:gap-6 md:py-5 lg:gap-12 lg:px-8">
        <section className={step === "pick" ? "" : "hidden md:block"}>
          <Link to="/spotkania" className="text-xs uppercase tracking-widest text-gold">← Spotkania TNB</Link>
          <h1 className="mt-1 font-display text-3xl font-semibold uppercase leading-tight lg:text-5xl">Umów rozmowę</h1>
          <div className="hidden md:block">{description}</div>
          <details className="mt-1 md:hidden">
            <summary className="cursor-pointer text-sm text-gold">Czasem wystarczy rozmowa. O spotkaniu 1:1</summary>
            {description}
          </details>
        </section>
        <div ref={panel} tabIndex={-1} className="min-w-0 scroll-mt-24 self-start rounded-xl border border-border bg-card p-3 outline-none sm:p-5">
          {err && <p role="alert" className="mb-2 text-sm text-gold">{err}</p>}
          {step === "pick" && (
            <section aria-labelledby="cal">
              <h2 id="cal" className="font-display text-xl font-semibold sm:text-2xl">Wybierz dzień i godzinę</h2>
              <p className="mb-2 text-xs text-muted-foreground">30 minut · Bezpłatnie · Czas polski</p>
              {slots.isLoading && <p role="status">Wczytywanie kalendarza…</p>}
              {slots.error && <button className="text-gold underline" onClick={()=>slots.refetch()}>Nie udało się pobrać terminów. Spróbuj ponownie</button>}
              <div>
                <div>
                    <div className="grid grid-cols-[auto_minmax(0,1fr)_auto] items-center gap-1">
                      <Button type="button" variant="outline" size="icon" className="h-10 w-10" disabled={visibleMonth <= firstMonth} onClick={() => { setVisibleMonth((current) => shiftMonth(current, -1)); setDay(null); setSlot(null); }} aria-label="Poprzedni miesiąc">
                        <ChevronLeft aria-hidden className="h-5 w-5" />
                      </Button>
                      <div className="min-w-0 text-center">
                        <h3 className="font-display text-xl font-semibold text-foreground">{monthTitle(visibleMonth)}</h3>
                        {visibleMonth !== firstMonth && <Button type="button" variant="link" size="sm" className="h-auto p-0 text-[0.68rem] text-gold" onClick={() => { setVisibleMonth(firstMonth); setDay(null); setSlot(null); }}>Bieżący miesiąc</Button>}
                      </div>
                      <Button type="button" variant="outline" size="icon" className="h-10 w-10" disabled={visibleMonth >= lastMonth} onClick={() => { setVisibleMonth((current) => shiftMonth(current, 1)); setDay(null); setSlot(null); }} aria-label="Następny miesiąc">
                        <ChevronRight aria-hidden className="h-5 w-5" />
                      </Button>
                    </div>
                    <div className="mt-2 grid grid-cols-7 border-b border-border/60 pb-1 text-center text-[0.68rem] uppercase tracking-wide text-muted-foreground">
                      {WEEKDAY_SHORT.map((weekday) => <span key={weekday}>{weekday}</span>)}
                    </div>
                    <div className="mt-1 grid grid-cols-7 gap-1" role="group" aria-label={`Kalendarz: ${monthTitle(visibleMonth)}`}>
                      {calendarDays.map((cell) => {
                        const available = availableByDay.get(cell.date) ?? [];
                        const enabled = cell.inMonth && cell.date >= today && available.length > 0;
                        const selected = day === cell.date;

                        return (
                          <Button
                            key={cell.date}
                            type="button"
                            variant="ghost"
                            disabled={!enabled}
                            aria-label={`${cell.date}${available.length ? `, wolne terminy: ${available.length}` : ", brak wolnych terminów"}`}
                            aria-pressed={selected}
                            onClick={() => { setDay(cell.date); setSlot(null); setErr(null); }}
                            className={`relative h-10 w-full min-w-0 rounded-md border p-0 text-base sm:h-12 lg:h-[clamp(44px,6.3svh,64px)] lg:text-lg tabular-nums ${!cell.inMonth ? "invisible" : selected ? "border-gold bg-gold text-primary-foreground hover:bg-gold-bright hover:text-primary-foreground" : enabled ? "border-gold/40 bg-gold/10 text-gold hover:border-gold hover:bg-gold/10" : "border-transparent bg-transparent text-muted-foreground disabled:opacity-60"}`}
                          >
                            <span>{cell.number}</span>
                            {enabled && !selected && <span className="absolute bottom-[3px] left-1/2 h-[3px] w-[3px] -translate-x-1/2 rounded-full bg-gold" aria-hidden />}
                          </Button>
                        );
                      })}
                    </div>
                  </div>

                 <div aria-live="polite" className="mt-3 border-t border-border pt-3 text-sm">
                   {!day || !daySlots.length ? <p>{!slots.data ? "" : !days.length ? "Obecnie nie ma wolnych terminów." : !days.some(d=>monthKey(d.date)===visibleMonth && d.slots.length) ? "Brak wolnych terminów w tym miesiącu." : "Dni ze złotą kropką mają wolne godziny."}</p> :
                     <><p className="mb-2">{fmtDate(day+"T12:00:00Z")} · wybierz godzinę</p>
                     <div className="grid grid-cols-4 gap-2 sm:grid-cols-5">
                       {daySlots.map(t=><Button key={t} variant="outline" className="h-11 min-w-0 px-1 tabular-nums hover:border-gold" onClick={()=>{setSlot(t);setErr(null);setStep("form")}}>{fmtHm(t)}</Button>)}
                     </div></>}
                 </div>
               </div>
             </section>
           )}
           {step === "form" && slot && (
             <section>
               <h2 className="font-display text-xl font-semibold">Twoje dane i opis rozmowy</h2>
               <p className="mt-1 text-sm">{fmtDate(slot)}, godz. {fmtHm(slot)} · 30 minut · <button className="text-gold underline" onClick={()=>{setStep("pick");setErr(null)}} disabled={busy}>Zmień termin</button></p>
               <p className="mt-2 text-sm text-muted-foreground">Wszystkie pola tekstowe są opcjonalne. Podaj e-mail, jeśli chcesz dostać link Zoom godzinę przed rozmową i powiadomienia o zmianach. {user && <button className="text-gold underline" disabled={busy} onClick={fillProfile}>Uzupełnij z profilu</button>}</p>
               <form className="mt-3 space-y-3" noValidate onSubmit={e=>{e.preventDefault();const issue=validate();setErr(issue);if(!issue) void submit()}}>
                 <fieldset disabled={busy} className="min-w-0 space-y-2">
              <input type="text" name="website" tabIndex={-1} autoComplete="off" value={f.website} onChange={(e) => set("website", e.target.value)} className="hidden" aria-hidden />
              <div className="grid grid-cols-2 gap-2">
                <L label="Imię"><input className={input} value={f.first_name} maxLength={60} autoComplete="given-name" onChange={(e) => set("first_name", e.target.value)} /></L>
                <L label="Nazwisko"><input className={input} value={f.last_name} maxLength={80} autoComplete="family-name" onChange={(e) => set("last_name", e.target.value)} /></L>
                <L label="Adres e-mail"><input className={input} type="email" value={f.email} maxLength={254} autoComplete="email" onChange={(e) => set("email", e.target.value)} /></L>
                <L label="Telefon"><input className={input} type="tel" value={f.phone} maxLength={20} autoComplete="tel" onChange={(e) => set("phone", e.target.value)} /></L>
              </div>
              {!f.email.trim() && <p className="text-xs text-gold">Bez e-maila zachowaj prywatny adres rezerwacji. {user ? "Link Zoom będzie też w Moje TnB." : "Aby zobaczyć termin w Moje TnB, zaloguj się przed zapisem."}</p>}
              <L label="Temat rozmowy"><input className={input} value={f.topic} maxLength={150} onChange={(e) => set("topic", e.target.value)} /></L>
              <details><summary className="cursor-pointer py-1 text-sm text-gold">Dodaj powód lub pytanie (opcjonalnie)</summary>
              <L label="Co skłoniło Cię do umówienia rozmowy?"><textarea className={`${input} h-14`} value={f.reason} maxLength={2000} onChange={(e) => set("reason", e.target.value)} /></L>
              <L label="Zagadnienie lub pytanie, które chcesz poruszyć"><textarea className={`${input} h-14`} value={f.question} maxLength={2000} onChange={(e) => set("question", e.target.value)} /></L>
              </details>
              <p className="border-l-2 border-gold pl-3 text-[0.82rem] leading-snug text-foreground/80">
                Opis służy wyłącznie przygotowaniu się do rozmowy i nie będzie publicznie widoczny. Napisz tylko tyle, ile chcesz — nie musisz podawać szczegółów, którymi nie chcesz się dzielić.
              </p>
              <label className="flex items-start gap-3 text-sm leading-relaxed text-foreground/85">
                <input type="checkbox" required className="mt-1 size-4 shrink-0 accent-[var(--color-gold)]" checked={f.consent} onChange={(e) => set("consent", e.target.checked)} />
                <span>Zapoznałem(-am) się z informacją o przetwarzaniu danych. Moje dane służą wyłącznie organizacji rozmowy. Szczegóły: <Link target="_blank" rel="noopener noreferrer" to="/polityka-prywatnosci" className="text-gold underline">Polityka prywatności</Link>. *</span>
              </label>
                 </fieldset>
                 <button type="submit" disabled={busy} className="w-full rounded-md bg-gold px-3 py-3 font-semibold text-primary-foreground disabled:opacity-60">{busy?"Rezerwowanie…":"Potwierdzam rezerwację"}</button>
               </form>
             </section>
           )}
         </div>
       </div>
     </PageShell>
   );
}

function L({ label, children }: { label: string; children: React.ReactNode }) {
  return <label className="grid min-w-0 gap-1 text-sm text-foreground/90"><span>{label}</span>{children}</label>;
}
