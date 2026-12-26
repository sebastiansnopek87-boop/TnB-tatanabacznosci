import { useQuery } from "@tanstack/react-query";
import { getPublicPage } from "@/lib/api/pages";
import { pageImageUrl } from "@/lib/pages";
import { studioSlug } from "@/lib/studio";
import { PageSections } from "@/components/pages/PageView";

export function ModuleLayout({path,below}:{path:string;below:boolean}) {
  const slug=studioSlug(path);
  const {data}=useQuery({queryKey:["studio-layout",slug],queryFn:()=>getPublicPage({data:{slug}}),staleTime:60000,retry:false});
  if(!data || data.slug!==slug || data.system_key) return null;
  const sections=data.sections.filter(s=>(s.settings?.["studioSlot"]==="below")===below);
  return <PageSections sections={sections} imageSrc={file=>pageImageUrl(data.id,file)}/>;
}
