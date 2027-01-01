import { CellDrop, cells, pack, widgets, tile, container, type Widget } from "../Widgets";
import { CellTools } from "./CellTools";
import { useQueryClient } from "@tanstack/react-query";
import { studioMenu, targetFor } from "@/lib/studio";
import { LayoutTools, ResizeHandle, StudioView } from "../StudioLayout";
import { MenuTools } from "./MenuTools";
import { Appearance } from "../Appearance";
import { usePendingEdits } from "@/components/admin/usePendingEdits";
import { useCallback, useEffect, useRef, useState } from "react";
import { toast } from "sonner";
import {
  ArrowDown, ArrowUp, BookmarkPlus, Copy, Eye, EyeOff, GripVertical, History, Info, Layers, LayoutGrid, Monitor, PanelLeft, PanelRight,
  Redo2, Search, Smartphone, Tablet, Trash2, Undo2, X,
} from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Checkbox } from "@/components/ui/checkbox";
import { isLegalKey } from "@/lib/legal-pages";
import { legalDigest } from "@/lib/legal-approval";
import { errMsg } from "@/components/admin/format";
import { PageView, type Sel } from "@/components/pages/PageView";
import {
  getPublicPage, adminCreatePageUpload, adminGetPage, adminStartHomeDraft, adminListVersions, adminPageImageUrls, adminPublishDraft, adminRestoreVersion, adminSaveDraft,
} from "@/lib/api/pages";
import { isHomeKind, SECTION_KINDS, SYSTEM_PAGES, newSection, normalizeSections, pagePath, type PageDraft, type PageSection, type PageVersion, type SectionKind } from "@/lib/pages";
import { Frame } from "./Frame";
import { HomeInspector } from "./HomeInspector";
import { PreviewContext, type PreviewViewer } from "@/hooks/preview-viewer";
import { HOME_FIELDS, homeDefaultSections, newHomeSection, usableHome } from "@/lib/home-content";
import { SaveTemplateDialog, TemplatesPanel, useTemplates } from "./Templates";
import { adminInstantiateTemplate, type BuilderTemplate } from "@/lib/api/templates";
import { Inspector, PagePanel } from "./Inspector";
import { BLOCKS, CATEGORIES, COVERAGE, canInsert, diffDrafts, findEmpty } from "./registry";

type Device = "desktop" | "tablet" | "phone";
const WIDTH: Record<Device, number | null> = { desktop: null, tablet: 820, phone: 390 };
let dragTpl: BuilderTemplate | null = null; // template being dragged from "Moje szablony"
let dragWidget:Widget|null=null;
let dragKind: SectionKind | null = null; // native DnD across the preview iframe (same JS realm)

const pick = (p: PageDraft): PageDraft => ({ slug: p.slug, title: p.title, intro: p.intro, sections: normalizeSections(p.sections), seo_title: p.seo_title ?? "", seo_description: p.seo_description ?? "" });
const same = (a: PageDraft, b: PageDraft) => JSON.stringify(a) === JSON.stringify(b);

export function VisualBuilder({ id, onClose, onFormView }: { id: string; onClose: () => void; onFormView: () => void }) {
  const getFn = adminGetPage; const saveFn = adminSaveDraft; const pubFn = adminPublishDraft;
  const verFn = adminListVersions; const restoreFn = adminRestoreVersion;
  const upFn = adminCreatePageUpload; const urlsFn = adminPageImageUrls;

  const [meta, setMeta] = useState<{ system_key: string | null; status: string; live: PageDraft } | null>(null);
  const [d, setD] = useState<PageDraft | null>(null);
  const [past, setPast] = useState<PageDraft[]>([]); const [future, setFuture] = useState<PageDraft[]>([]);
  const last = useRef({ key: "", t: 0 });
  const [sel, setSel] = useState<Sel | null>(null);
  const cache=useQueryClient();
  const [panels,setPanels]=useState({left:290,right:320});
  function splitter(side:"left"|"right"){
    const resize=(n:number)=>setPanels(old=>({...old,[side]:Math.min(440,Math.max(260,n))}));
    return <div role="separator" aria-label={side==="left"?"Szerokość biblioteki":"Szerokość ustawień"} aria-orientation="vertical" aria-valuenow={panels[side]} aria-valuemin={260} aria-valuemax={440}
      tabIndex={0} className="z-20 hidden w-2 shrink-0 cursor-col-resize touch-none bg-border/50 hover:bg-gold focus:bg-gold lg:block"
      onKeyDown={e=>{if(e.key==="ArrowLeft"||e.key==="ArrowRight"){e.preventDefault();resize(panels[side]+(e.key==="ArrowRight"?10:-10)*(side==="left"?1:-1));}}}
      onPointerDown={e=>e.currentTarget.setPointerCapture(e.pointerId)}
      onPointerMove={e=>{if(e.currentTarget.hasPointerCapture(e.pointerId))resize(side==="left"?e.clientX:window.innerWidth-e.clientX);}}/>;
  }
  const [device, setDevice] = useState<Device>("desktop");
  const [viewer, setViewer] = useState<PreviewViewer>("guest");
  const [left, setLeft] = useState<"elements" | "structure" | null>("elements");
  const [rightOpen, setRightOpen] = useState(true);
  const [q, setQ] = useState("");
  const [widget,setWidget]=useState<Widget|null>(null);
  const [placing, setPlacing] = useState<SectionKind | null>(null);
  const [placingTpl, setPlacingTpl] = useState<BuilderTemplate | null>(null);
  const [saveTpl, setSaveTpl] = useState(false);
  const tpl = useTemplates();
  const [saveState, setSaveState] = useState<{ dirty: boolean; at: string | null; err: string | null; busy: boolean }>({ dirty: false, at: null, err: null, busy: false });
  const [urls, setUrls] = useState<Record<string, string>>({});
  const [overflow, setOverflow] = useState<number[]>([]);
  const [modal, setModal] = useState<null | "history" | "coverage" | "publish">(null);
  const [legalConfirmation, setLegalConfirmation] = useState<string | null>(null);
  const [versions, setVersions] = useState<PageVersion[] | null>(null);
  const [preview, setPreview] = useState<PageVersion | null>(null);
  const onOverflow = useCallback((b: number[]) => setOverflow((o) => (o.join() === b.join() ? o : b)), []);
  const [collapsed, setCollapsed] = useState<Record<string, boolean>>({});

  const startHomeFn = adminStartHomeDraft;
  const [reload, setReload] = useState(0);
  async function startHome() {
    if (!d) return;
    if (!confirm("Utworzyć szkic z obecnej strony głównej? Poprzedni szkic zostanie zachowany w historii wersji, strona publiczna się nie zmieni.")) return;
    try {
      await startHomeFn({ data: { id, draft: { ...d, title: d.title || "Strona główna", sections: homeDefaultSections() } } });
      toast.success("Utworzono szkic z obecnej strony głównej."); setD(null); setReload((n) => n + 1);
    } catch (e) { toast.error(errMsg(e)); }
  }
  useEffect(() => {
    let live = true;
    getFn({ data: { id } }).then((p) => {
      if (!live) return;
      const pub = pick(p);
      setMeta({ system_key: p.system_key, status: p.status ?? "draft", live: pub });
      setD(p.draft ? { ...pub, ...pick({ ...pub, ...p.draft }) } : pub);
      setSaveState((s) => ({ ...s, at: p.draft_updated_at }));
      if (typeof window !== "undefined" && window.innerWidth < 1024) { setDevice(window.innerWidth<640?"phone":"tablet");setLeft(null); setRightOpen(false); }
    }).catch((e) => { toast.error(errMsg(e)); onClose(); });
    return () => { live = false; };
  }, [id, reload]);

  const names = (d?.sections ?? []).flatMap((s) => [s.image, ...s.items.map((it) => it.image)]).filter((n): n is string => !!n && !n.startsWith("asset:"));
  useEffect(() => {
    const missing = names.filter((n) => !urls[n]);
    if (missing.length) urlsFn({ data: { id, names: missing } }).then((u) => setUrls((o) => ({ ...o, ...u }))).catch(() => {});
  }, [names.join(",")]);

  // Every edit goes through change(): undo history (typing coalesced per field) + autosave flag.
  const change = useCallback((fn: (o: PageDraft) => PageDraft, key = Math.random().toString()) => {
    setD((o) => {
      if (!o) return o;
      const n = fn(o);
      const now = Date.now();
      if (!(last.current.key === key && now - last.current.t < 1200)) { setPast((p) => [...p.slice(-80), o]); setFuture([]); }
      last.current = { key, t: now };
      return n;
    });
    revision.current++; setSaveState((s) => ({ ...s, dirty: true, err: null }));
  }, []);
  const setSections = (fn: (s: PageSection[]) => PageSection[], key?: string) => change((o) => ({ ...o, sections: fn(o.sections) }), key);
  const undo = () => { if (!past.length || !d) return; setFuture((f) => [d, ...f]); setD(past[past.length - 1]!); setPast((p) => p.slice(0, -1)); last.current.key = ""; revision.current++; setSaveState((s) => ({ ...s, dirty: true, err: null })); };
  const redo = () => { if (!future.length || !d) return; setPast((p) => [...p, d]); setD(future[0]!); setFuture((f) => f.slice(1)); last.current.key = ""; revision.current++; setSaveState((s) => ({ ...s, dirty: true, err: null })); };
  const undoRef = useRef({ undo, redo }); undoRef.current = { undo, redo };
  useEffect(() => {
    const h = (e: KeyboardEvent) => {
      const t = e.target as HTMLElement;
      if (!(e.ctrlKey || e.metaKey) || e.key.toLowerCase() !== "z" || t.closest("input,textarea,select")) return;
      e.preventDefault(); if (e.shiftKey) undoRef.current.redo(); else undoRef.current.undo();
    };
    window.addEventListener("keydown", h); return () => window.removeEventListener("keydown", h);
  }, []);

  const [preparing, setPreparing] = useState(false);
  const revision = useRef(0);
  const writing = useRef(false);
  usePendingEdits(saveState.dirty || saveState.busy, "Szkic strony");
  const save = useCallback(async (version: boolean) => {
    if (!d || writing.current) return false;
    writing.current = true;
    const atStart = revision.current;
    setSaveState((s) => ({ ...s, busy: true }));
    try {
      const r = await saveFn({ data: { id, draft: d, version } });
      const changed = revision.current !== atStart;
      setSaveState({ dirty: changed, at: r.savedAt, err: null, busy: false });
      if (changed) return false;
      if (version) toast.success("Zapisano wersję roboczą. Strona publiczna bez zmian.");
      return true;
    } catch (e) { setSaveState((s) => ({ ...s, err: errMsg(e), busy: false })); if (version) toast.error(errMsg(e)); return false; }
    finally { writing.current = false; }
  }, [d, id]);
  // Autosave a few seconds after the last edit.
  useEffect(() => { if (!saveState.dirty || saveState.busy || saveState.err || modal) return; const t = setTimeout(() => save(false), 2500); return () => clearTimeout(t); }, [save, saveState.dirty, saveState.busy, saveState.err, modal]);
  async function exit(to: "list" | "form") {
    if (saveState.busy || (saveState.dirty && !(await save(false)))) return;
    if (d && meta && !same(d, meta.live)) toast.message("Szkic zapisany — strona publiczna pozostaje bez zmian, dopóki nie klikniesz „Opublikuj”.");
    if (to === "list") onClose(); else onFormView();
  }
  async function companyText(key: "regulamin"|"polityka-prywatnosci") {
    const [lib,platform,cart] = await Promise.all([
      import("./legalDraft"),
      import("@/lib/api/platform").then(api=>api.getPlatformSettings()),
      key==="regulamin"?import("@/lib/api/basket").then(api=>api.catalog()):undefined
    ]);
    return lib.renderLegal(key,lib.legalIdentity(platform.settings,cart));
  }
  async function prepareLegal(refresh:boolean) {
    const key=meta?.system_key;
    if(!d || preparing || (key!=="regulamin" && key!=="polityka-prywatnosci"))return;
    if(!confirm(refresh?"Zaktualizować pierwszy akapit danych firmy i zachować pozostałe zmiany?":"Zastąpić bieżący szkic projektem TnB? Zmiana obejmie wszystkie sekcje i wstęp. Sprawdź dane rejestrowe, datę, terminy i faktyczne działanie usług przed zatwierdzeniem."))return;
    const start=revision.current;
    setPreparing(true);
    try {
      const blocks=await companyText(key);
      if(start!==revision.current) throw Error("Treść zmieniła się podczas pobierania danych. Spróbuj ponownie.");
      const first=blocks[0]!;
      const prev=d.sections[0];
      if(refresh && (!prev || prev.heading!==first.heading || prev.hidden)) throw Error("Nie rozpoznano pierwszej sekcji projektu. Sprawdź nagłówek i widoczność.");
      const sections=refresh?d.sections.map((s,i)=>i?s:{...s,body:first.body+[...s.body.split("\n").slice(1)].map(line=>"\n"+line).join("")}):blocks.map(block=>({...newSection("text"),...block}));
      change(o=>({...o,sections,intro:refresh?o.intro:""}));
      setLegalConfirmation(null); setSel({i:0,el:"section"}); setRightOpen(true);
      toast.success("Sprawdź szkic. W pierwszej sekcji dopisz w osobnym wierszu właściwy rejestr, organ rejestrowy i datę wejścia w życie.");
    } catch(e) {toast.error(e instanceof Error?e.message:"Nie pobrano danych firmy.");}
    finally {setPreparing(false);}
  }
  async function publish() {
    if (!d || !meta) return;
    if (targetFor(d.slug)?.[0]==="menu") {
      const links=studioMenu(d.sections);
      const total=d.sections.filter(s=>!s.hidden).reduce((n,s)=>n+s.items.length,0);
      if(!links.length || links.length!==total || d.sections.some(s=>!s.hidden && s.kind!=="home_quicknav")) {
        toast.error("Menu wymaga skrótów z nazwą i unikalnym adresem do modułu lub podstrony. Usuń inne sekcje.");return;
      }
    }
    const legal = isLegalKey(meta.system_key);
    const expectedDigest = legal ? await legalDigest(d) : undefined;
    if (legal && legalConfirmation !== JSON.stringify(d)) return;
    const key=meta.system_key;
    if ((key==="regulamin"||key==="polityka-prywatnosci") && d.sections[0]?.heading===(key==="regulamin"?"§ 1. Kto prowadzi TnB":"1. Kto odpowiada za dane")) {
      const start=revision.current;
      try {
        const [first]=await companyText(key);
        if(start!==revision.current || d.sections[0]?.hidden || first?.body.split("\n")[0]!==d.sections[0]?.body.split("\n")[0]) {
          setLegalConfirmation(null);
          toast.error("Sprawdź pierwszy akapit. Odśwież dane firmy i ponownie zatwierdź wersję.");return;
        }
      } catch(e) {toast.error(e instanceof Error?e.message:"Nie zweryfikowano danych firmy.");return;}
    }
    if (saveState.dirty && !(await save(false))) return;
    setSaveState((s) => ({ ...s, busy: true }));
    try {
      await pubFn({ data: { id, ...(legal && expectedDigest ? { legalConfirmed: true, expectedDigest } : {}) } });
      setMeta((m) => m && d ? { ...m, status: "published", live: d } : m);
      void cache.invalidateQueries({queryKey:["studio-layout"]});
      const live = await getPublicPage({ data: meta.system_key ? {key:meta.system_key} : {slug:d.slug} }).catch(() => null);
      const config=(sections:PageSection[])=>sections.filter(s=>!s.hidden).map(s=>[s.id,s.kind,Object.entries(s.settings??{}).sort(),s.items.map(t=>[t.title,t.body,t.href??"",t.image??""])]);
      const images = (sections: PageSection[]) => sections.filter(x => !x.hidden).flatMap(x => [x.image,...x.items.map(it => it.image)]).filter(Boolean);
      if (live?.id === id && JSON.stringify(config(live.sections))===JSON.stringify(config(d.sections)) && JSON.stringify(images(live.sections)) === JSON.stringify(images(d.sections)))
        toast.success("Publikacja potwierdzona. Układ, elementy i grafiki są zgodne ze szkicem.");
      else toast.warning("Zapisano publikację, ale nie potwierdzono jej w publicznym odczycie. Sprawdź stronę.");
      setModal(null);
    } catch (e) { toast.error(errMsg(e)); } finally { setSaveState((s) => ({ ...s, busy: false })); }
  }
  async function openHistory() {
    setModal("history"); setVersions(null); setPreview(null);
    try { setVersions(await verFn({ data: { id } })); } catch (e) { toast.error(errMsg(e)); }
  }
  async function restore(v: PageVersion) {
    if (!confirm("Przywrócić tę wersję do szkicu? Obecny szkic zostanie zapisany w historii, strona publiczna się nie zmieni.")) return;
    if (saveState.busy || !(await save(true))) return;
    try {
      const r = await restoreFn({ data: { id, versionId: v.id } });
      if (d) setPast((p) => [...p, d]);
      setD({ ...d!, ...r.draft, sections: normalizeSections(r.draft.sections) }); setSel(null); setModal(null);
      setSaveState((s) => ({ ...s, dirty: false, at: new Date().toISOString() }));
      toast.success("Przywrócono wersję do szkicu.");
    } catch (e) { toast.error(errMsg(e)); }
  }

  async function upload(i: number, file: File) {
    const target = d?.sections[i]?.id;
    setSaveState((s) => ({ ...s, busy: true }));
    try {
      const { path, token, name } = await upFn({ data: { id, type: file.type, size: file.size } });
      const { error } = await supabase.storage.from("page-images").uploadToSignedUrl(path, token, file, { contentType: file.type });
      if (error) throw new Error("Nie udało się wgrać zdjęcia.");
      setUrls((o) => ({ ...o, [name]: URL.createObjectURL(file) }));
      setSections((a) => a.map(s => (s.id === target ? { ...s, image: name } : s)));
      toast.message("Zdjęcie wymienione. Reszta treści sekcji została bez zmian.");
    } catch (e) { toast.error(errMsg(e)); } finally { setSaveState((s) => ({ ...s, busy: false })); }
  }

  async function uploadItem(i: number, k: number, file: File) {
    const target = d?.sections[i]?.id;
    setSaveState((s) => ({ ...s, busy: true }));
    try {
      const { path, token, name } = await upFn({ data: { id, type: file.type, size: file.size } });
      const { error } = await supabase.storage.from("page-images").uploadToSignedUrl(path, token, file, { contentType: file.type });
      if (error) throw new Error("Nie udało się wgrać zdjęcia.");
      setUrls((o) => ({ ...o, [name]: URL.createObjectURL(file) }));
      setSections((a) => a.map(s => (s.id === target ? { ...s, items: s.items.map((it, m) => (m === k ? { ...it, image: name } : it)) } : s)));
      toast.message("Zdjęcie wymienione.");
    } catch (e) { toast.error(errMsg(e)); } finally { setSaveState((s) => ({ ...s, busy: false })); }
  }

  const insert = (at: number, kind: SectionKind, item:Widget|null=widget) => {
    if ((d?.sections.length??0)>=40) {toast.error("Limit 40 sekcji na stronie.");return;}
    if(at===0 && d?.sections[0] && !canInsert(d.sections[0].kind,1)){toast.error("Wstaw poniżej otwarcia strony.");return;}
    if (!canInsert(kind, at)) { toast.error("Otwarcie strony można wstawić tylko na samej górze."); return; }
    setSections((a) => [...a.slice(0, at), item ? container(item) : kind==="home_quicknav" ? {...newSection(kind),items:[{title:"Głos TnB",body:"",href:"/podcast"}]} : isHomeKind(kind) ? newHomeSection(kind) : newSection(kind), ...a.slice(at)]);
    setSel({ i: at, el: item?"cell-0":"section" }); setWidget(null); setPlacing(null); setRightOpen(true);
  };
  // Templates are inserted as independent copies (new ids, own image files) — never linked.
  const insertTemplate = async (at: number, t: BuilderTemplate) => {
    setPlacingTpl(null);
    if (t.sections.length+(d?.sections.length??0)>40 || (at===0 && d?.sections[0] && !canInsert(d.sections[0].kind,1))) {toast.error("Sprawdź położenie otwarcia i limit 40 sekcji.");return;}
    if (t.sections.some((x, k) => !canInsert(x.kind, at + k))) { toast.error("Ten szablon zaczyna się od otwarcia strony — można go wstawić tylko na samej górze."); return; }
    try {
      const { sections } = await adminInstantiateTemplate({ data: { id: t.id, pageId: id } });
      setSections((a) => [...a.slice(0, at), ...normalizeSections(sections), ...a.slice(at)]);
      setSel({ i: at, el: "section" }); if (window.innerWidth >= 1024) setRightOpen(true);
      toast.success(`Wstawiono szablon „${t.name}” jako zwykłe elementy strony.`);
    } catch (e) { toast.error(errMsg(e)); }
  };
  const move = (from: number, to: number) => {
    if (to < 0 || !d || to >= d.sections.length || from === to) return;
    const order=d.sections.slice();
    order.splice(to,0,...order.splice(from,1));
    if(order.some((s,i)=>!canInsert(s.kind,i))) {toast.error("Otwarcie musi pozostać na początku.");return;}
    setSections((o) => { const a = [...o]; const [x] = a.splice(from, 1); a.splice(to, 0, x!); return a; });
    setSel({i:to,el:"section"});
  };
  const duplicate = (i: number) => { if(!d?.sections[i] || !canInsert(d.sections[i]!.kind,i+1) || d.sections.length>=40){toast.error("Nie można powielić tej sekcji.");return;} setSections((a) => [...a.slice(0, i + 1), { ...structuredClone(a[i]!), id: newSection().id }, ...a.slice(i + 1)]); setSel({ i: i + 1, el: "section" }); };
  const remove = (i: number) => { if (!confirm("Usunąć tę sekcję? Możesz to cofnąć przyciskiem „Cofnij”.")) return; setSections((a) => a.filter((_, j) => j !== i)); setSel(null); };
  const toggleHidden = (i: number) => setSections((a) => a.map((s, j) => (j === i ? { ...s, hidden: !s.hidden } : s)));

  const zone = (at: number) => {
    const active = placing ?? null;
    const ok = placingTpl ? placingTpl.sections.every((x, k) => canInsert(x.kind, at + k)) : active ? canInsert(active, at) : true;
    const label = placingTpl ? `szablon „${placingTpl.name}”` : active ? widget ? widgets[widget] : SECTION_KINDS[active] : "";
    return (
      <div data-zone="" className={`group relative flex items-center justify-center transition-all ${active || placingTpl ? "h-14" : "h-3 hover:h-10"}`}
        onDragOver={(e) => { if ((dragKind && canInsert(dragKind, at)) || (dragTpl && dragTpl.sections.every((x, k) => canInsert(x.kind, at + k)))) { e.preventDefault(); e.currentTarget.dataset["over"] = "1"; } }}
        onDragLeave={(e) => { delete e.currentTarget.dataset["over"]; }}
        onDrop={(e) => { e.preventDefault(); delete e.currentTarget.dataset["over"]; if (dragKind) insert(at, dragKind,dragWidget); else if (dragTpl) insertTemplate(at, dragTpl); dragKind = null; dragTpl = null; dragWidget=null; }}>
        <button type="button" onClick={() => (placingTpl ? ok && insertTemplate(at, placingTpl) : active ? ok && insert(at, active) : setLeft("elements"))}
          className={`z-10 border px-3 py-1 text-[0.65rem] uppercase tracking-[0.14em] ${active || placingTpl ? (ok ? "border-gold bg-gold text-primary-foreground" : "cursor-not-allowed border-border bg-card text-muted-foreground") : "border-gold/60 bg-background text-gold opacity-0 group-hover:opacity-100"}`}>
          {active || placingTpl ? (ok ? `Wstaw tutaj: ${label}` : "Tu nie można wstawić") : "+ Dodaj element"}
        </button>
        <span aria-hidden className={`absolute inset-x-0 top-1/2 h-px ${(active || placingTpl) && ok ? "bg-gold" : "bg-gold/30 opacity-0 group-hover:opacity-100"}`} />
      </div>
    );
  };

  if (!d || !meta) return <div className="fixed inset-0 z-50 flex items-center justify-center bg-background text-sm text-muted-foreground">Wczytywanie edytora…</div>;
  if (meta.system_key === "home" && !usableHome(d.sections)) return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-background p-6">
      <div className="max-w-lg space-y-4 border border-gold/50 bg-card p-6 text-sm">
        <h2 className="font-display text-xl font-semibold uppercase">Strona główna</h2>
        <p className="text-muted-foreground">Zapisany szkic używa starszego układu, którego strona publiczna nie wyświetla — dlatego edytor nie odpowiadał wyglądowi strony. Strona pod adresem / pokazuje obecnie wbudowaną treść.</p>
        <p className="text-muted-foreground">Utwórz nowy szkic z obecnej strony: każda sekcja będzie edytowalna. Poprzedni szkic zostanie zachowany w historii wersji. Nic nie zostanie opublikowane.</p>
        <div className="flex flex-wrap gap-2"><Button onClick={startHome}>Utwórz szkic z obecnej strony</Button><Button variant="outline" onClick={onClose}>Wróć</Button></div>
      </div>
    </div>
  );
  const unpublished = !same(d, meta.live) || meta.status !== "published";
  const system = meta.system_key ? SYSTEM_PAGES[meta.system_key] : null;
  const blocks = BLOCKS.filter((b) => (targetFor(d.slug)?.[0]==="menu" ? b.kind==="home_quicknav" : !isHomeKind(b.kind) || !isLegalKey(meta.system_key))).filter((b) => !q || (SECTION_KINDS[b.kind] + b.desc).toLowerCase().includes(q.toLowerCase()));
  const selSection = sel ? d.sections[sel.i] : undefined;
  const timeStr = saveState.at ? new Date(saveState.at).toLocaleTimeString("pl-PL", { hour: "2-digit", minute: "2-digit" }) : null;

  return (
    <div className="fixed inset-0 z-50 flex flex-col bg-background text-foreground">
      {/* Top bar */}
      <div className="flex flex-wrap items-center gap-2 border-b border-border/60 bg-card/60 px-3 py-2">
        <Button size="sm" variant="ghost" disabled={saveState.busy} onClick={() => exit("list")}>← Strony</Button>
        <Button size="icon" variant="ghost" aria-label="Panel elementów" onClick={() => {if(window.innerWidth<1024)setRightOpen(false);setLeft((l) => (l ? null : "elements"));}}><PanelLeft className="h-4 w-4" /></Button>
        <div className="min-w-0">
          <p className="truncate text-sm font-medium">{d.title || "(bez tytułu)"}</p>
          <p className="text-[0.65rem] uppercase tracking-wide text-muted-foreground">
            {saveState.busy ? "Zapisywanie…" : saveState.err ? <span className="text-destructive">Błąd zapisu: {saveState.err}</span> : saveState.dirty ? "Niezapisane zmiany…" : timeStr ? `Szkic zapisany ${timeStr}` : "Brak zmian"}
            {unpublished && <span className="ml-2 text-gold">· nieopublikowane zmiany</span>}
          </p>
        </div>
        <div className="mx-auto flex border border-border/60">
          {([["desktop", Monitor, "Komputer"], ["tablet", Tablet, "Tablet"], ["phone", Smartphone, "Telefon"]] as const).map(([k, I, l]) => (
            <button key={k} aria-label={l} title={l} onClick={() => setDevice(k)} className={`px-2.5 py-1.5 ${device === k ? "bg-gold text-primary-foreground" : "text-muted-foreground hover:text-foreground"}`}><I className="h-4 w-4" /></button>
          ))}
        </div>
        <div className="flex border border-border/60 text-[0.65rem] uppercase tracking-wide" role="group" aria-label="Podgląd jako">
          {([["guest", "Niezalogowany"], ["user", "Zalogowany"]] as const).map(([k, l]) => (
            <button key={k} aria-pressed={viewer === k} title="Symulacja widoku — nie zmienia Twojej sesji ani uprawnień" onClick={() => setViewer(k)} className={`px-2 py-1.5 ${viewer === k ? "bg-gold text-primary-foreground" : "text-muted-foreground hover:text-foreground"}`}>{l}</button>
          ))}
        </div>
        <Button size="icon" variant="ghost" aria-label="Cofnij" title="Cofnij (Ctrl+Z)" disabled={!past.length} onClick={undo}><Undo2 className="h-4 w-4" /></Button>
        <Button size="icon" variant="ghost" aria-label="Ponów" title="Ponów (Ctrl+Shift+Z)" disabled={!future.length} onClick={redo}><Redo2 className="h-4 w-4" /></Button>
        <Button size="icon" variant="ghost" aria-label="Historia wersji" title="Historia wersji" disabled={saveState.busy} onClick={openHistory}><History className="h-4 w-4" /></Button>
        <Button size="icon" variant="ghost" aria-label="Zasięg edytora" title="Co można edytować wizualnie" onClick={() => setModal("coverage")}><Info className="h-4 w-4" /></Button>
        {meta.system_key !== "home" && <Button size="sm" variant="ghost" className="hidden sm:inline-flex" disabled={saveState.busy} onClick={() => exit("form")}>Widok formularza</Button>}
        {(meta.system_key==="regulamin" || meta.system_key==="polityka-prywatnosci") && <>
          <Button size="sm" variant="outline" disabled={preparing||saveState.busy} onClick={()=>prepareLegal(false)}>Wstaw projekt TnB</Button>
          <Button size="sm" variant="outline" disabled={preparing||saveState.busy} onClick={()=>prepareLegal(true)}>Odśwież dane firmy</Button>
        </>}
        <Button size="sm" variant="outline" disabled={saveState.busy} onClick={() => save(true)}>Zapisz szkic</Button>
        <Button size="sm" disabled={saveState.busy} onClick={() => { setLegalConfirmation(null); setModal("publish"); }}>Opublikuj</Button>
        <Button size="icon" variant="ghost" aria-label="Panel ustawień" onClick={() => {if(window.innerWidth<1024)setLeft(null);setRightOpen((r) => !r);}}><PanelRight className="h-4 w-4" /></Button>
      </div>

      <div className="relative flex min-h-0 flex-1">
        {/* Left panel */}
        {left && (
          <aside style={{width:panels.left}} className="absolute inset-y-0 left-0 z-20 flex w-[290px] max-w-[85vw] flex-col border-r border-border/60 bg-card lg:static">
            <div className="flex border-b border-border/60">
              {([["elements", LayoutGrid, "Elementy"], ["structure", Layers, "Struktura"]] as const).map(([k, I, l]) => (
                <button key={k} onClick={() => setLeft(k)} className={`flex flex-1 items-center justify-center gap-1.5 py-2.5 text-xs uppercase tracking-wide ${left === k ? "border-b-2 border-gold text-gold" : "text-muted-foreground"}`}><I className="h-3.5 w-3.5" />{l}</button>
              ))}
              <button aria-label="Zwiń panel" className="px-2 text-muted-foreground lg:hidden" onClick={() => setLeft(null)}><X className="h-4 w-4" /></button>
            </div>
            <div className="min-h-0 flex-1 overflow-y-auto p-3">
              {left === "elements" ? (
                <>
                  <div className="relative"><Search className="absolute left-2 top-2.5 h-3.5 w-3.5 text-muted-foreground" /><Input className="h-8 pl-7 text-xs" placeholder="Szukaj elementu" value={q} onChange={(e) => setQ(e.target.value)} /></div>
                  <p className="mt-2 text-[0.7rem] leading-snug text-muted-foreground">Przeciągnij element na stronę albo kliknij go, a potem wskaż miejsce na podglądzie.</p>
                  {placing && <div className="mt-2 flex items-center justify-between border border-gold/60 p-2 text-xs text-gold">Wskaż miejsce: {widget?widgets[widget]:SECTION_KINDS[placing]}<button onClick={() => setPlacing(null)} aria-label="Anuluj"><X className="h-3.5 w-3.5" /></button></div>}
                  {!isLegalKey(meta.system_key) && targetFor(d.slug)?.[0]!=="menu" && <>
                    <h3 className="mt-4 text-sm text-gold">Elementy do łączenia</h3>
                    <p className="text-xs text-muted-foreground">Upuść na linię, aby utworzyć sekcję, lub na inny element w kontenerze.</p>
                    <div className="mt-2 grid grid-cols-2 gap-2">
                      {(Object.keys(widgets) as Widget[]).filter(k=>widgets[k].toLowerCase().includes(q.toLowerCase())).map(k=>
                        <button key={k} type="button" className="min-h-12 cursor-grab rounded border border-border p-2 text-sm hover:border-gold" draggable
                          onDragStart={e=>{dragWidget=k;dragKind="text";e.dataTransfer.setData("text/x-tnb-widget",k);}}
                          onDragEnd={()=>{dragWidget=null;dragKind=null;}}
                          onClick={()=>{setWidget(k);setPlacing("text");setPlacingTpl(null);if(window.innerWidth<1024)setLeft(null);}}>{widgets[k]}</button>)}
                    </div>
                  </>}
                  {CATEGORIES.map((c) => {
                    const list = blocks.filter((b) => b.cat === c);
                    if (!list.length) return null;
                    return (
                      <div key={c} className="mt-4">
                        <p className="text-[0.65rem] uppercase tracking-[0.16em] text-muted-foreground">{c==="Strona główna"?"Moduły TnB":c}</p>
                        <div className="mt-2 space-y-2">
                          {list.map((b) => (
                            <button key={b.kind} draggable onDragStart={(e) => { dragKind = b.kind; e.dataTransfer.effectAllowed = "copy"; e.dataTransfer.setData("text/plain", b.kind); }} onDragEnd={() => { dragKind = null; }}
                              onClick={() => { setPlacingTpl(null); setWidget(null);setPlacing(b.kind); if (window.innerWidth < 1024) setLeft(null); }}
                              className={`flex w-full gap-3 border p-2 text-left hover:border-gold/60 ${placing === b.kind ? "border-gold" : "border-border/60"}`}>
                              <b.Thumb />
                              <span className="min-w-0"><span className="block text-xs font-medium">{SECTION_KINDS[b.kind]}</span><span className="block text-[0.68rem] leading-snug text-muted-foreground">{b.desc}</span></span>
                            </button>
                          ))}
                        </div>
                      </div>
                    );
                  })}
                  {placingTpl && <div className="mt-2 flex items-center justify-between border border-gold/60 p-2 text-xs text-gold">Wskaż miejsce: {placingTpl.name}<button onClick={() => setPlacingTpl(null)} aria-label="Anuluj"><X className="h-3.5 w-3.5" /></button></div>}
                  <TemplatesPanel tpl={tpl} placingId={placingTpl?.id ?? null}
                    onPlace={(t) => { setWidget(null);setPlacing(null); setPlacingTpl(t); if (window.innerWidth < 1024) setLeft(null); }}
                    onDragStart={(t) => { dragTpl = t; }} onDragEnd={() => { dragTpl = null; }} />
                </>
              ) : (
                <div className="space-y-1">
                  <button onClick={() => setSel(null)} className={`w-full px-2 py-1.5 text-left text-xs ${!sel ? "text-gold" : "text-muted-foreground"}`}>Ustawienia strony</button>
                  {d.sections.map((s, i) => (
                    <div key={s.id} draggable onDragStart={(e) => e.dataTransfer.setData("text/x-sec", String(i))} onDragOver={(e) => e.preventDefault()}
                      onDrop={(e) => { const f = e.dataTransfer.getData("text/x-sec"); if (f !== "") move(Number(f), i); }}
                      className={`border ${sel?.i === i ? "border-gold/70" : "border-border/40"}`}>
                      <div className="flex items-center gap-1 px-1 py-1">
                        <GripVertical className="h-3.5 w-3.5 cursor-grab text-muted-foreground" />
                        <button className="text-[0.65rem] text-muted-foreground" onClick={() => setCollapsed((c) => ({ ...c, [s.id]: !c[s.id] }))} aria-label="Zwiń lub rozwiń">{collapsed[s.id] ? "▸" : "▾"}</button>
                        <button onClick={() => setSel({ i, el: "section" })} className={`min-w-0 flex-1 truncate text-left text-xs ${s.hidden ? "text-muted-foreground line-through" : ""}`}>{i + 1}. {SECTION_KINDS[s.kind]}{s.heading ? ` — ${s.heading}` : ""}</button>
                        <button title="Duplikuj" onClick={() => duplicate(i)}><Copy className="h-3.5 w-3.5 text-muted-foreground" /></button>
                        <button title={s.hidden ? "Pokaż" : "Ukryj"} onClick={() => toggleHidden(i)}>{s.hidden ? <EyeOff className="h-3.5 w-3.5 text-muted-foreground" /> : <Eye className="h-3.5 w-3.5 text-muted-foreground" />}</button>
                        <button title="Usuń" onClick={() => remove(i)}><Trash2 className="h-3.5 w-3.5 text-muted-foreground" /></button>
                      </div>
                      {!collapsed[s.id] && (
                        <div className="pb-1 pl-7">
                          {elementsOf(s).map(([el, label]) => (
                            <button key={el} onClick={() => setSel({ i, el })} className={`block w-full truncate px-1 py-0.5 text-left text-[0.7rem] ${sel?.i === i && sel.el === el ? "text-gold" : "text-muted-foreground hover:text-foreground"}`}>{label}</button>
                          ))}
                        </div>
                      )}
                    </div>
                  ))}
                  {!d.sections.length && <p className="p-2 text-xs text-muted-foreground">Strona nie ma jeszcze sekcji. Dodaj pierwszą z zakładki „Elementy”.</p>}
                  <p className="pt-2 text-[0.65rem] text-muted-foreground">Kolejność zmieniasz przeciągając wiersze. Elementy wewnątrz sekcji należą do niej — przenoszenie między sekcjami nie jest obsługiwane w tej wersji.</p>
                </div>
              )}
            </div>
          </aside>
        )}

        {left && splitter("left")}
        {/* Preview */}
        <main className="relative flex min-w-0 flex-1 justify-center overflow-hidden bg-muted/20 p-0 sm:p-3">
          {overflow.length > 0 && (
            <div className="absolute left-1/2 top-3 z-10 -translate-x-1/2 border border-destructive/60 bg-background px-3 py-1 text-xs text-destructive">
              Uwaga: sekcja {overflow.map((x) => x + 1).join(", ")} wychodzi poza ekran w tym widoku.
            </div>
          )}
          <div className="pointer-events-none absolute bottom-3 left-1/2 z-10 -translate-x-1/2 border border-border/60 bg-background/90 px-3 py-1 text-[0.65rem] uppercase tracking-wide text-muted-foreground">{targetFor(d.slug) ? "Układ: "+targetFor(d.slug)?.[1]+" · " : ""}Podgląd symulowany: {viewer === "user" ? "zalogowany użytkownik" : "niezalogowany odwiedzający"}</div>
          <Frame width={WIDTH[device]} onOverflow={onOverflow}>
            <PreviewContext.Provider value={{ viewer, editing: true }}>
            <CellDrop.Provider value={(section,at,data)=>{
              if(saveState.busy)return;
              const i=d.sections.findIndex(x=>x.id===section.id);
              if(i<0)return;
              const rows=cells(section);
              const name=data.getData("text/x-tnb-widget");
              const [source,index]=data.getData("text/x-tnb-cell").split(":");
              if(name && Object.hasOwn(widgets,name)){
                if(rows.length>=12){toast.error("Sekcja mieści 12 elementów.");return;}
                rows.splice(at,0,tile(name as Widget));
              }else if(source===section.id && rows[Number(index)]){
                at=Math.min(at,rows.length-1);
                rows.splice(at,0,...rows.splice(Number(index),1));
              }else return;
              setSections(list=>list.map((x,j)=>j===i?pack(x,rows):x));
              setSel({i,el:"cell-"+at});setRightOpen(true);
            }}>
            <StudioView.Provider value={device}>
            <PageView eyebrow="Tata Na Baczności" title={d.title || "(bez tytułu)"} intro={d.intro} sections={d.sections} imageSrc={(f) => urls[f]}
              edit={{ sel, zone, handle:i=>{
                const section=d.sections[i];
                if(!section || isLegalKey(meta.system_key) || targetFor(d.slug)?.[0]==="menu")return null;
                return <ResizeHandle s={section} device={device} change={settings=>setSections(rows=>rows.map((row,j)=>i===j?{...row,settings}:row),"resize:"+section.id)}/>;
              }, onSelect: (s, locked) => {
                if (locked) { toast.message("Menu zmienisz w Strony → Menu i układy modułów. Stopkę skonfigurujesz w ustawieniach platformy."); return; }
                setSel(s); if (s) { setRightOpen(true); setLeft((l) => (window.innerWidth < 1024 ? null : l)); }
              } }} />
            </StudioView.Provider>
            </CellDrop.Provider>
            </PreviewContext.Provider>
          </Frame>
        </main>

        {rightOpen && splitter("right")}
        {/* Right panel */}
        {rightOpen && (
          <aside style={{width:panels.right}} className="absolute inset-y-0 right-0 z-20 flex w-[320px] max-w-[90vw] flex-col border-l border-border/60 bg-card lg:static">
            <div className="flex items-center justify-between border-b border-border/60 px-3 py-2.5">
              <p className="text-xs uppercase tracking-wide text-gold">{selSection ? `${sel!.i + 1}. ${SECTION_KINDS[selSection.kind]}` : "Ustawienia strony"}</p>
              <button aria-label="Zamknij panel" onClick={() => setRightOpen(false)}><X className="h-4 w-4 text-muted-foreground" /></button>
            </div>
            <div className="min-h-0 flex-1 overflow-y-auto p-3">
              {selSection && sel ? (
                <>
                  <div className="mb-3 flex flex-wrap gap-1">
                    <Button size="sm" variant="outline" onClick={() => setSel({ i: sel.i, el: "section" })}>Sekcja</Button>
                    <Button size="icon" variant="ghost" aria-label="W górę" onClick={() => move(sel.i, sel.i - 1)}><ArrowUp className="h-4 w-4" /></Button>
                    <Button size="icon" variant="ghost" aria-label="W dół" onClick={() => move(sel.i, sel.i + 1)}><ArrowDown className="h-4 w-4" /></Button>
                    <Button size="icon" variant="ghost" aria-label="Duplikuj" onClick={() => duplicate(sel.i)}><Copy className="h-4 w-4" /></Button>
                    <Button size="icon" variant="ghost" aria-label={selSection.hidden ? "Pokaż" : "Ukryj"} onClick={() => toggleHidden(sel.i)}>{selSection.hidden ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}</Button>
                    <Button size="icon" variant="ghost" aria-label="Usuń sekcję" onClick={() => remove(sel.i)}><Trash2 className="h-4 w-4" /></Button>
                    <Button size="sm" variant="outline" onClick={() => setSaveTpl(true)}><BookmarkPlus className="mr-1 h-4 w-4" />Zapisz jako szablon</Button>
                  </div>
                  {selSection.kind==="home_quicknav" && <MenuTools items={selSection.items} change={items=>setSections(rows=>rows.map((row,j)=>j===sel.i?{...row,items}:row))}/>}
                  {!isLegalKey(meta.system_key) && targetFor(d.slug)?.[0]!=="menu" && <LayoutTools s={selSection} slug={d.slug} device={device} change={settings=>setSections(rows=>rows.map((row,j)=>j===sel.i?{...row,settings}:row),"layout:"+selSection.id+device)}/>}
                  {targetFor(d.slug)?.[0]!=="menu" && <Appearance section={selSection} change={settings => setSections(a => a.map((x,j) => j === sel.i ? {...x,settings} : x), sel.i + ":appearance")} />}
                  {selSection.kind==="text" && selSection.settings?.["studioCells"] ?
                    <CellTools s={selSection} index={Number(sel.el.slice(5))} device={device} busy={saveState.busy} upload={(i,f)=>uploadItem(sel.i,i,f)}
                      update={(next,i,key)=>{
                        if(next!==selSection)setSections(a=>a.map((row,j)=>j===sel.i?next:row),key?sel.i+":"+i+":"+key:undefined);
                        setSel({i:sel.i,el:"cell-"+i});
                      }}/> :
                  isHomeKind(selSection.kind) ? <HomeInspector s={selSection} el={sel.el} busy={saveState.busy} urls={urls}
                    onPatch={(patch, key) => setSections((a) => a.map((x, j) => (j === sel.i ? { ...x, ...patch } : x)), key && `${sel.i}:${key}`)}
                    onSelectEl={(el) => setSel({ i: sel.i, el })} onUpload={(f) => upload(sel.i, f)} onUploadItem={(k, f) => uploadItem(sel.i, k, f)} /> :
                  <Inspector s={selSection} el={sel.el} busy={saveState.busy} imageUrl={selSection.image ? urls[selSection.image] : undefined}
                    onPatch={(patch, key) => setSections((a) => a.map((x, j) => (j === sel.i ? { ...x, ...patch } : x)), key && `${sel.i}:${key}`)}
                    onSelectEl={(el) => setSel({ i: sel.i, el })} onUpload={(f) => upload(sel.i, f)} />}
                </>
              ) : (
                <PagePanel d={d} system={system ? system.path : null} onPatch={(patch, key) => change((o) => ({ ...o, ...patch }), key)} />
              )}
            </div>
          </aside>
        )}
      </div>

      {saveTpl && sel && d.sections[sel.i] && <SaveTemplateDialog pageId={id} sections={d.sections} sel={sel} onClose={() => setSaveTpl(false)} onSaved={() => { tpl.reload(); setLeft("elements"); }} />}
      {modal && (
        <div className="fixed inset-0 z-[60] flex items-center justify-center bg-background/80 p-4" onClick={() => setModal(null)}>
          <div className="max-h-[85vh] w-full max-w-2xl overflow-y-auto border border-border/60 bg-card p-5" onClick={(e) => e.stopPropagation()}>
            <div className="flex items-center justify-between"><h2 className="font-display text-xl font-semibold uppercase">{modal === "history" ? "Historia wersji" : modal === "coverage" ? "Zasięg edycji wizualnej" : "Opublikować zmiany?"}</h2><button aria-label="Zamknij" onClick={() => setModal(null)}><X className="h-4 w-4" /></button></div>
            {modal === "publish" && (
              <div className="mt-4 space-y-3 text-sm">
                <p className="text-muted-foreground">Szkic zastąpi publiczną wersję strony {pagePath({ slug: d.slug, system_key: meta.system_key })}. Poprzednia wersja zostanie w historii i można ją przywrócić.</p>
                <ChangeList items={diffDrafts(meta.live, d)} />
                {isLegalKey(meta.system_key) && <div role="alert" className="space-y-3 border border-gold/60 p-3">
                  <p className="text-gold">Zatwierdzenie dotyczy wyłącznie tej wersji dokumentu. Zmiana treści wymaga ponownego sprawdzenia i zatwierdzenia.</p>
                  <label className="flex items-start gap-3 leading-relaxed"><Checkbox className="mt-1" checked={legalConfirmation === JSON.stringify(d)} disabled={saveState.busy} onCheckedChange={(checked) => setLegalConfirmation(checked === true ? JSON.stringify(d) : null)} /><span>Potwierdzam, że treść tego dokumentu została przeze mnie sprawdzona i zatwierdzam ją do publikacji</span></label>
                </div>}
                {(() => { const issues = findEmpty(d.sections); return issues.length > 0 ? (<>
                  <div className="border border-gold/60 bg-gold/5 p-3" data-testid="needs-attention">
                    <p className="font-display text-sm font-semibold uppercase text-gold">Wymaga uwagi</p>
                    <p className="mb-2 text-xs text-muted-foreground">Te elementy są puste i na stronie publicznej zostawią pustą przestrzeń. Jeśli to zamierzone, zaznacz w sekcji „Opcjonalna treść”.</p>
                    <ul className="space-y-1">{issues.map((x, k) => <li key={k}><button className="text-left text-xs underline decoration-gold/50 hover:text-gold" onClick={() => { setSel({ i: x.i, el: x.el } as Sel); setRightOpen(true); setModal(null); }}>{x.label}</button></li>)}</ul>
                  </div>
                  <div className="flex flex-wrap gap-2"><Button onClick={() => setModal(null)}>Wróć do edycji</Button><Button variant="outline" disabled={saveState.busy || (isLegalKey(meta.system_key) && legalConfirmation !== JSON.stringify(d))} onClick={publish}>{isLegalKey(meta.system_key) ? "Zatwierdź i opublikuj" : "Opublikuj mimo ostrzeżenia"}</Button></div>
                </>) : <div className="flex flex-wrap gap-2"><Button disabled={saveState.busy || (isLegalKey(meta.system_key) && legalConfirmation !== JSON.stringify(d))} onClick={publish}>{isLegalKey(meta.system_key) ? "Zatwierdź i opublikuj" : "Tak, opublikuj"}</Button><Button variant="outline" onClick={() => setModal(null)}>Anuluj</Button></div>; })()}
              </div>
            )}
            {modal === "coverage" && (
              <table className="mt-4 w-full text-xs">
                <thead><tr className="text-left text-muted-foreground"><th className="py-1 pr-2">Obszar</th><th className="py-1 pr-2">Stan</th><th className="py-1">Uwagi</th></tr></thead>
                <tbody>{COVERAGE.map((r) => (
                  <tr key={r.area} className="border-t border-border/40 align-top"><td className="py-1.5 pr-2">{r.area}</td><td className={`py-1.5 pr-2 ${r.ok ? "text-gold" : "text-muted-foreground"}`}>{r.ok ? "Edycja wizualna" : "Nieobsługiwane — działa normalnie"}</td><td className="py-1.5 text-muted-foreground">{r.note}</td></tr>
                ))}</tbody>
              </table>
            )}
            {modal === "history" && (
              <div className="mt-4 space-y-2 text-sm">
                {!versions && <p className="text-muted-foreground">Wczytywanie…</p>}
                {versions?.length === 0 && <p className="text-muted-foreground">Brak zapisanych wersji. Wersja powstaje po kliknięciu „Zapisz szkic” lub „Opublikuj”.</p>}
                {versions?.map((v) => (
                  <div key={v.id} className="border border-border/50 p-2">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="text-xs uppercase tracking-wide text-gold">{v.kind === "publish" ? "Publikacja" : v.kind === "restore" ? "Przywrócenie" : "Szkic"}</span>
                      <span className="text-xs text-muted-foreground">{new Date(v.created_at).toLocaleString("pl-PL")}</span>
                      <Button size="sm" variant="ghost" className="ml-auto" onClick={() => setPreview(preview?.id === v.id ? null : v)}>{preview?.id === v.id ? "Ukryj różnice" : "Różnice z bieżącym szkicem"}</Button>
                      <Button size="sm" variant="outline" onClick={() => restore(v)}>Przywróć</Button>
                    </div>
                    {preview?.id === v.id && <div className="mt-2"><ChangeList items={diffDrafts({ ...v.snapshot, sections: normalizeSections(v.snapshot.sections) }, d)} /></div>}
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
}

function ChangeList({ items }: { items: string[] }) {
  if (!items.length) return <p className="text-xs text-muted-foreground">Brak różnic.</p>;
  return <ul className="space-y-1 text-xs">{items.map((t, i) => <li key={i} className="border-l-2 border-gold/60 pl-2">{t}</li>)}</ul>;
}

function elementsOf(s: PageSection): [string, string][] {
  const out: [string, string][] = [];
  if (isHomeKind(s.kind)) {
    (HOME_FIELDS[s.kind] ?? []).filter((f) => !f.options && s.settings?.[f.key]).forEach((f) => out.push([`f:${f.key}`, f.label]));
    if (s.kind === "home_hero" || s.kind === "home_quote_newsletter") out.push(["image", "Zdjęcie"]);
    s.items.forEach((it, k) => out.push([`item-${k}`, `Element: ${it.title || k + 1}`]));
    return out;
  }
  if (s.eyebrow) out.push(["eyebrow", "Nadtytuł"]);
  if (s.heading) out.push(["heading", "Nagłówek"]);
  if (s.body) out.push(["body", s.kind === "quote" ? "Cytat" : "Tekst"]);
  if (s.quoteAuthor) out.push(["quoteAuthor", "Autor cytatu"]);
  if (s.image) out.push(["image", "Zdjęcie"]);
  if (s.caption) out.push(["caption", "Podpis"]);
  s.items.forEach((it, k) => out.push([`item-${k}`, `${s.kind === "values" ? "Karta" : "Kolumna"}: ${it.title || k + 1}`]));
  s.buttons.forEach((b, k) => out.push([`button-${k}`, `Przycisk: ${b.label || k + 1}`]));
  return out;
}
