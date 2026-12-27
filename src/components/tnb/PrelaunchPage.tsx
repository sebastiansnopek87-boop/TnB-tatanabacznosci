import { CookieSettings } from "@/components/tnb/CookieConsent";
import { PrelaunchIntro } from "./PrelaunchIntro";
import { useRef, useState, type FormEvent } from "react";
import { Link } from "@tanstack/react-router";
import { ArrowRight, CheckCircle2, Loader2, Mail } from "lucide-react";
import logo from "@/assets/logo-384.webp";
import { useBrand, brandSrc } from "@/hooks/use-brand-settings";
import { PRELAUNCH_CONSENT_TEXT, joinWaitlist } from "@/lib/api/newsletter";

export function PrelaunchPage({ message, platformName }: { message: string; platformName: string }) {
  const brand = useBrand();
  const [firstName, setFirstName] = useState("");
  const [email, setEmail] = useState("");
  const [consent, setConsent] = useState(false);
  const [honeypot, setHoneypot] = useState("");
  const [busy, setBusy] = useState(false);
  const [result, setResult] = useState<{ ok: boolean; text: string } | null>(null);
  const startedAt = useRef(Date.now());
  const logoSrc = (brand?.logo && brandSrc(brand.logo)) || logo;

  async function submit(e: FormEvent) {
    e.preventDefault();
    if (busy) return;
    setBusy(true);
    setResult(null);
    const outcome = await joinWaitlist({ firstName, email, consent, website: honeypot, elapsedMs: Date.now() - startedAt.current });
    setResult(outcome);
    // The fields are cleared only after a confirmed save, so a failed attempt can be sent again.
    if (outcome.ok) {
      setFirstName("");
      setEmail("");
      setConsent(false);
    }
    setBusy(false);
  }

  return (
    <main className="launch-stage">
      <div className="launch-grid">
        <PrelaunchIntro brand={brand} platformName={platformName} message={message} logoSrc={logoSrc} />

        <section id="premiera" className="launch-form">
          <div className="flex items-center gap-3 text-[#c49a61]">
            <Mail className="h-5 w-5" strokeWidth={1.5} />
            <p className="text-xs font-semibold uppercase tracking-[0.2em]">Bądź wśród pierwszych</p>
          </div>
          <h2 className="mt-4 font-display text-3xl font-semibold leading-tight sm:text-4xl">Daj mi znać, gdy ruszycie.</h2>
          <p className="mt-4 text-sm leading-7 text-[#c5bdae]">Wpisz imię i e-mail, a potem potwierdź zapis w skrzynce. W dniu otwarcia dostaniesz link do TnB.</p>
          <form onSubmit={submit} noValidate className="mt-5 space-y-4">
            <div className="absolute -left-[9999px] h-0 w-0 overflow-hidden" aria-hidden="true">
              <label htmlFor="prelaunch-website">Strona internetowa</label>
              <input id="prelaunch-website" tabIndex={-1} autoComplete="off" value={honeypot} onChange={(e) => setHoneypot(e.target.value)} />
            </div>
            <label className="block space-y-2">
              <span className="text-xs uppercase tracking-[0.12em] text-[#c5bdae]">Twoje imię</span>
              <input value={firstName} onChange={(e) => setFirstName(e.target.value)} autoComplete="given-name" maxLength={100} required placeholder="Jak masz na imię?" className="w-full border border-[#6e6556] bg-[#171613] px-4 py-3.5 text-sm text-white outline-none transition-colors placeholder:text-[#81796d] focus:border-[#c49a61]" />
            </label>
            <label className="block space-y-2">
              <span className="text-xs uppercase tracking-[0.12em] text-[#c5bdae]">Adres e-mail</span>
              <input type="email" value={email} onChange={(e) => setEmail(e.target.value)} autoComplete="email" maxLength={255} required placeholder="twoj@email.pl" className="w-full border border-[#6e6556] bg-[#171613] px-4 py-3.5 text-sm text-white outline-none transition-colors placeholder:text-[#81796d] focus:border-[#c49a61]" />
            </label>
            <label className="flex cursor-pointer items-start gap-3 text-xs leading-5 text-[#bdb4a6]">
              <input type="checkbox" checked={consent} onChange={(e) => setConsent(e.target.checked)} className="mt-1 accent-[#c49a61]" />
              <span>{PRELAUNCH_CONSENT_TEXT} <Link to="/polityka-prywatnosci" className="text-[#c49a61] underline underline-offset-2">Polityka prywatności</Link>.</span>
            </label>
            <button type="submit" disabled={busy} className="flex w-full items-center justify-between bg-[#b58a52] px-5 py-4 text-xs font-semibold uppercase tracking-[0.16em] text-[#171613] transition-colors hover:bg-[#d0a66e] disabled:cursor-wait disabled:opacity-60">
              {busy ? "Zapisywanie…" : "Powiadom mnie o premierze"}
              {busy ? <Loader2 className="h-4 w-4 animate-spin" /> : <ArrowRight className="h-4 w-4" />}
            </button>
            {result && <p role={result.ok ? "status" : "alert"} className={result.ok ? "flex items-start gap-2 text-sm text-[#d6b47e]" : "text-sm text-red-300"}>{result.ok && <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0" />}{result.text}</p>}
          </form>
          <p className="mt-6 text-xs leading-5 text-[#bdb4a6]">Twój adres wykorzystamy do potwierdzenia zapisu i jednorazowego powiadomienia o premierze. Zgodę możesz wycofać linkiem w wiadomości. Zapis nie oznacza zgody na newsletter.</p>
        </section>
      </div>
      <div className="absolute bottom-2 left-5"><CookieSettings /></div>
      <Link to="/auth" search={{ admin: true }} className="absolute bottom-5 right-5 text-[10px] uppercase tracking-[0.16em] text-[#bdb4a6] transition-colors hover:text-[#c49a61]">Logowanie</Link>
    </main>
  );
}
