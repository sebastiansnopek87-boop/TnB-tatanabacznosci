import { useEffect, useState } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { usePendingEdits } from "./usePendingEdits";
import { defaults, IntroPlayer } from "../tnb/EntryIntro";
import { usePlatformSettings } from "@/hooks/use-platform-settings";
import { saveIntro, previewIntro } from "@/lib/api/brand";
import type { EntryIntro } from "@/lib/platform-types";
import { Button } from "@/components/ui/button";

export function IntroEditor({canEdit}:{canEdit:boolean}) {
  const {data} = usePlatformSettings();
  const qc = useQueryClient();
  const saved = {...defaults,...data?.entry_intro};
  const [draft,setDraft] = useState<EntryIntro|null>(null);
  const c = draft ?? saved;
  const [file,setFile] = useState<File|null>(null);
  const [preview,setPreview] = useState<string|null>(null);
  const [busy,setBusy] = useState(false);
  const [error,setError] = useState("");
  usePendingEdits(!!draft || busy,"Animacja wejścia");
  useEffect(()=>()=>{ if (preview?.startsWith("blob:")) URL.revokeObjectURL(preview); },[preview]);
  function patch(changes:Partial<EntryIntro>) {
    setDraft({...c,...changes});
    setError("");
  }
  async function pick(f: File) {
    setBusy(true);
    const v = document.createElement("video");
    const url = URL.createObjectURL(f);
    try {
      if (!/\.mp4$/i.test(f.name) || f.type!=="video/mp4" || f.size>20971520) throw Error();
      await new Promise<void>((ok,fail)=>{
        const id = setTimeout(fail,6000);
        v.onloadedmetadata=()=>{clearTimeout(id);ok();};
        v.onerror=()=>{clearTimeout(id);fail();};
        v.preload="metadata";
        v.src=url;
      });
      if (!v.videoWidth || !(v.duration>0 && v.duration<=15)) throw Error();
      setFile(f);
      patch({kind:"video"});
    } catch {setError("Wybierz odtwarzalny plik MP4 do 20 MB i 15 sekund. Zalecany kodek H.264.");}
    finally {URL.revokeObjectURL(url); setBusy(false);}
  }
  async function run(test:boolean) {
    setError(""); setBusy(true);
    try {
      if (test) {
        setPreview(c.kind==="logo" ? "" : file ? URL.createObjectURL(file) : await previewIntro());
        return;
      }
      const result = await saveIntro(c,file);
      qc.setQueryData(["platform-settings-public"],{...data,entry_intro:result});
      setDraft(null);setFile(null);
      void qc.invalidateQueries({queryKey:["platform-settings-public"]});
      try {localStorage.setItem("tnb-brand-saved", String(Date.now()));} catch { /* private browsing */ }
      toast.success("Animacja wejścia zapisana.");
    } catch(e) {setError(e instanceof Error ? e.message : "Spróbuj ponownie.");}
    finally {setBusy(false);}
  }
  const blocked = c.kind==="video" && !file && !c.clip;
  return <section className="space-y-4 border border-border p-4 md:p-6">
    <h2 className="font-display text-xl">Animacja wejścia</h2>
    <p className="text-sm text-muted-foreground">W tej przeglądarce powitanie pojawi się raz przy pierwszej wizycie i osobno raz po pierwszym logowaniu na każde konto, zależnie od wybranego trybu. Odświeżenie strony go nie powtarza. Wyczyszczenie danych witryny resetuje powitanie. Przy ograniczeniu ruchu pojawi się krótkie, nieruchome powitanie.</p>
    <fieldset disabled={!canEdit || busy || !data} className="grid min-w-0 gap-4 sm:grid-cols-2 [&_label]:grid [&_label]:gap-2 [&_select]:w-full [&_select]:bg-background [&_select]:border [&_select]:p-2 [&_input]:w-full [&_input]:accent-primary">
      <label>Kiedy odtwarzać<select value={c.mode} onChange={e=>patch({mode:e.target.value as EntryIntro["mode"]})}>
        <option value="login">Po pierwszym logowaniu</option><option value="load">Przy pierwszej wizycie</option><option value="both">W obu przypadkach</option><option value="off">Wyłączona</option>
      </select></label>
      <label>Rodzaj animacji<select value={c.kind} onChange={e=>patch({kind:e.target.value as EntryIntro["kind"]})}>
        <option value="logo">Logo TnB ze światłem</option><option value="video">Własny film MP4</option>
      </select></label>
      {c.kind==="logo" ? <>
        <label>Powitanie<input className="border bg-background p-2" maxLength={64} value={c.greeting} onChange={e=>patch({greeting:e.target.value})}/>
          <small>Wpisz {"{imię}"}, aby użyć imienia z konta. Bez imienia pokażemy „Witaj w TnB”.</small></label>
        <label>Czas animacji · {c.seconds} s<input type="range" min="1.5" max="5" step="0.1" value={c.seconds} onChange={e=>patch({seconds:+e.target.value})}/></label>
        <label>Rozmiar logo · {c.size}%<input type="range" min="60" max="120" value={c.size} onChange={e=>patch({size:+e.target.value})}/></label>
        <label>Siła światła · {c.light}%<input type="range" min="0" max="100" value={c.light} onChange={e=>patch({light:+e.target.value})}/></label>
      </> : <>
        <label className="min-w-0 break-all">Film MP4 · do 20 MB i 15 s, bez dźwięku. Użyj materiału do publicznego wyświetlania.
          <input type="file" accept="video/mp4,.mp4" onChange={e=>{const f=e.target.files?.[0];e.target.value="";if(f)void pick(f);}}/>
          <small>{file?.name || (c.clip?"Zapisany film jest dostępny w podglądzie.":"Wybierz plik z urządzenia.")}</small></label>
        <label>Dopasowanie filmu<select value={c.fit} onChange={e=>patch({fit:e.target.value as EntryIntro["fit"]})}>
          <option value="contain">Pokaż cały film</option><option value="cover">Wypełnij ekran z przycięciem</option>
        </select></label>
      </>}
      <div className="flex flex-wrap gap-2 sm:col-span-2">
        <Button type="button" variant="outline" disabled={blocked} onClick={()=>run(true)}>Podgląd animacji</Button>
        <Button type="button" disabled={!draft || blocked} onClick={()=>run(false)}>Zapisz animację</Button>
        <Button type="button" variant="ghost" onClick={()=>{setFile(null);patch({...defaults,revision:c.revision,clip:c.clip});}}>Przywróć efekt TnB</Button>
        {draft && <Button type="button" variant="ghost" onClick={()=>{setDraft(null);setFile(null);setError("");}}>Cofnij zmiany animacji</Button>}
      </div>
    </fieldset>
    {busy && <p role="status">Przetwarzanie…</p>}
    {error && <p role="alert">{error}</p>}
    {preview!==null && <IntroPlayer config={c} src={preview} close={failed=>{setPreview(null);if(failed)setError("Nie można odtworzyć podglądu. Sprawdź plik.");}}/>}
  </section>;
}
