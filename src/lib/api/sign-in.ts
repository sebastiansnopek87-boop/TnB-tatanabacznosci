import { supabase } from "@/integrations/supabase/client";

// Sign-in adapters for /auth. One Supabase client, one backend: nothing here
// ever talks to a second project.
//
// Google/Apple have two delivery channels, chosen by where the page is served:
//  - "lovable": Lovable-hosted origins (editor preview, *.lovable.app). The
//    backend there is Lovable Cloud, whose Google/Apple sign-in is managed and
//    only works through the Lovable broker. Asking the auth server directly
//    answers 400 "Unsupported provider: missing OAuth secret".
//  - "direct": every other host (the static production site). The auth server
//    of the configured project redirects to the provider with its own keys.
export type SocialProvider = "google" | "apple";
export type OAuthChannel = "lovable" | "direct";
export type SocialResult = { s: "signed-in" | "leaving" | "cancelled" | "unavailable" | "error" };

export const SOCIAL_LABEL: Record<SocialProvider, string> = { google: "Google", apple: "Apple" };

const LOVABLE_ZONES = ["lovable.app", "lovableproject.com", "lovableproject-dev.com", "gpt-eng.com", "gptengineer.run"];

export function oauthChannel(hostname: string): OAuthChannel {
  const host = hostname.toLowerCase();
  return LOVABLE_ZONES.some((z) => host === z || host.endsWith(`.${z}`)) ? "lovable" : "direct";
}

/** Only the authorize endpoint of the configured backend is ever opened. */
export function isOwnAuthorizeUrl(url: unknown, backendUrl: string | undefined): url is string {
  if (typeof url !== "string" || !backendUrl) return false;
  try {
    const u = new URL(url);
    const b = new URL(backendUrl);
    return u.protocol === "https:" && u.origin === b.origin && u.pathname === "/auth/v1/authorize";
  } catch {
    return false;
  }
}

type BrokerResult = { redirected?: boolean | undefined; error?: unknown; tokens?: { access_token: string; refresh_token: string } | undefined };
export type SocialDeps = {
  hostname: string;
  origin: string;
  backendUrl: string | undefined;
  fetch: typeof fetch;
  assign: (url: string) => void;
  broker: () => Promise<{ signInWithOAuth: (p: SocialProvider, o: { redirect_uri: string }) => Promise<BrokerResult> }>;
};

function browserDeps(): SocialDeps {
  return {
    hostname: window.location.hostname,
    origin: window.location.origin,
    backendUrl: import.meta.env["VITE_SUPABASE_URL"] as string | undefined,
    fetch: (input, init) => fetch(input, init),
    assign: (url) => window.location.assign(url),
    broker: async () => (await import("@lovable.dev/cloud-auth-js")).createLovableAuth(),
  };
}

const cancelled = (e: unknown) => /cancel|closed|denied/i.test(e instanceof Error ? e.message : String(e ?? ""));

async function viaBroker(provider: SocialProvider, d: SocialDeps): Promise<SocialResult> {
  const res = await (await d.broker()).signInWithOAuth(provider, { redirect_uri: `${d.origin}/auth` });
  if (res.redirected) return { s: "leaving" };
  if (res.error) return { s: cancelled(res.error) ? "cancelled" : "error" };
  if (!res.tokens?.access_token || !res.tokens.refresh_token) return { s: "error" };
  const { error } = await supabase.auth.setSession(res.tokens);
  return { s: error ? "error" : "signed-in" };
}

async function viaAuthServer(provider: SocialProvider, d: SocialDeps): Promise<SocialResult> {
  const { data, error } = await supabase.auth.signInWithOAuth({
    provider,
    options: { redirectTo: `${d.origin}/auth`, skipBrowserRedirect: true },
  });
  if (error) return { s: cancelled(error) ? "cancelled" : "error" };
  if (!isOwnAuthorizeUrl(data?.url, d.backendUrl)) return { s: "error" };
  // Ask first, leave second: a provider the backend cannot serve answers 4xx
  // with raw JSON, and the visitor must not be sent to that page. A working
  // provider answers with a redirect, which stays opaque here.
  let refused: number | null = null;
  try {
    const probe = await d.fetch(data.url, { redirect: "manual", credentials: "omit" });
    if (probe.type !== "opaqueredirect" && probe.status >= 400) refused = probe.status;
  } catch {
    // The probe itself could not run (offline, blocked): the redirect below is
    // what happened before this check existed.
  }
  if (refused !== null) return { s: refused < 500 ? "unavailable" : "error" };
  d.assign(data.url);
  return { s: "leaving" };
}

export async function signInWithProvider(provider: SocialProvider, deps: SocialDeps = browserDeps()): Promise<SocialResult> {
  try {
    return await (oauthChannel(deps.hostname) === "lovable" ? viaBroker(provider, deps) : viaAuthServer(provider, deps));
  } catch (e) {
    return { s: cancelled(e) ? "cancelled" : "error" };
  }
}

export type Notice = { tone: "ok" | "error" | "info"; text: string };

export function socialNotice(result: SocialResult, provider: SocialProvider): Notice | null {
  const name = SOCIAL_LABEL[provider];
  switch (result.s) {
    case "signed-in":
    case "leaving": return null;
    case "cancelled": return { tone: "info", text: "Logowanie zostało anulowane." };
    case "unavailable": return { tone: "error", text: `Logowanie przez ${name} jest teraz niedostępne. Zaloguj się adresem e-mail i hasłem.` };
    default: return { tone: "error", text: `Nie udało się zalogować przez ${name}. Spróbuj ponownie.` };
  }
}

type AuthErrorLike = { code?: string | undefined; status?: number | undefined; name?: string | undefined } | null | undefined;

export const CONNECTION_FAILED = "Nie udało się połączyć z serwerem logowania. Sprawdź połączenie i spróbuj ponownie.";

/** The auth server was not reached or failed — says nothing about the password or the link. */
export function isConnectionFailure(error: AuthErrorLike): boolean {
  const status = error?.status;
  return error?.name === "AuthRetryableFetchError" || status === 0 || (typeof status === "number" && status >= 500);
}

/** A wrong password and a server that cannot be reached are different messages. */
export function passwordLoginText(error: AuthErrorLike): string {
  switch (error?.code) {
    case "email_not_confirmed": return "Konto nie jest jeszcze aktywne — adres e-mail nie został potwierdzony. Kliknij link z wiadomości albo wyślij nowy.";
    case "user_banned": return "To konto jest nieaktywne. Skontaktuj się z administratorem.";
    case "over_request_rate_limit": return "Zbyt wiele prób logowania. Odczekaj chwilę i spróbuj ponownie.";
    case "email_provider_disabled": return "Logowanie adresem e-mail i hasłem jest teraz wyłączone.";
    case "invalid_credentials": return WRONG_PASSWORD;
  }
  const status = error?.status;
  if (isConnectionFailure(error)) return CONNECTION_FAILED;
  if (status === 429) return "Zbyt wiele prób logowania. Odczekaj chwilę i spróbuj ponownie.";
  if (status === 400 || status === 401 || status === 422) return WRONG_PASSWORD;
  return "Nie udało się zalogować. Spróbuj ponownie.";
}

// Says the same thing for every address, so it does not reveal whether an
// account exists or how it was created.
export const WRONG_PASSWORD = "Nieprawidłowy e-mail lub hasło. Konto założone przez Google lub Apple nie ma hasła — użyj tego przycisku albo ustaw hasło przez „Nie pamiętasz hasła?”.";

const SOCIAL_RETURN_ERRORS = new Set(["server_error", "unexpected_failure", "provider_disabled", "oauth_provider_not_supported", "validation_failed", "bad_oauth_state", "bad_oauth_callback", "provider_email_needs_verification", "temporarily_unavailable"]);

/** Message for a landing on /auth from an e-mail link or from Google/Apple. */
export function returnNotice({ type, errorCode }: { type: string | null; errorCode: string | null }): Notice | null {
  if (errorCode === "otp_expired") return { tone: "error", text: "Link wygasł lub został już użyty. Jeśli konto jest już aktywne, zaloguj się. W przeciwnym razie wyślij nowy link aktywacyjny." };
  if (errorCode === "access_denied") return { tone: "info", text: "Logowanie zostało anulowane." };
  if (errorCode && SOCIAL_RETURN_ERRORS.has(errorCode)) return { tone: "error", text: "Nie udało się dokończyć logowania przez Google lub Apple. Spróbuj ponownie albo zaloguj się adresem e-mail i hasłem." };
  if (errorCode) return { tone: "error", text: "Link jest nieprawidłowy. Zaloguj się lub wyślij nowy link aktywacyjny." };
  if (type === "signup" || type === "email_change") return { tone: "ok", text: "Adres e-mail został potwierdzony. Możesz się zalogować." };
  return null;
}
