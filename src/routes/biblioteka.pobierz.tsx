import { createFileRoute, Link } from "@tanstack/react-router";
import { useCallback, useEffect, useRef, useState } from "react";
import { z } from "zod";
import { PageShell } from "@/components/tnb/PageShell";
import { SignedDownloadLink } from "@/components/library/SignedDownloadLink";
import { pickUpFreeMaterial, type PickupResult } from "@/lib/api/library-delivery";

export const Route = createFileRoute("/biblioteka/pobierz")({
  validateSearch: (s) => z.object({ t: z.string().max(100).optional() }).parse(s),
  head: () => ({
    meta: [
      { title: "Pobierz materiał — Biblioteka TNB" },
      { name: "description", content: "Odbiór bezpłatnego materiału z Biblioteki TATA NA BACZNOŚCI." },
      { property: "og:title", content: "Pobierz materiał — Biblioteka TNB" },
      { property: "og:description", content: "Odbiór bezpłatnego materiału z Biblioteki TATA NA BACZNOŚCI." },
      { property: "og:type", content: "website" }, { name: "twitter:card", content: "summary" },
      { name: "robots", content: "noindex" },
    ],
  }),
  component: Pickup,
});

const MSG = {
  invalid: "Ten link jest nieprawidłowy.",
  expired: "Ten link wygasł. Wypełnij formularz na stronie materiału ponownie.",
  unavailable: "Materiał jest chwilowo niedostępny.",
} as const;
const gold = "inline-block bg-gold px-6 py-3 text-[0.72rem] uppercase tracking-[0.14em] text-primary-foreground hover:bg-gold-bright";

function Pickup() {
  const { t } = Route.useSearch();
  const [state, setState] = useState<{ s: "loading" } | PickupResult>({ s: "loading" });
  const [busy, setBusy] = useState(false);
  const latest = useRef(0);
  const run = useCallback(async () => {
    const turn = ++latest.current;
    setBusy(true);
    const result = await pickUpFreeMaterial(t);
    // Only the newest request decides what the page shows.
    if (turn !== latest.current) return;
    setState(result); setBusy(false);
  }, [t]);
  useEffect(() => { setState({ s: "loading" }); void run(); }, [run]);
  return (
    <PageShell>
      <div className="mx-auto max-w-xl px-5 py-16">
        <h1 className="font-display text-3xl font-semibold uppercase">Twój materiał</h1>
        {state.s === "loading" ? <p role="status" className="mt-6 text-sm text-muted-foreground">Przygotowywanie pliku…</p>
          : state.s === "ok" ? (<div className="mt-6 space-y-4">
              <p className="text-foreground/85">{state.title ? `„${state.title}” jest gotowy do pobrania.` : "Materiał jest gotowy do pobrania."}</p>
              <SignedDownloadLink url={state.url} issuedAt={state.issuedAt} onRefresh={run} busy={busy} />
              <p className="text-xs text-muted-foreground">Przycisk działa przez kilka minut. Jeśli przestanie, <button type="button" className="text-gold underline" onClick={run}>przygotuj plik ponownie</button>.</p>
            </div>)
          : state.s === "error" ? (<div role="alert" className="mt-6 space-y-4">
              <p className="text-foreground/85">Nie udało się przygotować pliku. To nie znaczy, że link jest nieprawidłowy — spróbuj ponownie za chwilę.</p>
              <p className="text-sm text-muted-foreground">{state.message}</p>
              <button type="button" disabled={busy} onClick={run} className={`${gold} disabled:opacity-60`}>{busy ? "Przygotowywanie…" : "Spróbuj ponownie"}</button>
            </div>)
          : <p role="alert" className="mt-6 text-foreground/85">{MSG[state.s]}</p>}
        <Link to="/biblioteka" className="mt-10 inline-block text-[0.72rem] uppercase tracking-[0.14em] text-gold hover:text-gold-bright">← Biblioteka</Link>
      </div>
    </PageShell>
  );
}
