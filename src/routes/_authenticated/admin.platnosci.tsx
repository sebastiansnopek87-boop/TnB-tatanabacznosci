import {ProductHub} from "@/components/admin/ProductHub";
import { SalesAdmin } from "@/components/admin/SalesAdmin";
import { createFileRoute } from "@tanstack/react-router";
export const Route = createFileRoute("/_authenticated/admin/platnosci")({component:Payments});
function Payments(){return <div className="mx-auto max-w-6xl"><SalesAdmin products={data=><ProductHub stock={data}/>}/></div>}
