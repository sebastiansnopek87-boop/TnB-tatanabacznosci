import { cells,pack,tile,widgets,type Widget,type Tile } from "../Widgets";
import type { Device } from "../StudioLayout";
import type { PageSection } from "@/lib/pages";
import { isSafeHref } from "@/lib/pages";
const field="mt-1 block min-h-10 w-full rounded border bg-background px-2";
export function CellTools({s,index,device,update,upload,busy}:{s:PageSection;index:number;device:Device;update:(s:PageSection,i:number,key?:string)=>void;upload:(i:number,file:File)=>void;busy:boolean}) {
  const rows=cells(s);
  const i=rows[index]?index:0;
  const row=rows[i];
  const size=device==="desktop"?"span":device;
  function patch(changes:Partial<Tile["item"]>,style:Partial<Tile["cell"]>={},key?:string){
    if(!row)return;
    rows[i]={item:{...row.item,...changes},cell:{...row.cell,...style}};
    update(pack(s,rows),i,key);
  }
  function move(to:number) {
    rows.splice(to,0,...rows.splice(i,1));
    update(pack(s,rows),to);
  }
  const c=row?.cell,t=row?.item;
  return <fieldset disabled={busy} className="mt-3 grid min-w-0 gap-3 text-sm">
    <strong>Elementy w sekcji · {rows.length}/12</strong>
    <div className="grid grid-cols-2 gap-1">{(Object.keys(widgets) as Widget[]).map(k=><button type="button" className="min-h-10 rounded border hover:border-gold" key={k} disabled={rows.length>=12} onClick={()=>update(pack(s,[...rows,tile(k)]),rows.length)}>+ {widgets[k]}</button>)}</div>
    {row && c && t && <>
      <select className={field} aria-label="Edytowany element" value={i} onChange={e=>update(s,Number(e.target.value))}>
        {rows.map((r,j)=><option key={j} value={j}>{j+1}. {widgets[r.cell.kind]} · {r.item.title.slice(0,22)}</option>)}
      </select>
      <div className="flex flex-wrap gap-3 text-gold">
        <button type="button" disabled={!i} onClick={()=>move(i-1)}>← Wcześniej</button>
        <button type="button" disabled={i===rows.length-1} onClick={()=>move(i+1)}>Później →</button>
        <button type="button" disabled={rows.length>=12} onClick={()=>{rows.splice(i,0,structuredClone(row));update(pack(s,rows),i+1);}}>Powiel</button>
        <button type="button" onClick={()=>{rows.splice(i,1);update(pack(s,rows),Math.max(0,i-1));}}>Usuń</button>
      </div>
      {["heading","card","faq","button"].includes(c.kind)&&<label>Treść nagłówka lub przycisku<input className={field} value={t.title} maxLength={120} onChange={e=>patch({title:e.target.value},{},"title")}/></label>}
      {["text","card","faq"].includes(c.kind)&&<label>Treść elementu<textarea rows={5} className={field} value={t.body} maxLength={3000} onChange={e=>patch({body:e.target.value},{},"body")}/></label>}
      {c.kind==="button"&&<label>Adres przycisku<input className={field} value={t.href??""} maxLength={500} onChange={e=>patch({href:e.target.value},{},"href")}/>{!isSafeHref(t.href??"")&&<small>Wpisz poprawny adres, np. /podcast</small>}</label>}
      {["image","card"].includes(c.kind)&&<>
        <label>Zdjęcie<input type="file" className="block w-full" accept="image/png,image/webp,image/jpeg" onChange={e=>{const f=e.target.files?.[0];if(f)upload(i,f);}}/></label>
        <label>Opis alternatywny<input className={field} maxLength={200} value={t.alt??""} onChange={e=>patch({alt:e.target.value},{},"alt")}/></label>
        {t.image&&<button type="button" onClick={()=>{const item={...t};delete item.image;rows[i]={item,cell:c};update(pack(s,rows),i);}}>Usuń zdjęcie</button>}
      </>}
      <label>Szerokość elementu · {device==="desktop"?"Komputer":device==="tablet"?"Tablet":"Telefon"}
        <select className={field} value={c[size]??(device==="phone"?12:c.span)} onChange={e=>patch({},{[size]:Number(e.target.value)})}>
          {[1,2,3,4,5,6,7,8,9,10,11,12].map(n=><option key={n} value={n}>{n}/12 · {Math.round(n/12*100)}%</option>)}
        </select>
      </label>
      {["heading","text","space","card"].includes(c.kind)&&<label>{c.kind==="space"?"Wysokość odstępu":"Rozmiar tekstu"} (px)<input className="w-full" type="range" min={12} max={96} value={c.size??(c.kind==="text"?16:32)} onChange={e=>patch({},{size:Number(e.target.value)},"size")}/></label>}
      <label>Wyrównanie elementu<select className={field} value={c.align??"left"} onChange={e=>patch({},{align:e.target.value as "left"|"center"|"right"})}><option value="left">Do lewej</option><option value="center">Środek</option><option value="right">Do prawej</option></select></label>
      {(["ink","bg"] as const).map(k=><label key={k} className="flex justify-between">{k==="ink"?"Kolor tekstu":"Kolor tła"}<input type="color" value={c[k]||(k==="ink"?"#fafafa":"#191816")} onChange={e=>patch({},{[k]:e.target.value},k)}/><button type="button" onClick={()=>patch({},{[k]:""})}>Motyw</button></label>)}
    </>}
  </fieldset>;
}
