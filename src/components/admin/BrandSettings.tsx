import { LogoEditor, archiveName, type LogoTarget } from "./LogoEditor";
import { createMediaUpload, finalizeMediaUpload } from "@/lib/api/media";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { usePendingEdits } from "./usePendingEdits";
import { getPublicPlatformSettings } from "@/lib/api/platform";
import { useEffect, useRef, useState } from "react";
import { toast } from "sonner";
import { Copy, X } from "lucide-react";
import { brandImageUrl, getBrandSettings, saveBrandSettings, createBrandUpload, finalizeBrandUpload } from "@/lib/api/brand";
import { errMsg } from "./format";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Switch } from "@/components/ui/switch";
import logo from "@/assets/logo-384.webp";

// Branding = public data only: logo, favicon, og_image, header_image, header_size,
// site_name, slogan, show_slogan, public_title, public_description, site_url. Secrets stay in the secure store.
type Form = {
  logo: string; favicon: string; og_image: string; header_image: string;
  header_size: string; site_name: string; public_title: string; public_description: string; site_url: string;
  slogan: string; show_slogan: boolean;
};
const FORM_KEYS = ["logo", "favicon", "og_image", "header_image", "header_size", "site_name", "public_title", "public_description", "site_url"] as const;

function putFile(bucket: string, path: string, token: string, file: File) {
  const url = `${import.meta.env["VITE_SUPABASE_URL"]}/storage/v1/object/upload/sign/${bucket}/${path.split("/").map(encodeURIComponent).join("/")}?token=${encodeURIComponent(token)}`;
  return new Promise<void>((resolve, reject) => {
    const x = new XMLHttpRequest();
    x.open("PUT", url);
    x.setRequestHeader("content-type", file.type);
    x.setRequestHeader("x-upsert", "false");
    x.onload = () => (x.status >= 200 && x.status < 300 ? resolve() : reject(new Error(x.status === 413 ? "Plik jest za duży." : "Nie udało się przesłać pliku.")));
    x.onerror = () => reject(new Error("Brak połączenia z serwerem. Spróbuj ponownie."));
    x.send(file);
  });
}

function ImageField({ label, hint, accept, value, preview, busy, canEdit, onPick, onClear, edit }:
  { label: string; hint?: string; accept: string; value: string; preview: string | null; busy: boolean; canEdit: boolean; onPick: (f: File) => void; onClear: () => void; edit?: (src:string)=>void }) {
  const ref = useRef<HTMLInputElement>(null);
  const src = preview ?? brandImageUrl(value);
  return (
    <div className="space-y-2">
      <Label>{label}</Label>
      {hint && <p className="text-xs text-muted-foreground">{hint}</p>}
      <div className="flex flex-wrap items-center gap-3">
        <div className="flex h-24 w-32 shrink-0 items-center justify-center border border-border/60 bg-foreground/5 p-2">
          {src ? <img src={src} alt={label} className="max-h-full max-w-full object-contain" /> : <span className="text-xs text-muted-foreground">Brak</span>}
        </div>
        <div className="flex min-w-32 flex-1 flex-wrap gap-2">
          {canEdit && edit && src && !value.endsWith(".ico") && <Button type="button" disabled={busy} onClick={()=>edit(src)} aria-label={"Edytuj – "+label}>Edytuj znak</Button>}
          {canEdit && <Button type="button" variant="outline" disabled={busy} onClick={() => ref.current?.click()}>{busy ? "Przesyłanie…" : "Wybierz plik"}</Button>}
          {canEdit && value && <Button type="button" variant="outline" disabled={busy} onClick={onClear} aria-label={`Usuń ${label}`}><X className="h-4 w-4" />Usuń</Button>}
          <input ref={ref} type="file" disabled={!canEdit || busy} accept={accept} className="hidden" aria-label={`Plik: ${label}`} onChange={(e) => { const f = e.target.files?.[0]; if (f) onPick(f); if (ref.current) ref.current.value = ""; }} />
        </div>
      </div>
    </div>
  );
}

export function BrandSettings({ canEdit }: { canEdit: boolean }) {
  const qc = useQueryClient();
  const { data, error } = useQuery({ queryKey: ["admin-brand-settings"], queryFn: () => getBrandSettings() });
  const [f, setF] = useState<Form | null>(null);
  const [previews, setPreviews] = useState<Record<string, string>>({});
  const [busy, setBusy] = useState(false);
  const [saving, setSaving] = useState(false);

  const [editor,setEditor] = useState<LogoTarget|null>(null);
  const [problem, setProblem] = useState("");
  const [baseline, setBaseline] = useState<Form | null>(null);
  const local = useRef<Record<string,string>>({});
  useEffect(() => () => { Object.values(local.current).forEach(url => URL.revokeObjectURL(url)); }, []);
  const dirty = !!f && !!baseline && JSON.stringify(f) !== JSON.stringify(baseline);
  usePendingEdits(dirty || saving || busy || !!editor, "Wygląd marki");
  function read(settings: Record<string, string | boolean>) {
    const form = { slogan: typeof settings["slogan"] === "string" ? settings["slogan"] : "Ojcostwo to służba", show_slogan: settings["show_slogan"] !== false } as Form;
    for (const k of FORM_KEYS) {
      const value = settings[k];
      form[k] = typeof value === "string" ? value : "";
    }
    return form;
  }
  useEffect(() => {
    if (data && !dirty && !saving && !busy) {
      const next = read(data.settings);
      setF(next); setBaseline(next);
    }
  }, [data, dirty, saving, busy]);
  if (error && !f) return <p className="text-sm text-destructive">{errMsg(error)}</p>;
  if (!data || !f) return <p className="text-sm text-muted-foreground">Ładowanie…</p>;
  function preview(key: string, url?: string) {
    const old = local.current[key];
    if (old) URL.revokeObjectURL(old);
    if (url) local.current[key] = url;
    else delete local.current[key];
    setPreviews({ ...local.current });
  }
  const set = <K extends keyof Form>(k: K, v: Form[K]) => {
    if (v === "") preview(k);
    setProblem("");
    setF(old => old && ({ ...old, [k]: v }));
  };
  const header = f.header_image ? previews["header_image"] ?? brandImageUrl(f.header_image)
    : previews["logo"] ?? brandImageUrl(f.logo);
  const size = ({small:48,medium:92,large:112,very_large:132} as Record<string,number>)[f.header_size] ?? 92;

  async function upload(key: string, file: File, original?: File) {
    setBusy(true);
    try {
      const t = await createBrandUpload({ data: { name: file.name, type: file.type, size: file.size } });
      await putFile(t.bucket, t.path, t.token, file);
      await finalizeBrandUpload({ data: { path: t.path } });
      if (original) {
        const ext = original.type === "image/jpeg" ? "jpg" : original.type === "image/webp" ? "webp" : "png";
        const archive = await createMediaUpload({ data: {name:archiveName(t.path)+"."+ext,type:original.type,size:original.size} });
        await putFile(archive.bucket,archive.path,archive.token,original);
        await finalizeMediaUpload({data:{path:archive.path}});
        void qc.invalidateQueries({queryKey:["admin-media"]});
      }
      setF((p) => p ? { ...p, [key]: t.path } : p);
      preview(key, URL.createObjectURL(file)); setProblem("");
      toast.success("Plik gotowy. Zapisz zmiany, aby zastosować.");
    } catch (e) { if (original) throw e; toast.error(errMsg(e)); }
    finally { setBusy(false); }
  }

  async function onSave() {
    if (editor || !canEdit || !f || busy || saving || !dirty) return;
    setSaving(true); setProblem("");
    try {
      const before = read((await getBrandSettings()).settings);
      if (JSON.stringify(before) !== JSON.stringify(baseline) && JSON.stringify(before) !== JSON.stringify(f))
        throw new Error("Marka została zmieniona w innym oknie. Odśwież stronę przed ponowną edycją.");
      if (JSON.stringify(before) !== JSON.stringify(f)) await saveBrandSettings({ data: f });
      const [saved, site] = await Promise.all([getBrandSettings(), getPublicPlatformSettings()]);
      const actual = read(saved.settings);
      const expected = read({ ...f, ...Object.fromEntries(FORM_KEYS.map(k => [k, f[k].trim()])), slogan: f.slogan.trim() });
      if (JSON.stringify(actual) !== JSON.stringify(expected) ||
          JSON.stringify(read((site?.brand_settings ?? {}) as Record<string,string|boolean>)) !== JSON.stringify(expected))
        throw new Error("Odczyt po zapisie różni się od podglądu. Sprawdź ustawienia marki.");
      qc.setQueryData(["admin-brand-settings"], saved);
      qc.setQueryData(["platform-settings-public"], site);
      setF(actual); setBaseline(actual);
      for (const key of Object.keys(local.current)) preview(key);
      void qc.invalidateQueries({ queryKey: ["admin-platform-settings"] });
      try { localStorage.setItem("tnb-brand-saved", String(Date.now())); } catch { /* private mode */ }
      toast.success("Zapis potwierdzony w ustawieniach publicznych.");
    } catch (e) {
      let text = errMsg(e);
      try { const p = JSON.parse((e as Error).message); if (Array.isArray(p)) text = p.map((i: { message: string }) => i.message).join(" · "); } catch { /* plain */ }
      setProblem(text); toast.error(text);
    } finally { setSaving(false); }
  }

  const ro = !canEdit || busy || saving;

  return (
    <form id="marka" onSubmit={e => { e.preventDefault(); void onSave(); }} className="space-y-6 border border-border/60 p-4 sm:p-5">
      <div>
        <h2 className="font-display text-xl font-semibold uppercase">Wygląd i tożsamość strony</h2>
        <p className="mt-1 text-xs text-muted-foreground">Logo, ikona przeglądarki, obraz udostępowania i dane widoczne publicznie. Zmieniać może tylko superadministrator. To wyłącznie dane publiczne — nie wpisuj tu haseł ani kluczy.</p>
      </div>

      {editor && <LogoEditor target={editor} close={()=>setEditor(null)} apply={(result,original)=>upload(editor.key,result,original)} />}
      <div className="grid gap-6 sm:grid-cols-2">
        <ImageField label="Logo strony" hint="Stopka, logowanie i strona przedpremierowa. Nagłówek może mieć osobny obraz. PNG, JPG, WEBP, maks. 2 MB."
          accept=".png,.jpg,.jpeg,.webp" value={f.logo} preview={previews["logo"] ?? null} busy={busy || saving} canEdit={canEdit}
          edit={src=>setEditor({key:"logo",src,path:f.logo})} onPick={file=>setEditor({key:"logo",src:file,path:""})} onClear={() => set("logo", "")} />
        <ImageField label="Ikona przeglądarki (favicon)" hint="Mały znak na karcie przeglądarki. Najlepiej kwadrat 64×64 lub 512×512. PNG albo ICO."
          accept=".png,.ico" value={f.favicon} preview={previews["favicon"] ?? null} busy={busy || saving} canEdit={canEdit}
          edit={src=>setEditor({key:"favicon",src,path:f.favicon})} onPick={(file) => void upload("favicon", file)} onClear={() => set("favicon", "")} />
        <ImageField label="Obraz udostępowania" hint="Pokazywany przy udostępnianiu linku w mediach społecznościowych. Zalecane proporcje 1200×630. PNG, JPG, WEBP."
          accept=".png,.jpg,.jpeg,.webp" value={f.og_image} preview={previews["og_image"] ?? null} busy={busy || saving} canEdit={canEdit}
          onPick={(file) => void upload("og_image", file)} onClear={() => set("og_image", "")} />
        <ImageField label="Obraz w nagłówku" hint="Opcjonalny znak w nagłówku zamiast logo. Rozmiar wybierasz poniżej."
          accept=".png,.jpg,.jpeg,.webp" value={f.header_image} preview={previews["header_image"] ?? null} busy={busy || saving} canEdit={canEdit}
          edit={src=>setEditor({key:"header_image",src,path:f.header_image})} onPick={file=>setEditor({key:"header_image",src:file,path:""})} onClear={() => set("header_image", "")} />
      </div>

      <div className="space-y-2 rounded-lg border border-border p-3">
        <p className="text-xs uppercase tracking-wider text-gold">Podgląd nagłówka na telefonie</p>
        <div className="flex items-center gap-3"><img src={header ?? logo} width={Math.min(size,56)} height={Math.min(size,74)} className="shrink-0 object-contain" alt="Znak w nagłówku" />
          <div className="min-w-0 break-words font-display text-sm font-bold uppercase text-copper">{f.site_name || "Tata Na Baczności"}{f.show_slogan && <small className="block">{f.slogan}</small>}</div>
        </div>
        <p className="text-sm">{f.header_image ? "Osobny obraz zasłania logo w nagłówku. Zmiana logo nie zmieni tego obrazu." : "Nagłówek korzysta z głównego logo."}</p>
        {f.header_image && canEdit && <Button disabled={ro} type="button" variant="outline" onClick={() => set("header_image", "")}>Użyj logo także w nagłówku</Button>}
      </div>
      <div className="max-w-xs space-y-2">
        <Label htmlFor="hdr-size">Rozmiar obrazu w nagłówku</Label>
        <select id="hdr-size" className="h-9 w-full rounded-md border border-input bg-background px-2 text-sm" disabled={ro}
          value={f.header_size} onChange={(e) => set("header_size", e.target.value)}>
          <option value="">Domyślny</option>
          <option value="small">Mały</option>
          <option value="medium">Średni</option>
          <option value="large">Duży</option>
          <option value="very_large">Bardzo duży</option>
        </select>
      </div>

      <div className="space-y-3">
        <div className="space-y-2">
          <Label htmlFor="bs-slogan">Slogan marki</Label>
          <Input id="bs-slogan" disabled={ro} value={f.slogan} maxLength={200} onChange={(e) => set("slogan", e.target.value)} />
        </div>
        <div className="flex items-center justify-between gap-4">
          <Label htmlFor="bs-show-slogan">Pokaż slogan</Label>
          <Switch id="bs-show-slogan" disabled={ro} checked={f.show_slogan} onCheckedChange={(v) => set("show_slogan", v)} />
        </div>
      </div>

      <div className="space-y-2">
        <h3 className="text-sm font-semibold uppercase tracking-wide text-gold">SEO strony głównej</h3>
        <p className="text-xs text-muted-foreground">Tytuł i opis widoczne w wynikach wyszukiwania oraz przy udostępnianiu strony głównej. Podstrony zachowują własne tytuły i opisy.</p>
        <div className="space-y-2"><Label htmlFor="bs-name">Nazwa witryny (napis obok logo w lewym górnym rogu)</Label>
          <Input id="bs-name" disabled={ro} value={f.site_name} maxLength={200} onChange={(e) => set("site_name", e.target.value)} placeholder="Tata Na Baczności" />
          <p className="text-xs text-muted-foreground">Podgląd znaku i nazwy na komputerze</p>
          <div className="flex items-center gap-3 border border-border/60 bg-surface-deep p-3">
            <img src={header ?? logo} alt="" style={{ width: size, height: size }} className="shrink-0 object-contain" />
            <span className="min-w-0 break-words text-copper font-display text-[1.45rem] font-bold uppercase">{f.site_name || "Tata Na Baczności"}</span>
          </div></div>
        <div className="space-y-2"><Label htmlFor="bs-title">Publiczny tytuł strony głównej</Label>
          <Input id="bs-title" disabled={ro} value={f.public_title} maxLength={200} onChange={(e) => set("public_title", e.target.value)} placeholder="np. Tata Na Baczności — Ojcostwo to służba" /></div>
        <div className="space-y-2"><Label htmlFor="bs-desc">Publiczny opis strony głównej</Label>
          <Textarea id="bs-desc" disabled={ro} rows={3} maxLength={2000} value={f.public_description} onChange={(e) => set("public_description", e.target.value)} placeholder="Krótki opis widoczny w wyszukiwarkach…" /></div>
      </div>

      <div className="space-y-2">
        <Label htmlFor="bs-url">Publiczny adres witryny</Label>
        <div className="flex max-w-xl gap-2">
          <Input id="bs-url" disabled={ro} value={f.site_url} maxLength={500} onChange={(e) => set("site_url", e.target.value)} placeholder="https://…" />
          <Button type="button" variant="outline" disabled={!f.site_url} onClick={async () => { try { await navigator.clipboard.writeText(f.site_url); toast.success("Adres skopiowany."); } catch { toast.error("Nie udało się skopiować adresu."); } }} aria-label="Skopiuj publiczny adres">
            <Copy className="h-4 w-4" />Kopiuj
          </Button>
        </div>
        <p className="text-xs text-muted-foreground">Adres używany przy udostępnianiu linków. Publikacja i własna domena to osobne decyzje.</p>
      </div>

      {canEdit && <div className="sticky bottom-0 z-10 space-y-2 border-t border-gold/40 bg-background py-3">
        {problem && <p role="alert" className="text-sm text-destructive">{problem}</p>}
        <p role="status" className="text-sm">{busy ? "Trwa przesyłanie pliku…" : dirty ? "Niezapisane zmiany marki" : "Wyświetlasz zapisaną wersję marki"}</p>
        <div className="flex flex-wrap gap-2">
          <Button type="submit" disabled={ro || !dirty}>{saving ? "Sprawdzam zapis…" : "Zapisz wygląd marki"}</Button>
          {dirty && <Button type="button" variant="outline" disabled={ro} onClick={() => {
            for (const key of Object.keys(local.current)) preview(key);
            setF(baseline); setProblem("");
          }}>Cofnij zmiany</Button>}
        </div>
        {dirty && <p className="text-xs text-muted-foreground">Zapis zastępuje poprzednie pliki marki.</p>}
      </div>}
      {!canEdit && <p className="border border-gold/50 p-3 text-sm">Tryb podglądu. Zmieniać ustawienia marki może tylko superadministrator.</p>}
    </form>
  );
}
