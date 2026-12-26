import { newSection, type PageSection } from "./pages";

export const layouts = [
  ["menu", "Menu główne"], ["podcast", "Głos TnB"], ["artykuly", "Artykuły"],
  ["biblioteka", "Biblioteka"], ["spolecznosc", "Rozmowy"], ["spotkania", "Spotkania"],
  ["spotkania/rozmowa-1-1", "Rozmowa 1:1"]
] as const;
export const studioSlug = (path: string) => "tnb-uklad-" + path.replaceAll("/", "-");
export const targetFor = (slug: string) => layouts.find(([path])=>studioSlug(path)===slug);
export const baseMenu = [
  ["O TNB","/o-tnb"],["Moja historia","/moja-historia"],["Artykuły","/artykuly"],
  ["Biblioteka","/biblioteka"],["Głos TNB","/podcast"],["Rozmowy","/spolecznosc"],["Spotkania","/spotkania"]
] as const;
export const destinations: [string,string][] = [
  ...baseMenu.map(([label,href]):[string,string]=>[label,href]),
  ["Start","/"],["Moje TnB","/moje-tnb"],["Materiały premium","/materialy-premium"],
  ["Rozmowa 1:1","/spotkania/rozmowa-1-1"],["Kontakt","/kontakt"]
];
export function studioMenu(sections: PageSection[]) {
  const links = new Map<string,string>();
  for (const section of sections) {
    if (section.hidden || section.kind !== "home_quicknav") continue;
    for (const item of section.items) {
      const to = item.href?.trim();
      const label = item.title.trim();
      if (label && to && (destinations.some(([,href])=>href===to) || /^\/strony\/[a-z0-9-]{1,120}$/.test(to))) links.set(to,label);
    }
  }
  return Array.from(links, ([to,label])=>({to,label}));
}
export function initialLayout(path:string,title:string): PageSection[] {
  if(path==="menu") return [{...newSection("home_quicknav"), items:baseMenu.map(([label,href])=>({title:label,href,body:""}))}];
  return [{...newSection("text"),heading:title}];
}
