import { useState } from "react";
import { Link } from "@tanstack/react-router";
import { useQuery, useQueryClient, useMutation } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { Button } from "@/components/ui/button";
import { toast } from "sonner";

type Kind = "saved" | "watch" | "pin";
const labels = { saved: "Zapisane", watch: "Obserwowane", pin: "Przypięte" };

export function DiscussionLists({uid}:{uid:string}) {
  const [kind, choose] = useState<Kind>("pin");
  const [page, setPage] = useState(0);
  const items = useQuery({queryKey:["community","marks",uid,kind,page],queryFn:async()=>{
    const {data,error} = await supabase.from("community_marks").select("post_id,community_posts!inner(author_name,body)").eq("kind",kind).order("created_at",{ascending:false}).order("post_id").range(page*8,page*8+8);
    if(error) throw error;
    return data;
  }});
  return <section aria-label="Twoje rozmowy" className="my-7 border-y border-gold/25 py-4">
    <div className="flex flex-wrap gap-2">{(["pin","saved","watch"] as const).map(k=>
      <Button key={k} size="sm" variant={kind===k?"outline":"ghost"} aria-pressed={kind===k} onClick={()=>{choose(k);setPage(0);}}>{labels[k]}</Button>)}</div>
    {items.isError && <button onClick={()=>void items.refetch()}>Nie udało się pobrać rozmów. Ponów</button>}
    {items.isLoading && <p role="status">Wczytywanie…</p>}
    {items.data?.length===0 && <p className="mt-3 text-sm text-muted-foreground">{kind==="pin"?"Brak przypiętych rozmów.":"Otwórz dyskusję, aby ją zapisać lub obserwować."}</p>}
    {items.data?.slice(0,8).map(r=><Link className="mt-3 block truncate text-sm hover:underline" key={r.post_id} to="/spolecznosc/$postId" params={{postId:r.post_id}}><span className="text-gold">{r.community_posts.author_name}</span> · {r.community_posts.body.slice(0,110)}</Link>)}
    {page>0 && <Button variant="ghost" onClick={()=>setPage(page-1)}>Wstecz</Button>}
    {items.data?.length===9 && <Button variant="ghost" onClick={()=>setPage(page+1)}>Dalej</Button>}
  </section>;
}

export function ThreadActions({uid,id}:{uid:string;id:string}) {
  const qc=useQueryClient();
  const key=["community","mark-status",uid,id];
  const marks=useQuery({queryKey:key,queryFn:async()=>{
    const {data,error}=await supabase.from("community_marks").select("kind").eq("post_id",id);
    if(error) throw error;
    return data.map(r=>r.kind);
  }});
  const admin=useQuery({queryKey:["community-admin",uid],queryFn:async()=>{
    const {data,error}=await supabase.rpc("has_role",{_user_id:uid,_role:"admin"});
    if(error) throw error;
    return data===true;
  }});
  const change=useMutation({mutationFn:async(kind:Kind)=>{
    const table=supabase.from("community_marks");
    const result=marks.data?.includes(kind)?await table.delete().eq("post_id",id).eq("kind",kind):await table.insert({post_id:id,kind});
    if(result.error) throw result.error;
  },onError:()=>toast.error("Nie udało się zapisać zmiany."),onSettled:async()=>{
    await Promise.all([qc.invalidateQueries({queryKey:key}),qc.invalidateQueries({queryKey:["community","marks",uid]})]);
  }});
  if(marks.isError) return <button onClick={()=>void marks.refetch()}>Ponów pobieranie opcji rozmowy</button>;
  if(!marks.data) return null;
  return <div className="mt-3 flex flex-wrap gap-2">{(["saved","watch","pin"] as const).map(k=>{
    if(k==="pin"&&!admin.data) return null;
    const on=!!marks.data?.includes(k);
    return <Button key={k} disabled={change.isPending} size="sm" variant={on?"outline":"ghost"} aria-pressed={on} onClick={()=>change.mutate(k)}>
      {k==="saved"?(on?"Usuń z zapisanych":"Zapisz rozmowę"):k==="watch"?(on?"Przestań obserwować":"Obserwuj rozmowę"):(on?"Odepnij":"Przypnij rozmowę")}
    </Button>;
  })}</div>;
}

export function Poll({uid,id,allowed}:{uid:string;id:string;allowed:boolean}) {
  const result=useQuery({queryKey:["community-poll",uid,id],queryFn:async()=>{
    const {data,error}=await supabase.rpc("community_poll_result",{target:id}).maybeSingle();
    if(error) throw error;
    return data;
  }});
  const vote=useMutation({mutationFn:async(answer:boolean)=>{
    const {error}=await supabase.from("community_votes").insert({post_id:id,answer});
    if(error) throw error;
  },onError:()=>toast.error("Głos nie został zapisany. Sprawdź uprawnienia lub odśwież rozmowę."),onSettled:async()=>{await result.refetch();}});
  const poll=result.data;
  if(result.isError) return <button onClick={()=>void result.refetch()}>Ponów sprawdzanie ankiety</button>;
  if(!poll) return null;
  return <section className="my-5 border-l-2 border-gold pl-4" aria-label="Ankieta">
    <h2 className="text-xl break-words">{poll.question}</h2>
    <p className="my-2 text-sm">Tak · {poll.yes_count} | Nie · {poll.no_count}</p>
    {poll.mine!==null ? <p>Twój głos — {poll.mine?"Tak":"Nie"}</p> : allowed ?
      <div className="flex gap-2">{[true,false].map(answer=><Button variant="outline" key={String(answer)} disabled={vote.isPending} onClick={()=>vote.mutate(answer)}>{answer?"Tak":"Nie"}</Button>)}</div>
      : <p>Głosowanie wymaga uprawnień do publikacji.</p>}
  </section>;
}
