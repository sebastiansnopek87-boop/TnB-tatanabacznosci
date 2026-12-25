import { useState } from "react";
import { useQuery,useMutation,useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { supabase } from "@/integrations/supabase/client";
import { Button } from "@/components/ui/button";
import { useSocial } from "./Social";
type Item={kind:"post"|"comment";id:string;body:string;flag:string|null;hidden:boolean;reason:string|null};
type Decision={actor:string|null;kind:string;at:string;target:string;decision:"hide"|"restore"|"resolve"};
type Summary={posts:number;comments:number;reactions:number;items:Item[];history:Decision[]};
const labels={hide:"Ukryto",restore:"Przywrócono",resolve:"Zamknięto zgłoszenie"};
export function Moderation({uid}:{uid:string}){
 const {state}=useSocial(uid);
 const [open,setOpen]=useState(false);
 const [offset,setOffset]=useState(0);
 const qc=useQueryClient();
 const staff=state.data?.staff===true;
 const list=useQuery({queryKey:["moderation",uid,offset],enabled:staff&&open,staleTime:0,queryFn:async()=>{
   const {data,error}=await supabase.rpc("social_moderate",{op:"dashboard",args:{offset}});
   if(error) throw error;
   return data as unknown as Summary;
 }});
 const act=useMutation({mutationFn:async({item,op}:{item:Item;op:"hide"|"restore"|"resolve"})=>{
   const {error}=await supabase.rpc("social_moderate",{op,args:{id:op==="resolve"?item.flag:item.id,kind:item.kind}});
   if(error)throw error;
   return op;
 },onSuccess:op=>toast.success(labels[op]),onError:()=>toast.error("Sprawdź uprawnienia lub odśwież zgłoszenia."),onSettled:async()=>{
   await Promise.all(["moderation","community","community-comments","community-post","admin-reports","admin-community"].map(k=>qc.invalidateQueries({queryKey:[k]})));
 }});
 if(!staff)return null;
 const data=list.data;
 return <details onToggle={event=>setOpen(event.currentTarget.open)} className="my-4 border border-gold/40 p-4">
 <summary className="cursor-pointer text-gold">Centrum moderacji</summary>
 {open&&<><Button variant="ghost" onClick={()=>void list.refetch()}>Odśwież zgłoszenia</Button>
 {list.isError?<p role="alert">Brak dostępu lub błąd pobierania.</p>:!data?<p>Wczytywanie…</p>:<>
 <p className="text-sm">Ostatnie 30 dni · Wpisy {data.posts} · Komentarze {data.comments} · Reakcje {data.reactions}</p>
 <h2 className="my-4 font-display text-xl">Zgłoszenia i ukryte treści</h2>
 {!data.items.length&&<p>Brak kolejnych spraw.</p>}
 {data.items.map(item=><div key={item.flag??item.id} className="my-4 space-y-3 border-l border-gold pl-3 break-words">
 <strong>{item.kind==="post"?"Wpis":"Komentarz"} · {item.hidden?"ukryty":"widoczny"}</strong>
 <p className="whitespace-pre-wrap">{item.body}</p>
 {item.reason&&<p className="text-gold">Powód zgłoszenia — {item.reason}</p>}
 <div className="flex flex-wrap gap-2"><Button disabled={act.isPending} variant="outline" onClick={()=>act.mutate({item,op:item.hidden?"restore":"hide"})}>{item.hidden?"Przywróć treść":"Ukryj treść"}</Button>
 {item.flag&&<Button disabled={act.isPending} onClick={()=>act.mutate({item,op:"resolve"})}>Zamknij zgłoszenie</Button>}</div>
 </div>)}
 {offset>0&&<Button variant="ghost" onClick={()=>setOffset(offset-20)}>Poprzednie</Button>}
 {data.items.length===20&&<Button variant="ghost" onClick={()=>setOffset(offset+20)}>Następne</Button>}
 <h2 className="my-3 font-display text-xl">Ostatnie decyzje</h2>
 {data.history.map(row=><p className="my-2 text-sm" key={row.at+row.target}>{new Date(row.at).toLocaleString("pl-PL")} · {row.actor??"Moderacja"} · {labels[row.decision]} · {row.kind.includes("comment")?"komentarz":"wpis"} {row.target.slice(0,8)}</p>)}
 </>}</>}
 </details>;
}
