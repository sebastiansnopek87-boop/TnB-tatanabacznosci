import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { useAuth } from "@/hooks/use-auth";
import { opinions,operation } from "@/lib/api/basket";

const input="mt-1 block w-full min-w-0 rounded-lg border border-gold/25 bg-background px-3 py-3 text-base";
const btn="min-h-11 rounded-lg border border-gold/40 px-4 py-2 text-gold disabled:opacity-50";
export function GuestChoice(){
 return <div className="space-y-2 rounded-xl border border-gold/20 p-4 text-sm">
 <label className="flex items-start gap-3"><input className="mt-1 size-4 accent-gold" name="createAccount" type="checkbox"/>Chcę założyć konto w TnB. Wyślij mi link do ustawienia hasła.</label>
 <p>Masz już konto? <a className="text-gold underline" href={"/auth?powrot="+encodeURIComponent(location.pathname+location.search)}>Zaloguj się</a></p></div>
}
export function Opinions({episode}:{episode?:string}){
 const auth=useAuth(), admin=!episode;
 const [state,filter]=useState("pending"),[stars,rate]=useState(0),[busy,lock]=useState(false),[msg,show]=useState("");
 const q=useQuery({queryKey:["opinions",episode,state,auth.user?.id],queryFn:()=>opinions(episode,state)});
 const items=q.data?.items||[], scores=items.map(x=>x.stars).filter((x):x is number=>!!x);
 async function send(op:string,args:Record<string,unknown>,form?:HTMLFormElement){
 if(busy)return;lock(true);show("");
 try{
 await operation(op,args);
 if(form){form.reset();rate(0);show("Dziękujemy. Opinia czeka na zatwierdzenie."+(args["createAccount"]?" Sprawdź pocztę. Jeśli masz już konto, zaloguj się.":""))}
 else await q.refetch()
 }catch(e){show(e instanceof Error?e.message:"Spróbuj ponownie.")}
 finally{lock(false)}
 }
 return <section className="my-8 space-y-5 rounded-2xl border border-gold/20 bg-card/60 p-4 sm:p-7">
 <h2 className="font-display text-2xl">{admin?"Opinie słuchaczy":"Oceny i opinie"}</h2>
 {admin?<div className="flex flex-wrap gap-2">{Object.entries({pending:"Do sprawdzenia",published:"Widoczne",hidden:"Ukryte"}).map(([v,label])=><button key={v} className={btn+" aria-pressed:bg-gold/15"} aria-pressed={v===state} onClick={()=>filter(v)}>{label}</button>)}</div>:
 <form className="space-y-4" onSubmit={e=>{e.preventDefault();const f=e.currentTarget,fd=new FormData(f);void send("opinionAdd",{episode,stars:stars||null,signature:fd.get("signature"),body:fd.get("body"),name:fd.get("name")||"",email:fd.get("email")||"",createAccount:fd.has("createAccount"),website:fd.get("website")},f)}}>
 <div className="flex flex-wrap items-center justify-between gap-2"><p>{scores.length?"Średnia z ostatnich opinii "+(scores.reduce((a,b)=>a+b,0)/scores.length).toFixed(1).replace(".",",")+" / 5 · ocen "+scores.length:"Ten odcinek czeka na pierwszą ocenę."}</p>
 <div role="group" aria-label="Twoja ocena, opcjonalna">{[1,2,3,4,5].map(n=><button type="button" className={"size-11 text-3xl "+(n<=stars?"text-gold":"text-foreground/60")} key={n} aria-label={n+" z 5"} aria-pressed={n===stars} onClick={()=>rate(n===stars?0:n)}>{n<=stars?"★":"☆"}</button>)}</div></div>
 <label className="block">Co zostało z Tobą po tym odcinku?<textarea name="body" className={input} rows={4} minLength={2} maxLength={1500} required placeholder="Napisz kilka słów…"/></label>
 <input name="website" tabIndex={-1} autoComplete="off" hidden/>
 {!auth.user&&<><div className="grid gap-3 sm:grid-cols-2"><label>Imię i nazwisko<input className={input} name="name" autoComplete="name" required maxLength={120}/></label>
 <label>E-mail<input className={input} name="email" type="email" autoComplete="email" required maxLength={254}/></label></div>
 <p className="text-sm text-muted-foreground">Dane kontaktowe pozostają prywatne.</p><GuestChoice/></>}
 <label className="block">Publiczny podpis · imię lub pseudonim<input className={input} name="signature" required minLength={2} maxLength={50}/></label>
 <p className="text-sm text-muted-foreground">Po zatwierdzeniu pokażemy podpis, ocenę i treść. Pomiń dane prywatne w opinii.</p>
 <button disabled={busy||auth.status==="loading"} className="min-h-11 rounded-lg bg-gold px-6 py-3 font-semibold text-black">{busy?"Zapisywanie…":"Dodaj opinię"}</button></form>}
 {msg&&<p role="status" className="text-gold">{msg}</p>}
 {q.isLoading?"Wczytuję opinie…":q.isError?<button className={btn} onClick={()=>void q.refetch()}>Ponów wczytywanie opinii</button>:admin&&!items.length?"Brak opinii w tej sekcji.":null}
 {items.map(i=><article key={i.id} className="space-y-2 break-words border-t border-gold/15 pt-4">
 <b>{i.podcast_episodes?.title} {i.signature}</b> · {new Date(i.created_at).toLocaleDateString("pl-PL")} <span className="text-gold">{i.stars?"★".repeat(i.stars):""}</span>
 <p className="whitespace-pre-line leading-relaxed">{i.body}</p>
 {admin&&<div className="flex flex-wrap gap-2">{Object.entries({published:"Opublikuj",hidden:"Ukryj",delete:"Usuń"}).map(([v,label])=>v!==state&&<button className={btn} key={v} disabled={busy} onClick={()=>{if(v!=="delete"||confirm("Trwale usunąć opinię wraz z danymi autora?"))void send("opinionSet",{id:i.id,state:v})}}>{label}</button>)}</div>}
 </article>)}</section>
}