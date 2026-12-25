// Pure template renderer. Never returns output containing a raw {{marker}}:
// any unresolved or invalid variable makes the render fail instead.
import { AUTO_VARS, VAR_MAP } from "./registry";
import { layout, emailTextFooter } from "../../../supabase/functions/_shared/email-layout";
export { layout } from "../../../supabase/functions/_shared/email-layout";

export type Vars = Record<string, string | null | undefined>;
export type RenderInput = { subject: string; html: string; text: string };
export type RenderOk = { ok: true; subject: string; html: string; text: string; usesSensitive: boolean };
export type RenderFail = { ok: false; missing: string[] };

const RE = /\{\{\s*([a-zA-Z0-9_]+)\s*\}\}/g;
const esc = (s: string) => s.replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]!);

export function usedVars(t: RenderInput): string[] {
  const all = `${t.subject}\n${t.html}\n${t.text}`;
  return Array.from(new Set(Array.from(all.matchAll(RE), (m) => m[1]!)));
}

export function render(t: RenderInput, vars: Vars, required: string[] = []): RenderOk | RenderFail {
  const used = usedVars(t);
  const missing: string[] = [];
  const val: Record<string, string> = {};
  for (const k of new Set([...used, ...required])) {
    const def = VAR_MAP[k];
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
  return { ok: true, subject, html: layout(html, val["nazwa_platformy"] ?? "Tata Na Baczności", subject), text: emailTextFooter(text), usesSensitive: used.some((k) => VAR_MAP[k]?.sensitive) };
}

export const SENSITIVE_MASK = "https://tatanabacznosci.pl/ukryty-link";
export function maskSensitive(vars: Vars): Vars {
  const out: Vars = {};
  for (const [k, v] of Object.entries(vars)) out[k] = VAR_MAP[k]?.sensitive ? (v ? SENSITIVE_MASK : v) : v;
  return out;
}
export function stripSensitive(vars: Vars): Record<string, string> {
  const out: Record<string, string> = {};
  for (const [k, v] of Object.entries(vars)) if (v && !VAR_MAP[k]?.sensitive && !AUTO_VARS.includes(k)) out[k] = String(v);
  return out;
}
