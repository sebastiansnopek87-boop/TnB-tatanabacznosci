import {ProductHub} from "@/components/admin/ProductHub";
import { DeliveryAdmin } from "@/components/tnb/Basket";
import { createFileRoute } from "@tanstack/react-router";
export const Route = createFileRoute("/_authenticated/admin/platnosci")({component:Payments});
function Payments(){return <div className="mx-auto max-w-6xl"><DeliveryAdmin products={data=><ProductHub stock={data}/>}/></div>}
