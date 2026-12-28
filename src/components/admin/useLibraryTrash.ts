import { useMutation, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { moveLibraryItem } from "@/lib/api/library";

export function useLibraryTrash(onDone?:()=>void) {
  const client=useQueryClient();
  const action=useMutation({
    mutationFn:({id,restore}:{id:string;restore:boolean})=>moveLibraryItem(id,restore),
    onSuccess:async (_,v)=>{
      toast.success(v.restore?"Przywrócono jako szkic.":"Przeniesiono do kosza Biblioteki.");
      onDone?.();
      await Promise.all(["admin-library","admin-library-item","library","library-item","cart-settings","cart-catalog","library-preview-cover"].map(key=>client.invalidateQueries({queryKey:[key]})));
    },
    onError:(e)=>toast.error(e instanceof Error?e.message:"Nie udało się zmienić zawartości kosza.")
  });
  return {
    busy:action.isPending,
    move(id:string,title:string,restore=false){
      if(action.isPending)return;
      const question=restore?"Przywrócić „"+title+"” jako szkic?":"Usunąć „"+title+"” z Biblioteki i oferty? Materiał trafi do kosza. Historia zamówień pozostanie. Niezapisane zmiany przepadną.";
      if(window.confirm(question)) action.mutate({id,restore});
    }
  };
}
