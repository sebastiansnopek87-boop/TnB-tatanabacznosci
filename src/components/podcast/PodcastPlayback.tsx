import { createPortal } from "react-dom";
import { createContext, useCallback, useContext, useEffect, useRef, useState, type ReactNode } from "react";
import { ChevronDown, PictureInPicture2, Heart, Minimize2, Headphones, Pause, Play, RotateCcw, RotateCw, X, SkipForward, ListMusic } from "lucide-react";
import { Link } from "@tanstack/react-router";
import { getEpisodeMedia } from "@/lib/api/podcast";
import { coverUrl, fmtDuration, type PublicEpisode } from "@/lib/podcast";
import { useListener } from "./use-listener";
import { playableSource } from "@/lib/podcast-playback";
import microphone from "@/assets/tnb-podcast-mikrofon.jpg";

type Mode = "mini" | "full" | "small";
type Playback = Pick<ReturnType<typeof useListener>, "favorites" | "toggleFavorite" | "localOnly" | "storageError"> & {
  episode: PublicEpisode | null; playing: boolean; busy: boolean; error: string | null;
  time: number; duration: number; speed: number; mode: Mode; queue: PublicEpisode[];
  start: (episode: PublicEpisode, catalogue?: PublicEpisode[]) => Promise<void>;
  toggle: () => void; seek: (time: number) => void; setSpeed: (speed: number) => void;
  setMode: (mode: Mode) => void; stop: () => void; next: () => void;
  pause: () => void; sleep: number; setSleep: (value: number) => void;
  savedPosition: (episode: PublicEpisode) => number;
};
const Context = createContext<Playback | null>(null);
// The hook and its provider intentionally share one context.
// eslint-disable-next-line react-refresh/only-export-components
export function usePodcastPlayback() {
  const value = useContext(Context);
  if (!value) throw new Error("Brak odtwarzacza Głosu TnB.");
  return value;
}

export function PodcastPlaybackProvider({ children, account }: { children: ReactNode; account: string }) {
  const audio = useRef<HTMLAudioElement>(null);
  const [sleep, setSleep] = useState(0);
  const pause = useCallback(()=>audio.current?.pause(),[]);
  useEffect(()=>{
    if(sleep<=0) return;
    const timer=window.setTimeout(()=>{pause();setSleep(0);},Math.max(0,sleep-Date.now()));
    return ()=>window.clearTimeout(timer);
  },[sleep,pause]);
  const current = useRef<PublicEpisode | null>(null);
  const generation = useRef(0);
  const alive = useRef(true);
  const pendingSeek = useRef(0);
  const lastSave = useRef(0);
  const queueRef = useRef<PublicEpisode[]>([]);
  const [episode, setEpisode] = useState<PublicEpisode | null>(null);
  const [playing, setPlaying] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [time, setTime] = useState(0);
  const [duration, setDuration] = useState(0);
  const [speed, setSpeedState] = useState(1);
  const [mode, setMode] = useState<Mode>("mini");
  const [queue, setQueue] = useState<PublicEpisode[]>([]);
  const {favorites, toggleFavorite, localOnly, storageError, remember, position} = useListener(account);
  const savedPosition = useCallback((e: PublicEpisode) => position(e.id), [position]);

  const persist = useCallback((force = true) => {
    const a = audio.current; const e = current.current;
    if (a && e && a.readyState >= 1 && !pendingSeek.current) remember(e.id, a.currentTime, a.duration, force);
  }, [remember]);

  const stop = useCallback(() => {
    generation.current++;
    persist();
    setSleep(0); current.current = null;
    const a = audio.current;
    if (a) { a.pause(); a.removeAttribute("src"); a.load(); }
    queueRef.current = []; setQueue([]);
    setEpisode(null); setPlaying(false); setBusy(false); setError(null);
    setTime(0); setDuration(0); setMode("mini");
  }, [persist]);

  const invalidate = useCallback(() => { generation.current++; }, []);

  useEffect(() => {
    alive.current = true;
    const a = audio.current;
    const save = () => persist();
    window.addEventListener("pagehide", save);
    return () => {
      alive.current = false; invalidate();
      persist(); a?.pause(); a?.removeAttribute("src"); a?.load();
      window.removeEventListener("pagehide", save);
    };
  }, [persist, invalidate]);

  const play = useCallback(async (token: number) => {
    const a = audio.current;
    if (!a || !a.getAttribute("src")) return;
    try {
      await a.play();
      if (token === generation.current) setError(null);
    } catch (reason) {
      if (token !== generation.current) return;
      setPlaying(false);
      setError(reason instanceof DOMException && reason.name === "NotAllowedError"
        ? "Naciśnij odtwarzanie, aby rozpocząć odsłuch."
        : "Nie udało się odtworzyć nagrania. Spróbuj ponownie.");
    }
  }, []);

  const installQueue = useCallback((e: PublicEpisode, catalogue: PublicEpisode[]) => {
    const eligible = catalogue.filter((item) => item.access === "public" && item.has_audio);
    const index = eligible.findIndex((item) => item.id === e.id);
    queueRef.current = index < 0 ? [] : eligible.slice(index + 1);
    setQueue(queueRef.current);
  }, []);

  const start = useCallback(async (e: PublicEpisode, catalogue?: PublicEpisode[]) => {
    const a = audio.current;
    if (!a || !alive.current) return;
    if (current.current?.id === e.id && a.getAttribute("src") && !a.error) {
      setMode("mini"); if (a.paused) await play(generation.current); else a.pause(); return;
    }
    const token = ++generation.current;
    persist();
    current.current = null; a.pause(); a.removeAttribute("src"); a.load();
    current.current = e;
    if (catalogue) installQueue(e, catalogue);
    const position = savedPosition(e);
    pendingSeek.current = position; lastSave.current = 0;
    setEpisode(e); setPlaying(false); setTime(position); setDuration(0);
    setError(null); setBusy(true); if (catalogue) setMode("mini");
    try {
      const media = await getEpisodeMedia({ data: { id: e.id } });
      if (!alive.current || token !== generation.current) return;
      if (!media.allowed) {
        setError(media.reason === "login" ? "Zaloguj się, aby słuchać tego odcinka." : "Ten odcinek wymaga dostępu premium.");
        return;
      }
      const src = playableSource(media);
      if (!src) {
        setError("Nagranie nie jest obecnie dostępne w odtwarzaczu.");
        return;
      }
      a.src = src;
      await play(token);
    } catch {
      if (alive.current && token === generation.current) setError("Nie udało się pobrać nagrania. Spróbuj ponownie.");
    } finally {
      if (alive.current && token === generation.current) setBusy(false);
    }
  }, [persist, play, savedPosition, installQueue]);

  const toggle = useCallback(() => {
    const a = audio.current;
    if (!a || !current.current || busy) return;
    if (!a.getAttribute("src") || a.error) void start(current.current);
    else if (a.paused) void play(generation.current);
    else a.pause();
  }, [busy, start, play]);

  const seek = useCallback((position: number) => {
    const a = audio.current;
    if (!a || !Number.isFinite(a.duration) || a.duration <= 0 || !Number.isFinite(position)) return;
    a.currentTime = Math.max(0, Math.min(position, a.duration));
    setTime(a.currentTime); persist();
  }, [persist]);
  const setSpeed = useCallback((value: number) => {
    if (![0.75, 1, 1.25, 1.5, 2].includes(value)) return;
    if (audio.current) audio.current.playbackRate = value;
    setSpeedState(value);
  }, []);

  const next = useCallback(() => {
    const [item, ...rest] = queueRef.current;
    if (!item) return;
    queueRef.current = rest; setQueue(rest);
    void start(item);
  }, [start]);

  useEffect(() => {
    if (!("mediaSession" in navigator) || !episode) return;
    const session = navigator.mediaSession;
    if (episode && !error) {
      try {
        session.metadata = new MediaMetadata({
          title: episode.title, artist: "Głos TnB", album: "Tata Na Baczności",
          artwork: [{ src: new URL(coverUrl(episode) ?? microphone, location.href).href }],
        });
        session.playbackState = playing ? "playing" : "paused";
      } catch { /* browser support varies */ }
    } else session.metadata = null;
    const bind = (action: MediaSessionAction, handler: MediaSessionActionHandler | null) => {
      try { session.setActionHandler(action, handler); } catch { /* unsupported action */ }
    };
    bind("play", episode ? () => { if (!audio.current?.paused) return; toggle(); } : null);
    bind("pause", episode ? () => audio.current?.pause() : null);
    bind("stop", episode ? stop : null);
    bind("seekbackward", episode ? (d) => seek((audio.current?.currentTime ?? 0) - (d.seekOffset ?? 15)) : null);
    bind("seekforward", episode ? (d) => seek((audio.current?.currentTime ?? 0) + (d.seekOffset ?? 30)) : null);
    bind("seekto", episode ? (d) => { if (d.seekTime !== undefined) seek(d.seekTime); } : null);
    bind("nexttrack", queue.length ? next : null);
    return () => {
      session.metadata = null; session.playbackState = "none";
      for (const action of ["play", "pause", "stop", "seekbackward", "seekforward", "seekto", "nexttrack"] as const) bind(action, null);
    };
  }, [episode, playing, error, queue.length, next, seek, stop, toggle]);

  useEffect(()=>{
    if(!navigator.mediaSession?.setPositionState) return;
    try {
      if(!episode || !duration || error) navigator.mediaSession.setPositionState();
      else navigator.mediaSession.setPositionState({duration,playbackRate:speed,position:Math.max(0,Math.min(time,duration))});
    } catch { /* OS-specific limitations */ }
  },[episode,duration,time,speed,error]);
  const value: Playback = { pause, sleep, setSleep, favorites, toggleFavorite, localOnly, storageError, episode, playing, busy, error, time, duration, speed, mode, queue, start, toggle, seek, setSpeed, setMode, stop, next, savedPosition };
  return <Context.Provider value={value}>
    <audio ref={audio} preload="metadata"
      onPlaying={() => { if (current.current && audio.current?.getAttribute("src")) { setPlaying(true); setError(null); } }}
      onPause={() => { setPlaying(false); persist(); }}
      onLoadedMetadata={(event) => {
        const a = event.currentTarget;
        if (!Number.isFinite(a.duration)) return;
        setDuration(a.duration);
        if (pendingSeek.current > 0) {
          a.currentTime = Math.min(pendingSeek.current, Math.max(0, a.duration - 1));
          pendingSeek.current = 0;
        }
        a.playbackRate = speed;
      }}
      onDurationChange={(event) => { if (Number.isFinite(event.currentTarget.duration)) setDuration(event.currentTarget.duration); }}
      onTimeUpdate={(event) => {
        const a = event.currentTarget; setTime(a.currentTime);
        if(sleep>0 && Date.now()>=sleep){a.pause();setSleep(0);}
        if (Date.now() - lastSave.current > 5000) { persist(false); lastSave.current = Date.now(); }
      }}
      onEnded={() => { persist(); setPlaying(false); if (sleep===-1 || (sleep>0 && Date.now()>=sleep)) setSleep(0); else next(); }}
      onError={() => {
        if (current.current && audio.current?.getAttribute("src")) {
          setPlaying(false); setError("Nie udało się odtworzyć pliku. Ponów próbę.");
        }
      }}
    />
    {children}
    <GlobalPodcastPlayer />

  </Context.Provider>;
}

export function PodcastArtwork({ episode, className }: { episode: PublicEpisode; className: string }) {
  const cover = coverUrl(episode);
  return <img alt="" src={cover ?? microphone} loading="lazy" className={className}
    onError={(event) => { if (event.currentTarget.src !== new URL(microphone, location.href).href) event.currentTarget.src = microphone; }} />;
}

export function EpisodePlayButton({ episode, catalogue, className = "" }: { episode: PublicEpisode; catalogue?: PublicEpisode[]; className?: string }) {
  const p = usePodcastPlayback();
  const active = p.episode?.id === episode.id;
  const loading = active && p.busy;
  return <button type="button" disabled={loading} onClick={() => void p.start(episode, catalogue)}
    className={"inline-flex min-h-11 items-center justify-center gap-2 rounded-full bg-gold px-5 py-2.5 text-sm font-semibold text-primary-foreground hover:bg-gold-bright disabled:opacity-50 " + className}>
    {active && p.playing ? <Pause className="h-4 w-4" /> : <Play className="h-4 w-4" />}
    {loading ? "Ładowanie…" : active && p.playing ? "Pauza" : active && p.error ? "Ponów próbę" : p.savedPosition(episode) > 0 ? "Kontynuuj" : "Odtwórz"}
  </button>;
}

const timeLabel = (t: number) => fmtDuration(t) ?? "0:00";
function GlobalPodcastPlayer() {
  const p = usePodcastPlayback();
  const [slot,setSlot] = useState<HTMLDivElement|null>(null);
  if (!p.episode) return null;
  const e = p.episode;
  const iconButton = "flex h-11 w-11 shrink-0 items-center justify-center rounded-full text-foreground hover:bg-gold/15 focus-visible:outline-2 focus-visible:outline-gold";
  const progress = <input type="range" min={0} max={p.duration || 0} step={1} value={Math.min(p.time, p.duration || 0)} disabled={p.duration <= 0}
    aria-label="Pozycja nagrania" onChange={(event) => p.seek(Number(event.target.value))} className="h-5 w-full accent-[var(--color-gold)]" />;
  const playButton = <button type="button" className="flex h-12 w-12 shrink-0 items-center justify-center rounded-full bg-gold text-primary-foreground hover:bg-gold-bright disabled:opacity-50"
    aria-label={p.playing ? "Pauza" : "Odtwórz"} disabled={p.busy} onClick={p.toggle}>{p.playing ? <Pause /> : <Play />}</button>;

  return <>
    <div aria-hidden="true" className="h-28" />
    <aside aria-label="Globalny odtwarzacz Głos TnB" className="fixed inset-x-0 bottom-0 z-40 pointer-events-none px-3 sm:px-6" style={{ paddingBottom: "max(12px, env(safe-area-inset-bottom))" }}>
      {p.mode === "small" ? <div className="pointer-events-auto -mr-3 ml-auto flex w-fit flex-col items-center rounded-l-3xl border border-r-0 border-gold/40 bg-surface-deep p-1 shadow-xl sm:-mr-6">
        <button type="button" className={iconButton} onClick={() => p.setMode("mini")} aria-label="Pokaż odtwarzacz"><Headphones className="text-gold" size={19}/></button>
        {playButton}
      </div> : p.mode==="mini" ? <div className="pointer-events-auto relative mx-auto max-w-3xl overflow-hidden rounded-2xl border border-gold/25 bg-[#161715] text-[#faf6ef] shadow-2xl">
        <div className="h-1 bg-white/10"><div className="h-full bg-gold" style={{width:(p.duration?Math.min(100,p.time/p.duration*100):0)+"%"}}/></div>
        <div className="flex items-center gap-1 p-2 sm:gap-3 sm:px-4">
          <button type="button" className="flex min-h-12 min-w-0 flex-1 items-center gap-2 text-left" aria-label="Rozwiń odtwarzacz" onClick={()=>p.setMode("full")}>
            <PodcastArtwork episode={e} className="h-10 w-10 shrink-0 rounded-lg object-cover sm:h-12 sm:w-12"/>
            <span className="min-w-0"><span className="block truncate text-sm font-medium">{e.title}</span><span className="block truncate text-xs tabular-nums text-[#c5beb0]">{p.busy?"Ładowanie…":timeLabel(p.time)+" / "+timeLabel(p.duration)}</span></span>
          </button>
          {playButton}
          {p.queue.length>0 && <button type="button" aria-label="Następny" onClick={p.next} className={iconButton+" hidden sm:flex"}><SkipForward size={18}/></button>}
          <button type="button" className={iconButton} aria-label="Schowaj odtwarzacz" onClick={()=>p.setMode("small")}><Minimize2 size={17}/></button>
          <button type="button" className={iconButton} aria-label="Zakończ odtwarzanie" onClick={p.stop}><X size={19}/></button>
        </div>
        {p.error && <p role="status" className="px-3 pb-2 text-sm text-gold">{p.error}</p>}
      </div> : <div className="pointer-events-auto mx-auto max-h-[85dvh] max-w-lg overflow-y-auto rounded-3xl border border-gold/30 bg-surface-deep p-4 shadow-2xl sm:p-6">
        <div className="flex items-center justify-between gap-2">
          <button type="button" className={iconButton} aria-label="Zmniejsz odtwarzacz" onClick={()=>p.setMode("mini")}><ChevronDown/></button>
          <span className="flex-1 text-center text-sm text-gold">Głos TnB</span>
          <button type="button" className={iconButton} aria-label="Schowaj odtwarzacz" onClick={()=>p.setMode("small")}><Minimize2 size={16}/></button>
          <button type="button" className={iconButton} aria-label="Zakończ odtwarzanie" onClick={p.stop}><X size={19}/></button>
        </div>
        <PodcastArtwork episode={e} className="mx-auto my-4 aspect-square w-36 rounded-2xl object-cover shadow-xl sm:w-48" />
        <Link to="/podcast/$slug" params={{ slug:e.slug }} onClick={()=>p.setMode("mini")} className="mx-auto block max-w-sm text-center text-lg font-semibold leading-snug">{e.title}</Link>
        <div className="mt-1">{progress}<div className="flex justify-between text-xs tabular-nums text-muted-foreground"><span>{timeLabel(p.time)}</span><span>{p.duration ? timeLabel(p.duration) : "--:--"}</span></div></div>
        {p.error && <p role="status" className="mt-2 text-sm text-gold">{p.error}</p>}
        <>
          <div className="mt-4 flex items-center justify-center gap-5">
            <button type="button" className={iconButton} disabled={!p.duration} aria-label="Cofnij 15 sekund" onClick={() => p.seek(p.time - 15)}><RotateCcw className="h-4 w-4" /><span className="text-xs">15</span></button>
            {playButton}
            <button type="button" className={iconButton} disabled={!p.duration} aria-label="Przewiń 30 sekund" onClick={() => p.seek(p.time + 30)}><span className="text-xs">30</span><RotateCw className="h-4 w-4" /></button>
          </div>
          <div className="mt-3 flex justify-center"><FavoriteButton episode={e} label /></div>
          <div className="mt-4 flex flex-wrap items-center justify-between gap-2">
            <label className="flex items-center gap-2 text-xs text-muted-foreground">Prędkość <select aria-label="Prędkość odtwarzania" className="rounded border border-border bg-background p-2 text-foreground" value={p.speed} onChange={(event) => p.setSpeed(Number(event.target.value))}>{[0.75,1,1.25,1.5,2].map((s) => <option key={s} value={s}>{s}×</option>)}</select></label>
            {!!p.queue.length && <button type="button" onClick={p.next} className="inline-flex min-h-11 items-center gap-2 rounded-lg border border-border px-3 text-xs hover:text-gold"><SkipForward className="h-4 w-4" /> Następny</button>}
          </div>
          <div ref={setSlot}/>
          <label className="mt-3 flex flex-wrap items-center justify-between gap-2 border-t border-border pt-3 text-sm">Wyłącznik czasowy
            <select aria-label="Wyłącznik czasowy" className="min-h-11 rounded-lg bg-background px-2" value={p.sleep>0?"active":String(p.sleep)} onChange={event=>{const n=Number(event.target.value);p.setSleep(n>0?Date.now()+n*60000:n);}}>
              <option value="0">Wyłączony</option><option value="-1">Po tym nagraniu</option>
              {[10,20,30,60].map(n=><option key={n} value={n}>{n} min</option>)}
              {p.sleep>0 && <option value="active" disabled>Do {new Date(p.sleep).toLocaleTimeString("pl-PL",{hour:"2-digit",minute:"2-digit"})}</option>}
            </select>
          </label>
          {!!p.queue.length && <div className="mt-4 border-t border-border pt-3"><p className="flex items-center gap-2 text-xs text-gold"><ListMusic className="h-4 w-4" /> Następne w kolejce</p><ol className="mt-2 space-y-2">{p.queue.slice(0,5).map((item) => <li key={item.id} className="truncate text-sm text-muted-foreground">{item.title}</li>)}</ol></div>}
        </>
      </div>}
    </aside>
    <FloatingPlayer slot={slot}/>
  </>;
}

export function FavoriteButton({episode, label = false}: {episode: PublicEpisode; label?: boolean}) {
  const {favorites,toggleFavorite} = usePodcastPlayback();
  const marked = favorites.has(episode.id);
  const text = marked ? "Usuń z ulubionych" : "Dodaj do ulubionych";
  return <button type="button" className="inline-flex min-h-11 min-w-11 shrink-0 items-center justify-center gap-2 rounded-full text-sm text-gold hover:bg-gold/10"
    aria-label={text + " • " + episode.title} aria-pressed={marked} title={text} onClick={() => toggleFavorite(episode.id)}>
    <Heart className="h-5 w-5" fill={marked ? "currentColor" : "none"} />{label && text}
  </button>;
}
type PopupAPI = {requestWindow(options:{width:number;height:number}):Promise<Window>};

function FloatingPlayer({slot}:{slot:HTMLDivElement|null}) {
  const p = usePodcastPlayback();
  const api = (window as Window & {documentPictureInPicture?: PopupAPI}).documentPictureInPicture;
  const [popup,setPopup] = useState<Window|null>(null);
  const [failed,setFailed] = useState(false);
  const mounted = useRef(true);
  useEffect(()=>{
    mounted.current = true;
    return ()=>{mounted.current=false;};
  },[]);
  useEffect(()=>{
    if(!popup) return;
    const reset = ()=>setPopup(null);
    popup.addEventListener("pagehide",reset);
    return ()=>{popup.removeEventListener("pagehide",reset);popup.close();};
  },[popup]);
  if(!api || !p.episode || window.self!==window.top) return null;
  const open = async()=>{
    if(popup){setPopup(null);return;}
    try {
      const win=await api.requestWindow({width:362,height:178});
      if(!mounted.current){win.close();return;}
      win.document.title="Głos TnB";
      win.document.body.style.cssText="margin:0;background:#151513;color:#faf6ec;font:14px system-ui";
      setPopup(win);setFailed(false);
    } catch {setFailed(true);}
  };
  return <>
    {slot && createPortal(<div className="text-center">
      <button type="button" className="inline-flex min-h-11 items-center gap-2 text-sm text-gold" onClick={()=>void open()}><PictureInPicture2 size={18}/>{popup?"Zamknij okno":"Otwórz w małym oknie"}</button>
      {failed && <p role="status" className="text-sm">Przeglądarka nie otworzyła okna. Możesz nadal słuchać tutaj.</p>}
    </div>,slot)}
    {popup && createPortal(<div style={{padding:14}}>
      <style>{'button{background:#292822;color:#f6e5c4;border:0;border-radius:22px;min-width:42px;height:42px;font:inherit;cursor:pointer} button:disabled{opacity:.5} input{accent-color:#d6b466}'}</style>
      <div style={{display:"flex",alignItems:"center",gap:12}}>
        <img src={coverUrl(p.episode)??microphone} alt="" width="44" height="44" style={{borderRadius:8,objectFit:"cover"}}/>
        <div style={{minWidth:0}}><small style={{color:"#d6b466"}}>Głos TnB · {timeLabel(p.time)} / {timeLabel(p.duration)}</small>
        <div style={{whiteSpace:"nowrap",textOverflow:"ellipsis",overflow:"hidden"}}>{p.episode.title}</div></div>
      </div>
      <input type="range" min="0" max={p.duration||0} value={Math.min(p.time,p.duration)} disabled={!p.duration} aria-label="Pozycja nagrania" onChange={event=>p.seek(Number(event.target.value))} style={{width:"100%",margin:"10px 0"}}/>
      <div style={{display:"flex",justifyContent:"center",gap:10}}>
        <button aria-label="Cofnij 15 sekund" onClick={()=>p.seek(p.time-15)}>−15</button>
        <button disabled={p.busy} style={{background:"#d6b466",color:"#141414",padding:"0 16px"}} onClick={p.toggle}>{p.playing?"Pauza":"Odtwórz"}</button>
        <button aria-label="Przewiń 30 sekund" onClick={()=>p.seek(p.time+30)}>+30</button>
        {p.queue.length>0 && <button aria-label="Następny" onClick={p.next}><SkipForward size={15}/></button>}
        <button aria-label="Zakończ odtwarzanie" onClick={p.stop}><X size={15}/></button>
      </div>
      {p.error && <p role="status">{p.error}</p>}
    </div>,popup.document.body)}
  </>;
}
