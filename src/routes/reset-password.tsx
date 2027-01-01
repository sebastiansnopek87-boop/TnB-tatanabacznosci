import { createFileRoute, Link, useNavigate } from "@tanstack/react-router";
import { useEffect, useState, type FormEvent } from "react";
import { toast } from "sonner";
import { supabase } from "@/integrations/supabase/client";
import { CONNECTION_FAILED, isConnectionFailure } from "@/lib/api/sign-in";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { AuthNotice, AuthShell, readAuthUrlParams } from "@/components/auth/AuthShell";

export const Route = createFileRoute("/reset-password")({
  head: () => ({
    meta: [
      { title: "Ustaw nowe hasło — Tata Na Baczności" },
      { name: "description", content: "Ustawienie nowego hasła do konta Tata Na Baczności." },
      { property: "og:title", content: "Ustaw nowe hasło — Tata Na Baczności" },
      { property: "og:description", content: "Ustawienie nowego hasła." },
      { name: "robots", content: "noindex, nofollow" },
    ],
  }),
  component: ResetPage,
});

type State = "checking" | "ready" | "invalid" | "done";

// Register PASSWORD_RECOVERY at module load — Supabase may fire the event
// before the ResetPage component mounts (INITIAL_SESSION then follows without
// type=recovery in the URL). We remember the session_id (stable across token
// refreshes, unlike access_token) of the recovery session and persist it in
// sessionStorage so it survives a page reload within the same tab.
const RECOVERY_SESSION_KEY = "tnb:recovery-session";
function sessionIdFromToken(token: string): string | null {
  try {
    const parts = token.split(".");
    if (parts.length < 2) return null;
    const payload = JSON.parse(atob(parts[1]!.replace(/-/g, "+").replace(/_/g, "/")));
    return typeof payload?.session_id === "string" ? payload.session_id : null;
  } catch {
    return null;
  }
}
let recoverySessionId: string | null = sessionStorage.getItem(RECOVERY_SESSION_KEY);
let recoveryListenerReady = false;
function ensureRecoveryListener() {
  if (recoveryListenerReady) return;
  recoveryListenerReady = true;
  supabase.auth.onAuthStateChange((event, session) => {
    if (event === "PASSWORD_RECOVERY" && session?.access_token) {
      const sid = sessionIdFromToken(session.access_token);
      if (sid) { recoverySessionId = sid; sessionStorage.setItem(RECOVERY_SESSION_KEY, sid); }
    }
    if (event === "SIGNED_OUT") {
      recoverySessionId = null; sessionStorage.removeItem(RECOVERY_SESSION_KEY);
    }
  });
}
ensureRecoveryListener();

function ResetPage() {
  const navigate = useNavigate();
  const [state, setState] = useState<State>("checking");
  const [expired, setExpired] = useState(false);
  const [pw, setPw] = useState("");
  const [pw2, setPw2] = useState("");
  const [err, setErr] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    const { errorCode } = readAuthUrlParams();
    if (errorCode) { setExpired(errorCode === "otp_expired"); setState("invalid"); return; }
    let settled = false;
    // If PASSWORD_RECOVERY already fired before mount (or was persisted across
    // a reload via sessionStorage), the current session's session_id matches.
    supabase.auth.getSession().then(({ data }) => {
      if (settled) return;
      const sid = data.session?.access_token ? sessionIdFromToken(data.session.access_token) : null;
      if (sid && sid === recoverySessionId) { settled = true; setState("ready"); }
    });
    const { data: sub } = supabase.auth.onAuthStateChange((event, session) => {
      // Accept PASSWORD_RECOVERY directly, or INITIAL_SESSION when the
      // session_id matches the one announced (and persisted) by a prior
      // PASSWORD_RECOVERY. SIGNED_IN is explicitly rejected.
      const sid = session?.access_token ? sessionIdFromToken(session.access_token) : null;
      const isRecovery = event === "PASSWORD_RECOVERY" ||
        (event === "INITIAL_SESSION" && !!sid && sid === recoverySessionId);
      if (session && isRecovery) { settled = true; setState("ready"); }
    });
    const t = setTimeout(() => { if (!settled) setState("invalid"); }, 4000);
    return () => { sub.subscription.unsubscribe(); clearTimeout(t); };
  }, []);

  async function onSubmit(e: FormEvent) {
    e.preventDefault();
    if (pw.length < 8) return setErr("Hasło musi mieć co najmniej 8 znaków.");
    if (pw !== pw2) return setErr("Hasła nie są identyczne.");
    if (busy) return;
    setBusy(true); setErr(null);
    const { error } = await supabase.auth.updateUser({ password: pw });
    setBusy(false);
    if (error) {
      if (isConnectionFailure(error)) return setErr(CONNECTION_FAILED);
      if (error.code === "same_password") return setErr("Nowe hasło musi różnić się od poprzedniego.");
      if (error.code === "weak_password") return setErr("Hasło jest zbyt słabe. Wybierz dłuższe lub mniej przewidywalne.");
      return setErr("Nie udało się ustawić hasła. Link mógł wygasnąć — poproś o nowy.");
    }
    recoverySessionId = null;
    sessionStorage.removeItem(RECOVERY_SESSION_KEY);
    window.history.replaceState(null, "", window.location.pathname);
    setState("done");
    toast.success("Hasło zostało zmienione.");
  }

  if (state === "checking") {
    return <AuthShell step="Odzyskiwanie hasła · krok 3 z 3" title="Weryfikacja linku" lead="Sprawdzamy link z wiadomości e-mail…"><div className="h-1 w-full animate-pulse bg-primary/30" /></AuthShell>;
  }

  if (state === "invalid") {
    return (
      <AuthShell step="Odzyskiwanie hasła" title="Link nieaktywny"
        lead={expired ? "Ten link wygasł lub został już wykorzystany." : "Ten link jest nieprawidłowy albo nie zawiera danych potrzebnych do ustawienia hasła."}>
        <AuthNotice tone="error">Poproś o nowy link do ustawienia hasła na stronie logowania.</AuthNotice>
        <Button asChild className="mt-6 h-11 w-full uppercase tracking-[0.15em]"><Link to="/auth">Przejdź do logowania</Link></Button>
      </AuthShell>
    );
  }

  if (state === "done") {
    return (
      <AuthShell step="Gotowe" title="Hasło zmienione" lead="Nowe hasło zostało zapisane. Jesteś zalogowany.">
        <AuthNotice tone="ok">Od teraz loguj się adresem e-mail i nowym hasłem.</AuthNotice>
        <Button className="mt-6 h-11 w-full uppercase tracking-[0.15em]" onClick={() => navigate({ to: "/moje-tnb", replace: true })}>Przejdź do Moje TNB</Button>
      </AuthShell>
    );
  }

  return (
    <AuthShell step="Odzyskiwanie hasła · krok 3 z 3" title="Ustaw nowe hasło" lead="Wybierz hasło o długości co najmniej 8 znaków.">
      <form onSubmit={onSubmit} noValidate className="space-y-5">
        <div className="space-y-2">
          <Label htmlFor="pw">Nowe hasło</Label>
          <Input id="pw" type="password" autoComplete="new-password" className="h-11 bg-background/60" value={pw} onChange={(e) => setPw(e.target.value)} />
        </div>
        <div className="space-y-2">
          <Label htmlFor="pw2">Powtórz hasło</Label>
          <Input id="pw2" type="password" autoComplete="new-password" className="h-11 bg-background/60" value={pw2} onChange={(e) => setPw2(e.target.value)} />
        </div>
        {err && <AuthNotice tone="error">{err}</AuthNotice>}
        <Button type="submit" className="h-11 w-full uppercase tracking-[0.15em]" disabled={busy}>{busy ? "Zapisywanie…" : "Zapisz hasło"}</Button>
      </form>
    </AuthShell>
  );
}
