import { useRouter } from "@tanstack/react-router";
import { PageHeading, PageShell } from "@/components/tnb/PageShell";

// Shown when a CMS page could not be read. A failed read is not "page missing" and not
// "document not approved", so it gets its own message and a retry.
export function PageLoadError({ eyebrow, title, reset }: { eyebrow: string; title: string; reset?: () => void }) {
  const router = useRouter();
  return (
    <PageShell>
      <PageHeading eyebrow={eyebrow} title={title} />
      <div className="px-5 py-14 lg:px-14">
        <div role="alert" className="max-w-2xl border border-gold/40 bg-surface-deep p-8">
          <p className="eyebrow text-gold">Chwilowy problem</p>
          <p className="mt-4 text-[0.95rem] leading-[1.75] text-foreground/80">Nie udało się wczytać tej strony. Sprawdź połączenie i spróbuj ponownie.</p>
          <button type="button" onClick={() => { void router.invalidate(); reset?.(); }} className="mt-6 inline-block bg-gold px-6 py-3 text-[0.72rem] uppercase tracking-[0.14em] text-primary-foreground hover:bg-gold-bright">Spróbuj ponownie</button>
        </div>
      </div>
    </PageShell>
  );
}
