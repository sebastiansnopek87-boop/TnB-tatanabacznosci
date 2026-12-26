import { useEffect, useMemo, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { Button } from "@/components/ui/button";
import { getMediaDetail, listMedia } from "@/lib/api/media";
import { decodeLogo, defaults, exportLogo, paint, prepareLogo, type Crop } from "./logoCanvas";

export type LogoTarget = { key: "logo" | "header_image" | "favicon"; src: string | File; path: string };

export function archiveName(path: string) {
  return "tnb-oryginal-" + path.split("/").pop()!.split(".")[0];
}

async function loadFile(src: string | File) {
  if (typeof src !== "string") return src;
  const response = await fetch(src, {credentials:"omit"});
  if (!response.ok) throw new Error("Nie udało się odczytać znaku. Wybierz plik z urządzenia.");
  const blob = await response.blob();
  const ext = blob.type === "image/jpeg" ? "jpg" : blob.type === "image/webp" ? "webp" : "png";
  return new File([blob],"logo."+ext,{type:blob.type});
}

const shapes = { square:"Kwadrat", round:"Zaokrąglone", circle:"Koło" } as const;
const titles = { logo:"Logo strony", header_image:"Znak w nagłówku", favicon:"Ikona przeglądarki" };
const limit = (v:number) => Math.round(Math.max(-75,Math.min(75,v)));

export function LogoEditor({target,close,apply}:{
  target: LogoTarget; close:()=>void; apply:(result: File, original: File)=>Promise<void>;
}) {
  const box=useRef<HTMLDialogElement>(null);
  const surface=useRef<HTMLCanvasElement>(null);
  const drag=useRef<{px:number;py:number;x:number;y:number}|null>(null);
  const [input,setInput]=useState(target.src);
  const [source,setSource]=useState<{image:HTMLCanvasElement;file:File}|null>(null);
  const [crop,setCrop]=useState<Crop>(defaults);
  const [working,setWorking]=useState(false);
  const [error,setError]=useState("");
  const [light,setLight]=useState(false);
  const [original,setOriginal]=useState<string|null>(null);
  useEffect(()=>{
    const dialog=box.current!;
    dialog.showModal();
    const previous=document.body.style.overflow;
    document.body.style.overflow="hidden";
    return ()=>{ dialog.close(); document.body.style.overflow=previous; };
  },[]);
  useEffect(()=>{
    let live=true;
    setSource(null); setError(""); setCrop(defaults);
    loadFile(input).then(async file=>{
      const image=await decodeLogo(file);
      if (live) setSource({image,file});
    }).catch(()=>{if(live) setError("Nie udało się odczytać grafiki. Wybierz plik PNG, JPG lub WebP.");});
    return ()=>{live=false;};
  },[input]);
  useEffect(()=>{
    if (!target.path || typeof target.src!=="string" || target.src.startsWith("blob:")) return;
    let live=true;
    const q=archiveName(target.path);
    listMedia({data:{q,kind:"image",module:"",sort:"date_desc",page:0}}).then(async result=>{
      const match=result.rows.find(row=>row.bucket==="media" && row.file.startsWith(q+"-"));
      if (!match) return;
      const detail=await getMediaDetail({data:{bucket:"media",path:match.path}});
      if (live && detail.preview) setOriginal(detail.preview);
    }).catch(()=>{ /* Editing the current file is independent of the archive. */ });
    return ()=>{live=false;};
  },[target]);
  const cut=useMemo(()=>source && prepareLogo(source.image,crop.remove,crop.tolerance,crop.trim),
    [source,crop.remove,crop.tolerance,crop.trim]);
  useEffect(()=>{
    const el=surface.current;
    if (el && cut) paint(el,cut,crop);
    else el?.getContext("2d")?.clearRect(0,0,512,512);
  },[cut,crop]);
  function update(patch:Partial<Crop>) {
    setCrop(old=>({...old,...patch})); setError("");
  }
  async function accept(){
    if (!cut || !source || working) return;
    setWorking(true); setError("");
    try { await apply(await exportLogo(cut,crop),source.file); close(); }
    catch (e) { setError(e instanceof Error ? e.message : "Nie udało się przygotować znaku."); setWorking(false); }
  }
  function slider(k:"zoom"|"x"|"y"|"tolerance",name:string,min:number,max:number) {
    return <label className="block text-sm">
      <span className="flex justify-between">{name}<span className="tabular-nums text-gold">{crop[k]}{k==="tolerance"?"":"%"}</span></span>
      <input type="range" className="block h-8 w-full accent-[#c49a61]" aria-label={name}
        min={min} max={max} value={crop[k]} onChange={e=>update({[k]:Number(e.target.value)})}/>
    </label>;
  }
  return createPortal(<dialog ref={box} aria-labelledby="logo-editor-title" onCancel={e=>{e.preventDefault(); if(!working) close();}}
    className="m-auto max-h-[94dvh] w-[min(94vw,48rem)] max-w-none overflow-y-auto rounded-2xl border border-[#695234] bg-[#171613] text-[#f4f0e7] shadow-2xl backdrop:bg-black/80">
    <div className="flex items-center justify-between gap-3 p-4">
      <h2 id="logo-editor-title" className="font-display text-xl">{titles[target.key]}</h2>
      <Button type="button" variant="ghost" disabled={working} onClick={close}>Anuluj</Button>
    </div>
    <div className="grid gap-4 px-4 sm:grid-cols-2">
      <div className="sticky top-0 z-10 self-start bg-[#171613] pb-2 sm:top-2">
        <div className="grid place-items-center rounded-xl border border-white/15 py-3" style={{background: light?"#eeeae1":"#0e0d0b"}}>
          <canvas width={512} height={512} ref={surface} aria-label="Podgląd znaku" className="w-[min(52vw,25dvh)] touch-none cursor-move select-none sm:w-[85%]"
            onPointerDown={e=>{
              if(working || !e.isPrimary) return;
              e.currentTarget.setPointerCapture(e.pointerId);
              drag.current={px:e.clientX,py:e.clientY,x:crop.x,y:crop.y};
            }} onPointerMove={e=>{
              const d=drag.current;
              if(!d || !e.isPrimary || working) return;
              const scale=100/e.currentTarget.getBoundingClientRect().width;
              update({x:limit(d.x+(e.clientX-d.px)*scale),y:limit(d.y+(e.clientY-d.py)*scale)});
            }} onLostPointerCapture={()=>{drag.current=null;}}/>
        </div>
        <div className="flex justify-between gap-2 pt-2 text-xs">
          <span>Przeciągnij znak w kadrze</span>
          <button type="button" className="text-gold underline" onClick={()=>setLight(v=>!v)}>{light?"Ciemne tło":"Jasne tło"}</button>
        </div>
        {original && <button type="button" className="mt-2 text-sm text-gold underline" disabled={working} onClick={()=>setInput(input===original?target.src:original)}>{input===original?"Wróć do zapisanej wersji":"Otwórz oryginał"}</button>}
      </div>
      <fieldset disabled={working || !source} className="min-w-0 space-y-3">
        <Button type="button" className="w-full" onClick={()=>update({...defaults,shape:"circle",remove:true,trim:true,zoom:98})}>Dopasuj okrągłe logo</Button>
        <div className="flex flex-wrap gap-1" role="group" aria-label="Kształt znaku">
          {(Object.keys(shapes) as Crop["shape"][]).map(k=><button type="button" key={k} aria-pressed={crop.shape===k}
            className="min-h-10 flex-1 rounded-lg border border-white/20 px-2 text-xs aria-pressed:border-[#d3ad73] aria-pressed:bg-[#4a3724]" onClick={()=>update({shape:k})}>{shapes[k]}</button>)}
        </div>
        <label className="flex items-center gap-2 text-sm"><input type="checkbox" className="size-5 accent-[#c49a61]" checked={crop.remove} onChange={e=>update({remove:e.target.checked})}/>Usuń białe tło od krawędzi</label>
        {crop.remove && slider("tolerance","Tolerancja bieli",0,110)}
        <label className="flex items-center gap-2 text-sm"><input type="checkbox" className="size-5 accent-[#c49a61]" checked={crop.trim} onChange={e=>update({trim:e.target.checked})}/>Przytnij przezroczyste marginesy</label>
        {slider("zoom","Powiększenie",30,300)}
        {slider("x","W poziomie",-75,75)}
        {slider("y","W pionie",-75,75)}
        <div className="flex justify-between gap-3 text-sm text-gold">
          <button type="button" onClick={()=>update({x:0,y:0})}>Wyśrodkuj</button>
          <button type="button" onClick={()=>update(defaults)}>Resetuj kadr</button>
        </div>
        <p className="text-xs leading-relaxed text-white/70">Po zastosowaniu kadru kopia źródłowa trafi do prywatnych Multimediów. Na stronie zmiany pojawią się po zapisaniu wyglądu marki.</p>
      </fieldset>
    </div>
    <div className="sticky bottom-0 z-20 mt-3 border-t border-white/10 bg-[#171613] p-4">
      {error && <p role="alert" className="mb-2 text-sm text-red-300">{error}</p>}
      {source && !cut && <p role="alert">Brak widocznego znaku. Zmniejsz tolerancję bieli.</p>}
      <Button type="button" className="w-full" disabled={!cut || working} onClick={accept}>{working?"Przygotowuję pliki…":!source && !error?"Ładowanie…":"Zastosuj kadr"}</Button>
    </div>
  </dialog>,document.body);
}
