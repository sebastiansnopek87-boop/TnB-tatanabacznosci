import { createClient } from "@supabase/supabase-js";
import { corsHeaders } from "npm:@supabase/supabase-js@2.117.2/cors";
import webPush from "npm:web-push@3.6.7";
import { z } from "zod";

const headers={...corsHeaders,"Access-Control-Allow-Origin":"*","Cache-Control":"no-store"};
const json=(body:unknown,status=200)=>Response.json(body,{status,headers});
const endpoint=z.string().url().max(2048).refine(v=>{
  const u=new URL(v);
  return u.protocol==="https:" && !u.port && !u.username && !u.password &&
    /^(fcm\.googleapis\.com|updates\.push\.services\.mozilla\.com|([a-z0-9-]+\.)*push\.apple\.com|([a-z0-9-]+\.)*notify\.windows\.com)$/.test(u.hostname);
});
const sub=z.object({endpoint,keys:z.object({auth:z.string().regex(/^[\w-]{22}$/),p256dh:z.string().regex(/^[\w-]{87}$/)})});
const input=z.discriminatedUnion("action",[
 z.object({action:z.literal("list")}),z.object({action:z.literal("read"),id:z.string().uuid().nullable()}),
 z.object({action:z.literal("key")}),z.object({action:z.literal("status"),endpoint}),
 z.object({action:z.literal("subscribe"),subscription:sub}),z.object({action:z.literal("mute"),endpoint}),
 z.object({action:z.literal("tick")}),z.object({action:z.literal("verify")})
]);
function db(){
 return createClient(Deno.env.get("SUPABASE_URL")!,Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!,{auth:{persistSession:false,autoRefreshToken:false}});
}
type Db=ReturnType<typeof db>;
async function keys(s:Db){
 const q=()=>s.from("tnb_webpush_keys").select("pair").eq("id",1).maybeSingle().throwOnError();
 let row=(await q()).data;
 if(!row){
   await s.from("tnb_webpush_keys").upsert({id:1,pair:webPush.generateVAPIDKeys()},{ignoreDuplicates:true}).throwOnError();
   row=(await q()).data;
 }
 return row!.pair;
}
function request(subscription:z.infer<typeof sub>,pair:{publicKey:string;privateKey:string}){
 return webPush.generateRequestDetails(subscription,JSON.stringify({title:"Tata na Baczności",body:"Masz nowe powiadomienie w Moje TnB."}),
  {TTL:900,vapidDetails:{subject:"https://tatanabacznosci.pl",...pair}});
}
type Job={id:string;endpoint:string;user_id:string};
async function tick(s:Db){
 const jobs=(await s.rpc("tnb_claim_jobs").throwOnError()).data as Job[];
 const pair=await keys(s);
 let sent=0,failed=0;
 for(let i=0;i<jobs.length;i+=8){
  await Promise.all(jobs.slice(i,i+8).map(async job=>{
   try{
    const {data:d}=await s.from("tnb_devices").select("endpoint,keys").eq("endpoint",job.endpoint).eq("user_id",job.user_id).eq("muted",false).maybeSingle().throwOnError();
    if(d){
      const req=request(sub.parse(d),pair);
      const res=await fetch(job.endpoint,{method:"POST",headers:req.headers,body:new Uint8Array(req.body),redirect:"error",signal:AbortSignal.timeout(6000)});
      await res.body?.cancel();
      if(res.status===410||res.status===404) await s.from("tnb_devices").delete().eq("endpoint",job.endpoint).eq("user_id",job.user_id).throwOnError();
      else if(!res.ok){failed++;return;}
      else sent++;
    }
    await s.from("tnb_push_jobs").delete().eq("id",job.id).throwOnError();
   }catch{failed++;}
  }));
 }
 return {checked:jobs.length,sent,failed};
}
Deno.serve(async req=>{
 if(req.method==="OPTIONS")return new Response(null,{headers});
 if(req.method!=="POST")return json({},405);
 try{
  const result=input.safeParse(await req.json().catch(()=>null));
  if(!result.success)return json({},400);
  const a=result.data,token=req.headers.get("authorization")?.match(/^Bearer ([^\s,]+)$/i)?.[1];
  if(!token)return json({},401);
  const s=db();
  if(a.action==="tick"||a.action==="verify"){
    const {data}=await s.rpc("get_tnb_cron_secret");
    if(!data || token!==data)return json({},403);
    if(a.action==="verify"){
      // Generate and sign an encrypted test request in memory. Never contact a push endpoint.
      const client=webPush.generateVAPIDKeys();
      const auth=btoa(String.fromCharCode(...crypto.getRandomValues(new Uint8Array(16)))).replaceAll("+","-").replaceAll("/","_").replaceAll("=","");
      const probe=request({endpoint:"https://fcm.googleapis.com/fcm/send/test",keys:{auth,p256dh:client.publicKey}},await keys(s));
      return json({encrypted:probe.body.length>100,signed:!!(probe.headers.Authorization||probe.headers.authorization)});
    }
    return json(await tick(s));
  }
  const uid=(await s.auth.getUser(token)).data.user?.id;
  if(!uid)return json({},401);
  if(a.action==="list"){
    const {data:items}=await s.from("tnb_alerts").select("id,message,seen,created_at,event_key").eq("user_id",uid).order("seen").order("created_at",{ascending:false}).limit(40).throwOnError();
    const {count}=await s.from("tnb_alerts").select("id",{count:"exact",head:true}).eq("user_id",uid).eq("seen",false).throwOnError();
    return json({items:items.map(({event_key,...item})=>({
       ...item,source:/^(library|sale):/.test(event_key)?event_key.split(":").slice(0,3).join(":"):event_key.startsWith("call")?"call":event_key.startsWith("event")?"event":"other"
    })),unread:count});
  }
  if(a.action==="read"){
    const q=s.from("tnb_alerts").update({seen:true}).eq("user_id",uid).eq("seen",false);
    await (a.id?q.eq("id",a.id):q).throwOnError();
    return json({ok:true});
  }
  if(a.action==="key")return json({key:(await keys(s)).publicKey});
  if(a.action==="subscribe"){
    request(a.subscription,await keys(s));
    const {count}=await s.from("tnb_devices").select("endpoint",{count:"exact",head:true}).eq("user_id",uid).neq("endpoint",a.subscription.endpoint).throwOnError();
    if((count??0)>=12)return json({},429);
    await s.from("tnb_devices").upsert({...a.subscription,user_id:uid,muted:false}).throwOnError();
    return json({enabled:true});
  }
  if(a.action==="mute"){
    await s.from("tnb_devices").delete().eq("endpoint",a.endpoint).eq("user_id",uid).throwOnError();
    return json({enabled:false});
  }
  const {data}=await s.from("tnb_devices").select("muted").eq("user_id",uid).eq("endpoint",a.endpoint).maybeSingle().throwOnError();
  return json({enabled:data?.muted===false});
 }catch{return json({error:"Nie udało się obsłużyć powiadomienia."},500);}
});
