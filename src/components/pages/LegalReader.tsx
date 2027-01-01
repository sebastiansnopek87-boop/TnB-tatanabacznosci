import { useRef, useState } from "react";
import { ArrowUp, ChevronDown, List, Printer } from "lucide-react";
import { normalizeSections, type PageSection } from "@/lib/pages";
import { RichText } from "./RichText";
import { PageSections } from "./PageView";
import "./legal-reader.css";

type Props = {
  title:string;
  intro:string;
  rows:PageSection[];
  imageSrc:(file:string)=>string|undefined;
  editField?:(id:string,value:string)=>void;
};

export function LegalReader({title,intro,rows,imageSrc,editField}:Props) {
  const root=useRef<HTMLDivElement>(null);
  const [open,setOpen]=useState(false);
  const sections=normalizeSections(rows).filter(s=>!s.hidden || (editField && s.id.startsWith("tnbfield")));
  const chapters=sections.flatMap((s,i)=>s.heading && !s.id.startsWith("tnbfield") ? [{i,label:s.heading}]:[]);
  function jump(index:number) {
    setOpen(false);
    requestAnimationFrame(()=>{
      const target=index<0?root.current:root.current?.querySelector<HTMLElement>('[data-part="'+index+'"]');
      target?.focus({preventScroll:true});
      target?.scrollIntoView({block:"start"});
    });
  }
  return <div ref={root} tabIndex={-1} className="tnb-reader" lang="pl">
    <div className="lr-head">
      <div><span className="lr-label">Tata na Baczności</span>
      <h1>{title}</h1></div>
      {!editField && <button type="button" className="lr-print" onClick={()=>window.print()}><Printer size={17}/>Drukuj / PDF</button>}
    </div>
    {intro && <p className="lr-intro">{intro}</p>}
    <div className="lr-grid">
      {!!chapters.length && <nav aria-label="Spis treści" className={open?"lr-open":""}>
        <strong>Spis treści</strong>
        <button type="button" className="lr-toggle" aria-expanded={open} onClick={()=>setOpen(!open)}><List size={18}/>Spis treści<ChevronDown size={17}/></button>
        <div className="lr-list">{chapters.map(({i,label})=><button type="button" key={i} onClick={()=>jump(i)}>{label}</button>)}</div>
      </nav>}
      <article>{sections.map((s,i)=>{
        const field=s.id.startsWith("tnbfield");
        const number=/^(§\s*\d+\.|\d+\.)\s+/.exec(s.heading);
        const heading=number && !s.textFormats?.["heading"] ? <><span>{number[1]}</span>{" "}{s.heading.slice(number[0].length)}</>:<RichText inline format={s.textFormats?.["heading"]} fallback={s.heading}/>;
        return <div key={s.id+"-"+i} tabIndex={-1} data-part={i} className={field?"lr-data":"lr-part"}>
          {field ? editField ? <label>{s.heading}{s.hidden?" (pole ukryte)":""}
            <textarea rows={2} maxLength={1000} value={s.body} placeholder="Wpisz treść" onChange={e=>editField(s.id,e.target.value)}/>
          </label>:<dl><dt>{heading}</dt><dd>{s.body.trim() ? <RichText format={s.textFormats?.["body"]} fallback={s.body}/> : "—"}</dd></dl>
          :s.kind!=="text" || s.buttons.length || s.image || s.items.length || s.settings?.["studioCells"] ?
            <PageSections sections={[s]} imageSrc={imageSrc}/> : <>
            {s.eyebrow && <small><RichText inline format={s.textFormats?.["eyebrow"]} fallback={s.eyebrow}/></small>}
            {s.heading && <h2>{heading}</h2>}
            <RichText format={s.textFormats?.["body"]} fallback={<>{s.body.split(/\n\s*\n/).map((p,j)=><p key={j}>{p}</p>)}</>}/>
            {s.caption && <small><RichText format={s.textFormats?.["caption"]} fallback={s.caption}/></small>}
          </>}
        </div>;
      })}
      <button type="button" className="lr-top" onClick={()=>jump(-1)}><ArrowUp size={16}/>Wróć na początek</button></article>
    </div>
  </div>;
}
