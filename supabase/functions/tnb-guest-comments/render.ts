// Pure template renderer. Never returns output containing a raw {{marker}}:
// any unresolved or invalid variable makes the render fail instead.
import { render as renderCore, maskSensitive as maskCore, stripSensitive as stripCore, usedVars, SENSITIVE_MASK, type Vars, type RenderInput, type RenderOk, type RenderFail } from "../_shared/render-core.ts";
import { AUTO_VARS, VAR_MAP } from "./registry.ts";
import { layout, emailTextFooter } from "../_shared/email-layout.ts";
export { layout } from "../_shared/email-layout.ts";

export type { Vars, RenderInput, RenderOk, RenderFail };
export { usedVars, SENSITIVE_MASK };

export function render(t: RenderInput, vars: Vars, required: string[] = []): RenderOk | RenderFail {
  return renderCore(t, vars, VAR_MAP, required, (html, platform, subject) => layout(html, platform, subject), emailTextFooter);
}
export const maskSensitive = (vars: Vars): Vars => maskCore(vars, VAR_MAP);
export const stripSensitive = (vars: Vars): Record<string, string> => stripCore(vars, VAR_MAP, AUTO_VARS);
