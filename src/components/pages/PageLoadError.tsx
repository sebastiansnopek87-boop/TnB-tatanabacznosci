import { Link, useRouter } from "@tanstack/react-router";
import { PageHeading, PageShell } from "@/components/tnb/PageShell";

type Props = {
  eyebrow: string; title: string; reset?: () => void;
  /** What could not be read, e.g. "tego artykułu"; defaults to "tej strony". */
  what?: string;
  /** Way back to the list the visitor came from. */
  back?: { to: "/artykuly" | "/podcast" | "/spotkania"; label: string };
};

// Shown when public content could not be read. A failed read is not "missing" and not
// "document not approved", so it gets its own message and a retry, inside the site shell.
export function PageLoadError({ eyebrow, title, reset, what = "tej strony", back }: Props) {
  const router = useRouter();
  return (
    <PageShell>
      <PageHeading eyebrow={eyebrow} title={title} />
      <div className="px-5 py-14 lg:px-14">
        <div role="alert" className="max-w-2xl border border-gold/40 bg-surface-deep p-8">
          <p className="eyebrow text-gold">Chwilowy problem</p>
          <p className="mt-4 text-[0.95rem] leading-[1.75] text-foreground/80">Nie udało się wczytać {what}. Sprawdź połączenie i spróbuj ponownie.</p>
          <div className="mt-6 flex flex-wrap items-center gap-x-5 gap-y-4">
            <button type="button" onClick={() => { void router.invalidate(); reset?.(); }} className="bg-gold px-6 py-3 text-[0.72rem] uppercase tracking-[0.14em] text-primary-foreground hover:bg-gold-bright">Spróbuj ponownie</button>
            {back && <Link to={back.to} className="text-[0.85rem] text-gold underline">{back.label}</Link>}
          </div>
        </div>
      </div>
    </PageShell>
  );
}
