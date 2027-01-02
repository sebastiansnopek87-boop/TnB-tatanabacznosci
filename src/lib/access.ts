// Client-side access decisions for protected routes and the admin panel.
// They only decide what the browser shows; every admin action is checked again
// by its Edge Function and by RLS. Anything unconfirmed is treated as "no access".

export type AdminMfaState = "off" | "verified" | "required" | "unavailable";
export type AuthStatus = "loading" | "signed-in" | "signed-out";
export type AdminStatus = { userId: string; isAdmin: boolean; isTeamMember: boolean; email: string | null; mfaState: AdminMfaState | null };
export type AdminGate = "checking" | "signed-out" | "allowed" | "denied" | "mfa-required" | "error";

const SESSION_ERROR = /^Sesja wygasła/;
export function isExpiredSession(error: unknown): boolean {
  const text = error instanceof Error ? error.message : typeof error === "string" ? error : "";
  return SESSION_ERROR.test(text) || /unauthori[sz]ed|\b401\b|jwt/i.test(text);
}

const MFA_STATES = ["off", "verified", "required", "unavailable"];
export function isAdminStatus(value: unknown): value is AdminStatus {
  if (typeof value !== "object" || value === null || Array.isArray(value)) return false;
  const v = value as Record<string, unknown>;
  const isAdmin = v["isAdmin"] === true;
  const isTeamMember = v["isTeamMember"] === true;
  const needsMfa = isAdmin || isTeamMember;
  // null mfaState is valid only for non-admins/non-team; an admin or team member must carry a concrete state.
  const mfaOk = needsMfa
    ? typeof v["mfaState"] === "string" && MFA_STATES.includes(v["mfaState"])
    : v["mfaState"] === null || (typeof v["mfaState"] === "string" && MFA_STATES.includes(v["mfaState"]));
  return typeof v["userId"] === "string" && v["userId"].length > 0 && typeof v["isAdmin"] === "boolean"
    && (v["email"] === null || typeof v["email"] === "string") && mfaOk;
}

// The role answer counts only when it is exactly `true`; "true", 1 or an object never open the panel.
export const roleGranted = (answer: unknown): boolean => answer === true;

// A failed public-settings request must not turn every visitor into an admin-only login.
// Admin-only mode is enabled only by an explicit admin entry or a confirmed maintenance flag.
export function isAdminOnlyEntry(input: { explicitAdmin: boolean; maintenanceEnabled: unknown }): boolean {
  return input.explicitAdmin || input.maintenanceEnabled === true;
}

// What the admin layout may render. The panel ("allowed") needs a signed-in
// session and a well-formed role answer that belongs to that same account.
export function adminGate(input: { auth: AuthStatus; userId: string | null; status: unknown; error: unknown }): AdminGate {
  const { auth, userId, status, error } = input;
  if (auth === "signed-out") return "signed-out";
  if (error && isExpiredSession(error)) return "signed-out";
  if (auth !== "signed-in" || !userId) return "checking";
  if (status === undefined || status === null) return error ? "error" : "checking";
  if (!isAdminStatus(status)) return "error";
  // An answer cached for another account (previous sign-in in this tab) is never used.
  if (status.userId !== userId) return error ? "error" : "checking";
  if (!status.isAdmin && !status.isTeamMember) return "denied";
  // MFA: the backend re-checks on every action; this gate only decides what the browser shows.
  const mfa = status.mfaState;
  if (mfa === "required") return "mfa-required";
  if (mfa === "unavailable") return "error";
  return mfa === "off" || mfa === "verified" ? "allowed" : "error";
}

// Return targets after sign-in: exact in-app paths only, never a full address,
// a protocol-relative one, a query string or anything outside this list.
const RETURN_PATH = /^\/(?:(?:biblioteka|artykuly)\/[a-z0-9-]{1,120}|moje-tnb|ustawienia-konta|admin(?:\/[a-z0-9-]{1,60})?)$/;
export function safeReturn(path: unknown): path is string {
  return typeof path === "string" && RETURN_PATH.test(path);
}
export const isAdminPath = (path: string) => path === "/admin" || path.startsWith("/admin/");

// Search for the redirect to /auth: carries the page the visitor asked for when it is a safe target.
export function returnSearch(pathname: string): { powrot?: string } {
  const path = pathname.length > 1 ? pathname.replace(/\/+$/, "") : pathname;
  return safeReturn(path) ? { powrot: path } : {};
}

// Where the sign-in page sends a signed-in visitor. `adminOnly` (prelaunch or
// the admin entry) never leaves the panel; `/auth` itself is never a target, so no loop.
export function afterSignIn(input: { adminOnly: boolean; stored: unknown }): string {
  const stored = safeReturn(input.stored) ? input.stored : null;
  if (input.adminOnly) return stored && isAdminPath(stored) ? stored : "/admin";
  return stored ?? "/moje-tnb";
}

export type Role = "guest" | "user" | "moderator" | "editor" | "support" | "admin" | "superadmin";
export type RouteAccess = "public" | "signed-in" | "admin";

// Route areas of the SPA. Superadmin is not a route level: superadmin-only
// operations are separate actions refused by the backend (see docs/operations).
export function routeAccess(pathname: string): RouteAccess {
  if (isAdminPath(pathname)) return "admin";
  if (pathname === "/moje-tnb" || pathname === "/ustawienia-konta") return "signed-in";
  return "public";
}

// In this app a superadmin always also holds the admin role (the backend checks admin first).
export function mayOpen(role: Role, pathname: string): "open" | "sign-in" | "denied" {
  const need = routeAccess(pathname);
  if (need === "public") return "open";
  if (role === "guest") return "sign-in";
  if (need === "signed-in") return "open";
  return role === "admin" || role === "superadmin" ? "open" : "denied";
// moderator/editor/support są rolami personalnymi — nie otwierają panelu administratora.
}
