import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { ChevronLeft, ChevronRight } from "lucide-react";
import { Link } from "@tanstack/react-router";
import { listMyBookings } from "@/lib/api/consult";
import { listMyRegistrations } from "@/lib/api/meetings";
import { warsawYmd,fmtDate,fmtHm } from "@/lib/consult";

const keyOf=(iso:string)=>warsawYmd(new Date(iso));
const monthOf=(d:Date)=>d.toISOString().slice(0,7);
export function PersonalCalendar({uid}:{uid:string}) {
  const calls=useQuery({queryKey:["my-consults",uid],queryFn:()=>listMyBookings(),refetchInterval:60000,refetchOnWindowFocus:"always"});
  const events=useQuery({queryKey:["my-meeting-regs",uid],queryFn:()=>listMyRegistrations(),refetchInterval:60000,refetchOnWindowFocus:"always"});
  const today=warsawYmd(new Date());
  const [month,setMonth]=useState<string|null>(null);
  const [day,setDay]=useState<string|null>(null);
  const rows=[
    ...(calls.isError?[]:calls.data??[]).filter(b=>b.status==="booked" && Date.parse(b.ends_at)>Date.now()).map(b=>({
      key:"b"+b.id,start:b.starts_at,title:"Rozmowa 1:1 z Sebastianem",detail:"Zoom · "+b.booking_number,link:b.meeting_link,slug:null,call:true
    })),
    ...(events.isError?[]:events.data??[]).filter(r=>!r.ended && !r.meetingCancelled && (r.status==="approved" || r.status==="pending")).map(r=>({
      key:"e"+r.id,start:r.starts_at,title:r.title,detail:r.status==="pending"?"Oczekuje na akceptację":r.kind==="live"?r.address || "Spotkanie na żywo":r.joinOpensAt?"Wejście od "+fmtHm(r.joinOpensAt):"Webinar online",
      link:r.status==="approved"?r.link:null,slug:r.slug,call:false
    }))
  ].sort((a,b)=>Date.parse(a.start)-Date.parse(b.start));
  const next=rows[0];
  const visible=month ?? (next?keyOf(next.start):today).slice(0,7);
  const first=new Date(visible+"-01T12:00:00Z");
  const shift=(by:number)=>new Date(Date.UTC(first.getUTCFullYear(),first.getUTCMonth()+by,1));
  const offset=(first.getUTCDay()+6)%7;
  const count=new Date(+shift(1)-1).getUTCDate();
  const shown=rows.filter(r=>day?keyOf(r.start)===day:keyOf(r.start).startsWith(visible));
  const move=(by:number)=>{setDay(null);setMonth(monthOf(shift(by)))};
  return <section id="moj-kalendarz" tabIndex={-1} aria-labelledby="calendar-title" className="mt-6 scroll-mt-28 rounded-xl border border-gold/30 bg-card p-3 sm:p-6">
    <div className="flex flex-wrap items-center justify-between gap-2">
      <h2 className="font-display text-2xl" id="calendar-title">Mój kalendarz</h2>
      <button className="py-2 text-sm text-gold underline" onClick={()=>{setMonth(null);setDay(null);calls.refetch();events.refetch()}}>Najbliższe terminy</button>
    </div>
    <p className="mb-4 text-sm text-muted-foreground">Twoje zapisy w TnB · czas polski</p>
    {(calls.isError || events.isError) && <p role="alert">Nie udało się pobrać wszystkich terminów. Wybierz „Najbliższe terminy”, żeby spróbować ponownie.</p>}
    <div className="grid gap-5 md:grid-cols-2 md:gap-8">
      <div className="min-w-0">
        <div className="flex items-center justify-between">
          <button className="p-3" aria-label="Poprzedni miesiąc" onClick={()=>move(-1)}><ChevronLeft size={20}/></button>
          <h3 aria-live="polite" className="font-display text-xl capitalize">{first.toLocaleDateString("pl-PL",{month:"long",year:"numeric",timeZone:"UTC"})}</h3>
          <button className="p-3" aria-label="Następny miesiąc" onClick={()=>move(1)}><ChevronRight size={20}/></button>
        </div>
        <div className="grid grid-cols-7 gap-1 text-center">
          {["Pn","Wt","Śr","Cz","Pt","So","Nd"].map(d=><span className="text-xs text-muted-foreground" key={d}>{d}</span>)}
          {Array.from({length:offset},(_,i)=><span key={"gap"+i}/>)}
          {Array.from({length:count},(_,i)=>{
            const date=visible+"-"+String(i+1).padStart(2,"0");
            const n=rows.filter(r=>keyOf(r.start)===date).length;
            return <button key={date} disabled={!n} aria-label={date+", liczba spotkań: "+n} aria-current={date===today?"date":undefined} aria-pressed={day===date}
              className={`relative h-10 rounded-md border text-sm tabular-nums sm:h-12 ${day===date?"border-gold bg-gold text-primary-foreground":n?"border-gold/60 bg-gold/10 font-semibold text-gold":"border-transparent text-muted-foreground"} ${date===today?"underline underline-offset-2":""}`}
              onClick={()=>{setMonth(visible);setDay(day===date?null:date)}}>{i+1}{n>0 && <span className="absolute inset-x-0 bottom-0 text-[10px]" aria-hidden>{n>1?"••":"•"}</span>}</button>
          })}
        </div>
      </div>
      <div aria-live="polite" className="min-w-0 md:border-l md:border-border md:pl-6">
        <h3 className="flex items-center justify-between gap-2 text-sm text-gold">{day?fmtDate(day+"T12:00:00Z"):"Terminy w tym miesiącu"}{day && <button className="underline" onClick={()=>setDay(null)}>Cały miesiąc</button>}</h3>
        {calls.isPending || events.isPending ? <p>Wczytywanie…</p> : !shown.length && !calls.isError && !events.isError && <p className="mt-4 text-sm">Brak zapisów w tym miesiącu. <Link className="text-gold underline" to="/spotkania">Zobacz spotkania</Link></p>}
        {shown.map(r=><article key={r.key} className="border-b border-border py-3 last:border-0">
          <p className="text-sm text-gold">{fmtDate(r.start)} · {fmtHm(r.start)}</p>
          <h4 className="mt-1 break-words text-lg">{r.title}</h4>
          <p className="mb-2 break-words text-sm text-muted-foreground">{r.detail}</p>
          {r.link?.startsWith("https://")?<a className="inline-block rounded bg-gold px-4 py-2 text-sm font-semibold text-primary-foreground" href={r.link} target="_blank" rel="noopener noreferrer">{r.call?"Dołącz na Zoomie":"Dołącz do wydarzenia"}</a>:r.call?<p className="text-sm">Link pojawi się tutaj, gdy organizator go doda.</p>:r.slug?<Link className="text-gold underline" to="/spotkania/$slug" params={{slug:r.slug}}>Szczegóły wydarzenia</Link>:null}
        </article>)}
      </div>
    </div>
  </section>;
}
