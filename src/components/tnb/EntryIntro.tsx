import { createPortal } from "react-dom";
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

// Store only a local display flag. A restored session is not an interactive login.
function claimGreeting(account?: string) {
  const key = account ? "tnb:intro:login:" + account : "tnb:intro:visit";
  const nav = performance.getEntriesByType?.("navigation")[0] as PerformanceNavigationTiming | undefined;
  const fresh = !!account || (nav ? nav.type === "navigate" : !performance.navigation?.type);
  for (const storage of ["localStorage", "sessionStorage"] as const) {
    try {
      if (window[storage].getItem(key)) return false;
      window[storage].setItem(key, "1");
      return fresh;
    } catch { /* Try tab storage when persistent storage is blocked. */ }
  }
  return false;
}

export function EntryController({path}:{path:string}) {
  const {status,user} = useAuth();
  const {data} = usePlatformSettings();
  const [active,setActive] = useState<EntryIntro|null>(null);
  const [login,setLogin] = useState(false);
  const first = useRef(true);
  const [visible,setVisible] = useState(!document.hidden);
  useEffect(()=>{
    const sync = () => {
      setVisible(!document.hidden);
      if (document.hidden) setActive(null);
    };
    document.addEventListener("visibilitychange",sync);
    sync();
    return ()=>document.removeEventListener("visibilitychange",sync);
  },[]);
  useEffect(()=>{
    const enter = () => setLogin(true);
    window.addEventListener("tnb-login-complete",enter);
    return ()=>window.removeEventListener("tnb-login-complete",enter);
  },[]);
  useEffect(()=>{
    if (path.startsWith("/reset-password")) {
      first.current = false;
      setLogin(false);
      setActive(null);
      return;
    }
    if (!data || status==="loading" || !visible || (!first.current && !login)) return;
    if (path==="/auth" && (login || user || location.search.includes("error") || location.hash)) {
      first.current = false;
      return;
    }
    if (login && !user) return;
    const config = {...defaults,...data.entry_intro};
    first.current = false;
    setLogin(false);
    if (config.mode==="both" || config.mode===(login?"login":"load")) {
      if (claimGreeting(login ? user?.id : undefined)) setActive(config);
    }
  },[path,status,user,data,login,visible]);
  return active && visible ? <IntroPlayer automatic config={active} close={()=>setActive(null)} /> : null;
}

export function IntroPlayer({config:c,src,close,automatic=false}:{automatic?:boolean;config:EntryIntro;src?:string;close:(failed?:boolean)=>void}) {
  const dialog = useRef<HTMLDialogElement>(null);
  const video = useRef<HTMLVideoElement>(null);
  const {user} = useAuth();
  const logo = brandSrc(useBrand()?.logo);
  const [reduced] = useState(()=>automatic && window.matchMedia("(prefers-reduced-motion: reduce)").matches);
  const [fallback,setFallback] = useState(false);
  const [broken,setBroken] = useState(false);
  const film = c.kind==="video" && !fallback && !reduced;
  const seconds = reduced ? 1.4 : fallback ? 1.8 : c.seconds;
  const done = useRef(close);
  done.current = failed=>{
    if (failed && automatic && film) setFallback(true);
    else close(failed);
  };
  const raw = user?.user_metadata?.["first_name"] || user?.user_metadata?.["full_name"];
  const name = typeof raw==="string" ? raw.trim().split(/\s/)[0] ?? "" : "";
  const greeting = c.greeting.includes("{imię}") && !/^[\p{L}-]{1,28}$/u.test(name)
    ? "Witaj w TnB" : c.greeting.replaceAll("{imię}",name==="Sebastian"?"Sebastianie":name);
  useEffect(()=>{
    const el = dialog.current!;
    let live = true;
    if (typeof el.showModal==="function") el.showModal();
    else el.setAttribute("open","");
    const end = (failed=false)=>{ if(live) done.current(failed); };
    const movie = video.current;
    let timer = window.setTimeout(()=>end(!!movie), movie ? 3000 : seconds*1000);
    if(movie) {
      movie.muted = true;
      movie.play().then(()=>{
        if(!live) return;
        clearTimeout(timer);
        timer = window.setTimeout(()=>end(),15000);
      }).catch(()=>end(true));
    }
    return ()=>{live=false; clearTimeout(timer); el.close?.();};
  },[seconds,film]);
  return createPortal(<dialog data-film={film} ref={dialog} className="tnb-intro" data-still={reduced} aria-label="Powitanie TnB" onCancel={()=>close()}
    style={{"--time":seconds+"s","--light":c.light/100,"--size":c.size/100} as CSSProperties}>
    {film ? <video ref={video} muted playsInline src={src || introUrl(c.revision)}
      style={{width:"100%",height:"100%",objectFit:c.fit}} onEnded={()=>close()} onError={()=>done.current(true)}/> :
    <div className="ti-scene">
      {Array.from({length:36},(_,i)=><i key={i} style={{left:(i*37%99)+"%",top:(i*i*17%97)+"%",animationDelay:-i*.13+"s"}}/>)}
      <div className="ti-mark">
        <div className="ti-disc">
          {logo && !broken ? <img src={logo} alt="TnB" onError={()=>setBroken(true)}/> : "TnB"}
          <b/>
        </div>
        <div className="ti-star"/>
      </div>
      <div className="ti-word"><small>TATA NA BACZNOŚCI</small>{greeting}<span>◆</span></div>
      <div className="ti-flare"/>
    </div>}
    <button type="button" onClick={()=>close()}>Pomiń</button>
  </dialog>,document.body);
}
