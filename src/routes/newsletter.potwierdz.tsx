import { createFileRoute, Link } from "@tanstack/react-router";
import { useEffect, useRef, useState } from "react";
import { z } from "zod";
import { PageHeading, PageShell } from "@/components/tnb/PageShell";
import { confirmNewsletter } from "@/lib/api/newsletter";

export const Route = createFileRoute("/newsletter/potwierdz")({
  validateSearch: z.object({ token: z.string().uuid().optional().catch(undefined), scope: z.literal("prelaunch").optional().catch(undefined) }),
  head: () => ({
    meta: [
      { title: "Potwierdź zapis do newslettera — Tata Na Baczności" },
      { name: "description", content: "Potwierdź adres e-mail i zapis do newslettera Tata Na Baczności." },
      { name: "robots", content: "noindex" },
    ],
  }),
  component: ConfirmNewsletter,
});

function ConfirmNewsletter() {
  const { token, scope } = Route.useSearch();
  const prelaunch = scope === "prelaunch";
  // "invalid" = the address carries no usable token (nothing was sent); "error" = the request failed and can be retried.
  const [state, setState] = useState<"idle" | "loading" | "done" | "invalid" | "error">(token ? prelaunch ? "idle" : "loading" : "invalid");
  const ran = useRef(false);

  function run(value: string) {
    setState("loading");
    confirmNewsletter({ data: { token: value, ...(prelaunch ? { scope: "prelaunch" as const } : {}) } }).then(() => setState("done")).catch(() => setState("error"));
  }

  useEffect(() => {
    if (ran.current || !token || prelaunch) return;
    ran.current = true;
    run(token);
  }, [token, prelaunch]);

  return (
    <PageShell>
      <PageHeading eyebrow={prelaunch ? "Premiera TNB" : "Newsletter"} title="Potwierdź zapis" intro={prelaunch ? "Potwierdź adres, aby otrzymać jednorazowe powiadomienie o uruchomieniu TNB." : "Potwierdzenie adresu e-mail kończy zapis do newslettera."} />
      <div className="max-w-xl px-5 py-14 lg:px-14">
        {state === "idle" ? <button type="button" onClick={() => token && run(token)} className="bg-gold px-6 py-3 text-primary-foreground">Potwierdź zapis na premierę</button> : state === "loading" ? <p className="text-muted-foreground">Potwierdzanie zapisu…</p>
          : state === "done" ? <p role="status" className="border border-gold/60 bg-surface p-6 text-foreground">{prelaunch ? "Dziękujemy! Twój adres został potwierdzony. Powiadomimy Cię o uruchomieniu TNB." : "Dziękujemy. Jeśli link był prawidłowy, adres jest aktywny i zapis został potwierdzony."}</p>
          : state === "invalid" ? <p role="alert" className="border border-destructive/50 p-6 text-destructive">Ten link potwierdzający jest niepełny lub nieprawidłowy. Otwórz ponownie link z wiadomości — zapis nie został potwierdzony.</p>
          : (
            <div role="alert" className="border border-destructive/50 p-6">
              <p className="text-destructive">Nie udało się potwierdzić zapisu — zapis pozostaje niepotwierdzony. Sprawdź połączenie i spróbuj ponownie.</p>
              <button type="button" onClick={() => token && run(token)} className="mt-5 bg-gold px-6 py-3 text-[0.72rem] uppercase tracking-[0.14em] text-primary-foreground hover:bg-gold-bright">Spróbuj ponownie</button>
            </div>
          )}
        <Link to="/" className="mt-8 inline-block text-sm text-gold hover:underline">Wróć na stronę główną</Link>
      </div>
    </PageShell>
  );
}
