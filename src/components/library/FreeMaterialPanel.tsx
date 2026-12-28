import { useAuth } from "@/hooks/use-auth";
import { Link } from "@tanstack/react-router";
import { useRef, useState } from "react";
import { requestFreeMaterial, pickUpFreeMaterial } from "@/lib/api/library-delivery";
import { SignedDownloadLink } from "@/components/library/SignedDownloadLink";
import { FREE_CONSENT_TEXT, type FreeDelivery } from "@/lib/library";

const input = "mt-1 w-full border border-border/70 bg-background px-3 py-2.5 text-sm text-foreground focus:border-gold focus:outline-none";

export function FreeMaterialPanel({ slug, mode }: { slug: string; mode: Exclude<FreeDelivery, "direct"> }) {
  const auth = useAuth();
  const [signup, setSignup] = useState(false);
  const req = requestFreeMaterial;
  const [open, setOpen] = useState(false);
  const [f, setF] = useState({ firstName: "", lastName: "", email: "", consent: false, website: "" });
  const [err, setErr] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [done, setDone] = useState<null | { url?: string; issuedAt?: number }>(null);
  // Kept only in memory for a repeated attempt; never rendered or stored.
  const token = useRef<string | null>(null);
  const [delivery, setDelivery] = useState<{ mailed?: boolean; linked?: boolean }>({});
  const opened = useRef(0);

  async function submit(e: React.FormEvent) {
    e.preventDefault(); if (busy) return;
    setErr(null);
    if (!f.firstName.trim() || !f.lastName.trim()) return setErr("Podaj imię i nazwisko.");
    if (!/^[^\s@]+@[^\s@]+\.[a-z]{2,}$/i.test(f.email.trim())) return setErr("Podaj poprawny adres e-mail.");
    if (!f.consent) return setErr("Zaakceptuj informację o przetwarzaniu danych.");
    setBusy(true);
    try {
      const r = await req({ data: { slug, createAccount: signup && auth.status === "signed-out", firstName: f.firstName, lastName: f.lastName, email: f.email, consent: true, website: f.website, elapsedMs: Date.now() - opened.current } });
      if (r.mode === "form_download") {
        setDelivery({ mailed: !!r.mailed, linked: !!r.linked });
        token.current = r.token;
        await prepare();
      } else setDone({});
    } catch (e) {
      const m = e instanceof Error ? e.message : "";
      try { setErr(JSON.parse(m)[0]?.message ?? m); } catch { setErr(m || "Nie udało się wysłać formularza."); }
    } finally { setBusy(false); }
  }

  // The request is already accepted here; only the file address is fetched (again).
  async function prepare() {
    setErr(null);
    const d = await pickUpFreeMaterial(token.current);
    if (d.s === "ok") return setDone({ url: d.url, issuedAt: d.issuedAt });
    setDone({});
    setErr(d.s === "error" ? "Nie udało się przygotować pliku. Spróbuj ponownie." : d.s === "unavailable" ? "Materiał jest chwilowo niedostępny." : "Link do pobrania wygasł. Wypełnij formularz ponownie.");
  }
  async function again() {
    if (busy) return;
    setBusy(true);
    try { await prepare(); } finally { setBusy(false); }
  }

  const label = mode === "email" ? "Wyślij mi bezpłatny materiał" : "Odbierz bezpłatny materiał";
  if (done) return (
    <div className="mt-6 space-y-3">
      {signup && <p className="text-sm text-gold">Sprawdź pocztę. Dla nowego konta poszukaj zaproszenia i ustaw hasło. Jeśli masz już konto, zaloguj się tym samym adresem. Materiał znajdziesz w Moje TnB po potwierdzeniu adresu.</p>}
      {mode === "email"
        ? <p className="text-[0.95rem] text-foreground/85">Dziękujemy. Przyjęliśmy zgłoszenie — jeśli adres jest poprawny, wkrótce otrzymasz wiadomość z linkiem do pobrania (ważnym 72 godziny).</p>
        : done.url ? (<>
            <p className="text-[0.95rem] text-foreground/85">Gotowe. Materiał możesz pobrać teraz.</p>
            <p className="text-sm text-muted-foreground">{delivery.mailed ? "Wysłaliśmy też link na podany adres. Jest ważny przez 24 godziny od zgłoszenia." : "Brak potwierdzenia wysyłki e-maila. Skorzystaj z pobierania poniżej."}</p>
            {delivery.linked && <a className="block text-sm text-gold underline" href="/moje-tnb#moje-materialy">Zapisano w Moje TnB · Moje materiały</a>}
            <SignedDownloadLink url={done.url} issuedAt={done.issuedAt ?? 0} onRefresh={again} busy={busy} />
          </>) : null}
      {err && <p role="alert" className="text-sm text-destructive">{err}</p>}
      {mode !== "email" && !done.url && token.current && <button type="button" disabled={busy} onClick={again} className="border border-gold/60 px-5 py-2.5 text-[0.7rem] uppercase tracking-[0.14em] text-gold hover:bg-gold/10 disabled:opacity-60">{busy ? "Przygotowywanie…" : "Spróbuj ponownie"}</button>}
      <p className="text-xs text-muted-foreground">Newsletter TNB to osobna, dobrowolna subskrypcja — ten formularz Cię na niego nie zapisuje.</p>
    </div>
  );
  if (!open) return <button type="button" onClick={() => { setOpen(true); opened.current = Date.now(); }} className="mt-6 bg-gold px-6 py-3 text-[0.72rem] uppercase tracking-[0.14em] text-primary-foreground hover:bg-gold-bright">{label}</button>;

  return (
    <form onSubmit={submit} noValidate className="mt-6 space-y-4">
      <div className="grid gap-4 sm:grid-cols-2">
        <label className="block text-sm">Imię<input className={input} value={f.firstName} maxLength={60} autoComplete="given-name" onChange={(e) => setF({ ...f, firstName: e.target.value })} /></label>
        <label className="block text-sm">Nazwisko<input className={input} value={f.lastName} maxLength={80} autoComplete="family-name" onChange={(e) => setF({ ...f, lastName: e.target.value })} /></label>
      </div>
      <p className="text-sm text-muted-foreground">Na podany adres wyślemy link do materiału. Jeśli jesteś zalogowany, materiał trafi też do Twoich materiałów na tym koncie.</p>
    <label className="block text-sm">Adres e-mail<input type="email" className={input} value={f.email} maxLength={254} autoComplete="email" onChange={(e) => setF({ ...f, email: e.target.value })} /></label>
      {auth.status === "signed-out" && <label className="flex items-start gap-3 rounded-xl border border-gold/40 p-4 text-sm">
        <input type="checkbox" className="mt-1 size-4 shrink-0 accent-gold" checked={signup} onChange={e=>setSignup(e.target.checked)} />
        <span><b className="block text-gold">Chcę założyć konto w TnB</b>Po potwierdzeniu adresu znajdziesz materiał w „Moje materiały”. Bez konta otrzymasz link e-mailem.</span>
      </label>}
      <input tabIndex={-1} aria-hidden="true" autoComplete="off" className="hidden" value={f.website} onChange={(e) => setF({ ...f, website: e.target.value })} name="website" />
      <p className="text-xs leading-relaxed text-muted-foreground">Administratorem danych jest TATA NA BACZNOŚCI (kontakt@tatanabacznosci.pl). Dane formularza wykorzystamy do {mode === "email" ? "wysłania" : "udostępnienia"} tego materiału oraz, na życzenie, założenia konta. Zgłoszenie przechowamy do 12 miesięcy. Szczegóły: <Link to="/polityka-prywatnosci" className="text-gold underline">Polityka prywatności</Link>.</p>
      <label className="flex items-start gap-2 text-sm text-foreground/85"><input type="checkbox" className="mt-1" checked={f.consent} onChange={(e) => setF({ ...f, consent: e.target.checked })} /><span>{FREE_CONSENT_TEXT} {signup && "Proszę także o utworzenie konta na podany adres e-mail."} *</span></label>
      {err && <p className="text-sm text-destructive">{err}</p>}
      <button type="submit" disabled={busy} className="bg-gold px-6 py-3 text-[0.72rem] uppercase tracking-[0.14em] text-primary-foreground hover:bg-gold-bright disabled:opacity-60">{busy ? "Wysyłanie…" : label}</button>
      <p className="text-xs text-muted-foreground">Zgoda marketingowa nie jest wymagana. Newsletter to osobna, dobrowolna subskrypcja.</p>
    </form>
  );
}
