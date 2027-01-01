import { commentAccess } from "@/lib/api/article-comment-access";
import { useState, type FormEvent, type ReactNode } from "react";
import type { User } from "@supabase/supabase-js";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { z } from "zod";
import { supabase } from "@/integrations/supabase/client";
import { CONNECTION_FAILED, isConnectionFailure } from "@/lib/api/sign-in";
import { AuthNotice } from "@/components/auth/AuthShell";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { get2faSettings, set2faMethod, send2faEmailCode, verify2faEmailCode, RESPONSIBILITY_NOTICE_VERSION, type TwoFactorMethod } from "@/lib/api/two-factor";
import { Link } from "@tanstack/react-router";

// Profile data lives in the user's own auth metadata — no extra table; only the signed-in user can read/write it.
type Profile = { nick: string; first_name: string; last_name: string; phone_prefix: string; phone: string };

const profileSchema = z.object({
  nick: z.string().trim().max(40, "Nick może mieć maksymalnie 40 znaków."),
  first_name: z.string().trim().max(60, "Imię może mieć maksymalnie 60 znaków."),
  last_name: z.string().trim().max(80, "Nazwisko może mieć maksymalnie 80 znaków."),
  phone_prefix: z.string().trim().regex(/^(\+\d{1,4})?$/, "Prefiks w formacie +48."),
  phone: z.string().trim().regex(/^[\d\s-]{0,20}$/, "Numer telefonu może zawierać tylko cyfry, spacje i myślniki."),
}).refine((p) => !p.phone || p.phone_prefix, { message: "Podaj prefiks kraju, np. +48.", path: ["phone_prefix"] });

function readProfile(u: User): Profile {
  const m = (u.user_metadata ?? {}) as Record<string, unknown>;
  const s = (k: string, d = "") => (typeof m[k] === "string" ? (m[k] as string) : d);
  return { nick: s("nick"), first_name: s("first_name"), last_name: s("last_name"), phone_prefix: s("phone_prefix", "+48"), phone: s("phone") };
}

export function AccountSection({ title, children }: { title: string; children: ReactNode }) {
  return (
    <section className="min-w-0 border-t border-border/70 py-6">
      <h2 className="font-display text-2xl font-semibold uppercase tracking-[0.04em] text-foreground">{title}</h2>
      <div className="mt-5">{children}</div>
    </section>
  );
}

function Field({ id, label, children }: { id: string; label: string; children: ReactNode }) {
  return <div className="space-y-2"><Label htmlFor={id}>{label}</Label>{children}</div>;
}

export function ProfileCard({ user, onSaved }: { user: User; onSaved: (u: User) => void }) {
  const [p, setP] = useState<Profile>(() => readProfile(user));
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<{ tone: "ok" | "error"; text: string } | null>(null);
  const set = (k: keyof Profile) => (e: React.ChangeEvent<HTMLInputElement>) => setP((v) => ({ ...v, [k]: e.target.value }));
  const qc = useQueryClient();
  const ident = useQuery({
    queryKey: ["my-identity", user.id],
    queryFn: async () => {
      const { data, error } = await supabase.rpc("ensure_my_identity");
      if (error) throw error;
      return (data as Array<{ tnb_id: string; display_mode: "nick" | "full_name"; display_name: string | null }>)[0] ?? null;
    },
  });
  const access = useQuery(commentAccess(user.id));
  const [choice, setChoice] = useState<"nick" | "full_name" | null>(null);
  const mode = choice ?? ident.data?.display_mode ?? "nick";
  const registered = new Date(user.created_at).toLocaleDateString("pl-PL", { day: "numeric", month: "long", year: "numeric" });

  async function save(e: FormEvent) {
    e.preventDefault();
    setMsg(null);
    const parsed = profileSchema.safeParse(p);
    if (!parsed.success) return setMsg({ tone: "error", text: parsed.error.issues[0]?.message ?? "Nieprawidłowe dane." });
    if (!ident.data) return setMsg({ tone: "error", text: "Nie udało się odczytać podpisu. Odśwież stronę." });
    if (mode === "full_name" && (!parsed.data.first_name || !parsed.data.last_name))
      return setMsg({ tone: "error", text: "Podaj imię i nazwisko albo wybierz podpis nickiem." });
    if (mode === "nick" && !parsed.data.nick && (choice || ident.data.display_name))
      return setMsg({ tone: "error", text: "Podaj nick albo wybierz publiczny podpis imieniem i nazwiskiem." });
    setBusy(true);
    const { data, error } = await supabase.auth.updateUser({ data: parsed.data });
    if (error || !data.user) {
      setBusy(false);
      return setMsg({ tone: "error", text: "Nie udało się zapisać zmian. Spróbuj ponownie." });
    }
    onSaved(data.user);
    setP(readProfile(data.user));
    const { error: sErr } = mode === "nick" && !parsed.data.nick ? { error: null } : await supabase.rpc("set_my_display_mode", { _mode: mode });
    await Promise.all([
      qc.invalidateQueries({ queryKey: ["my-identity", user.id] }),
      qc.invalidateQueries({ queryKey: commentAccess(user.id).queryKey }),
      qc.invalidateQueries({ queryKey: ["article-comments"] }),
    ]);
    setBusy(false);
    if (sErr) return setMsg({ tone: "error", text: "Dane zapisane, ale nie udało się zmienić podpisu. Spróbuj ponownie." });
    setMsg({ tone: "ok", text: "Zmiany zostały zapisane." });
  }

  const cls = "h-11 bg-background/60";
  return (
    <AccountSection title="Profil">
      <dl className="mb-6 grid gap-3 [&_dd]:break-all text-sm sm:grid-cols-2">
        <div><dt className="eyebrow text-gold/80">Adres e-mail</dt><dd className="mt-1 break-all text-foreground">{user.email}</dd></div>
        <div><dt className="eyebrow text-gold/80">Data rejestracji</dt><dd className="mt-1 text-foreground">{registered}</dd></div>
        <div className="sm:col-span-2 rounded-lg border border-gold/30 bg-gold/5 p-4">
          <dt className="eyebrow text-gold">Twój numer TnB</dt>
          <dd className="mt-2 flex flex-wrap items-center gap-3">
            <strong className="font-mono text-lg tracking-wider">{ident.data?.tnb_id ?? "…"}</strong>
            {ident.data&&<Button type="button" size="sm" variant="outline" onClick={()=>navigator.clipboard.writeText(ident.data!.tnb_id).then(()=>setMsg({tone:"ok",text:"Numer skopiowany."}),()=>setMsg({tone:"error",text:"Zaznacz numer i skopiuj go ręcznie."}))}>Kopiuj numer</Button>}
          </dd>
          <dd className="mt-2 space-y-2 text-sm leading-relaxed text-muted-foreground">
            <p>TNB to skrót od Tata Na Baczności. Kolejne dwie litery to inicjały imienia i nazwiska, a sześć losowych cyfr odróżnia Cię od osób z takimi samymi inicjałami.</p>
            <p>{ident.data?.tnb_id.startsWith("TNBXX-")?"XX zastępuje brakujące inicjały. Uzupełnij imię i nazwisko poniżej, aby je nadać. ":""}Po nadaniu inicjałów numer pozostaje stały, nawet jeśli zmienisz nazwisko lub nick.</p>
            <p>Twój numer TnB jest identyfikatorem w społeczności. Wkrótce umożliwi powiązywanie zaproszeń z poleceniami, konkursami i rabatami. Program zaproszeń jest w przygotowaniu — pojawi się w kolejnej aktualizacji.</p>
          </dd>
        </div>
      </dl>
      <fieldset className="mb-6 space-y-3 rounded-sm border border-border/60 p-4">
        <legend className="px-1 text-sm font-medium text-foreground">Jak chcesz być widoczny w społeczności?</legend>
        <div className="flex flex-wrap gap-2">
          {([["nick", "Mój nick"], ["full_name", "Moje imię i nazwisko"]] as const).map(([v, l]) => (
            <Button key={v} type="button" variant={mode === v ? "default" : "outline"} aria-pressed={mode === v} disabled={!ident.data || busy} onClick={() => setChoice(v)}>{l}</Button>
          ))}
        </div>
        <p className="text-xs text-muted-foreground">Po zapisaniu wybrany podpis będzie publiczny także przy wcześniejszych wpisach i komentarzach.</p>
        {ident.isError && <Button type="button" onClick={() => ident.refetch()}>Ponów pobieranie podpisu</Button>}
      </fieldset>
      <div className="mb-5 text-sm" role="status">
        <p>Do komentowania artykułów potrzebne są imię, nazwisko i zgoda administratora. Telefon jest opcjonalny.</p>
        {access.data && <p>{access.data.approved ? "Administrator wyraził zgodę." : "Czekasz na zgodę administratora."}
          {!access.data.profile_complete && " Uzupełnij imię i nazwisko."}
          {!access.data.signed && " Wybierz podpis i zapisz zmiany."}</p>}
        {access.isError && <Button onClick={() => access.refetch()}>Ponów sprawdzanie zgody</Button>}
      </div>
      <form onSubmit={save} noValidate className="space-y-4">
        <Field id="nick" label="Nick"><Input id="nick" className={cls} value={p.nick} onChange={set("nick")} /></Field>
        <div className="grid gap-4 sm:grid-cols-2">
          <Field id="fn" label="Imię"><Input id="fn" autoComplete="given-name" className={cls} value={p.first_name} onChange={set("first_name")} /></Field>
          <Field id="ln" label="Nazwisko"><Input id="ln" autoComplete="family-name" className={cls} value={p.last_name} onChange={set("last_name")} /></Field>
        </div>
        <div className="grid grid-cols-[6rem_1fr] gap-3">
          <Field id="pp" label="Prefiks"><Input id="pp" className={cls} value={p.phone_prefix} onChange={set("phone_prefix")} /></Field>
          <Field id="ph" label="Numer telefonu"><Input id="ph" type="tel" autoComplete="tel-national" className={cls} value={p.phone} onChange={set("phone")} /></Field>
        </div>
        {msg && <AuthNotice tone={msg.tone}>{msg.text}</AuthNotice>}
        <Button type="submit" disabled={busy} className="h-11 w-full uppercase tracking-[0.15em]">{busy ? "Zapisywanie…" : "Zapisz zmiany"}</Button>
      </form>
    </AccountSection>
  );
}

export function PasswordCard({ email }: { email: string }) {
  const [cur, setCur] = useState("");
  const [pw, setPw] = useState("");
  const [pw2, setPw2] = useState("");
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<{ tone: "ok" | "error"; text: string } | null>(null);

  async function submit(e: FormEvent) {
    e.preventDefault();
    setMsg(null);
    if (!cur) return setMsg({ tone: "error", text: "Podaj obecne hasło." });
    if (pw.length < 8) return setMsg({ tone: "error", text: "Nowe hasło musi mieć co najmniej 8 znaków." });
    if (pw !== pw2) return setMsg({ tone: "error", text: "Hasła nie są identyczne." });
    setBusy(true);
    // Verify the current password with the existing sign-in mechanism before changing it.
    const check = await supabase.auth.signInWithPassword({ email, password: cur })
      .catch(() => ({ error: { name: "AuthRetryableFetchError", status: 0 } }));
    if (check.error) {
      setBusy(false);
      // A failed connection is not a wrong password; an account created with Google or Apple has none to give.
      return setMsg({ tone: "error", text: isConnectionFailure(check.error) ? CONNECTION_FAILED : "Obecne hasło jest nieprawidłowe. Konto założone przez Google lub Apple nie ma hasła — ustaw je przez „Nie pamiętasz hasła?” na stronie logowania." });
    }
    const { error } = await supabase.auth.updateUser({ password: pw, current_password: cur } as never);
    setBusy(false);
    if (error) {
      if (isConnectionFailure(error)) return setMsg({ tone: "error", text: CONNECTION_FAILED });
      const weak = /weak|pwned|leaked|known/i.test(error.message);
      return setMsg({ tone: "error", text: weak ? "To hasło jest zbyt słabe lub wyciekło w sieci. Wybierz inne." : "Nie udało się zmienić hasła. Spróbuj ponownie." });
    }
    setCur(""); setPw(""); setPw2("");
    setMsg({ tone: "ok", text: "Hasło zostało zmienione." });
  }

  const cls = "h-11 bg-background/60";
  return (
    <AccountSection title="Zmiana hasła">
      <form onSubmit={submit} noValidate className="space-y-4">
        <Field id="cur" label="Obecne hasło"><Input id="cur" type="password" autoComplete="current-password" className={cls} value={cur} onChange={(e) => setCur(e.target.value)} /></Field>
        <Field id="npw" label="Nowe hasło"><Input id="npw" type="password" autoComplete="new-password" className={cls} value={pw} onChange={(e) => setPw(e.target.value)} /></Field>
        <Field id="npw2" label="Powtórz nowe hasło"><Input id="npw2" type="password" autoComplete="new-password" className={cls} value={pw2} onChange={(e) => setPw2(e.target.value)} /></Field>
        {msg && <AuthNotice tone={msg.tone}>{msg.text}</AuthNotice>}
        <Button type="submit" disabled={busy} className="h-11 w-full uppercase tracking-[0.15em]">{busy ? "Zmienianie…" : "Zmień hasło"}</Button>
      </form>
    </AccountSection>
  );
}

// Two-factor authentication card: lets the user choose email, Authenticator, or none.
export function TwoFactorCard({ user }: { user: User }) {
  const qc = useQueryClient();
  const settings = useQuery({
    queryKey: ["my-2fa-settings", user.id],
    queryFn: get2faSettings,
  });
  const [mode, setMode] = useState<"overview" | "enroll-email-select" | "enroll-email" | "enroll-totp" | "confirm-none">("overview");
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<{ tone: "ok" | "error" | "info"; text: string } | null>(null);
  // Email enrollment
  const [emailChallengeId, setEmailChallengeId] = useState<string | null>(null);
  const [emailCode, setEmailCode] = useState("");
  // TOTP enrollment
  const [totpFactorId, setTotpFactorId] = useState<string | null>(null);
  const [totpQr, setTotpQr] = useState<string | null>(null);
  const [totpCode, setTotpCode] = useState("");
  const [acknowledged, setAcknowledged] = useState(false);

  const currentMethod: TwoFactorMethod = settings.data?.method ?? "none";
  const ackDate = settings.data?.responsibility_acknowledged_at;

  async function refreshSettings() {
    await qc.invalidateQueries({ queryKey: ["my-2fa-settings", user.id] });
  }

  function chooseEmail() {
    setMsg(null);
    setEmailChallengeId(null);
    setEmailCode("");
    setMode("enroll-email-select");
  }

  async function sendEmailCode() {
    setMsg(null);
    setBusy(true);
    try {
      const result = await send2faEmailCode("enroll");
      if (result.ok && result.challenge_id) {
        setEmailChallengeId(result.challenge_id);
        setMode("enroll-email");
        setMsg({ tone: "info", text: "Wpisz kod, który wysłaliśmy na Twój adres e-mail." });
      } else {
        setMsg({ tone: "error", text: "Nie udało się wysłać kodu. Spróbuj ponownie." });
      }
    } catch (e) {
      setMsg({ tone: "error", text: e instanceof Error && e.message.trim() ? e.message : "Nie udało się wysłać kodu. Spróbuj ponownie." });
    } finally {
      setBusy(false);
    }
  }

  async function verifyEmailEnroll() {
    if (!emailChallengeId) return;
    const code = emailCode.trim();
    if (!/^\d{6}$/.test(code)) return setMsg({ tone: "error", text: "Podaj 6-cyfrowy kod." });
    setBusy(true); setMsg(null);
    try {
      const result = await verify2faEmailCode("enroll", emailChallengeId, code);
      if (result.ok) {
        setMsg({ tone: "ok", text: "Weryfikacja dwuskładnikowa e-mail została włączona." });
        setMode("overview");
        await refreshSettings();
      } else {
        setMsg({ tone: "error", text: result.error === "expired" ? "Kod wygasł." : result.error === "blocked" ? "Zbyt wiele nieudanych prób." : "Nieprawidłowy kod." });
      }
    } catch {
      setMsg({ tone: "error", text: "Nie udało się zweryfikować kodu." });
    } finally {
      setBusy(false);
    }
  }

  async function chooseTotp() {
    setMode("enroll-totp");
    setMsg(null);
    setBusy(true);
    try {
      const { data, error } = await supabase.auth.mfa.enroll({ factorType: "totp" });
      if (error) {
        setMsg({ tone: "error", text: "Nie udało się rozpocząć rejestracji. " + error.message });
        setMode("overview");
        return;
      }
      setTotpFactorId(data.id);
      setTotpQr(data.totp.qr_code ?? null);
      setMsg({ tone: "info", text: "Zeskanuj kod QR w aplikacji autoryzującej i wpisz kod." });
    } catch {
      setMsg({ tone: "error", text: "Nie udało się rozpocząć rejestracji." });
      setMode("overview");
    } finally {
      setBusy(false);
    }
  }

  async function verifyTotpEnroll() {
    if (!totpFactorId) return;
    const code = totpCode.trim();
    if (!/^\d{6}$/.test(code)) return setMsg({ tone: "error", text: "Podaj 6-cyfrowy kod z aplikacji." });
    setBusy(true); setMsg(null);
    try {
      const { data, error } = await supabase.auth.mfa.challengeAndVerify({ factorId: totpFactorId, code });
      if (error) {
        setMsg({ tone: "error", text: "Nieprawidłowy kod z aplikacji." });
        return;
      }
      // TOTP verified — now save method as totp.
      const result = await set2faMethod("totp");
      if (result.ok) {
        setMsg({ tone: "ok", text: "Weryfikacja dwuskładnikowa przez aplikację Authenticator została włączona." });
        setMode("overview");
        await refreshSettings();
      } else {
        setMsg({ tone: "error", text: "Weryfikacja TOTP się udała, ale nie udało się zapisać ustawienia. " + (result.error ?? "") });
      }
    } catch {
      setMsg({ tone: "error", text: "Nie udało się zweryfikować kodu." });
    } finally {
      setBusy(false);
    }
  }

  async function confirmNone() {
    if (!acknowledged) return;
    setBusy(true); setMsg(null);
    try {
      const result = await set2faMethod("none", RESPONSIBILITY_NOTICE_VERSION);
      if (result.ok) {
        setMsg({ tone: "ok", text: "Zapisano wybór: brak weryfikacji dwuskładnikowej." });
        setMode("overview");
        await refreshSettings();
      } else {
        setMsg({ tone: "error", text: "Nie udało się zapisać wyboru. " + (result.error ?? "") });
      }
    } catch {
      setMsg({ tone: "error", text: "Nie udało się zapisać wyboru." });
    } finally {
      setBusy(false);
    }
  }

  if (settings.isLoading) {
    return <AccountSection title="Weryfikacja dwuskładnikowa"><p className="text-sm text-muted-foreground">Sprawdzanie ustawień…</p></AccountSection>;
  }
  if (settings.isError) {
    return <AccountSection title="Weryfikacja dwuskładnikowa"><AuthNotice tone="error">Nie udało się pobrać ustawień bezpieczeństwa.</AuthNotice><Button variant="outline" onClick={() => settings.refetch()}>Ponów</Button></AccountSection>;
  }

  const methodLabel: Record<TwoFactorMethod, string> = { none: "Brak", email: "E-mail", totp: "Authenticator" };

  return (
    <AccountSection title="Weryfikacja dwuskładnikowa">
      <p className="mb-4 text-sm text-muted-foreground">Chroń swoje konto dodatkowym krokiem logowania. Wybierz metodę, która Ci odpowiada.</p>
      {msg && <AuthNotice tone={msg.tone}>{msg.text}</AuthNotice>}

      {mode === "overview" && (
        <div className="space-y-4">
          <div className="rounded-lg border border-border/60 p-4">
            <p className="text-sm">Obecna metoda: <strong className="text-foreground">{methodLabel[currentMethod]}</strong></p>
            {currentMethod === "none" && (
              <p className="mt-2 text-sm text-muted-foreground">
                Nie masz włączonej weryfikacji dwuetapowej. Bez niej przejęcie danych logowania może ułatwić nieuprawniony dostęp do konta. Odpowiadasz za ochronę swoich danych logowania. Rezygnacja z 2FA nie ogranicza Twoich ustawowych praw ani obowiązków TNB.
                {ackDate && <> Potwierdziłeś to {new Date(ackDate).toLocaleDateString("pl-PL", { day: "numeric", month: "long", year: "numeric" })}.</>}
              </p>
            )}
          </div>
          <Button variant="outline" disabled={busy} onClick={chooseEmail}>{currentMethod === "email" ? "Zaktualizuj adres e-mail weryfikacji" : "Włącz weryfikację e-mail"}</Button>
          {currentMethod !== "totp" && (
            <Button variant="outline" disabled={busy} onClick={chooseTotp}>Włącz aplikację Authenticator</Button>
          )}
          {currentMethod !== "none" && (
            <Button variant="outline" disabled={busy} onClick={() => { setMode("confirm-none"); setAcknowledged(false); setMsg(null); }}>Przełącz na brak 2FA</Button>
          )}
          {currentMethod === "none" && !ackDate && (
            <div className="rounded-lg border border-gold/30 bg-gold/5 p-4">
              <label className="flex items-start gap-3 text-sm">
                <input type="checkbox" checked={acknowledged} onChange={(e) => setAcknowledged(e.target.checked)} className="mt-1" />
                <span>Rozumiem ryzyko i przejmuję odpowiedzialność za ewentualne włamanie na moje konto i dostęp nieuprawnionej osoby, z zastrzeżeniem moich ustawowych praw.</span>
              </label>
              <Button className="mt-3" disabled={!acknowledged || busy} onClick={confirmNone}>Potwierdź i pozostaw bez 2FA</Button>
            </div>
          )}
        </div>
      )}

      {mode === "enroll-email-select" && (
        <div className="space-y-4">
          <p className="text-sm">Wyślemy kod weryfikacyjny na adres <strong className="break-all text-foreground">{user.email}</strong>.</p>
          <Button disabled={busy} onClick={sendEmailCode}>{busy ? "Wysyłanie…" : "Zatwierdź i wyślij kod"}</Button>
          <Button variant="outline" disabled={busy} onClick={() => { setMode("overview"); setMsg(null); }}>Anuluj</Button>
        </div>
      )}

      {mode === "enroll-email" && (
        <div className="space-y-4">
          {emailChallengeId ? (
            <>
              <Field id="email-enroll-code" label="Kod z e-mail"><Input id="email-enroll-code" inputMode="numeric" autoComplete="one-time-code" maxLength={6} value={emailCode} className="h-11 bg-background/60 tracking-[0.3em]" onChange={(e) => setEmailCode(e.target.value)} autoFocus /></Field>
              <Button disabled={busy} onClick={verifyEmailEnroll}>{busy ? "Weryfikacja…" : "Potwierdź kod"}</Button>
            </>
          ) : (
            <p className="text-sm text-muted-foreground">Wysyłanie kodu…</p>
          )}
          <Button variant="outline" disabled={busy} onClick={() => { setMode("overview"); setEmailChallengeId(null); setEmailCode(""); setMsg(null); }}>Anuluj</Button>
        </div>
      )}

      {mode === "enroll-totp" && (
        <div className="space-y-4">
          {totpQr && (
            <div className="text-center">
              <img src={totpQr} alt="Kod QR dla aplikacji autoryzującej" className="mx-auto" width={200} height={200} />
              <p className="mt-2 text-sm text-muted-foreground">Zeskanuj kod QR w aplikacji (Google Authenticator, Authy) i wpisz kod.</p>
            </div>
          )}
          <Field id="totp-enroll-code" label="Kod z aplikacji"><Input id="totp-enroll-code" inputMode="numeric" autoComplete="one-time-code" maxLength={6} value={totpCode} className="h-11 bg-background/60 tracking-[0.3em]" onChange={(e) => setTotpCode(e.target.value)} autoFocus /></Field>
          <Button disabled={busy} onClick={verifyTotpEnroll}>{busy ? "Weryfikacja…" : "Potwierdź kod"}</Button>
          <Button variant="outline" disabled={busy} onClick={() => { setMode("overview"); setTotpFactorId(null); setTotpQr(null); setTotpCode(""); setMsg(null); }}>Anuluj</Button>
        </div>
      )}

      {mode === "confirm-none" && (
        <div className="space-y-4">
          <div className="rounded-lg border border-gold/30 bg-gold/5 p-4">
            <p className="text-sm text-muted-foreground">
              Przechodzisz na brak weryfikacji dwuskładnikowej. Bez niej przejęcie danych logowania może ułatwić nieuprawniony dostęp do konta. Odpowiadasz za ochronę swoich danych logowania. Rezygnacja z 2FA nie ogranicza Twoich ustawowych praw ani obowiązków TNB.
            </p>
            <label className="mt-3 flex items-start gap-3 text-sm">
              <input type="checkbox" checked={acknowledged} onChange={(e) => setAcknowledged(e.target.checked)} className="mt-1" />
              <span>Rozumiem ryzyko i przejmuję odpowiedzialność za ewentualne włamanie na moje konto i dostęp nieuprawnionej osoby, z zastrzeżeniem moich ustawowych praw.</span>
            </label>
            <Button className="mt-3" disabled={!acknowledged || busy} onClick={confirmNone}>Potwierdź i pozostaw bez 2FA</Button>
          </div>
          <Button variant="outline" disabled={busy} onClick={() => { setMode("overview"); setAcknowledged(false); setMsg(null); }}>Anuluj</Button>
        </div>
      )}
    </AccountSection>
  );
}

// Shared status summary shown outside tabs in Moje TNB.
export function TwoFactorStatus({ user }: { user: User }) {
  const settings = useQuery({
    queryKey: ["my-2fa-settings", user.id],
    queryFn: get2faSettings,
  });
  if (settings.isLoading) return null;
  if (settings.isError) return null;
  const method = settings.data?.method ?? "none";
  const ackDate = settings.data?.responsibility_acknowledged_at;
  const methodLabel: Record<TwoFactorMethod, string> = { none: "Brak weryfikacji dwuskładnikowej", email: "Weryfikacja e-mail", totp: "Weryfikacja przez aplikację Authenticator" };
  return (
    <div className="rounded-lg border border-border/70 bg-card p-4">
      <h2 className="font-display text-lg font-semibold text-foreground">Bezpieczeństwo konta</h2>
      <p className="mt-2 text-sm text-muted-foreground">{methodLabel[method]}</p>
      {method === "none" && (
        <p className="mt-2 text-sm text-muted-foreground">
          Bez weryfikacji dwuetapowej przejęcie danych logowania może ułatwić nieuprawniony dostęp do konta. Odpowiadasz za ochronę swoich danych logowania. {ackDate ? `Potwierdziłeś to ${new Date(ackDate).toLocaleDateString("pl-PL", { day: "numeric", month: "long", year: "numeric" })}.` : "Nie potwierdzono."}
          {" "}<Link to="/ustawienia-konta" className="text-gold underline">Włącz 2FA</Link>
        </p>
      )}
      <div className="mt-3 flex flex-wrap gap-2 text-sm">
        <Link to="/ustawienia-konta" className="text-gold underline">Ustawienia konta</Link>
        <Link to="/regulamin" className="text-gold underline">Regulamin</Link>
        <Link to="/polityka-prywatnosci" className="text-gold underline">Polityka prywatności</Link>
      </div>
    </div>
  );
}
