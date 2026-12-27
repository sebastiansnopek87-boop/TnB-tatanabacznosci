import {useEffect,useState} from "react";
import {useMutation,useQuery,useQueryClient} from "@tanstack/react-query";
import {toast} from "sonner";
import {alerts,loadAlerts,currentDevice,muteDevice,enableDevice} from "@/lib/api/alerts";

export function useNotices(uid:string){
 return useQuery({queryKey:["alerts",uid],queryFn:loadAlerts,refetchInterval:30000,retry:1,staleTime:15000});
}
export function Reminders({uid,compact=false,onClose}:{uid:string;compact?:boolean;onClose?:()=>void}){
 const notices=useNotices(uid);
 const qc=useQueryClient();
 const read=useMutation({mutationFn:(id:string|null)=>alerts("read",{id}),onSuccess:()=>qc.invalidateQueries({queryKey:["alerts",uid]}),onError:()=>toast.error("Nie udało się oznaczyć wiadomości jako przeczytanej.")});
 const [expanded,setExpanded]=useState(false);
 const items=notices.data?.items??[];
 useEffect(()=>{
   if(!compact&&location.hash==="#powiadomienia")document.getElementById("powiadomienia")?.scrollIntoView();
 },[compact]);
 return <section id={compact?undefined:"powiadomienia"} className={compact?"space-y-2":"mt-5 scroll-mt-28 space-y-3 rounded-xl border border-border p-4"}>
   <h3 className="font-display text-xl text-gold">{compact?"Spotkania":"Centrum przypomnień"}</h3>
   {notices.isError?<button className="underline" onClick={()=>notices.refetch()}>Wczytaj powiadomienia ponownie</button>:notices.isLoading?<p>Ładowanie…</p>:!items.length?<p className="text-sm text-muted-foreground">Tu pojawią się przypomnienia i zmiany dotyczące Twoich spotkań.</p>:null}
   {items.slice(0,expanded?40:3).map(item=><div key={item.id} className="border-b border-border py-2 text-sm">
    <p className="break-words">{!item.seen&&<strong className="text-gold">Nowe · </strong>}{item.message}</p>
    <div className="flex flex-wrap gap-3 py-1 text-xs">
      <time dateTime={item.created_at}>{new Date(item.created_at).toLocaleString("pl-PL",{dateStyle:"short",timeStyle:"short"})}</time>
      <a href="/moje-tnb#moj-kalendarz" className="text-gold underline" onClick={e=>{if(location.pathname==="/moje-tnb"){if(!item.seen)read.mutate(item.id);e.preventDefault();onClose?.();setTimeout(()=>document.getElementById("moj-kalendarz")?.scrollIntoView(),100);}else{e.preventDefault();onClose?.();void (item.seen?Promise.resolve():read.mutateAsync(item.id)).catch(()=>{}).then(()=>location.assign("/moje-tnb#moj-kalendarz"));}}}>Mój kalendarz</a>
      {!item.seen&&<button disabled={read.isPending} className="underline" onClick={()=>read.mutate(item.id)}>Oznacz jako przeczytane</button>}
    </div>
   </div>)}
   {items.length>3&&<button className="mr-3 text-sm underline" onClick={()=>setExpanded(!expanded)}>{expanded?"Zwiń":"Pokaż więcej"}</button>}
   {!compact&&!!notices.data?.unread&&<button className="text-sm underline" onClick={()=>read.mutate(null)}>Oznacz wszystkie przypomnienia jako przeczytane</button>}
   <PushSetting uid={uid}/>
 </section>;
}
function PushSetting({uid}:{uid:string}){
 const supported="serviceWorker" in navigator && "PushManager" in window && "Notification" in window;
 const qc=useQueryClient();
 const key=["push-device",uid];
 const state=useQuery({queryKey:key,enabled:supported,queryFn:async()=>{
   const sub=await currentDevice();
   return sub?(await alerts<{enabled:boolean}>("status",{endpoint:sub.endpoint})).enabled:false;
 }});
 const toggle=useMutation({mutationFn:async()=>state.data?muteDevice():enableDevice(),onSuccess:()=>{toast.success(state.data?"Wyciszono push na tym urządzeniu.":"Włączono powiadomienia push.");void qc.invalidateQueries({queryKey:key});},onError:()=>{toast.error(Notification.permission==="denied"?"Zezwól na powiadomienia w ustawieniach urządzenia.":"Nie udało się zmienić ustawienia push. Sprawdź uprawnienia przeglądarki.");void state.refetch();}});
 return <div className="py-2 text-sm">
   {supported?state.isError?<button onClick={()=>state.refetch()}>Sprawdź ponownie dostęp do push</button>:<button className="rounded border border-gold/60 px-3 py-2 text-gold" disabled={toggle.isPending||state.isPending} onClick={()=>toggle.mutate()}>{toggle.isPending?"Zapisywanie…":state.data?"Wycisz push na tym urządzeniu":"Włącz powiadomienia push"}</button>:<p>Push wymaga obsługiwanej przeglądarki. Na iPhonie otwórz TnB w Safari, wybierz „Udostępnij” i „Dodaj do ekranu początkowego”. Otwórz TnB z ikony.</p>}
   <p className="mt-1 text-xs text-muted-foreground">Wyciszenie push nie wyłącza e-maili ani wiadomości pod dzwonkiem.</p>
 </div>;
}
