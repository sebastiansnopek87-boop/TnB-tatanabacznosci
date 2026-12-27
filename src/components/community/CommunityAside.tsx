import { Link } from "@tanstack/react-router";
import { useModuleVisibility } from "@/hooks/use-module-visibility";
import { ArrowRight } from "lucide-react";
import spotkaniaImg from "@/assets/tnb-wspolnota-ojcow.jpg";
import { Button } from "@/components/ui/button";


export const MEETING_CARDS = [
  {
    id: "spotkania",
    href: "/spotkania",
    active: true,
    image: spotkaniaImg,
    title: "Spotkajmy się na żywo",
    body: "Warsztaty, rodzinne pikniki, festyny i wspólne wyjścia organizowane przez Tata na Baczności. Sprawdź, gdzie możemy się spotkać.",
    cta: "Zobacz wydarzenia",
  },
  {
    id: "spotkania-1-na-1",
    href: "/spotkania/rozmowa-1-1",
    active: true,
    image: null,
    title: "Porozmawiajmy indywidualnie",
    body: "Czasem łatwiej powiedzieć coś w cztery oczy. Jeśli potrzebujesz rozmowy, chcesz podzielić się swoją historią albo spojrzeć na coś z innej perspektywy — możemy porozmawiać indywidualnie.",
    cta: "Umów rozmowę",
  },
] as const;

export function CommunityAside() {
  const { visiblePath } = useModuleVisibility();
  return (
    <aside aria-label="Spotkania TNB" className="space-y-6">
      {MEETING_CARDS.filter(c=>visiblePath(c.href)).map((c) => (
        <section key={c.id} aria-labelledby={`${c.id}-h`}
          className="relative overflow-hidden rounded-sm border border-gold/40 bg-gradient-to-b from-card to-background shadow-lg">
          <span aria-hidden className="absolute inset-x-6 top-0 h-px bg-gradient-to-r from-transparent via-gold/80 to-transparent" />
          {c.image && <img src={c.image} alt="" loading="lazy" className="h-32 w-full object-cover opacity-80" />}
          <div className="p-5">
            <h2 id={`${c.id}-h`} className="font-display text-xl font-semibold uppercase leading-tight tracking-[0.04em] text-gold">{c.title}</h2>
            <p className="mt-3 text-[0.85rem] leading-[1.7] text-foreground/80">{c.body}</p>
            <Button asChild className="mt-5 h-auto min-h-11 w-full whitespace-normal px-2 text-center text-xs uppercase tracking-wider">
              {c.id==="spotkania" ?
                <Link to="/spotkania" search={{forma:"live"}}>{c.cta}<ArrowRight /></Link> :
                <Link to={c.href}>{c.cta}<ArrowRight /></Link>}
            </Button>
          </div>
        </section>
      ))}
    </aside>
  );
}
