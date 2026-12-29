import { BasketHistory } from "@/components/tnb/Basket";
import { useAuth } from "@/hooks/use-auth";
import { SignedDownloadLink } from "@/components/library/SignedDownloadLink";
import { listMyFreeMaterials, myFreeFile } from "@/lib/api/library-delivery";
import { Link } from "@tanstack/react-router";
import { useState } from "react";
import { toast } from "sonner";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { Button } from "@/components/ui/button";
import { listMyPurchases } from "@/lib/api/orders";
import { listMySaved, setSaved } from "@/lib/article-interactions";
import { articleImageUrl, fmtArticleDate, articleCategoriesQuery } from "@/lib/articles";

function FreeFile({ id }: { id: string }) {
  const [file, setFile] = useState<{ url: string; issuedAt: number }>();
  const [busy, setBusy] = useState(false);
  async function prepare() {
    setBusy(true);
    try { setFile(await myFreeFile(id)); }
    catch { toast.error("Nie udało się przygotować pliku. Spróbuj ponownie."); }
    finally { setBusy(false); }
  }
  return file ? <SignedDownloadLink {...file} busy={busy} onRefresh={prepare} /> :
    <Button size="sm" variant="outline" disabled={busy} onClick={prepare}>{busy ? "Przygotowuję…" : "Przygotuj PDF"}</Button>;
}

export function MyPurchases() { return <><BasketHistory downloads/><LibraryCollection/></>; }
function LibraryCollection() {
  const { user } = useAuth();
  const uid = user?.id;
  const q = useQuery({ queryKey: ["my-purchases", uid], queryFn: listMyPurchases, enabled: !!uid });
  const free = useQuery({ queryKey: ["my-free", uid], queryFn: listMyFreeMaterials, enabled: !!uid, refetchOnMount: "always" });
  if (!uid) return null;
  if (!q.data?.length && !free.data?.length && !q.error && !free.error && !q.isLoading && !free.isLoading)
    return <Button asChild variant="outline" size="sm"><Link to="/biblioteka">Odkryj Bibliotekę</Link></Button>;
  return <div className="space-y-3">
    {(free.isLoading || q.isLoading) && <p role="status">Wczytuję materiały…</p>}
    {q.error && <p role="alert">Nie udało się wczytać zakupów.</p>}
    {free.error && <p role="alert">Nie udało się wczytać bezpłatnych materiałów.</p>}
    <ul className="space-y-3">
      {free.data?.map(p => <li key={uid + p.id} className="flex flex-wrap items-center justify-between gap-3 border-b border-border/50 pb-3">
        <span className="min-w-0 break-words text-sm"><small className="block text-gold">Bezpłatny materiał</small>{p.title}</span>
        <FreeFile id={p.id} />
      </li>)}
      {q.data?.map((p) => (
        <li key={p.id} className="flex flex-wrap items-center justify-between gap-2 border-b border-border/50 pb-3 last:border-0">
          <span className="min-w-0 break-words text-sm text-foreground">{p.title}</span>
          <Link to="/biblioteka/$slug" params={{ slug: p.slug }} className="text-[0.7rem] uppercase tracking-[0.14em] text-gold">Otwórz</Link>
        </li>
      ))}
    </ul></div>;

}

export function MyArticles({ uid }: { uid: string }) {
  const qc = useQueryClient();
  const q = useQuery({ queryKey: ["my-saved-articles", uid], queryFn: () => listMySaved(uid) });
  const cats = useQuery(articleCategoriesQuery());
  const [busy, setBusy] = useState<string | null>(null);
  async function remove(id: string) {
    setBusy(id);
    try {
      await setSaved(id, uid, false);
      await Promise.all([q.refetch(), qc.invalidateQueries({ queryKey: ["article-mine", id, uid] })]);
    } catch { toast.error("Nie udało się usunąć artykułu z kolekcji."); }
    finally { setBusy(null); }
  }
  if (q.isLoading) return <p className="text-sm text-muted-foreground">Ładowanie…</p>;
  if (q.error) return <p className="text-sm text-destructive">Nie udało się wczytać kolekcji.</p>;
  const items = q.data ?? [];
  if (!items.length) return <div className="space-y-3"><p className="text-sm leading-relaxed text-muted-foreground">Tutaj będą czekać teksty, do których zechcesz wrócić.</p><Button asChild variant="outline" size="sm"><Link to="/artykuly">Przejrzyj artykuły</Link></Button></div>;
  return (
    <>
      <p className="mb-4 text-sm text-muted-foreground">Zapisane artykuły: {items.length}</p>
      <ul className="grid grid-cols-[minmax(0,1fr)] gap-4 xl:grid-cols-1">
        {items.map(({ article_id, article: a }) => (
          <li key={article_id} className="flex min-w-0 gap-4 border border-border/50 p-3">
            <div className="h-20 w-28 shrink-0 overflow-hidden bg-surface-deep">
              {a?.cover ? <img src={articleImageUrl(a.id, a.cover, a.updated_at)} alt="" loading="lazy" className="h-full w-full object-cover" /> : <div className="flex h-full items-center justify-center font-display text-lg text-gold/40">TNB</div>}
            </div>
            <div className="flex min-w-0 flex-1 flex-col">
              {a ? (<>
                {a.category && <span className="text-[0.65rem] uppercase tracking-[0.14em] text-gold">{cats.data?.find((c) => c.slug === a.category)?.name}</span>}
                <span className="break-words text-sm font-medium text-foreground">{a.title}</span>
                <span className="text-xs text-muted-foreground">{fmtArticleDate(a.published_at)}</span>
              </>) : <span className="text-sm text-muted-foreground">Ten artykuł nie jest już dostępny publicznie.</span>}
              <div className="mt-auto flex flex-wrap gap-x-4 gap-y-1 pt-2">
                {a && <Link to="/artykuly/$slug" params={{ slug: a.slug }} className="text-[0.7rem] uppercase tracking-[0.14em] text-gold">Czytaj artykuł</Link>}
                <Button variant="ghost" size="sm" disabled={busy === article_id} onClick={() => remove(article_id)} className="h-auto px-0 py-1 text-xs text-muted-foreground hover:text-destructive">Usuń z kolekcji</Button>
              </div>
            </div>
          </li>
        ))}
      </ul>
    </>
  );
}

