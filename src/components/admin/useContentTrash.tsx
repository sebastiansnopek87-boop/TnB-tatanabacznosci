import { useMutation,useQuery,useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { contentBin,type ContentKind } from "@/lib/api/content-trash";
import { Button } from "@/components/ui/button";

export function useContentTrash(kind:ContentKind){
  const qc=useQueryClient();
  const bin=useQuery({queryKey:["admin-bin",kind],queryFn:()=>contentBin(kind),retry:1,gcTime:0});
  const move=useMutation({
    mutationFn:({id,restore}:{id:string;restore:boolean})=>contentBin(kind,id,restore),
    onSuccess:async(_,v)=>{
      toast.success(v.restore?"Przywrócono jako szkic.":"Przeniesiono do kosza.");
      await qc.invalidateQueries({predicate:q=>typeof q.queryKey[0]==="string" && /page|podcast|episode|meeting|admin-bin|home|event|voice|glos/.test(q.queryKey[0])});
    },
    onError:e=>toast.error(e.message)
  });
  const button=(id:string,title:string,restore=false)=><Button type="button" className={restore?"min-h-11":"min-h-11 text-red-400"} variant="outline" size="sm" disabled={move.isPending||!bin.data} onClick={()=>{
    const note=kind==="pages"?" Sprawdź też odnośniki w menu.":kind==="meetings"?" Zapisy zostaną zamknięte.":"";
    if(confirm(restore?"Przywrócić „"+title+"” jako szkic?":"Usunąć „"+title+"”? Pozycja trafi do kosza."+note))move.mutate({id,restore});
  }}>{restore?"Przywróć jako szkic":"Usuń"}</Button>;
  const panel=bin.isError?<Button variant="outline" onClick={()=>bin.refetch()}>Nie wczytano kosza. Ponów</Button>:<details className="my-4 rounded-lg border border-border p-3">
    <summary className="cursor-pointer py-2 text-gold">Kosz ({bin.data?.length??"…"})</summary>
    {bin.data?.length===0&&<p>Kosz jest pusty.</p>}
    {bin.data?.map(row=><div key={row.id} className="flex flex-wrap items-center justify-between gap-2 border-t border-border py-3">
      <span className="break-words">{row.title} · {new Date(row.deleted_at).toLocaleDateString("pl-PL")}</span>{button(row.id,row.title,true)}
    </div>)}
  </details>;
  return {button,panel,ready:!!bin.data||bin.isError,visible:(row:{id:string;status?:string})=>bin.data?!bin.data.some(r=>r.id===row.id):row.status!=="archived"};
}
