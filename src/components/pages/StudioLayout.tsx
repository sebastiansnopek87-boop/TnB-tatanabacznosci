import { createContext, useContext, useRef, useSyncExternalStore, type CSSProperties, type ReactNode } from "react";
import { useAuth } from "@/hooks/use-auth";
import type { PageSection } from "@/lib/pages";
import { targetFor } from "@/lib/studio";

export type Device = "desktop" | "tablet" | "phone";
function subscribeWidth(cb:()=>void) {
  window.addEventListener("resize",cb);
  return ()=>window.removeEventListener("resize",cb);
}
const currentDevice=():Device=>window.innerWidth<640?"phone":window.innerWidth<1024?"tablet":"desktop";
export const StudioView = createContext<Device|null>(null);
const measures = {
  width:["Szerokość",25,100,"%"],height:["Minimalna wysokość",0,1200,"px"],
  pad:["Odstęp w pionie",0,160,"px"],side:["Odstęp po bokach",0,100,"px"],
  gap:["Odstęp między elementami",0,80,"px"],columns:["Kolumny",1,7,""],
  heading:["Wielkość nagłówka",16,100,"px"],round:["Zaokrąglenie sekcji",0,80,"px"],
  x:["Kadr zdjęcia w poziomie",0,100,"%"],y:["Kadr zdjęcia w pionie",0,100,"%"],
  brightness:["Jasność zdjęć",30,150,"%"]
} as const;
type Field = keyof typeof measures;
const fields = Object.keys(measures) as Field[];
type Layout = Partial<Record<Field,number>> & { anchor?:"left"|"center"|"right"; hide?:boolean };
function read(s:PageSection,device:Device): Layout {
  const out:Layout={};
  try {
    const raw = JSON.parse(s.settings?.["layout"+device] ?? "{}");
    for(const k of fields) {
      const [,min,max]=measures[k];
      if(Number.isInteger(raw[k]) && raw[k]>=min && raw[k]<=max) out[k]=raw[k];
    }
    if(["left","center","right"].includes(raw.anchor)) out.anchor=raw.anchor;
    if(typeof raw.hide==="boolean") out.hide=raw.hide;
  } catch { return {}; }
  return out;
}
function write(s:PageSection,device:Device,layout:Layout) {
  const settings={...s.settings};
  if(JSON.stringify(layout)==="{}") delete settings["layout"+device];
  else settings["layout"+device]=JSON.stringify(layout);
  return settings;
}
const names={desktop:"Komputer",tablet:"Tablet",phone:"Telefon"};
type Update=(settings:Record<string,string>)=>void;
export function LayoutTools({s,device,slug,change}:{s:PageSection;device:Device;slug:string;change:Update}) {
  const own=read(s,device), inherited=device==="desktop"?{}:read(s,"desktop");
  const val={...inherited,...own};
  const patch=(delta:Layout)=>change(write(s,device,{...own,...delta}));
  const target=targetFor(slug);
  const grid=["values","columns","home_cinematic","home_quicknav","home_tiles","home_pillars"].includes(s.kind);
  return <details className="rounded-lg border border-border p-3 text-sm">
    <summary className="cursor-pointer font-semibold text-gold">Układ i rozmiar · {names[device]}</summary>
    <div className="mt-3 grid gap-3">
      <p className="text-xs text-muted-foreground">Komputer wyznacza bazę. Telefon i tablet mogą mieć własne wartości. Zmień ekran na górnym pasku.</p>
      {target && target[0]!=="menu" && <label>Położenie względem modułu
        <select className="block min-h-10 w-full rounded border bg-background" value={s.settings?.["studioSlot"]==="below"?"below":"above"} onChange={e=>change({...s.settings,studioSlot:e.target.value})}><option value="above">Nad modułem</option><option value="below">Pod modułem</option></select>
      </label>}
      <label>Widoczność dla odbiorców
        <select className="block min-h-10 w-full rounded border bg-background" value={s.settings?.["studioViewer"]??"all"} onChange={e=>change({...s.settings,studioViewer:e.target.value})}>
          <option value="all">Wszyscy</option><option value="guest">Tylko goście</option><option value="member">Tylko zalogowani</option>
        </select>
        <small>Zmienia widok. Nie chroni treści prywatnych.</small>
      </label>
      <label><input type="checkbox" checked={!!own.hide} onChange={e=>patch({hide:e.target.checked})}/> Ukryj na tym ekranie</label>
      <label>Położenie sekcji
        <select className="block min-h-10 w-full rounded border bg-background" value={val.anchor??"center"} onChange={e=>patch({anchor:e.target.value as NonNullable<Layout["anchor"]>})}>
          <option value="left">Do lewej</option><option value="center">Na środku</option><option value="right">Do prawej</option>
        </select>
      </label>
      {fields.filter(k=>k!=="columns"||grid).map(k=>{
        const [label,min,max,unit]=measures[k];
        return <div key={k}>
          <label className="block">{label} <strong className="float-right text-gold">{val[k]===undefined?"Auto":String(val[k])+unit}</strong>
            <input aria-label={label} type="range" min={min} max={max} className="block h-8 w-full accent-[#c49a61]" value={val[k]??(k==="width"||k==="brightness"?100:k==="x"||k==="y"?50:min)} onChange={e=>patch({[k]:Number(e.target.value)})}/>
          </label>
          {own[k]!==undefined && <button className="text-xs underline" type="button" onClick={()=>{const copy={...own};delete copy[k];change(write(s,device,copy));}}>Cofnij ustawienie</button>}
        </div>;
      })}
      <button type="button" className="min-h-10 border" onClick={()=>change(write(s,device,{}))}>Resetuj układ tego ekranu</button>
    </div>
  </details>;
}
export function LayoutBox({s,children}:{s:PageSection;children:ReactNode}) {
  const preview=useContext(StudioView);
  const screen=useSyncExternalStore(subscribeWidth,currentDevice,()=>"desktop" as const);
  const {status}=useAuth();
  const who=s.settings?.["studioViewer"];
  const excluded=(who==="guest"&&status!=="signed-out")||(who==="member"&&status!=="signed-in");
  if(!preview && excluded) return null;
  const css:Record<string,string>={};
  const classes=["studio-box"];
  const base=read(s,"desktop");
  {
    const d=preview??screen;
    const own=read(s,d);
    const v={...base,...own};
    for(const k of fields) if(v[k]!==undefined) {
      css["--studio"+k]=String(v[k])+measures[k][3];
      classes.push("studio"+k);
    }
    if(v.anchor || v.width!==undefined) {
      css["--studio"+"left"]=v.anchor==="left"?"0":"auto";
      css["--studio"+"right"]=v.anchor==="right"?"0":"auto";
      classes.push("studio"+"align");
    }
    if(own.hide && !preview) classes.push("studio"+"hide");
  }
  if(preview && (excluded||read(s,preview).hide)) return <div className="border border-dashed p-3 text-sm text-gold">Ukryte w tym widoku · {s.heading||s.kind}</div>;
  if(classes.length===1) return <>{children}</>;
  return <div data-layout={preview??"public"} className={classes.join(" ")} style={css as CSSProperties}>{children}</div>;
}

export function ResizeHandle({s,device,change}:{s:PageSection;device:Device;change:Update}) {
  const start=useRef<{x:number;y:number;width:number;height:number;parent:number}|null>(null);
  return <button type="button" data-zone="" aria-label="Przeciągnij, aby zmienić rozmiar sekcji" title="Przeciągnij róg lub użyj suwaków w panelu Układ"
    className="absolute bottom-1 right-1 z-20 grid size-10 touch-none cursor-nwse-resize place-items-center rounded bg-gold text-xl text-black shadow"
    onPointerDown={e=>{
      const parent=e.currentTarget.parentElement!;
      const box=parent.firstElementChild!.getBoundingClientRect();
      start.current={x:e.clientX,y:e.clientY,width:box.width,height:box.height,parent:parent.clientWidth};
      e.currentTarget.setPointerCapture(e.pointerId);
    }}
    onPointerMove={e=>{
      const p=start.current;
      if(!p||!p.parent)return;
      const width=Math.min(100,Math.max(25,Math.round((p.width+e.clientX-p.x)*100/p.parent)));
      const height=Math.min(1200,Math.max(0,Math.round(p.height+e.clientY-p.y)));
      change(write(s,device,{...read(s,device),width,height}));
    }} onLostPointerCapture={()=>{start.current=null;}}>↘</button>;
}
