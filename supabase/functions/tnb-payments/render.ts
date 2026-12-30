// Pure template renderer. Never returns output containing a raw {{marker}}:
// any unresolved or invalid variable makes the render fail instead.
// Payments use their own dark-card layout and no text footer.
import { render as renderCore, maskSensitive as maskCore, stripSensitive as stripCore, usedVars, SENSITIVE_MASK, esc, type Vars, type RenderInput, type RenderOk, type RenderFail } from "../_shared/render-core.ts";
import { AUTO_VARS, VAR_MAP } from "./registry.ts";

export type { Vars, RenderInput, RenderOk, RenderFail };
export { usedVars, SENSITIVE_MASK };

export function render(t: RenderInput, vars: Vars, required: string[] = []): RenderOk | RenderFail {
  return renderCore(t, vars, VAR_MAP, required, (html, platform, _subject) => layout(html, platform), (text) => text);
}
export const maskSensitive = (vars: Vars): Vars => maskCore(vars, VAR_MAP);
export const stripSensitive = (vars: Vars): Record<string, string> => stripCore(vars, VAR_MAP, AUTO_VARS);

// Dark TNB card on a white body (white outer background keeps mail clients consistent).
export function layout(inner: string, platform: string) {
  const styled = inner
    .replace(/<h1>/g, '<h1 style="margin:0 0 20px;font-family:Georgia,\'Times New Roman\',serif;font-size:26px;font-weight:600;letter-spacing:1px;text-transform:uppercase;color:#f3ead7;">')
    .replace(/<p>/g, '<p style="margin:0 0 14px;font-size:15px;line-height:1.6;color:#d9d2c3;">')
    .replace(/<a class="btn" /g, '<a style="display:inline-block;margin-top:8px;padding:12px 22px;background:#c9a24a;color:#14110d;text-decoration:none;font-weight:600;letter-spacing:1px;text-transform:uppercase;font-size:13px;" ');
  const p = esc(platform);
  return `<!doctype html><html lang="pl"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>${p}</title></head>
<body style="margin:0;padding:0;background:#ffffff;">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background:#ffffff;"><tr><td align="center" style="padding:24px 12px;">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="max-width:600px;background:#14110d;border-top:3px solid #c9a24a;font-family:Arial,Helvetica,sans-serif;">
<tr><td style="padding:24px 28px 0;font-family:Georgia,serif;font-size:13px;letter-spacing:3px;text-transform:uppercase;color:#c9a24a;">${p}</td></tr>
<tr><td style="padding:20px 28px 28px;">${styled}</td></tr>
<tr><td style="padding:16px 28px;border-top:1px solid #3a3226;font-size:12px;color:#8f877a;">Wiadomość wysłana automatycznie przez ${p}.</td></tr>
</table></td></tr></table></body></html>`;
}
