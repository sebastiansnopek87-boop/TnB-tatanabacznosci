import {useEffect,useState} from "react";
import {useQuery,useQueryClient} from "@tanstack/react-query";
import {useAuth} from "@/hooks/use-auth";
import {Button} from "@/components/ui/button";
import {listSources} from "@/lib/api/editor-ai";
import {getMaterial,previewCreateMaterial,startMaterial,writeMaterial,generateMaterialImage,finishMaterial} from "@/lib/api/editor-materials";
import {toast} from "sonner";

type Source={id:string;title:string;status:string;url?:string;content?:string};
type Preview={sources:{id:string;title:string;usage:string;excerpt:string}[];tokens:number;duplicates:{title:string}[]};
const initial={topic:"",angle:"",facts:"",style:"",visual:"",genre:"Artykuł",images:1,auto:false,ids:[] as string[]};
const field="mt-1 w-full rounded border border-border bg-background px-3 py-2 text-base";
function valid<T extends {ok:boolean;error?:string}>(r:T):T{
 if(!r?.ok)throw new Error(r?.error||"Nie potwierdzono operacji.");
 return r;
}
export function Assignment({enabled,open,sources,settings}:{enabled:boolean;open:(id:string)=>void;sources:()=>void;settings:()=>void}){
 const {user}=useAuth();
 const key="tnb-assignment-"+user?.id;
 const [form,setForm]=useState<typeof initial>(()=>{try{return {...initial,...JSON.parse(sessionStorage.getItem(key)??"{}")}}catch{return initial}});
 const [preview,setPreview]=useState<Preview|null>(null);
 const [busy,progress]=useState("");
 const [error,setError]=useState("");
 const [resume,setResume]=useState("");
 const qc=useQueryClient();
 const q=useQuery<Source[]>({queryKey:["ai-ed","sources"],queryFn:()=>listSources(),refetchOnMount:"always"});
 const approved=(q.data??[]).filter(s=>s.status==="approved"&&s.content?.trim());
 useEffect(()=>{try{sessionStorage.setItem(key,JSON.stringify(form))}catch{/* storage can be disabled */}},[form,key]);
 useEffect(()=>{
   if(!busy)return;
   const warn=(e:BeforeUnloadEvent)=>{e.preventDefault();e.returnValue=true};
   window.addEventListener("beforeunload",warn);
   return ()=>window.removeEventListener("beforeunload",warn);
 },[busy]);
 const payload={proposalId:null,topic:form.topic.trim(),sourceIds:form.auto?undefined:form.ids};
 const direction=["Forma: "+form.genre,"Cel, odbiorca i perspektywa: "+form.angle,"Fakty i przykłady od autora: "+form.facts,"Inspiracje wyłącznie stylistyczne: "+form.style,"Wskazówki do grafik: "+form.visual,"Zaplanuj do "+form.images+" ilustracji. Podpisz grafiki jako ilustracje AI."].join("\n");
 async function review(){
  progress("Sprawdzam źródła…");setError("");
  try{
   const r=valid(await previewCreateMaterial({data:payload}));
   setPreview(r as unknown as Preview);
  }catch(e){setError(e instanceof Error?e.message:"Nie udało się sprawdzić materiałów.");}
  finally{progress("");}
 }
 async function create(){
  if(!enabled||busy||!preview)return;
  progress("Przygotowuję materiały…");setError("");
  try{
   const started=valid(await startMaterial({data:{...payload,format:"artykuł",direction,confirmed:true}})) as {ok:boolean;id:string};
   if(!started.id)throw new Error("Nie potwierdzono utworzenia szkicu.");
   const id=started.id;setResume(id);
   progress("Piszę tekst i przygotowuję plan ilustracji…");
   const result=valid(await writeMaterial({data:{id}})) as {ok:boolean;images:string[]};
   let failed=0;
   for(const [i,imageId] of result.images.slice(0,form.images).entries()){
     progress("Tworzę ilustrację "+(i+1)+" z "+Math.min(form.images,result.images.length)+"…");
     try{valid(await generateMaterialImage({data:{id,imageId}}));}catch{failed++;}
   }
   valid(await finishMaterial({data:{id}}));
   if(failed)toast.warning("Tekst zapisany. Nie udało się przygotować wszystkich grafik. Ponów je w sekcji obrazów.");
   else toast.success("Szkic czeka na Twoją ocenę.");
   try{sessionStorage.removeItem(key)}catch{/* optional */}
   open(id);
  }catch(e){setError(e instanceof Error?e.message:"Sprawdź materiały w pracy przed ponowną próbą.");}
  finally{void qc.invalidateQueries({queryKey:["ai-ed","materials"]});progress("");}
 }
 return <section className="space-y-4 rounded-xl border border-gold/40 bg-card p-4 text-sm sm:p-6">
 <div className="flex flex-wrap items-center justify-between gap-3"><h2 className="font-display text-2xl">Zleć artykuł</h2><button className="text-gold underline" disabled={!!busy} onClick={settings}>Zasady reportażu i połączenie</button></div>
 {!enabled&&<p role="status" className="border-l-2 border-gold pl-3">Możesz przygotować zlecenie i sprawdzić źródła. Generowanie czeka na konfigurację OpenAI w ustawieniach agenta.</p>}
 <fieldset className="min-w-0 space-y-4" disabled={!!busy}>
 {!preview?<><label className="block">Temat artykułu<input className={field} maxLength={300} placeholder="Np. Kiedy syn nie chce rozmawiać po szkole" value={form.topic} onChange={e=>setForm({...form,topic:e.target.value})}/></label>
 <div className="grid gap-4 sm:grid-cols-2">
 <label>Forma<select className={field} value={form.genre} onChange={e=>setForm({...form,genre:e.target.value})}>{["Artykuł","Reportaż","Felieton","Osobista historia","Poradnik"].map(g=><option key={g}>{g}</option>)}</select></label>
 <label>Grafiki<select className={field} value={form.images} onChange={e=>setForm({...form,images:Number(e.target.value)})}><option value={0}>Tylko tekst i plan grafik</option><option value={1}>Okładka</option><option value={3}>Okładka i do dwóch ilustracji</option></select></label>
 {([["angle","Dla kogo piszemy i z jakim pytaniem?","Co chcesz pokazać czytelnikowi?"],["facts","Twoje przykłady i fakty","Własne doświadczenia, miejsca i sytuacje. Pomiń dane osób prywatnych."],["style","Inspiracje i ton","Własny fragment, sposób narracji, czego unikać."],["visual","Kierunek zdjęć i ilustracji","Scena, nastrój i światło."]] as const).map(([k,label,hint])=><label key={k}>{label}<textarea className={field} rows={3} maxLength={2200} placeholder={hint} value={form[k]} onChange={e=>setForm({...form,[k]:e.target.value})}/></label>)}
 </div>
 <div className="space-y-2 border-t border-border pt-3">
 <div className="flex flex-wrap justify-between gap-2"><h3 className="font-semibold">Źródła do tego artykułu</h3><button className="text-gold underline" onClick={sources}>Dodaj adres strony lub notatkę</button></div>
 <p className="text-xs text-muted-foreground">W zakładce Źródła wiedzy sprawdź pobraną treść i zatwierdź ją. Po powrocie do Startu wybierz źródła. Formularz jest pamiętany w tej karcie do jej zamknięcia.</p>
 <label className="block py-1"><input type="checkbox" checked={form.auto} onChange={e=>setForm({...form,auto:e.target.checked})}/> Zaproponuj źródła automatycznie z zasobów TnB</label>
 {!form.auto&&(q.isError?<button onClick={()=>q.refetch()}>Ponów pobieranie</button>:q.isLoading?"Wczytuję…":approved.length?<div className="max-h-60 overflow-y-auto">{approved.map(s=><label key={s.id} className="block break-words border-t border-border py-3"><input type="checkbox" checked={form.ids.includes(s.id)} onChange={e=>setForm({...form,ids:e.target.checked?[...form.ids,s.id]:form.ids.filter(i=>i!==s.id)})}/> {s.title} <span className="text-xs text-muted-foreground">{s.url}</span></label>)}</div>:<p>Brak zatwierdzonych źródeł z treścią. Możesz użyć własnych przykładów.</p>)}
 </div>
 <div className="flex flex-wrap gap-3"><Button disabled={form.topic.trim().length<5||(!form.auto&&form.ids.length>12)} onClick={review}>Sprawdź zlecenie</Button><Button variant="outline" onClick={()=>{if(confirm("Wyczyścić treść zlecenia?"))setForm(initial)}}>Wyczyść</Button></div>
 </>:<>
 <h3 className="break-words font-display text-xl">{form.topic}</h3>
 <p className="whitespace-pre-wrap break-words">{direction}</p>
 <h4 className="font-semibold">Źródła do sprawdzenia · {preview.sources.length}</h4>
 {!preview.sources.length&&<p>Bez źródeł z bazy. Tekst będzie oparty na Twoich wskazówkach.</p>}
 {preview.sources.map(s=><details key={s.id}><summary className="cursor-pointer break-words text-gold">{s.title} · {s.usage==="full"?"pełny tekst":s.usage==="summary"?"streszczenie":"pominięte"}</summary><p className="break-words">{s.excerpt}</p></details>)}
 {preview.duplicates.map(d=><p key={d.title}>Podobny temat w TnB · {d.title}</p>)}
 <p>Generowanie korzysta z płatnego API OpenAI. Powstanie szkic do Twojej oceny. Po przeczytaniu możesz zaznaczyć fragment i zlecić poprawkę. Publikacja wymaga osobnej decyzji w Artykułach.</p>
 <div className="flex flex-wrap gap-2">{resume?<Button onClick={()=>open(resume)}>Otwórz zapisany materiał</Button>:<Button disabled={!enabled} onClick={create}>Utwórz szkic{form.images?" z grafiką":""}</Button>}<Button variant="outline" onClick={()=>{setPreview(null);setResume("");setError("")}}>Wróć do edycji</Button></div>
 </>}
 </fieldset>
 {busy&&<p role="status" className="text-gold">{busy} Pozostań na tej stronie.</p>}
 {error&&<p role="alert" className="text-destructive">{error}</p>}
 </section>;
}

export function RecoverDraft({id,open,enabled}:{id:string;open:(id:string)=>void;enabled:boolean}){
 const [busy,setBusy]=useState(false);
 const qc=useQueryClient();
 async function run(){
  setBusy(true);
  try{
   const result=await getMaterial({data:{id}});
   if(!result?.material||result.material.handoff_id)throw new Error("Odśwież listę materiałów.");
   if(!result.material.sections?.length){
     if(!enabled)throw new Error("Najpierw skonfiguruj model w ustawieniach agenta.");
     if(!confirm("Wznowić pisanie tekstu przez płatne API bez tworzenia nowego szkicu? Obrazy możesz potem wygenerować osobno."))return;
     valid(await writeMaterial({data:{id}}));
   }
   valid(await finishMaterial({data:{id}}));
   await qc.invalidateQueries({queryKey:["ai-ed","material",id]});
   open(id);
  }catch(e){toast.error(e instanceof Error?e.message:"Nie udało się wznowić pracy.");}
  finally{setBusy(false);}
 }
 return <Button size="sm" disabled={busy} onClick={run}>{busy?"Sprawdzam…":"Wznów szkic"}</Button>;
}
