import {supabase} from "@/integrations/supabase/client";

export type Notice={id:string;source?:string;message:string;seen:boolean;created_at:string};
export async function alerts<T>(action:string,params:Record<string,unknown>={}){
 const {data,error}=await supabase.functions.invoke<T>("tnb-alerts",{body:{action,...params}});
 if(error||!data)throw new Error("Nie udało się połączyć z centrum powiadomień.");
 return data;
}
export async function loadAlerts(){
 const result=await alerts<{items:Notice[];unread:number}>("list");
 if(!Array.isArray(result.items)||!Number.isInteger(result.unread))throw new Error("Brak danych powiadomień");
 return result;
}
export async function currentDevice(){
 const reg=await navigator.serviceWorker.getRegistration("/");
 return reg?.pushManager.getSubscription();
}
export async function muteDevice(){
 const sub=await currentDevice();
 if(!sub)return;
 try{await alerts("mute",{endpoint:sub.endpoint});}finally{await sub.unsubscribe();}
}
export async function enableDevice(){
 const permission=await Notification.requestPermission();
 if(permission!=="granted")throw new Error("Zezwól na powiadomienia TnB w ustawieniach urządzenia.");
 const {key}=await alerts<{key:string}>("key");
 await navigator.serviceWorker.register("/tnb-push.js");
 const reg=await navigator.serviceWorker.ready;
 const subscription=await reg.pushManager.getSubscription()??await reg.pushManager.subscribe({userVisibleOnly:true,applicationServerKey:key});
 await alerts("subscribe",{subscription:subscription.toJSON()});
}
