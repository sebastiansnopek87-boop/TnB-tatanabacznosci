import { useState } from "react";
import { toast } from "sonner";
import { adminSavePage, type PageListItem } from "@/lib/api/pages";
import { initialLayout,layouts,studioSlug,targetFor } from "@/lib/studio";
import { newSection } from "@/lib/pages";
import { errMsg } from "@/components/admin/format";

export function StudioStart({pages,open}:{pages:PageListItem[];open:(id:string)=>void}) {
  const [busy,setBusy]=useState(false);
  const [title,setTitle]=useState("");
  const [slug,setSlug]=useState("");
  const [preset,setPreset]=useState("blank");
  async function create(name:string,address:string,path?:string) {
    if (busy) return;
    if (!path && (targetFor(address) || pages.some(p=>p.slug===address))) { toast.error("Ten adres jest zajęty. Wybierz inny.");return; }
    setBusy(true);
    try {
      const sections = path ? initialLayout(path,name) : preset==="blank" ? [] :
        [{...newSection("hero"),heading:name},newSection(preset==="story"?"text":"values"),newSection("cta")];
      const result = await adminSavePage({data:{id:null,system_key:null,title:name,slug:address,intro:"",seo_title:"",seo_description:"",sections}});
      open(result.id);
    } catch(e) { toast.error(errMsg(e)); } finally { setBusy(false); }
  }
  return <section className="my-5 rounded-xl border border-border bg-card p-4">
    <h2 className="font-display text-2xl">Kreator TnB</h2>
    <p className="mt-1 text-sm text-muted-foreground">Zacznij od szkicu. Zmiany zobaczą odwiedzający dopiero po publikacji.</p>
    <form className="my-4 grid gap-3 text-sm sm:grid-cols-2" onSubmit={e=>{e.preventDefault();void create(title.trim(),slug);}}>
      <label>Nazwa strony<input className="mt-1 block min-h-11 w-full rounded border bg-background px-3" required minLength={2} maxLength={200} value={title} onChange={e=>setTitle(e.target.value)}/></label>
      <label>Adres po /strony/<input className="mt-1 block min-h-11 w-full rounded border bg-background px-3" placeholder="np. dla-ojcow" pattern="[a-z0-9\-]+" required maxLength={120} value={slug} onChange={e=>setSlug(e.target.value.toLowerCase())}/></label>
      <select aria-label="Układ początkowy" className="min-h-11 rounded border bg-background px-3" value={preset} onChange={e=>setPreset(e.target.value)}>
        <option value="blank">Pusta strona</option><option value="story">Historia z otwarciem i zaproszeniem</option><option value="cards">Strona z kartami i zaproszeniem</option>
      </select>
      <button disabled={busy} className="min-h-11 rounded bg-gold px-3 font-semibold text-black">Utwórz szkic w kreatorze</button>
    </form>
    <details><summary className="cursor-pointer py-2 font-semibold text-gold">Menu i układy modułów</summary>
      <p className="mb-3 text-sm text-muted-foreground">W menu edytuj skróty. W modułach dodawaj sekcje nad lub pod właściwą zawartością. Widok w kreatorze pokazuje dodatki. Zachowaj adres układu, żeby pozostał podłączony. Opublikowane układy są publicznymi stronami CMS.</p>
      <div className="grid gap-2 sm:grid-cols-2">{layouts.map(([path,label])=>{
        const address=studioSlug(path), p=pages.find(row=>row.slug===address);
        return <button type="button" className="rounded border border-border p-3 text-left hover:border-gold" key={path} disabled={busy} onClick={()=>p ? open(p.id) : void create(label,address,path)}>
          {label}<span className="block text-xs text-gold">{p?"Edytuj układ":"Utwórz układ"}</span>
        </button>;
      })}</div>
    </details>
  </section>;
}
