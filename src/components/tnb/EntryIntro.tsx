import { useEffect, useRef, useState, type CSSProperties } from "react";
import { useAuth } from "@/hooks/use-auth";
import { usePlatformSettings } from "@/hooks/use-platform-settings";
import { brandSrc, useBrand } from "@/hooks/use-brand-settings";
import { introUrl } from "@/lib/api/brand";
import type { EntryIntro } from "@/lib/platform-types";
import "./entry.css";

export const defaults: EntryIntro = {
  revision:"initial", mode:"login", kind:"logo", greeting:"Witaj, {imię}",
  seconds:2.5, size:100, light:80, fit:"contain", clip:null,
};

export function EntryController({path}:{path:string}) {
  const {status,user} = useAuth();
  const {data} = usePlatformSettings();
  const [active,setActive] = useState<EntryIntro|null>(null);
  const [login,setLogin] = useState(false);
  const first = useRef(true);
  useEffect(()=>{
    const enter = () => setLogin(true);
    window.addEventListener("tnb-login-complete",enter);
    return ()=>window.removeEventListener("tnb-login-complete",enter);
  },[]);
  useEffect(()=>{
    if (path === "/auth" || path.startsWith("/reset-password")) {
      first.current = false;
      setActive(null);
      return;
    }
    if (!data || status==="loading" || (!first.current && !login)) return;
    const config = {...defaults,...data.entry_intro};
    first.current = false;
    setLogin(false);
    if ((login && !user) || window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    if (config.mode==="both" || config.mode===(login?"login":"load")) setActive(config);
  },[path,status,user,data,login]);
  return active ? <IntroPlayer config={active} close={()=>setActive(null)} /> : null;
}

export function IntroPlayer({config:c,src,close}:{config:EntryIntro;src?:string;close:(failed?:boolean)=>void}) {
  const dialog = useRef<HTMLDialogElement>(null);
  const video = useRef<HTMLVideoElement>(null);
  const {user} = useAuth();
  const logo = brandSrc(useBrand()?.logo);
  const done = useRef(close);
  done.current = close;
  const raw = user?.user_metadata?.["first_name"] || user?.user_metadata?.["full_name"];
  const name = typeof raw==="string" ? raw.trim().split(/\s/)[0] ?? "" : "";
  const greeting = c.greeting.includes("{imię}") && !/^[\p{L}-]{1,28}$/u.test(name)
    ? "Witaj w TnB" : c.greeting.replaceAll("{imię}",name==="Sebastian"?"Sebastianie":name);
  useEffect(()=>{
    const el = dialog.current!;
    let live = true;
    el.showModal();
    const end = (failed=false)=>{ if(live) done.current(failed); };
    const movie = video.current;
    let timer = window.setTimeout(()=>end(!!movie), movie ? 3000 : c.seconds*1000);
    if(movie) {
      movie.muted = true;
      movie.play().then(()=>{
        if(!live) return;
        clearTimeout(timer);
        timer = window.setTimeout(()=>end(),15000);
      }).catch(()=>end(true));
    }
    return ()=>{live=false; clearTimeout(timer); el.close();};
  },[c.seconds]);
  return <dialog ref={dialog} className="tnb-intro" aria-label="Powitanie TnB" onCancel={()=>close()}
    style={{"--time":c.seconds+"s","--light":c.light/100,"--size":c.size/100} as CSSProperties}>
    {c.kind==="video" ? <video ref={video} muted playsInline src={src || introUrl(c.revision)}
      style={{width:"100%",height:"100%",objectFit:c.fit}} onEnded={()=>close()} onError={()=>close(true)}/> :
    <div className="ti-scene">
      {Array.from({length:36},(_,i)=><i key={i} style={{left:(i*37%99)+"%",top:(i*i*17%97)+"%",animationDelay:-i*.13+"s"}}/>)}
      <div className="ti-mark">
        <div className="ti-disc">
          {logo ? <img src={logo} alt="TnB" onError={()=>close(true)}/> : "TnB"}
          <b/>
        </div>
        <div className="ti-star"/>
      </div>
      <div className="ti-word"><small>TATA NA BACZNOŚCI</small>{greeting}<span>◆</span></div>
      <div className="ti-flare"/>
    </div>}
    <button type="button" onClick={()=>close()}>Pomiń</button>
  </dialog>;
}
