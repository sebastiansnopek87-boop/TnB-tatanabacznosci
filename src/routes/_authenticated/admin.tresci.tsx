import { createFileRoute, Link } from "@tanstack/react-router";
import { ArrowUpRight } from "lucide-react";
import { useQuery } from "@tanstack/react-query";
import { usePlatformSettings } from "@/hooks/use-platform-settings";
import { brandImageUrl } from "@/lib/api/brand";
import { adminListPages } from "@/lib/api/pages";
import { fmtDate } from "@/components/admin/format";

export const Route = createFileRoute("/_authenticated/admin/tresci")({ component: Content });

const tasks = [
  ["Strona główna i podstrony", "Zdjęcia, kolory, układ, treść, dokumenty i publikacja", "/admin/strony"],
  ["Wygląd i dane platformy", "Logo, nagłówek, zapowiedź, widoczność modułów, stopka i kontakt", "/admin/ustawienia"],
  ["Pliki i zdjęcia", "Przesyłanie, podgląd i miejsca użycia plików", "/admin/multimedia"],
  ["Artykuły", "Okładki, treść, kategorie i komentarze", "/admin/artykuly"],
  ["Głos TnB", "Odcinki, nagrania, okładki i wideo", "/admin/podcast"],
  ["Biblioteka", "Materiały, dostęp i ceny", "/admin/biblioteka"],
  ["Spotkania", "Terminy, zdjęcia, opisy i zapisy", "/admin/spotkania"],
  ["Rozmowy indywidualne", "Dostępność i rezerwacje", "/admin/rozmowy"],
  ["Wiadomości e-mail", "Szablony, podgląd i wysyłka testowa", "/admin/szablony"],
  ["Historia zmian", "Działania administratorów, błędy i odmowy dostępu", "/admin/dziennik"],
] as const;

function Content() {
  const settings = usePlatformSettings();
  const pages = useQuery({queryKey:["admin-pages"],queryFn:() => adminListPages()});
  const brand = settings.data?.brand_settings;
  const logo = typeof brand?.["logo"] === "string" ? brand["logo"] : "";
  const header = typeof brand?.["header_image"] === "string" ? brand["header_image"] : "";
  const recent = [...(pages.data ?? [])].sort((a,b) => Date.parse(b.draft_updated_at ?? b.updated_at) - Date.parse(a.draft_updated_at ?? a.updated_at)).slice(0,4);
  return <div className="max-w-5xl space-y-6">
    <h1 className="font-display text-3xl font-semibold">Co chcesz zmienić?</h1>
    <section className="space-y-3 rounded-lg border border-border bg-card p-5">
      <h2 className="font-semibold">Widok odwiedzających</h2>
      {!settings.data ? <p>{settings.isLoading ? "Ładowanie…" : "Nie udało się potwierdzić ustawień."}</p> : <>
        <p className="text-sm">{settings.data.maintenance_enabled ? "Trwa tryb przedpremierowy. Goście widzą zapowiedź." : "Platforma jest otwarta dla odwiedzających."}</p>
        <div className="flex flex-wrap gap-6">{[["Logo",logo],["Nagłówek",header || logo]].map(([label,file]) =>
          <div className="flex items-center gap-3 text-sm" key={label}>
            {file && <img className="size-16 object-contain" src={brandImageUrl(file) ?? undefined} alt={label}/>}
            {label}{!file && " · domyślne"}
          </div>)}</div>
        {header && header !== logo && <p className="text-sm text-gold">Nagłówek ma własną grafikę. Możesz ją zmienić w ustawieniach marki.</p>}
      </>}
    </section>
    <nav aria-label="Edytory" className="grid gap-3 sm:grid-cols-2">
      {tasks.map(([name,detail,to]) => <Link key={to} to={to} className="rounded-lg border border-border bg-card p-4 hover:border-gold focus-visible:ring-2">
        <span className="flex items-center justify-between gap-2 font-semibold">{name}<ArrowUpRight className="size-5 text-gold" aria-hidden /></span>
        <span className="mt-1 block text-sm text-muted-foreground">{detail}</span>
      </Link>)}
    </nav>
    <h2 className="font-semibold">Ostatnio edytowane strony</h2>
    {pages.error ? <p role="alert">Nie udało się pobrać historii stron.</p> : <ul className="divide-y divide-border">{recent.map(p =>
      <li key={p.id} className="flex flex-wrap justify-between gap-2 py-3 text-sm"><span>{p.title}</span><span>{fmtDate(p.draft_updated_at ?? p.updated_at)}</span></li>)}</ul>}
  </div>;
}
