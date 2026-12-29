import {createFileRoute} from "@tanstack/react-router";
import {useQuery} from "@tanstack/react-query";
import {useAuth} from "@/hooks/use-auth";
import {settings} from "@/lib/api/basket";
import {ProductHub} from "@/components/admin/ProductHub";

export const Route=createFileRoute("/_authenticated/admin/biblioteka")({component:Catalog});
function Catalog(){
  const {user}=useAuth();
  const q=useQuery({queryKey:["cart-settings",user?.id,undefined],queryFn:()=>settings(),enabled:!!user,retry:false,gcTime:0});
  return <div className="space-y-4">
    <a className="text-gold underline" href="/admin/platnosci#magazyn">Sprzedaż i rozliczenia →</a>
    {q.error&&<p role="alert">Nie wczytano magazynu fizycznego. <button onClick={()=>q.refetch()}>Ponów</button></p>}
    {q.isLoading?<p>Wczytuję produkty…</p>:<ProductHub {...(q.data?{stock:q.data}:{})}/>}
  </div>
}
