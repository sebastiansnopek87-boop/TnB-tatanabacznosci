import { useState } from "react";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { supabase } from "@/integrations/supabase/client";
import { SECTORS, type Sector } from "@/lib/community";
import { Button } from "@/components/ui/button";
import { Dialog,DialogTitle,DialogContent,DialogTrigger,DialogDescription } from "@/components/ui/dialog";

type Args=Record<string,string|boolean|number>;
type Profile={profile?:{bio:string;listed:boolean;groups:Sector[]};links:{peer:string;name:string|null;blocked:boolean}[];staff:boolean;bio?:string;following?:boolean};
async function call(op:string,args:Args={}) {
 const {data,error}=await supabase.rpc("social_profile",{op,args});
 if(error) throw error;
 return data as unknown as Profile;
}
export function useSocial(uid:string,peer?:string,enabled=true){
 const qc=useQueryClient();
 const state=useQuery({queryKey:["social",uid,peer],queryFn:()=>peer?call("person",{peer}):call("mine"),enabled});
 const change=useMutation({mutationFn:({op,args}:{op:string;args:Args})=>call(op,args),
 onSuccess:async()=>{await Promise.all(["social","community","community-comments","community-post","inbox"].map(k=>qc.invalidateQueries({queryKey:[k]})));toast.success("Zapisano zmiany.");},
 onError:()=>toast.error("Nie udało się zapisać zmiany. Sprawdź dostęp i spróbuj ponownie.")});
 return {state,change};
}
export function Person({uid,peer,name}:{uid:string;peer:string;name:string}){
 const [open,setOpen]=useState(false);
 const {state,change}=useSocial(uid,peer,open);
 return <Dialog open={open} onOpenChange={setOpen}><DialogTrigger className="max-w-full truncate text-left underline decoration-gold/50 underline-offset-4">{name}</DialogTrigger>
 <DialogContent><DialogTitle>{name}</DialogTitle><DialogDescription className="break-words">{state.isError?"Nie udało się pobrać profilu.":state.isLoading?"Wczytywanie…":state.data?.bio??"Profil prywatny"}</DialogDescription>
 {state.data?.bio!==undefined && <Button disabled={change.isPending} onClick={()=>change.mutate({op:state.data?.following?"remove":"follow",args:{peer}})}>{state.data.following?"Przestań obserwować":"Obserwuj autora"}</Button>}
 <p className="text-sm">Po blokadzie nie zobaczycie wzajemnie swoich wpisów po zalogowaniu. Publiczne treści nadal są widoczne dla gości.</p>
 <Button variant="outline" disabled={change.isPending} onClick={()=>change.mutate({op:"block",args:{peer}},{onSuccess:()=>setOpen(false)})}>Zablokuj użytkownika</Button>
 </DialogContent></Dialog>;
}
export function Social({uid,show}:{uid:string;show:(sector:Sector|null)=>void}){
 const {state,change}=useSocial(uid);
 const profile=state.data?.profile;
 const [group,setGroup]=useState<Sector>("ojcostwo");
 if(state.isError)return <button onClick={()=>void state.refetch()}>Ponów pobieranie profilu</button>;
 if(!state.data)return null;
 const joined=profile?.groups.includes(group);
 return <details className="my-4 border-b border-border py-3"><summary className="cursor-pointer text-gold">Mój profil i grupy</summary>
 <form key={JSON.stringify([profile?.bio,profile?.listed])} className="my-4 grid gap-3" onSubmit={event=>{event.preventDefault();const form=new FormData(event.currentTarget);change.mutate({op:"save",args:{bio:String(form.get("bio")),listed:form.has("listed")}});}}>
 <label>O mnie<textarea className="mt-1 block w-full rounded border border-border bg-background p-3" name="bio" maxLength={300} defaultValue={profile?.bio??""}/></label>
 <label><input type="checkbox" name="listed" defaultChecked={profile?.listed}/> Pokaż opis członkom i pozwól obserwować mój profil</label>
 <p className="text-sm text-muted-foreground">Wyłączenie tej opcji usuwa obserwujących. Podpis przy wpisach pozostaje widoczny.</p>
 <Button disabled={change.isPending}>Zapisz profil</Button></form>
 <h3 className="font-semibold">Grupy tematyczne</h3>
 <p className="my-2 text-sm">Dołącz, żeby mieć skrót do rozmów w wybranym dziale. Grupy są otwarte dla członków.</p>
 <select aria-label="Wybierz grupę" className="bg-background p-2" value={group} onChange={event=>setGroup(event.target.value as Sector)}>{Object.entries(SECTORS).map(([k,v])=><option key={k} value={k}>{v}</option>)}</select>
 <Button disabled={change.isPending} onClick={()=>change.mutate({op:"group",args:{group,on:!joined}})}>{joined?"Opuść grupę":"Dołącz do grupy"}</Button>
 <div className="my-2 flex flex-wrap gap-2">{profile?.groups.map(g=><Button variant="outline" key={g} onClick={()=>show(g)}>{SECTORS[g]}</Button>)}</div>
 <Button variant="outline" onClick={()=>show(null)}>Wpisy obserwowanych osób</Button>
 {state.data.links.map(l=><div key={l.peer} className="flex items-center justify-between gap-2 py-2"><span className="truncate">{l.blocked?"Zablokowane konto · "+l.peer.slice(0,6):l.name}</span><Button disabled={change.isPending} variant="ghost" onClick={()=>change.mutate({op:"remove",args:{peer:l.peer}})}>{l.blocked?"Odblokuj":"Przestań obserwować"}</Button></div>)}
 </details>;
}
