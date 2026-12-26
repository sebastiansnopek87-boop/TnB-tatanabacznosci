import type { CSSProperties, ReactNode } from "react";
import type { PageSection } from "@/lib/pages";
import "./appearance.css";

const paints = [
  ["tnbBg", "Tło", "#191816"],
  ["tnbInk", "Tekst", "#f6f1e7"],
  ["tnbHeading", "Nagłówki", "#d4ad70"],
] as const;
const picks = [
  ["tnbFont", "Krój pisma", {sans:"Bezszeryfowy", serif:"Szeryfowy", mono:"Maszynowy"}],
  ["tnbSize", "Rozmiar tekstu", {"16":"16 px","18":"18 px","20":"20 px","24":"24 px"}],
  ["tnbAlign", "Wyrównanie", {left:"Do lewej",center:"Na środku",right:"Do prawej"}],
  ["tnbRadius", "Rogi zdjęć i przycisków", {"0":"Proste","8":"Lekko zaokrąglone","20":"Zaokrąglone","40":"Mocno zaokrąglone"}],
] as const;
const color = (v?: string) => v && /^#[0-9a-f]{6}$/i.test(v) ? v : undefined;
function luminance(hex: string) {
  return [1,3,5].reduce((sum,i,n) => {
    const v = parseInt(hex.slice(i,i+2),16)/255;
    return sum + (v <= 0.04045 ? v/12.92 : ((v+0.055)/1.055)**2.4)*[0.2126,0.7152,0.0722][n]!;
  },0);
}
export function Appearance({section, change}: {section: PageSection; change: (settings: Record<string,string>) => void}) {
  const values = section.settings ?? {};
  function patch(changes: Record<string,string>) {
    const next = {...values, ...changes};
    for (const k of Object.keys(changes)) if (!next[k]) delete next[k];
    change(next);
  }
  const bg = color(values["tnbBg"]), ink = color(values["tnbInk"]);
  const contrast = bg && ink ? (Math.max(luminance(bg),luminance(ink))+.05)/(Math.min(luminance(bg),luminance(ink))+.05) : null;
  return <details className="rounded-lg border border-border p-3 text-sm">
    <summary className="cursor-pointer font-semibold text-gold">Wygląd sekcji</summary>
    <div className="mt-4 grid gap-3">
      {paints.map(([key,label,initial]) => <div key={key} className="flex items-center justify-between gap-2">
        <label className="flex flex-1 items-center justify-between gap-2">{label}
          <input type="color" className="h-10 w-12 cursor-pointer" value={color(values[key]) ?? initial} onChange={e => patch({[key]:e.target.value})}/>
        </label>
        <button type="button" className="min-h-10 text-xs underline" disabled={!values[key]} onClick={() => patch({[key]:""})}>{values[key] ? "Cofnij" : "Motyw"}</button>
      </div>)}
      {contrast !== null && <span role="status">Kontrast tekstu {contrast.toFixed(1)} ∶ 1 {contrast < 4.5 && "· Zwiększ różnicę między tekstem a tłem."}</span>}
      {picks.map(([key,label,options]) => <label key={key}>{label}
        <select className="mt-1 block min-h-10 w-full rounded border border-border bg-background px-2" value={values[key] ?? ""} onChange={e => patch({[key]:e.target.value})}>
          <option value="">Z motywu TnB</option>
          {Object.entries(options).map(([v,name]) => <option key={v} value={v}>{name}</option>)}
        </select>
      </label>)}
      <button type="button" className="min-h-10 underline" onClick={() => patch(Object.fromEntries([...paints,...picks].map(([key]) => [key,""])))}>Przywróć wygląd z motywu</button>
    </div>
  </details>;
}
export function Painted({s,children}: {s: PageSection; children:ReactNode}) {
  const v = s.settings ?? {};
  const vars: Record<string,string> = {};
  const names: string[] = [];
  for (const [k] of paints) {
    const value = color(v[k]);
    if (value) { vars["--"+k] = value; names.push(k); }
  }
  for (const [k,,options] of picks) {
    const value = v[k];
    if (!value || !Object.prototype.hasOwnProperty.call(options,value)) continue;
    vars["--"+k] = k === "tnbFont" ? (value === "sans" ? "system-ui,sans-serif" : value === "serif" ? "Georgia,serif" : "monospace") : k === "tnbAlign" ? value : value+"px";
    names.push(k);
  }
  if (!names.length) return <>{children}</>;
  return <div className={names.join(" ")} style={vars as CSSProperties}>{children}</div>;
}
