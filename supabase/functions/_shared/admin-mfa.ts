/**
 * Shared MFA enforcement for Edge Functions.
 *
 * `readAdminMfaState` calls `admin_mfa_state()` on a client that carries the
 * user's verified JWT — never the service-role client. The function reads
 * `auth.uid()` and `auth.jwt()` internally, so the caller must NOT pass a user
 * id or token in the request body.
 *
 * The result is one of:
 *   'off'        — MFA requirement disabled (deployment stage)
 *   'verified'   — requirement enabled AND the caller's JWT has aal2
 * *   'required'   — requirement enabled but the caller is aal1 → reject
 *   'unavailable' — could not determine state → fail-closed (503)
 *
 * `requireAdminMfa` wraps the check: it throws an ApiError-shaped object that
 * the caller's existing error handler converts into a JSON response.
 */
export type AdminMfaState = "off" | "verified" | "required" | "unavailable";

const VALID_STATES = new Set<AdminMfaState>(["off", "verified", "required", "unavailable"]);

export class MfaRequiredError extends Error {
  constructor() {
    super("Wymagane jest uwierzytelnienie dwuskładnikowe (MFA). Zweryfikuj kod z aplikacji autoryzującej.");
    this.name = "MfaRequiredError";
  }
  readonly status = 403;
  readonly code = "mfa_required";
}

export class MfaUnavailableError extends Error {
  constructor() {
    super("Nie udało się sprawdzić stanu uwierzytelnienia dwuskładnikowego. Spróbuj ponownie.");
    this.name = "MfaUnavailableError";
  }
  readonly status = 503;
  readonly code = "mfa_unavailable";
}

/** Reads MFA state through the user's own JWT. Accepts any supabase-like client. */
export async function readAdminMfaState(client: {
  rpc: (fn: string, args?: Record<string, unknown>) => PromiseLike<{ data: unknown; error: unknown }>;
}): Promise<AdminMfaState> {
  try {
    const { data, error } = await client.rpc("admin_mfa_state");
    if (error || typeof data !== "string" || !VALID_STATES.has(data as AdminMfaState)) {
      return "unavailable";
    }
    return data as AdminMfaState;
  } catch {
    return "unavailable";
  }
}

/**
 * Throws an error the caller can catch if MFA is required or unavailable.
 * Call this AFTER the role check passes but BEFORE any privileged operation.
 */
export async function requireAdminMfa(client: {
  rpc: (fn: string, args?: Record<string, unknown>) => PromiseLike<{ data: unknown; error: unknown }>;
}): Promise<void> {
  const state = await readAdminMfaState(client);
  if (state === "required") throw new MfaRequiredError();
  if (state === "unavailable") throw new MfaUnavailableError();
  // 'off' or 'verified' → allowed
}
