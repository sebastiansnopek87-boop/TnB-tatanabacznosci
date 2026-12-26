import { useQuery } from "@tanstack/react-query";
import { useState } from "react";
import { adminListPages } from "@/lib/api/pages";
import { destinations,targetFor } from "@/lib/studio";
import { pagePath,type PageItem } from "@/lib/pages";

export function MenuTools({items,change}:{items:PageItem[];change:(items:PageItem[])=>void}) {
  const {data}=useQuery({queryKey:["admin-pages"],queryFn:()=>adminListPages()});
  const [to,setTo]=useState("");
  const options=destinations.concat((data??[]).filter(p=>!p.system_key && !targetFor(p.slug) && p.status==="published").map(p=>[p.title.slice(0,120),pagePath(p)] as [string,string]));
  const chosen=options.find(([,href])=>href===to);
  return <div className="space-y-2 rounded border border-gold/40 p-3 text-sm">
    <strong>Dodaj moduł lub stronę</strong>
    <select aria-label="Cel skrótu" className="block min-h-11 w-full rounded border bg-background" value={to} onChange={e=>setTo(e.target.value)}>
      <option value="">Wybierz cel</option>
      {options.map(([label,href])=><option key={href} value={href} disabled={items.some(x=>x.href===href)}>{label}</option>)}
    </select>
    <button className="min-h-10 w-full rounded bg-gold text-black disabled:opacity-50" type="button" disabled={!chosen||items.length>=12||items.some(x=>x.href===to)} onClick={()=>{
      if(chosen){change([...items,{title:chosen[0],href:to,body:""}]);setTo("");}
    }}>Dodaj skrót ({items.length}/12)</button>
    <small>Przeciągaj wiersze lub używaj strzałek. Nazwy zmienisz po wybraniu skrótu.</small>
    {items.map((item,i)=><div key={i} draggable className="flex items-center gap-1 border-b border-border" onDragStart={e=>e.dataTransfer.setData("text/x-tnb-shortcut",String(i))}
      onDragOver={e=>e.preventDefault()} onDrop={e=>{
        e.preventDefault();
        const raw=e.dataTransfer.getData("text/x-tnb-shortcut");
        if(!raw || !items[Number(raw)])return;
        const copy=items.slice();
        copy.splice(i,0,...copy.splice(Number(raw),1));change(copy);
      }}>
      <span className="min-w-0 flex-1 truncate">⠿ {item.title}</span>
      {[-1,1].map(delta=><button type="button" className="min-h-10 w-8 disabled:opacity-30" key={delta} disabled={!items[i+delta]} aria-label={(delta<0?"Wyżej ":"Niżej ")+item.title} onClick={()=>{
        const copy=items.slice();
        copy.splice(i+delta,0,...copy.splice(i,1));change(copy);
      }}>{delta<0?"↑":"↓"}</button>)}
    </div>)}
  </div>;
}
