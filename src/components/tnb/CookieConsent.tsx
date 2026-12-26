import { useEffect, useRef, useState, useSyncExternalStore, type ReactNode } from "react";
import { Cookie, X } from "lucide-react";
import { toast } from "sonner";
import { choose, defaults, observeChoices, snapshot, subscribe, type Choices } from "@/lib/cookie-preferences";

const eventName = "tnb:cookie-settings";
const options = [
  ["youtube", "YouTube", "Filmy i miniatury. Google otrzyma m.in. Twój adres IP i może korzystać z pamięci przeglądarki."],
  ["instagram", "Instagram", "Miniatury rolek. Przy ich pobraniu Meta otrzyma m.in. Twój adres IP."],
  ["fonts", "Czcionki Google", "Google otrzyma adres IP przy pobieraniu krojów pisma. Bez zgody użyjemy czcionek urządzenia."],
  ["progress", "Wznawianie podcastów", "Zapamiętuje miejsce odsłuchu na tym urządzeniu. Wyłączenie usuwa lokalny postęp. Ulubione i synchronizacja z kontem działają osobno."],
] as const;
const action = "min-h-12 rounded-lg border border-[#cba468] px-3 py-2 text-sm font-medium text-[#ffdfaa] hover:bg-[#443527] focus-visible:outline focus-visible:outline-offset-2";
const panel = "border border-[#66513a] bg-[#1b1916] text-[#faf6ee] shadow-2xl rounded-2xl";
export function useChoices() {
  return useSyncExternalStore(subscribe, snapshot, () => null) ?? defaults;
}
export function CookieSettings({ children = "Ustawienia cookies" }: { children?: ReactNode }) {
  return <button type="button" className="min-h-11 text-sm text-[#dcb77f] underline underline-offset-4" onClick={()=>window.dispatchEvent(new Event(eventName))}>{children}</button>;
}
export function YoutubeConsent({children}: {children: ReactNode}) {
  const choices = useChoices();
  if (choices.youtube) return <>{children}</>;
  return <div className="flex aspect-video w-full flex-col items-center justify-center overflow-auto rounded-lg bg-black/70 p-3 text-center text-sm text-white">
    <p>Aby obejrzeć film, włącz YouTube w ustawieniach cookies.</p>
    <CookieSettings />
  </div>;
}
export function CookieConsent({ path }: {path: string}) {
  const selected = useSyncExternalStore(subscribe, snapshot, () => null);
  const [draft,setDraft] = useState<Choices>(defaults);
  const dialog = useRef<HTMLDialogElement>(null);
  useEffect(observeChoices, []);
  useEffect(()=>{
    function open() {
      setDraft(snapshot() ?? defaults);
      dialog.current?.showModal();
      if (dialog.current) dialog.current.scrollTop = 0;
    }
    window.addEventListener(eventName,open);
    return ()=>window.removeEventListener(eventName,open);
  },[]);
  useEffect(()=>{
    if (!selected?.fonts) return;
    const link = document.createElement("link");
    link.rel="stylesheet";
    link.href="https://fonts.googleapis.com/css2?family=Cormorant+Garamond:wght@300;400;500;600;700&family=Jost:wght@300;400;500;600&display=swap";
    document.head.appendChild(link);
    return ()=>link.remove();
  },[selected?.fonts]);
  function save(value: Choices) {
    const stored = choose(value);
    dialog.current?.close();
    if (!stored) toast.info("Pamięć przeglądarki jest zablokowana. Wybór obowiązuje do odświeżenia strony.");
  }
  const buttons = <>
    <button type="button" className={action} onClick={()=>save(defaults)}>Tylko niezbędne</button>
    <button type="button" className={action} onClick={()=>save({fonts:true,youtube:true,instagram:true,progress:true})}>Akceptuję wszystkie</button>
  </>;
  const links = <span className="flex flex-wrap gap-x-4 text-xs leading-7 text-[#e2c99e]">
    <a className="underline" href="/polityka-cookies" target="_blank" rel="noopener noreferrer">Polityka cookies</a>
    <a className="underline" href="/polityka-prywatnosci" target="_blank" rel="noopener noreferrer">Polityka prywatności</a>
  </span>;
  return <>
    {!selected && !/^\/(admin|auth|reset-password|polityka-cookies|polityka-prywatnosci|api)(\/|$)/.test(path) &&
      <div role="region" aria-labelledby="cookie-title" className={panel+" fixed inset-x-2 bottom-[max(0.5rem,env(safe-area-inset-bottom))] z-[100] mx-auto max-h-[85dvh] max-w-4xl overflow-auto p-4 sm:inset-x-5 sm:bottom-5 sm:p-6"}>
        <h2 id="cookie-title" className="flex items-center gap-2 text-xl font-semibold"><Cookie size={22} aria-hidden="true" className="text-[#dcb77f]"/> Cookies i Twoja prywatność</h2>
        <p className="mt-2 text-sm leading-relaxed text-[#e1dbd1]">Niezbędna pamięć przeglądarki umożliwia m.in. logowanie. Za Twoją zgodą załadujemy YouTube, miniatury z Instagrama i czcionki Google oraz zapamiętamy postęp podcastów na tym urządzeniu.</p>
        <p className="mt-1 text-sm text-[#d3cbc0]">Wybór zapisujemy na 180 dni. Możesz go zmienić w ustawieniach cookies.</p>
        {links}
        <div className="mt-3 grid gap-2 sm:grid-cols-3">{buttons}<CookieSettings>Dostosuj wybór</CookieSettings></div>
      </div>}
    <dialog ref={dialog} aria-labelledby="choice-title" className={panel+" fixed inset-0 m-auto max-h-[88dvh] w-[min(94vw,36rem)] overflow-auto overscroll-contain p-0 backdrop:bg-black/70"}>
      <div className="flex items-center justify-between gap-2 px-5 pt-4">
        <h2 id="choice-title" className="text-xl font-semibold">Ustawienia cookies</h2>
        <button type="button" className="grid size-11 shrink-0 place-items-center" aria-label="Zamknij bez zmian" onClick={()=>dialog.current?.close()}><X size={20}/></button>
      </div>
      <div className="px-5 pb-5 text-sm">
        <p className="mb-2 leading-relaxed text-[#e1dbd1]">Niezbędne funkcje są zawsze aktywne. Obejmują sesję logowania, powrót po logowaniu i zapis Twojego wyboru na 180 dni. Możesz cofnąć zgodę w każdej chwili.</p>
        {options.map(([id,label,description])=><label key={id} className="flex cursor-pointer items-start gap-4 border-t border-white/15 py-3">
          <span className="flex-1"><strong>{label}</strong><span className="mt-1 block leading-relaxed text-[#d3cbc0]">{description}</span></span>
          <input type="checkbox" className="mt-1 size-6 shrink-0 accent-[#dcb77f]" checked={draft[id]} onChange={e=>setDraft({...draft,[id]:e.target.checked})}/>
        </label>)}
        {links}
        <div className="mt-3 grid gap-2 sm:grid-cols-2">{buttons}
          <button type="button" className="min-h-12 rounded-lg bg-[#dcb77f] px-3 font-semibold text-black sm:col-span-2" onClick={()=>save(draft)}>Zapisz wybór</button>
        </div>
      </div>
    </dialog>
  </>;
}
