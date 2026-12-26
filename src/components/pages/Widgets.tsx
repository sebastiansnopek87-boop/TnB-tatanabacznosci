import { createContext,useContext } from "react";
import { useAuth } from "@/hooks/use-auth";
import { useModuleVisibility } from "@/hooks/use-module-visibility";
import { newSection, type PageSection, type PageItem } from "@/lib/pages";
import { CmsLink } from "./CmsLink";

export const widgets={heading:"Nagłówek",text:"Akapit",image:"Fotografia",button:"Przycisk",card:"Karta",faq:"Pytanie FAQ",line:"Separator",space:"Odstęp"};
export type Widget=keyof typeof widgets;
type Cell={kind:Widget;span:number;tablet?:number;phone?:number;align?:"left"|"center"|"right";size?:number;ink?:string;bg?:string};
export type Tile={item:PageItem;cell:Cell};
export function tile(kind:Widget):Tile {
  return {cell:{kind,span:kind==="card"?4:12},item:{title:widgets[kind],body:"",...(kind==="button"?{href:"/o-tnb",title:"Poznaj TnB"}:{})}};
}
export function pack(s:PageSection,tiles:Tile[]):PageSection {
  return {...s,items:tiles.map(t=>t.item),settings:{...s.settings,studioCells:JSON.stringify(tiles.map(t=>t.cell))}};
}
export const container=(kind:Widget)=>pack(newSection("text"),[tile(kind)]);
export function cells(s:PageSection):Tile[] {
  try {
    const list=JSON.parse(s.settings?.["studioCells"]??"[]");
    if(!Array.isArray(list))return [];
    return s.items.map((item,i)=>{
      const v=list[i];
      if(!v || typeof v.kind!=="string" || !Object.hasOwn(widgets,v.kind))return {item,cell:{kind:"text" as const,span:12}};
      return {item,cell:v};
    });
  }catch{return [];}
}
export const CellDrop=createContext<((s:PageSection,at:number,data:DataTransfer)=>void)|null>(null);
const span=(n:number|undefined,fallback:number)=>n && Number.isInteger(n) && n>0 && n<=12?n:fallback;
const color=(v?:string)=>v && /^#[a-f0-9]{6}$/i.test(v)?v:undefined;
export function Widgets({s,imageSrc}:{s:PageSection;imageSrc:((file:string)=>string|undefined)|undefined}) {
  const drop=useContext(CellDrop);
  const {status}=useAuth();
  const {visiblePath}=useModuleVisibility();
  const rows=cells(s);
  function zone(i:number){
    return drop?{onDragOver:(e:React.DragEvent)=>{e.preventDefault();e.currentTarget.setAttribute("data-over","1");},onDragLeave:(e:React.DragEvent)=>e.currentTarget.removeAttribute("data-over"),onDrop:(e:React.DragEvent)=>{e.preventDefault();e.stopPropagation();e.currentTarget.removeAttribute("data-over");drop(s,i,e.dataTransfer);}}:{};
  }
  return <section className="px-5 py-5 lg:px-14">
    <div className="mx-auto grid max-w-6xl grid-cols-12 items-center gap-4">
      {rows.map(({cell:c,item:t},i)=>{
        const src=t.image?imageSrc?.(t.image):undefined;
        const href=t.href?.trim();
        if(!drop && c.kind==="button" && href && ((href.startsWith("/") && !visiblePath(href))|| (status!=="signed-out" && href.split("#")[0]?.startsWith("/auth?tryb=rejestracja"))))return null;
        const wide=span(c.span,12);
        const size=c.size && Number.isInteger(c.size)?Math.max(12,Math.min(c.size,96)):undefined;
        return <div key={i} className="studio-cell min-w-0 whitespace-pre-line break-words" style={{"--wide":wide,"--middle":span(c.tablet,wide),"--small":span(c.phone,12),backgroundColor:color(c.bg),color:color(c.ink),textAlign:c.align==="center"||c.align==="right"?c.align:"left"} as React.CSSProperties}
          {...(drop?{"data-el":"cell-"+i,draggable:true,onDragStart:(e:React.DragEvent)=>e.dataTransfer.setData("text/x-tnb-cell",s.id+":"+i)}:{})} {...zone(i)}>
          {c.kind==="heading" && <h2 className="font-display text-3xl" style={{fontSize:size}}>{t.title}</h2>}
          {c.kind==="text" && <p className="leading-relaxed" style={{fontSize:size}}>{t.body||(drop?"Wpisz tekst akapitu":"")}</p>}
          {c.kind==="button" && (href?<CmsLink href={href} className="inline-block max-w-full rounded-lg bg-gold px-5 py-3 font-semibold text-black">{t.title}</CmsLink>:drop?"Uzupełnij adres przycisku":null)}
          {(c.kind==="image"||c.kind==="card") && (src?<img src={src} alt={t.alt??""} loading="lazy" className="w-full object-cover"/>:drop?<div className="border border-dashed p-6 text-center">Wybierz zdjęcie</div>:null)}
          {c.kind==="card" && <div className="rounded border border-border p-4"><h3 className="font-display text-xl" style={{fontSize:size}}>{t.title}</h3><p className="mt-2">{t.body}</p></div>}
          {c.kind==="faq" && <details className="border-b border-border py-3"><summary className="cursor-pointer font-semibold">{t.title}</summary><p className="py-3">{t.body}</p></details>}
          {c.kind==="line" && <hr className="my-3 border-current"/>}
          {c.kind==="space" && <div style={{height:size??36}} className={drop?"border border-dashed":""}/>}
        </div>;
      })}
      {drop && <div data-el="section" className="studio-cell col-span-full rounded border border-dashed border-gold/50 p-3 text-center text-xs text-gold" {...zone(rows.length)}>Upuść element tutaj lub dodaj go w panelu</div>}
    </div>
  </section>;
}
