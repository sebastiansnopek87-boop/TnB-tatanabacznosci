// Shared rendering core: variable substitution, validation and masking.
// Each module keeps its own registry.ts; this module provides the mechanism.
// Never returns output containing a raw {{marker}}: any unresolved or invalid
// variable makes the render fail instead.

export type Vars = Record<string, string | null | undefined>;
export type RenderInput = { subject: string; html: string; text: string };
export type RenderOk = { ok: true; subject: string; html: string; text: string; usesSensitive: boolean };
export type RenderFail = { ok: false; missing: string[] };
export type VarLookup = { sensitive?: boolean; url?: boolean };

const RE = /\{\{\s*([a-zA-Z0-9_]+)\s*\}\}/g;
export const esc = (s: string) => s.replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]!);

export function usedVars(t: RenderInput): string[] {
  const all = `${t.subject}\n${t.html}\n${t.text}`;
  return Array.from(new Set(Array.from(all.matchAll(RE), (m) => m[1]!)));
}

export const SENSITIVE_MASK = "https://tatanabacznosci.pl/ukryty-link";

export function maskSensitive(vars: Vars, varMap: Record<string, VarLookup>): Vars {
  const out: Vars = {};
  for (const [k, v] of Object.entries(vars)) out[k] = varMap[k]?.sensitive ? (v ? SENSITIVE_MASK : v) : v;
  return out;
}

export function stripSensitive(vars: Vars, varMap: Record<string, VarLookup>, autoVars: string[]): Record<string, string> {
  const out: Record<string, string> = {};
  for (const [k, v] of Object.entries(vars)) if (v && !varMap[k]?.sensitive && !autoVars.includes(k)) out[k] = String(v);
  return out;
}

export type RenderLayout = (html: string, platform: string, subject: string) => string;

export function render(
  t: RenderInput,
  vars: Vars,
  varMap: Record<string, VarLookup>,
  required: string[],
  layout: RenderLayout,
  wrapText: (text: string) => string,
): RenderOk | RenderFail {
  const used = usedVars(t);
  const missing: string[] = [];
  const val: Record<string, string> = {};
  for (const k of new Set([...used, ...required])) {
    const def = varMap[k];
    const v = (vars[k] ?? "").toString().trim();
    if (!def || !v || (def.url && !/^https?:\/\/[^\s"<>]+$/i.test(v))) { missing.push(k); continue; }
    val[k] = v;
  }
  if (missing.length) return { ok: false, missing: missing.sort() };
  const sub = (s: string, fn: (v: string) => string) => s.replace(RE, (_, k: string) => fn(val[k]!));
  const subject = sub(t.subject, (v) => v).replace(/[\r\n]+/g, " ");
  const html = sub(t.html, esc);
  const text = sub(t.text, (v) => v);
  if (/\{\{/.test(subject + html + text)) return { ok: false, missing: ["unresolved"] };
  return { ok: true, subject, html: layout(html, val["nazwa_platformy"] ?? "Tata Na Baczności", subject), text: wrapText(text), usesSensitive: used.some((k) => varMap[k]?.sensitive) };
}
