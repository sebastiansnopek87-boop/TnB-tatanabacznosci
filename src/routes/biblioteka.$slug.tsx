import { LibraryTrials } from "@/components/library/LibraryTrials";
import { createFileRoute, Link } from "@tanstack/react-router";
import { useQuery } from "@tanstack/react-query";
import { useState } from "react";
import { z } from "zod";
import { PageShell } from "@/components/tnb/PageShell";
import { useUid } from "@/lib/community";
import { KINDS, accessLabel, fmtPrice, coverSrc, fmtDay, getLibraryItem, listCategories } from "@/lib/library";
import { getLibraryFileUrl, adminLibraryCoverUrl } from "@/lib/api/library";
import { listMyPurchases } from "@/lib/api/orders";
import { BuyPanel } from "@/components/library/BuyPanel";
import { FreeMaterialPanel } from "@/components/library/FreeMaterialPanel";

export const Route = createFileRoute("/biblioteka/$slug")({
  head: () => ({
    meta: [
      { title: "Materiał — Biblioteka TNB" },
      { name: "description", content: "Materiał z Biblioteki Tata Na Baczności." },
      { property: "og:title", content: "Materiał — Biblioteka TNB" },
      { property: "og:description", content: "Materiał z Biblioteki Tata Na Baczności." },
      { property: "og:type", content: "article" }, { name: "twitter:card", content: "summary" },
    ],
  }),
  validateSearch: (s) => z.object({ podglad: z.coerce.number().optional() }).parse(s),
  component: ItemPage,
});

function ItemPage() {
  const { slug } = Route.useParams();
  const { podglad } = Route.useSearch();
  const preview = podglad === 1;
  const { uid, ready } = useUid();
  const q = useQuery({ queryKey: ["library-item", slug, uid, preview], queryFn: () => getLibraryItem(slug, preview), enabled: ready });
  const cats = useQuery({ queryKey: ["library-cats"], queryFn: listCategories });
  const fileFn = getLibraryFileUrl;
  const coverFn = adminLibraryCoverUrl;
  const draftCover = useQuery({ queryKey: ["library-preview-cover", q.data?.item.id], queryFn: () => coverFn({ data: { id: q.data!.item.id } }),
    enabled: preview && !!q.data && q.data.item.status !== "published" && !!q.data.item.cover_url });
  const isPremium = q.data?.item.access === "premium" && !!q.data?.content;
  const mine = useQuery({ queryKey: ["my-purchases", uid], queryFn: () => listMyPurchases(), enabled: !!uid && isPremium });
  const [fileErr, setFileErr] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  async function openFile() {
    setFileErr(null); setBusy(true);
    try { const r = await fileFn({ data: { slug } }); window.open(r.url, "_blank", "noopener"); }
    catch (e) { setFileErr(e instanceof Error ? e.message : "Nie udało się otworzyć pliku."); }
    finally { setBusy(false); }
  }

  return (
    <PageShell>
      <div className="mx-auto max-w-3xl px-5 py-12 lg:py-16">
        <Link to="/biblioteka" className="text-[0.72rem] uppercase tracking-[0.14em] text-gold hover:text-gold-bright">← Wróć do biblioteki</Link>
        {!ready || q.isLoading ? (
          <p className="mt-10 text-sm text-muted-foreground">Ładowanie materiału…</p>
        ) : q.error ? (
          <p className="mt-10 text-sm text-foreground/80">Nie udało się wczytać materiału. <button className="text-gold underline" onClick={() => q.refetch()}>Spróbuj ponownie</button></p>
        ) : !q.data ? (
          <div className="mt-10 border border-border/60 p-8">
            <h1 className="font-display text-3xl font-semibold uppercase">Nie znaleziono materiału</h1>
            <p className="mt-3 text-sm text-foreground/70">Ten materiał nie istnieje albo nie jest już dostępny.</p>
          </div>
        ) : (() => {
          const { item: it } = q.data;
          // Admins can read premium files by role; they still see the purchase path unless they actually bought it.
          const bought = !!mine.data?.some((p) => p.slug === it.slug);
          const adminOnly = it.access === "premium" && !!q.data.content && !!uid && mine.isSuccess && !bought;
          const content = adminOnly ? null : q.data.content;
          const img = preview && it.status !== "published" ? draftCover.data?.url ?? null : coverSrc(it);
          return (
            <article className="mt-8">
              {!preview && it.id === "6a8957cd-2933-4a66-af93-2ade1fc20927" && <LibraryTrials itemId={it.id} />}
              {preview && (
                <p className="mb-6 border border-gold/50 bg-surface-deep px-4 py-3 text-xs uppercase tracking-[0.12em] text-gold">
                  Podgląd administratora · {it.status === "published" ? "opublikowany" : it.status === "archived" ? "archiwalny" : "wersja robocza — niewidoczna dla czytelników"}
                </p>
              )}
              <div className="flex flex-wrap gap-x-4 gap-y-1 text-[0.7rem] uppercase tracking-[0.12em]">
                <span className="text-gold">{cats.data?.find((c) => c.slug === it.category)?.name ?? it.category}</span>
                <span className="text-muted-foreground">{KINDS[it.kind]}</span>
                <span className={it.access === "premium" ? "text-gold" : "text-muted-foreground"}>{accessLabel(it)}</span>
              </div>
              <h1 className="mt-4 break-words font-display text-[2.2rem] font-semibold leading-tight text-foreground sm:text-[2.8rem]">{it.title}</h1>
              {it.subtitle && <p className="mt-3 break-words text-[1.1rem] leading-[1.6] text-foreground/80">{it.subtitle}</p>}
              <p className="mt-3 text-sm text-muted-foreground">{it.author_name} · {fmtDay(it.published_at)} · Format: {KINDS[it.kind]}</p>
              {img && (it.kind === "pdf"
                ? <img src={img} alt={`Okładka: ${it.title}`} className="mx-auto mt-8 w-full max-w-sm border border-border/60 object-contain" />
                : <img src={img} alt="" className="mt-8 aspect-[16/9] w-full border border-border/60 object-cover" />)}
              {it.summary && <p className="mt-8 break-words text-[1.05rem] leading-[1.8] text-foreground/85">{it.summary}</p>}
              {([["O książce", it.sales_description], ["Dla kogo", it.audience], ["Co możesz z niej wynieść", it.reader_value]] as const).filter(([, t]) => t?.trim()).map(([h, t]) => (
                <section key={h} className="mt-8">
                  <h2 className="eyebrow text-gold">{h}</h2>
                  <div className="mt-3 space-y-4 break-words text-[1rem] leading-[1.8] text-foreground/85">
                    {t.split(/\n{2,}/).map((p, i) => <p key={i} className="whitespace-pre-line">{p}</p>)}
                  </div>
                </section>
              ))}

              {!content && it.access === "public" && it.free_delivery !== "direct" && !preview ? (
                <div className="mt-10 border border-gold/50 bg-surface-deep p-6 sm:p-8">
                  <p className="eyebrow text-gold">Bezpłatny materiał PDF</p>
                  <p className="mt-3 text-[0.95rem] leading-[1.75] text-foreground/85">{it.free_delivery === "email" ? "Podaj imię, nazwisko i adres e-mail — wyślemy Ci link do pobrania." : "Podaj imię, nazwisko i adres e-mail, a od razu pobierzesz plik."}</p>
                  <FreeMaterialPanel slug={it.slug} mode={it.free_delivery as "form_download" | "email"} />
                </div>
              ) : !content ? (
                <div className="mt-10 border border-gold/50 bg-surface-deep p-6 sm:p-8">
                  {it.access === "premium" ? (<>
                    <p className="eyebrow text-gold">Materiał premium</p>
                    <p className="mt-3 font-display text-3xl font-semibold text-foreground">{fmtPrice(it.price_amount) ?? "Cena wkrótce"}</p>
                    <p className="mt-3 text-[0.95rem] leading-[1.75] text-foreground/85">Pełna zawartość jest dostępna po zakupie. Konto nie jest wymagane — plik PDF wyślemy na podany adres e-mail po potwierdzeniu płatności.</p>
                    {adminOnly && <p className="mt-3 text-xs text-muted-foreground">Podgląd administratora: masz wgląd do pliku z racji roli, ale klienci widzą poniższą ścieżkę zakupu.</p>}
                    {!preview && it.purchasable && it.price_amount && it.price_amount >= 100 ? (
                      <BuyPanel slug={it.slug} title={it.title} price={it.price_amount} />
                    ) : (<>
                      <button type="button" disabled className="mt-6 cursor-not-allowed bg-gold/40 px-6 py-3 text-[0.72rem] uppercase tracking-[0.14em] text-primary-foreground">Kup materiał</button>
                      <p className="mt-2 text-xs text-muted-foreground">{preview ? "Przycisk zakupu będzie aktywny dopiero po publikacji i zatwierdzeniu ceny." : "Sprzedaż tego materiału jeszcze nie ruszyła."}</p>
                    </>)}
                  </>) : (<>
                    <p className="eyebrow text-gold">Dla członków TNB</p>
                    <p className="mt-3 text-[0.95rem] leading-[1.75] text-foreground/85">Ten materiał jest dostępny dla członków społeczności TNB. Zaloguj się lub dołącz do nas, aby uzyskać dostęp.</p>
                    {!uid && (
                      <div className="mt-6 flex flex-wrap gap-3">
                        <Link to="/auth" search={{ powrot: `/biblioteka/${it.slug}` }} className="bg-gold px-6 py-3 text-[0.72rem] uppercase tracking-[0.14em] text-primary-foreground hover:bg-gold-bright">Zaloguj się, aby uzyskać dostęp</Link>
                        <Link to="/auth" search={{ tryb: "rejestracja", powrot: `/biblioteka/${it.slug}` }} className="border border-gold/60 px-6 py-3 text-[0.72rem] uppercase tracking-[0.14em] text-gold hover:bg-gold/10">Dołącz do TNB</Link>
                      </div>
                    )}
                  </>)}
                </div>
              ) : (() => {
                const viaForm = it.access !== "premium" && it.free_delivery !== "direct" && content.has_file;
                return (
                <div className="mt-10 space-y-6">
                  {it.access === "premium" && <p className="eyebrow text-gold">Otwórz zakupiony materiał — masz do niego dostęp</p>}
                  {!viaForm && content.body.trim() && (
                    <div className="space-y-5 break-words text-[1rem] leading-[1.85] text-foreground/90">
                      {content.body.split(/\n{2,}/).map((p, i) => <p key={i} className="whitespace-pre-line">{p}</p>)}
                    </div>
                  )}
                  {viaForm && (
                    <div className="border border-gold/50 bg-surface-deep p-6 sm:p-8">
                      <p className="eyebrow text-gold">Bezpłatny materiał PDF</p>
                      <p className="mt-3 text-[0.95rem] leading-[1.75] text-foreground/85">{it.free_delivery === "email" ? "Podaj imię, nazwisko i adres e-mail — wyślemy Ci link do pobrania." : "Podaj imię, nazwisko i adres e-mail, a od razu pobierzesz plik."}</p>
                      <FreeMaterialPanel slug={it.slug} mode={it.free_delivery as "form_download" | "email"} />
                    </div>
                  )}
                  {!viaForm && content.has_file && (
                    <div className="border border-border/60 bg-card p-5">
                      <button onClick={openFile} disabled={busy} className="bg-gold px-5 py-2.5 text-[0.7rem] uppercase tracking-[0.14em] text-primary-foreground hover:bg-gold-bright disabled:opacity-60">
                        {busy ? "Przygotowywanie…" : it.access === "premium" ? "Otwórz zakupiony materiał" : "Pobierz PDF"}
                      </button>
                      {fileErr && <p className="mt-2 text-sm text-destructive">{fileErr}</p>}
                    </div>
                  )}
                  {content.external_url && (
                    <a href={content.external_url} target="_blank" rel="noopener noreferrer" className="inline-block border border-gold/60 px-5 py-2.5 text-[0.7rem] uppercase tracking-[0.14em] text-gold hover:bg-gold/10">
                      {it.access === "premium" ? "Otwórz zakupiony materiał" : "Otwórz materiał"}
                    </a>
                  )}
                </div>
                );
              })()}
            </article>
          );
        })()}
      </div>
    </PageShell>
  );
}
