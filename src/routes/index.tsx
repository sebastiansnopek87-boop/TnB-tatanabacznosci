import { useQuery } from "@tanstack/react-query";
import { LoadingMark } from "@/components/tnb/LoadingMark";
import { createFileRoute } from "@tanstack/react-router";
import { PageView } from "@/components/pages/PageView";
import { getPublicPage } from "@/lib/api/pages";
import { pageImageUrl } from "@/lib/pages";
import { homeDefaultSections, usableHome } from "@/lib/home-content";

// "/" renders the published home record from the CMS when it is a complete home layout;
// otherwise the built-in content. Both go through the same renderer as the Visual Builder.
export const Route = createFileRoute("/")({
  head: () => ({
    meta: [
      { title: "Tata Na Baczności — Ojcostwo to służba" },
      { name: "description", content: "Przestrzeń prawdziwych historii, rozmów, doświadczeń i wartości. Artykuły, rozmowy społeczności, biblioteka, Głos TNB i spotkania 1:1." },
      { property: "og:title", content: "Tata Na Baczności — Ojcostwo to służba" },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary_large_image" },
      { property: "og:description", content: "Czuwaj nad tym, co naprawdę ważne. Historie, rozmowy i materiały dla ojców i ludzi z zasadami." },
    ],
  }),
  component: Index,
});

function Index() {
  // Only load the CMS home after the public gate has admitted this visitor.
  const home=useQuery({queryKey:["public-home-layout"],staleTime:15000,retry:1,queryFn:async()=>{
    const p=await getPublicPage({data:{key:"home"}});
    return p&&usableHome(p.sections)?{id:p.id,sections:p.sections}:null;
  }});
  if(home.isPending)return <main className="grid min-h-screen place-items-center"><LoadingMark/></main>;
  const page=home.data;
  const sections = page?.sections ?? homeDefaultSections();
  return <PageView eyebrow="" title="" intro="" sections={sections} imageSrc={(f) => (page ? pageImageUrl(page.id, f) : undefined)} />;
}
