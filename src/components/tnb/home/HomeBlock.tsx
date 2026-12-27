import {useQuery} from "@tanstack/react-query";
import {listMeetings} from "@/lib/api/meetings";
import {fmtWhen} from "@/lib/meetings";
import {Link} from "@tanstack/react-router";
import { Hero } from "../Hero";
import { CinematicHero } from "./CinematicHero";
import { HomeArticles, HomeConversations } from "../HomeSections";
import { QuickNav } from "../QuickNav";
import { PillarCards, PillarTiles } from "../PillarCards";
import { QuoteNewsletter } from "../QuoteNewsletter";
import { useModuleVisibility } from "@/hooks/use-module-visibility";
import { spacingClass } from "@/lib/home-content";
import { setting, type HomeBlockProps } from "./util";

// One dispatcher for home-page blocks: used by "/" and by the Visual Builder preview.
export function HomeBlock(props: HomeBlockProps) {
  const { visible } = useModuleVisibility();
  const { s } = props;
  const body = (() => {
    switch (s.kind) {
      case "home_cinematic": return <><CinematicHero {...props} /><Featured/></>;
      case "home_hero": return <><Hero {...props} /><Featured/></>;
      case "home_articles": return visible("articles") ? <HomeArticles {...props} /> : null;
      case "home_community": return visible("community") ? <HomeConversations {...props} /> : null;
      case "home_quicknav": return <QuickNav {...props} />;
      case "home_pillars": return <PillarCards {...props} />;
      case "home_tiles": return <PillarTiles {...props} />;
      case "home_quote_newsletter": return <QuoteNewsletter {...props} />;
      default: return null;
    }
  })();
  const sp = spacingClass(setting(s, "spacing"));
  return sp && body ? <div className={sp}>{body}</div> : body;
}

function Featured(){
 const {visiblePath}=useModuleVisibility();
 const q=useQuery({queryKey:["meetings"],queryFn:()=>listMeetings(),enabled:visiblePath("/spotkania")});
 if(!visiblePath("/spotkania"))return null;
 return <>{q.data?.filter(m=>m.featured_home&&!m.cancelled&&Date.parse(m.starts_at)>Date.now()).map(m=><Link className="mx-auto my-4 block max-w-4xl border border-gold/40 bg-card p-5" key={m.id} to="/spotkania/$slug" params={{slug:m.slug}}><span className="text-sm text-gold">{m.kind==="online"?"Webinar":"Na żywo"} · {fmtWhen(m.starts_at)}{m.kind==="live" && m.location ? " · "+m.location : ""}</span><strong className="block text-xl">{m.title}</strong>{m.summary}<span className="block text-gold underline">Zobacz szczegóły</span></Link>)}</>;
}
