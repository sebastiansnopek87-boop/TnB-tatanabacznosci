import { createFileRoute, Link, useNavigate } from "@tanstack/react-router";
import { useQueryClient } from "@tanstack/react-query";
import { useEffect, useRef, useState, type FormEvent } from "react";
import { z } from "zod";
import { toast } from "sonner";
import { supabase } from "@/integrations/supabase/client";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { AuthNotice, AuthShell, readAuthUrlParams } from "@/components/auth/AuthShell";
import { useAuth } from "@/hooks/use-auth";
import { usePlatformSettings } from "@/hooks/use-platform-settings";
import { afterSignIn, isAdminOnlyEntry, roleGranted, safeReturn } from "@/lib/access";
import { passwordLoginText, returnNotice, signInWithProvider, socialNotice, type Notice, type SocialProvider } from "@/lib/api/sign-in";
import { readAdminMfaState, listMfaFactors, verifyTotp } from "@/lib/api/security";
import { get2faSettings, send2faEmailCode, verify2faEmailCode, type TwoFactorState } from "@/lib/api/two-factor";

export const Route = createFileRoute("/auth")({
  head: () => ({
    meta: [
      { title: "Logowanie — Tata Na Baczności" },
      { name: "description", content: "Logowanie i rejestracja w Tata Na Baczności." },
      { property: "og:title", content: "Logowanie — Tata Na Baczności" },
      { property: "og:description", content: "Logowanie i rejestracja w Tata Na Baczności." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
      { name: "robots", content: "noindex, nofollow" },
    ],
  }),
  validateSearch: (s: Record<string, unknown>): { tryb?: "rejestracja"; powrot?: string; admin?: boolean } => ({
    ...(s["tryb"] === "rejestracja" ? { tryb: "rejestracja" as const } : {}),
    ...(typeof s["powrot"] === "string" && safeReturn(s["powrot"]) ? { powrot: s["powrot"] } : {}),
    ...(s["admin"] === true || s["admin"] === 1 || s["admin"] === "1" ? { admin: true } : {}),
  }),
  component: AuthPage,
});

// Return targets are limited to known in-app paths (no open redirects): see safeReturn.
const RETURN_KEY = "tnb-return";

type Mode = "login" | "register" | "register-sent" | "reset" | "reset-sent" | "mfa" | "email-2fa";
type Msg = Notice | null;

const emailSchema = z.string().trim().email();

function AuthPage() {
  const navigate = useNavigate();
  const qc = useQueryClient();
  const auth = useAuth();
  const redirected = useRef(false);
  const search = Route.useSearch();
  const { data: publicSettings, isLoading: settingsLoading } = usePlatformSettings();
  // Restrict the entry only when maintenance is positively confirmed or the admin route was requested.
  // A public-settings outage must not silently convert every user login into an admin-only login.
  const adminOnly = isAdminOnlyEntry({ explicitAdmin: search.admin === true, maintenanceEnabled: publicSettings?.maintenance_enabled });
  const [mode, setMode] = useState<Mode>(adminOnly ? "login" : search.tryb === "rejestracja" ? "register" : "login");
  const [password2, setPassword2] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [busy, setBusy] = useState(false);
  const [consentTerms, setConsentTerms] = useState(false);
  const [consentPrivacy, setConsentPrivacy] = useState(false);
  // MFA flow: when an admin logs in and MFA is required, we store the factor id
  // and show a code-entry form before completing sign-in.
  const [mfaFactorId, setMfaFactorId] = useState<string | null>(null);
  const [mfaCode, setMfaCode] = useState("");
  const [mfaAttempts, setMfaAttempts] = useState(0);
  // Email 2FA flow: when a user has method=email, we show a code-entry form.
  const [emailChallengeId, setEmailChallengeId] = useState<string | null>(null);
  const [email2faCode, setEmail2faCode] = useState("");
  const [email2faAttempts, setEmail2faAttempts] = useState(0);
  const [email2faSending, setEmail2faSending] = useState(false);
  // Read once, before anything can clean the address: a return from an e-mail
  // link or from Google/Apple carries its outcome in the URL.
  const [landing] = useState(readAuthUrlParams);
  const [msg, setMsg] = useState<Msg>(() => returnNotice(landing));
  const [fieldErr, setFieldErr] = useState<{ email?: string; password?: string }>({});
  useEffect(() => {
    if (search.powrot) sessionStorage.setItem(RETURN_KEY, search.powrot);
  }, [search.powrot]);
  const interactive = useRef(false);
  const goAfter = () => {
    if (redirected.current) return;
    redirected.current = true;
    const oauthAt = Number(sessionStorage.getItem("tnb-social-entry"));
    sessionStorage.removeItem("tnb-social-entry");
    if (interactive.current || (!landing.errorCode && !landing.type && Date.now() - oauthAt < 600000))
      window.dispatchEvent(new Event("tnb-login-complete"));
    const r = search.powrot ?? sessionStorage.getItem(RETURN_KEY);
    if (r) sessionStorage.removeItem(RETURN_KEY);
    return navigate({ href: afterSignIn({ adminOnly, stored: r }), replace: true });
  };

  // Shared completion path after any sign-in method: checks 2FA state before
  // proceeding to admin access or redirect. This is the single entry point used
  // by password login, OAuth return, session restore, and code verification.
  const completeSignInInFlight = useRef<Promise<void> | null>(null);
  function completeSignIn(): Promise<void> {
    return completeSignInInFlight.current ??= doCompleteSignIn().finally(() => { completeSignInInFlight.current = null; });
  }
  async function doCompleteSignIn(): Promise<void> {
    const { data: userData, error: userError } = await supabase.auth.getUser();
    const userId = userData.user?.id;
    if (userError || !userId) {
      setMsg({ tone: "error", text: "Nie udało się potwierdzić sesji. Spróbuj ponownie." });
      return;
    }
    let state: TwoFactorState;
    try {
      const settings = await get2faSettings();
      state = settings.state;
    } catch {
      setMsg({ tone: "error", text: "Nie udało się sprawdzić ustawień bezpieczeństwa. Spróbuj ponownie." });
      return;
    }
    if (state === "totp_required") {
      const { factors, error: factorError } = await listMfaFactors();
      const verifiedFactor = factors.find((f) => f.status === "verified");
      if (factorError || !verifiedFactor) {
        await supabase.auth.signOut();
        setMsg({ tone: "error", text: "Twoje konto wymaga weryfikacji TOTP, ale nie masz zarejestrowanego czynnika. Skontaktuj się z obsługą." });
        return;
      }
      setMfaFactorId(verifiedFactor.id);
      setMfaCode("");
      setMfaAttempts(0);
      setMode("mfa");
      setMsg({ tone: "info", text: "Podaj kod z aplikacji autoryzującej." });
      return;
    }
    if (state === "email_required") {
      // Send first code and switch to email-2fa mode.
      setMode("email-2fa");
      setEmail2faCode("");
      setEmail2faAttempts(0);
      setMsg({ tone: "info", text: "Wysyłamy kod weryfikacyjny na Twój adres e-mail…" });
      setEmail2faSending(true);
      try {
        const result = await send2faEmailCode("login");
        if (result.ok && result.challenge_id) {
          setEmailChallengeId(result.challenge_id);
          setMsg({ tone: "info", text: "Wpisz kod, który wysłaliśmy na Twój adres e-mail." });
        } else {
          setMsg({ tone: "error", text: "Nie udało się wysłać kodu. " + (result.error ?? "") });
        }
      } catch (e) {
        setMsg({ tone: "error", text: e instanceof Error && e.message.trim() ? e.message : "Nie udało się wysłać kodu weryfikacyjnego. Spróbuj ponownie." });
      } finally {
        setEmail2faSending(false);
      }
      return;
    }
    // state === "ready" — proceed.
    if (adminOnly) {
      const ok = await getAdminAccess();
      if (ok) { toast.success("Zalogowano pomyślnie."); goAfter(); }
      return;
    }
    toast.success("Zalogowano pomyślnie.");
    goAfter();
  }
  const adminAccessInFlight = useRef<Promise<boolean> | null>(null);
  function getAdminAccess(): Promise<boolean> {
    return adminAccessInFlight.current ??= checkAdminAccess().finally(() => { adminAccessInFlight.current = null; });
  }
  async function checkAdminAccess(): Promise<boolean> {
    const { data: userData, error: userError } = await supabase.auth.getUser();
    const userId = userData.user?.id;
    if (userError || !userId) {
      await supabase.auth.signOut();
      setMsg({ tone: "error", text: "Nie udało się potwierdzić tożsamości administratora." });
      return false;
    }
    const { data: allowed, error: roleError } = await supabase.rpc("has_role", { _user_id: userId, _role: "admin" });
    if (roleError || !roleGranted(allowed)) {
      await supabase.auth.signOut();
      setMsg({ tone: "error", text: "To konto nie ma uprawnień administratora." });
      return false;
    }
    const mfaState = await readAdminMfaState();
    if (mfaState === "off" || mfaState === "verified") return true;
    if (mfaState === "unavailable") {
      await supabase.auth.signOut();
      setMsg({ tone: "error", text: "Nie udało się sprawdzić stanu uwierzytelnienia dwuskładnikowego. Spróbuj ponownie." });
      return false;
    }
    // mfaState === "required" — need a verified TOTP factor.
    const { factors, error: factorError } = await listMfaFactors();
    const verifiedFactor = factors.find((f) => f.status === "verified");
    if (factorError || !verifiedFactor) {
      await supabase.auth.signOut();
      setMsg({ tone: "error", text: "Wymagane jest uwierzytelnienie dwuskładnikowe, ale to konto nie ma zarejestrowanego czynnika. Skontaktuj się z superadministratorem." });
      return false;
    }
    setMfaFactorId(verifiedFactor.id);
    setMfaCode("");
    setMfaAttempts(0);
    setMode("mfa");
    setMsg({ tone: "info", text: "Podaj kod z aplikacji autoryzującej." });
    return false;
  }

  // Already signed in (also the return point after Google/Apple) → profile.
  useEffect(() => {
    if (settingsLoading && !search.admin) return;
    let active = true;
    const run = async () => {
      const { data } = await supabase.auth.getUser();
      if (!active || !data.user?.email_confirmed_at) return;
      await completeSignIn();
    };
    run().catch(() => { if (active) setMsg({ tone: "error", text: "Nie udało się sprawdzić sesji. Spróbuj ponownie." }); });
    return () => { active = false; };
  }, [navigate, adminOnly, settingsLoading, search.admin]);
  const shownTryb = useRef(search.tryb);
  useEffect(() => {
    if (shownTryb.current === search.tryb) return;
    shownTryb.current = search.tryb;
    setMode(search.tryb === "rejestracja" ? "register" : "login"); setMsg(null);
  }, [search.tryb]);

  // Landing from an e-mail link or a provider: the message is already set; the
  // one-time parameters leave the address bar.
  useEffect(() => {
    if (auth.status === "loading") return;
    if (landing.errorCode) setMode("login");
    if (landing.errorCode || landing.type) {
      // Wait until Supabase has consumed the callback. Keep TanStack history
      // state and the return target rather than discarding the entire query.
      const url = new URL(window.location.href);
      for (const key of ["type", "error", "error_code", "error_description"]) url.searchParams.delete(key);
      if (landing.type || landing.errorCode) url.hash = "";
      window.history.replaceState(window.history.state, "", url.pathname + url.search + url.hash);
    }
  }, [landing, auth.status]);

  const [resent, setResent] = useState(false);
  async function resendActivation() {
    if (!emailSchema.safeParse(email).success) return setFieldErr({ email: "Podaj poprawny adres e-mail, aby wysłać nowy link." });
    setBusy(true);
    const { error } = await supabase.auth.resend({ type: "signup", email: email.trim(), options: { emailRedirectTo: `${window.location.origin}/auth` } })
      .catch(() => ({ error: { name: "AuthRetryableFetchError", status: 0, code: undefined } }));
    setBusy(false);
    if (error && (error.status === 429 || error.code === "over_email_send_rate_limit")) return setMsg({ tone: "error", text: "Wysłano zbyt wiele wiadomości. Odczekaj kilka minut i spróbuj ponownie." });
    if (error && (error.status === 0 || (error.status ?? 0) >= 500)) return setMsg({ tone: "error", text: "Nie udało się połączyć z usługą pocztową. Spróbuj ponownie." });
    // Neutral message either way — does not reveal whether the address has an account.
    setResent(true);
    setMsg({ tone: "ok", text: "Jeśli konto dla tego adresu czeka na aktywację, wysłaliśmy nowy link. Sprawdź też folder Spam." });
  }

  function go(m: Mode) { setResent(false); setMode(m); setMsg(null); setFieldErr({}); }

  function validate(needPassword: boolean) {
    const e: typeof fieldErr = {};
    if (!emailSchema.safeParse(email).success) e.email = "Podaj poprawny adres e-mail.";
    if (needPassword && !password) e.password = "Podaj hasło.";
    setFieldErr(e);
    return Object.keys(e).length === 0;
  }

  async function onLogin(e: FormEvent) {
    e.preventDefault();
    if (!validate(true)) return;
    setBusy(true); setMsg(null);
    interactive.current = true;
    const { error } = await supabase.auth.signInWithPassword({ email: email.trim(), password })
      .catch((e: unknown) => ({ error: { name: "AuthRetryableFetchError", status: 0, cause: e } }));
    setBusy(false);
    if (error) return setMsg({ tone: "error", text: passwordLoginText(error) });
    setBusy(true);
    await completeSignIn();
    setBusy(false);
  }

  async function onRegister(e: FormEvent) {
    e.preventDefault();
    if (!validate(true)) return;
    if (password.length > 72) return setFieldErr({ password: "Hasło może mieć najwyżej 72 znaki." });
    if (password.length < 8) return setFieldErr({ password: "Hasło musi mieć co najmniej 8 znaków." });
    if (password !== password2) return setFieldErr({ password: "Hasła nie są identyczne." });
    if (!consentTerms || !consentPrivacy) return setMsg({ tone: "error", text: "Musisz zaakceptować Regulamin i Politykę prywatności, aby założyć konto." });
    setBusy(true); setMsg(null);
    const consentAt = new Date().toISOString();
    const { data, error } = await supabase.auth.signUp({ email: email.trim(), password, options: { emailRedirectTo: `${window.location.origin}/auth`, data: { consent_terms: consentTerms, consent_privacy: consentPrivacy, consent_terms_at: consentAt, consent_privacy_at: consentAt } } })
      .catch(() => ({ data: null, error: { name: "AuthRetryableFetchError", status: 0, code: undefined, message: "network" } }));
    setBusy(false);
    if (error) {
      const text = /weak|pwned|leaked/i.test(error.message) || error.code === "weak_password"
        ? "To hasło jest zbyt słabe lub wyciekło w sieci. Wybierz inne."
        : /not allowed|invalid/i.test(error.message) ? "Ten adres e-mail nie może zostać użyty. Podaj inny adres."
        : error.status === 429 ? "Zbyt wiele prób. Odczekaj chwilę i spróbuj ponownie."
        : "Nie udało się założyć konta. Spróbuj ponownie.";
      return setMsg({ tone: "error", text });
    }
    if (data?.session) { setBusy(true); await completeSignIn(); setBusy(false); return; }
    setMode("register-sent");
  }

  async function oauth(provider: SocialProvider) {
    if (busy) return;
    setMsg(null);
    setBusy(true);
    sessionStorage.setItem("tnb-social-entry", String(Date.now()));
    const result = await signInWithProvider(provider);
    // "leaving": the browser is on its way to the provider — the form stays busy.
    if (result.s === "leaving") return;
    setBusy(false);
    if (result.s === "signed-in") return completeSignIn();
    sessionStorage.removeItem("tnb-social-entry");
    setMsg(socialNotice(result, provider));
  }

  const social = (
    <div className="space-y-3">
      <button type="button" disabled={busy} onClick={() => oauth("google")} className="flex h-11 w-full items-center justify-center gap-3 rounded-md border border-border bg-foreground text-sm font-medium text-background transition-opacity hover:opacity-90 disabled:opacity-50">
        <svg aria-hidden viewBox="0 0 48 48" className="h-5 w-5"><path fill="#FFC107" d="M43.6 20.5H42V20H24v8h11.3C33.7 32.7 29.2 36 24 36c-6.6 0-12-5.4-12-12s5.4-12 12-12c3.1 0 5.8 1.2 7.9 3.1l5.7-5.7C34 6.1 29.3 4 24 4 12.9 4 4 12.9 4 24s8.9 20 20 20 20-8.9 20-20c0-1.3-.1-2.4-.4-3.5z"/><path fill="#FF3D00" d="M6.3 14.7l6.6 4.8C14.7 15.1 19 12 24 12c3.1 0 5.8 1.2 7.9 3.1l5.7-5.7C34 6.1 29.3 4 24 4 16.3 4 9.7 8.3 6.3 14.7z"/><path fill="#4CAF50" d="M24 44c5.2 0 9.9-2 13.4-5.2l-6.2-5.2C29.2 35.1 26.7 36 24 36c-5.2 0-9.6-3.3-11.3-8l-6.5 5C9.5 39.6 16.2 44 24 44z"/><path fill="#1976D2" d="M43.6 20.5H42V20H24v8h11.3c-.8 2.2-2.2 4.2-4.1 5.6l6.2 5.2C37 39.2 44 34 44 24c0-1.3-.1-2.4-.4-3.5z"/></svg>
        Kontynuuj z Google
      </button>
      <button type="button" disabled={busy} onClick={() => oauth("apple")} className="flex h-11 w-full items-center justify-center gap-3 rounded-md border border-foreground/20 bg-background text-sm font-medium text-foreground transition-colors hover:bg-foreground/5 disabled:opacity-50">
        <svg aria-hidden viewBox="0 0 384 512" className="h-5 w-5 fill-current"><path d="M318.7 268.7c-.2-36.7 16.4-64.4 50-84.8-18.8-26.9-47.2-41.7-84.7-44.6-35.5-2.8-74.3 20.7-88.5 20.7-15 0-49.4-19.7-76.4-19.7C63.3 141.2 4 184.8 4 273.5q0 39.3 14.4 81.2c12.8 36.7 59 126.7 107.2 125.2 25.2-.6 43-17.9 75.8-17.9 31.8 0 48.3 17.9 76.4 17.9 48.6-.7 90.4-82.5 102.6-119.3-65.2-30.7-61.7-90-61.7-91.9zm-56.6-164.2c27.3-32.4 24.8-61.9 24-72.5-24.1 1.4-52 16.4-67.9 34.9-17.5 19.8-27.8 44.3-25.6 71.9 26.1 2 49.9-11.4 69.5-34.3z"/></svg>
        Kontynuuj z Apple
      </button>
      <div className="flex items-center gap-3 py-1 text-xs uppercase tracking-[0.15em] text-muted-foreground"><span className="h-px flex-1 bg-border" />lub<span className="h-px flex-1 bg-border" /></div>
    </div>
  );

  async function onMfaVerify(e: FormEvent) {
    e.preventDefault();
    if (!mfaFactorId) return;
    const code = mfaCode.trim().replace(/\s/g, "");
    if (!/^\d{6}$/.test(code)) return setMsg({ tone: "error", text: "Podaj 6-cyfrowy kod z aplikacji autoryzującej." });
    setBusy(true); setMsg(null);
    const { verified, error } = await verifyTotp(mfaFactorId, code);
    setBusy(false);
    if (verified) {
      // After MFA verification the session is AAL2; clear the cached
      // admin-status (which holds the stale 'required' answer) so the panel
      // re-checks access with the new AAL2 token instead of redirecting back.
      qc.removeQueries({ queryKey: ["admin-status"] });
      interactive.current = true;
      toast.success("Uwierzytelnienie dwuskładnikowe potwierdzone.");
      // Re-check 2FA state with the updated token, then proceed.
      await completeSignIn();
      return;
    }
    const next = mfaAttempts + 1;
    setMfaAttempts(next);
    setMfaCode("");
    if (next >= 3) {
      await supabase.auth.signOut();
      setMode("login");
      setMsg({ tone: "error", text: "Zbyt wiele nieudanych prób MFA. Zaloguj się ponownie." });
      setMfaFactorId(null);
      return;
    }
    setMsg({ tone: "error", text: error ? `Nieprawidłowy kod. ${3 - next} prób pozostało.` : "Nieprawidłowy kod. Spróbuj ponownie." });
  }

  async function onEmail2faVerify(e: FormEvent) {
    e.preventDefault();
    if (!emailChallengeId) return;
    const code = email2faCode.trim().replace(/\s/g, "");
    if (!/^\d{6}$/.test(code)) return setMsg({ tone: "error", text: "Podaj 6-cyfrowy kod z wiadomości e-mail." });
    setBusy(true); setMsg(null);
    try {
      const { ok, error, attempts_remaining } = await verify2faEmailCode("login", emailChallengeId, code);
      if (ok) {
        interactive.current = true;
        toast.success("Weryfikacja e-mail potwierdzona.");
        await completeSignIn();
        return;
      }
      const next = email2faAttempts + 1;
      setEmail2faAttempts(next);
      setEmail2faCode("");
      if (error === "blocked" || error === "expired" || next >= 3) {
        setEmailChallengeId(null);
        setMsg({ tone: "error", text: error === "expired" ? "Kod wygasł. Poproś o nowy." : "Zbyt wiele nieudanych prób. Poproś o nowy kod." });
        return;
      }
      setMsg({ tone: "error", text: `Nieprawidłowy kod. ${attempts_remaining ?? 3 - next} prób pozostało.` });
    } catch {
      setMsg({ tone: "error", text: "Nie udało się zweryfikować kodu. Spróbuj ponownie." });
    } finally {
      setBusy(false);
    }
  }

  async function resendEmail2faCode() {
    if (busy || email2faSending) return;
    setEmail2faSending(true); setMsg(null);
    try {
      const result = await send2faEmailCode("login");
      if (result.ok && result.challenge_id) {
        setEmailChallengeId(result.challenge_id);
        setEmail2faCode("");
        setEmail2faAttempts(0);
        setMsg({ tone: "info", text: "Wysłaliśmy nowy kod na Twój adres e-mail." });
      } else {
        setMsg({ tone: "error", text: "Nie udało się wysłać kodu. " + (result.error ?? "") });
      }
    } catch (e) {
      setMsg({ tone: "error", text: e instanceof Error && e.message.trim() ? e.message : "Nie udało się wysłać kodu. Spróbuj ponownie." });
    } finally {
      setEmail2faSending(false);
    }
  }

  async function onReset(e: FormEvent) {
    e.preventDefault();
    if (!validate(false)) return;
    setBusy(true); setMsg(null);
    const { error } = await supabase.auth.resetPasswordForEmail(email.trim(), { redirectTo: `${window.location.origin}/reset-password` });
    setBusy(false);
    if (error) {
      const text = error.code === "over_email_send_rate_limit" || error.status === 429
        ? "Wysłano zbyt wiele wiadomości w krótkim czasie. Odczekaj kilka minut i spróbuj ponownie."
        : "Nie udało się wysłać wiadomości. Spróbuj ponownie później.";
      return setMsg({ tone: "error", text });
    }
    setMode("reset-sent");
  }

  const emailField = (
    <div className="space-y-2">
      <Label htmlFor="email">Adres e-mail</Label>
      <Input id="email" type="email" autoComplete="email" value={email} aria-invalid={!!fieldErr.email}
        className="h-11 bg-background/60" onChange={(e) => setEmail(e.target.value)} />
      {fieldErr.email && <p className="text-xs text-destructive">{fieldErr.email}</p>}
    </div>
  );

  const helper = (label: string, m: Mode) => (
    <button type="button" onClick={() => go(m)} className="text-sm text-gold underline-offset-4 hover:underline">{label}</button>
  );

  if (settingsLoading && !search.admin) {
    return <AuthShell step="Sprawdzanie dostępu" title="Chwileczkę" lead="Sprawdzamy dostęp do platformy.">{null}</AuthShell>;
  }

  if (mode === "register-sent" && !adminOnly) {
    return (
      <AuthShell step="Rejestracja · krok 2 z 2" title="Potwierdź adres"
        lead={<>Jeśli adres <span className="text-foreground">{email.trim()}</span> nie ma jeszcze konta, wysłaliśmy na niego link aktywacyjny. Po kliknięciu linku konto będzie aktywne. Możesz wtedy reagować i zapisywać artykuły. Do komentowania potrzebne będą imię, nazwisko, podpis i zgoda administratora.</>}>
        <AuthNotice tone={msg?.tone ?? "ok"}>{msg?.text ?? "Sprawdź też folder Spam. Jeśli masz już konto, po prostu się zaloguj."}</AuthNotice>
        <div className="mt-6 flex flex-wrap gap-x-6 gap-y-3">
          {!resent && <button type="button" disabled={busy} onClick={resendActivation} className="text-sm text-gold underline-offset-4 hover:underline disabled:opacity-50">{busy ? "Wysyłanie…" : "Wyślij link ponownie"}</button>}
          {helper("Wróć do logowania", "login")}
        </div>
      </AuthShell>
    );
  }

  if (mode === "register" && !adminOnly) {
    return (
      <AuthShell step="Rejestracja · krok 1 z 2" title="Załóż konto" lead="Dołącz do społeczności Tata Na Baczności."
        footer={<>Masz już konto? {helper("Zaloguj się", "login")}</>}>
        {social}
        <form onSubmit={onRegister} noValidate className="mt-4 space-y-5">
          {emailField}
          <div className="space-y-2">
            <Label htmlFor="password">Hasło (min. 8 znaków)</Label>
            <Input id="password" type="password" autoComplete="new-password" value={password} aria-invalid={!!fieldErr.password}
              className="h-11 bg-background/60" onChange={(e) => setPassword(e.target.value)} />
          </div>
          <div className="space-y-2">
            <Label htmlFor="password2">Powtórz hasło</Label>
            <Input id="password2" type="password" autoComplete="new-password" value={password2}
              className="h-11 bg-background/60" onChange={(e) => setPassword2(e.target.value)} />
            {fieldErr.password && <p className="text-xs text-destructive">{fieldErr.password}</p>}
          </div>
          {msg && <AuthNotice tone={msg.tone}>{msg.text}</AuthNotice>}
          <div className="space-y-3 rounded-sm border border-border/60 p-4">
            <label className="flex items-start gap-3 text-xs leading-relaxed text-foreground/80">
              <input type="checkbox" checked={consentTerms} onChange={(e) => setConsentTerms(e.target.checked)} className="mt-0.5 accent-[var(--color-gold)]" />
              <span>Akceptuję <Link to="/regulamin" target="_blank" rel="noopener noreferrer" className="text-gold underline">Regulamin</Link>. *</span>
            </label>
            <label className="flex items-start gap-3 text-xs leading-relaxed text-foreground/80">
              <input type="checkbox" checked={consentPrivacy} onChange={(e) => setConsentPrivacy(e.target.checked)} className="mt-0.5 accent-[var(--color-gold)]" />
              <span>Przeczytałem/am i akceptuję <Link to="/polityka-prywatnosci" target="_blank" rel="noopener noreferrer" className="text-gold underline">Politykę prywatności</Link>. *</span>
            </label>
          </div>
          <Button type="submit" className="h-11 w-full uppercase tracking-[0.15em]" disabled={busy}>
            {busy ? "Zakładanie konta…" : "Załóż konto"}
          </Button>
        </form>
      </AuthShell>
    );
  }

  if (mode === "reset-sent") {
    return (
      <AuthShell step="Odzyskiwanie hasła · krok 2 z 3" title="Sprawdź skrzynkę"
        lead={<>Jeśli konto dla adresu <span className="text-foreground">{email.trim()}</span> istnieje, wysłaliśmy na nie link do ustawienia nowego hasła.</>}>
        <AuthNotice tone="ok">Link jest jednorazowy i ważny przez ograniczony czas. Sprawdź też folder Spam.</AuthNotice>
        <div className="mt-6">{helper("Wróć do logowania", "login")}</div>
      </AuthShell>
    );
  }

  if (mode === "mfa") {
    return (
      <AuthShell step="Weryfikacja MFA" title="Kod z aplikacji" lead="Podaj 6-cyfrowy kod z aplikacji autoryzującej (np. Google Authenticator, Authy).">
        <form onSubmit={onMfaVerify} noValidate className="space-y-5">
          <div className="space-y-2">
            <Label htmlFor="mfa-code">Kod weryfikacyjny</Label>
            <Input id="mfa-code" inputMode="numeric" autoComplete="one-time-code" maxLength={6} value={mfaCode}
              aria-invalid={!!(msg && msg.tone === "error")} placeholder="000000"
              className="h-11 bg-background/60 tracking-[0.3em]" onChange={(e) => setMfaCode(e.target.value)} autoFocus />
          </div>
          {msg && <AuthNotice tone={msg.tone}>{msg.text}</AuthNotice>}
          <Button type="submit" className="h-11 w-full uppercase tracking-[0.15em]" disabled={busy}>
            {busy ? "Weryfikacja…" : "Potwierdź kod"}
          </Button>
          <button type="button" disabled={busy} onClick={async () => {
            await supabase.auth.signOut();
            setMode("login"); setMfaFactorId(null); setMsg(null);
          }} className="text-sm text-muted-foreground underline-offset-4 hover:underline">Anuluj i wyloguj</button>
        </form>
      </AuthShell>
    );
  }

  if (mode === "email-2fa") {
    return (
      <AuthShell step="Weryfikacja e-mail" title="Kod z e-mail" lead="Wysłaliśmy 6-cyfrowy kod na Twój adres e-mail. Wpisz go poniżej, aby dokończyć logowanie.">
        <form onSubmit={onEmail2faVerify} noValidate className="space-y-5">
          <div className="space-y-2">
            <Label htmlFor="email-2fa-code">Kod weryfikacyjny</Label>
            <Input id="email-2fa-code" inputMode="numeric" autoComplete="one-time-code" maxLength={6} value={email2faCode}
              aria-invalid={!!(msg && msg.tone === "error")} placeholder="000000"
              className="h-11 bg-background/60 tracking-[0.3em]" onChange={(e) => setEmail2faCode(e.target.value)} autoFocus />
          </div>
          {msg && <AuthNotice tone={msg.tone}>{msg.text}</AuthNotice>}
          <Button type="submit" className="h-11 w-full uppercase tracking-[0.15em]" disabled={busy || email2faSending}>
            {busy ? "Weryfikacja…" : "Potwierdź kod"}
          </Button>
          <button type="button" disabled={busy || email2faSending} onClick={resendEmail2faCode} className="text-sm text-gold underline-offset-4 hover:underline">
            {email2faSending ? "Wysyłanie…" : "Wyślij nowy kod"}
          </button>
          <button type="button" disabled={busy} onClick={async () => {
            await supabase.auth.signOut();
            setMode("login"); setEmailChallengeId(null); setEmail2faCode(""); setEmail2faAttempts(0); setMsg(null);
          }} className="text-sm text-muted-foreground underline-offset-4 hover:underline">Anuluj i wyloguj</button>
        </form>
      </AuthShell>
    );
  }

  if (mode === "reset") {
    return (
      <AuthShell step="Odzyskiwanie hasła · krok 1 z 3" title="Nie pamiętasz hasła?"
        lead="Podaj adres e-mail konta. Wyślemy link, dzięki któremu ustawisz nowe hasło.">
        <form onSubmit={onReset} noValidate className="space-y-5">
          {emailField}
          {msg && <AuthNotice tone={msg.tone}>{msg.text}</AuthNotice>}
          <Button type="submit" className="h-11 w-full uppercase tracking-[0.15em]" disabled={busy}>
            {busy ? "Wysyłanie…" : "Wyślij link"}
          </Button>
          {helper("Wróć do logowania", "login")}
        </form>
      </AuthShell>
    );
  }

  return (
    <AuthShell step={adminOnly ? "Dostęp administracyjny" : "Logowanie"} title="Zaloguj się" lead={adminOnly ? "Logowanie do panelu administratora." : "Zaloguj się do Moje TNB."}
      footer={adminOnly ? undefined : <>Nie masz konta? {helper("Rejestracja", "register")}</>}>
      {!adminOnly && social}
      <form onSubmit={onLogin} noValidate className="mt-4 space-y-5">
        {emailField}
        <div className="space-y-2">
          <div className="flex items-baseline justify-between gap-3">
            <Label htmlFor="password">Hasło</Label>
            <button type="button" onClick={() => go("reset")} className="text-xs text-gold underline-offset-4 hover:underline">Nie pamiętasz hasła?</button>
          </div>
          <Input id="password" type="password" autoComplete="current-password" value={password} aria-invalid={!!fieldErr.password}
            className="h-11 bg-background/60" onChange={(e) => setPassword(e.target.value)} />
          {fieldErr.password && <p className="text-xs text-destructive">{fieldErr.password}</p>}
        </div>
        {msg && <AuthNotice tone={msg.tone}>{msg.text}</AuthNotice>}
        {msg?.tone === "error" && /aktywn|potwierdz/i.test(msg.text) && !resent && (
          <button type="button" disabled={busy} onClick={resendActivation} className="text-sm text-gold underline-offset-4 hover:underline disabled:opacity-50">Wyślij nowy link aktywacyjny</button>
        )}
        <Button type="submit" className="h-11 w-full uppercase tracking-[0.15em]" disabled={busy}>
          {busy ? "Logowanie…" : "Zaloguj"}
        </Button>
      </form>
    </AuthShell>
  );
}
