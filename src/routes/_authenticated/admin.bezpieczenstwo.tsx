import { createFileRoute, Link } from "@tanstack/react-router";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useState } from "react";
import { getSecurityStatus, runStorageBackup, deliverAlerts } from "@/lib/api/platform";
import { listMfaFactors, enrollTotp, verifyTotp } from "@/lib/api/security";
import { fmtDate, errMsg } from "@/components/admin/format";
import { EVENT_LABELS, RESULT, actorName } from "@/components/admin/events";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { toast } from "sonner";
import { ShieldCheck, ShieldAlert, KeyRound, Database, Activity, AlertTriangle, RefreshCw, CheckCircle2, XCircle } from "lucide-react";

export const Route = createFileRoute("/_authenticated/admin/bezpieczenstwo")({ component: Security });

const STATE = {
  ok: { label: "Działa", cls: "border-gold/60 text-gold", icon: ShieldCheck },
  warn: { label: "Wymaga uwagi", cls: "border-destructive/60 text-destructive", icon: ShieldAlert },
  unverified: { label: "Niezweryfikowany", cls: "border-border text-muted-foreground", icon: AlertTriangle },
} as const;

const HEALTH_LABELS: Record<string, string> = {
  database_backup: "Kopia bazy danych",
  storage_backup: "Kopia plików Storage",
  restore_drill: "Próba odtworzenia",
  security_monitor: "Kontrola progów zdarzeń",
};

const ROLE_LABELS: Record<string, string> = {
  superadmin: "Superadministratorzy",
  admin: "Administratorzy",
  moderator: "Moderatorzy",
  editor: "Redaktorzy",
  support: "Wsparcie",
  premium: "Premium",
};

function MfaEnrollCard() {
  const qc = useQueryClient();
  const [step, setStep] = useState<"idle" | "qr" | "verify">("idle");
  const [factorId, setFactorId] = useState<string | null>(null);
  const [qrCode, setQrCode] = useState<string | null>(null);
  const [secret, setSecret] = useState<string | null>(null);
  const [code, setCode] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const { data: factorsData } = useQuery({ queryKey: ["mfa-factors"], queryFn: listMfaFactors });
  const verifiedFactor = factorsData?.factors.find((f) => f.status === "verified");

  async function startEnroll() {
    setBusy(true); setError(null);
    const { data, error } = await enrollTotp();
    setBusy(false);
    if (error || !data) { setError(error ?? "Nie udało się rozpocząć rejestracji."); return; }
    setFactorId(data.factorId); setQrCode(data.qrCode); setSecret(data.secret);
    setStep("qr");
  }

  async function confirmCode() {
    if (!factorId) return;
    const c = code.trim().replace(/\s/g, "");
    if (!/^\d{6}$/.test(c)) { setError("Podaj 6-cyfrowy kod z aplikacji autoryzującej."); return; }
    setBusy(true); setError(null);
    const { verified, error } = await verifyTotp(factorId, c);
    setBusy(false);
    if (verified) {
      toast.success("Czynnik MFA został zarejestrowany i zweryfikowany.");
      setStep("idle"); setFactorId(null); setQrCode(null); setSecret(null); setCode("");
      qc.invalidateQueries({ queryKey: ["mfa-factors"] });
    } else {
      setError(error ?? "Nieprawidłowy kod. Spróbuj ponownie.");
    }
  }

  function cancel() {
    setStep("idle"); setFactorId(null); setQrCode(null); setSecret(null); setCode(""); setError(null);
  }

  if (verifiedFactor) {
    return (
      <div className="flex items-center gap-3 text-sm text-gold">
        <CheckCircle2 className="size-5" /> Czynnik TOTP jest aktywny i zweryfikowany.
      </div>
    );
  }

  if (step === "idle") {
    return (
      <div className="space-y-3">
        <p className="text-sm text-muted-foreground">Nie masz zarejestrowanego czynnika MFA. Zarejestruj aplikację autoryzującą (np. Google Authenticator, Authy), aby móc logować się z weryfikacją dwuskładnikową.</p>
        <Button onClick={startEnroll} disabled={busy}>{busy ? "Przygotowanie…" : "Zarejestruj czynnik MFA"}</Button>
        {error && <p className="text-sm text-destructive">{error}</p>}
      </div>
    );
  }

  if (step === "qr") {
    return (
      <div className="space-y-4">
        <p className="text-sm text-muted-foreground">Zeskanuj kod QR w aplikacji autoryzującej lub wprowadź klucz ręcznie.</p>
        {qrCode && <img src={qrCode} alt="Kod QR dla MFA" className="mx-auto size-48" />}
        {secret && (
          <div className="space-y-1">
            <Label className="text-xs text-muted-foreground">Klucz (wpisz ręcznie, jeśli nie możesz zeskanować)</Label>
            <code className="block break-all rounded bg-muted px-3 py-2 text-xs">{secret}</code>
          </div>
        )}
        <Button onClick={() => setStep("verify")} className="w-full">Dalej — mam kod</Button>
        <Button variant="outline" onClick={cancel} className="w-full">Anuluj</Button>
      </div>
    );
  }

  return (
    <div className="space-y-4">
      <p className="text-sm text-muted-foreground">Podaj 6-cyfrowy kod wyświetlony w aplikacji autoryzującej.</p>
      <div className="space-y-2">
        <Label htmlFor="mfa-verify-code">Kod weryfikacyjny</Label>
        <Input id="mfa-verify-code" inputMode="numeric" maxLength={6} value={code} placeholder="000000"
          className="tracking-[0.3em]" onChange={(e) => setCode(e.target.value)} />
      </div>
      {error && <p className="text-sm text-destructive">{error}</p>}
      <div className="flex gap-2">
        <Button onClick={confirmCode} disabled={busy} className="flex-1">{busy ? "Weryfikacja…" : "Potwierdź"}</Button>
        <Button variant="outline" onClick={cancel}>Anuluj</Button>
      </div>
    </div>
  );
}

function Security() {
  const [alertPage, setAlertPage] = useState(0);
  const { data, error, isLoading, refetch, isFetching } = useQuery({ queryKey: ["admin-security", alertPage], queryFn: () => getSecurityStatus(alertPage) });

  if (error) return (
    <div className="max-w-3xl space-y-4">
      <h1 className="font-display text-3xl font-semibold uppercase">Centrum Bezpieczeństwa</h1>
      <p className="text-sm text-destructive">{errMsg(error)}</p>
      <Button onClick={() => refetch()} disabled={isFetching}>Spróbuj ponownie</Button>
    </div>
  );
  if (isLoading || !data) return (
    <div className="max-w-3xl space-y-4">
      <h1 className="font-display text-3xl font-semibold uppercase">Centrum Bezpieczeństwa</h1>
      <p className="text-sm text-muted-foreground">Ładowanie…</p>
    </div>
  );

  const mfaState = data.adminMfaState;
  const mfaStatusLabel = mfaState === "off" ? "wyłączony" : mfaState === "verified" ? "włączony, Twoja sesja zweryfikowana" : mfaState === "required" ? "włączony, wymagana weryfikacja" : "nieokreślony";

  return (
    <div className="max-w-3xl space-y-8">
      <div className="flex items-start justify-between gap-4">
        <div>
          <h1 className="font-display text-3xl font-semibold uppercase">Centrum Bezpieczeństwa</h1>
          <p className="mt-2 text-sm text-muted-foreground">Stan mechanizmów ochrony aplikacji i danych. Serwer sprawdza uprawnienia przy każdej operacji — ten ekran je podsumowuje.</p>
        </div>
        <Button variant="outline" size="sm" onClick={() => refetch()} disabled={isFetching}>
          <RefreshCw className={`size-4 ${isFetching ? "animate-spin" : ""}`} /> Odśwież
        </Button>
      </div>

      {/* MFA section */}
      <section className="space-y-4 border border-border/60 p-5">
        <div className="flex items-center gap-2">
          <KeyRound className="size-5 text-gold" />
          <h2 className="font-display text-xl font-semibold uppercase">Uwierzytelnienie dwuskładnikowe</h2>
        </div>
        <div className="flex flex-wrap items-center justify-between gap-2 text-sm">
          <span className="text-muted-foreground">Wymóg MFA dla kont administracyjnych: <strong className="text-foreground">{mfaStatusLabel}</strong></span>
          <span className={`border px-2 py-0.5 text-xs uppercase tracking-wider ${mfaState === "verified" ? "border-gold/60 text-gold" : mfaState === "off" ? "border-destructive/60 text-destructive" : "border-border text-muted-foreground"}`}>
            {mfaState === "verified" ? "AAL2" : mfaState === "off" ? "Wyłączony" : mfaState === "required" ? "Wymagany" : "Nieokreślony"}
          </span>
        </div>
        <div className="border-t border-border/40 pt-4">
          <MfaEnrollCard />
        </div>
      </section>

      {/* Role counts */}
      <section className="space-y-4 border border-border/60 p-5">
        <div className="flex items-center gap-2">
          <ShieldCheck className="size-5 text-gold" />
          <h2 className="font-display text-xl font-semibold uppercase">Kontrola uprawnień</h2>
        </div>
        <div className="grid grid-cols-2 gap-3 sm:grid-cols-3">
          {Object.entries(ROLE_LABELS).map(([role, label]) => {
            const count = data.roleCounts[role];
            return (
              <div key={role} className="border border-border/40 p-3 text-center">
                <p className="text-2xl font-semibold text-foreground">{count === null || count === undefined ? "—" : count}</p>
                <p className="text-xs text-muted-foreground">{label}</p>
              </div>
            );
          })}
        </div>
        <p className="text-xs text-muted-foreground">Liczba kont z każdą rolą. System nie pozwala odebrać rolę ostatniemu superadministratorowi. Weryfikacja roli odbywa się po stronie serwera przy każdej operacji.</p>
      </section>

      {/* Backup & health */}
      <section className="space-y-4 border border-border/60 p-5">
        <div className="flex items-center gap-2">
          <Database className="size-5 text-gold" />
          <h2 className="font-display text-xl font-semibold uppercase">Kopie zapasowe i monitoring</h2>
        </div>
        <ul className="space-y-3">
          {data.health.map((h) => {
            const Icon = h.state === "ok" ? CheckCircle2 : h.state === "warn" ? XCircle : AlertTriangle;
            const cls = h.state === "ok" ? "text-gold" : h.state === "warn" ? "text-destructive" : "text-muted-foreground";
            return (
              <li key={h.source} className="flex items-center justify-between gap-2 text-sm">
                <div className="flex items-center gap-2">
                  <Icon className={`size-4 ${cls}`} /> {HEALTH_LABELS[h.source] ?? h.source}
                </div>
                <div className="text-right text-xs text-muted-foreground">
                  <p>{h.state === "ok" ? "OK" : h.state === "warn" ? "Wymaga uwagi" : "Niezweryfikowano"}</p>
                  {h.checked_at && <p>Sprawdzono: {fmtDate(h.checked_at)}</p>}
                  {h.last_success_at && <p>Ostatni sukces: {fmtDate(h.last_success_at)}</p>}
                </div>
              </li>
            );
          })}
        </ul>
        <p className="text-xs text-muted-foreground">Status kopii i monitoringu pochodzi z tabeli <code>security_health</code>. Zapisuje go integracja operatorska po wykonaniu kopii lub kontroli — nie aplikacja. Procedury opisano szczegółowo w dokumentacji operacyjnej.</p>
        <div className="flex flex-wrap gap-2 pt-1">
          <button type="button" disabled={isFetching} onClick={async () => {
            const r = await runStorageBackup().catch(() => null);
            if (r) {
              if (r.warning) toast.error(`Nie udało się: ${r.warning}`);
              else toast.success(`Skopiowano ${r.copied} obiektów${r.failed ? `, błędów: ${r.failed}` : ""}.`);
              refetch();
            } else toast.error("Nie udało się uruchomić kopii Storage.");
          }} className="text-sm text-gold underline-offset-4 hover:underline">Kopiuj pliki Storage teraz</button>
        </div>
        <p className="text-xs text-muted-foreground">Kopia Storage kopiuje obiekty między bucketami Supabase (wymaga <code>TNB_BACKUP_BUCKET</code> w zmiennych środowiskowych). Wynik zapisuje się w <code>security_health</code>.</p>
        {data.alertCount !== null && data.alertCount > 0 && (
          <div className="mt-4 border border-destructive/40 bg-destructive/5 p-4">
            <div className="flex items-center gap-2 text-sm font-semibold text-destructive">
              <AlertTriangle className="size-4" /> Oczekujące alarmy ({data.alertCount})
            </div>
            <ul className="mt-2 space-y-2">
              {data.alerts.map((a) => (
                <li key={a.id} className="text-sm">
                  <div className="flex flex-wrap justify-between gap-2">
                    <span className="text-foreground/90">{a.message}</span>
                    <span className="text-xs text-muted-foreground">{fmtDate(a.created_at)}</span>
                  </div>
                  <p className="text-xs text-muted-foreground">
                    {a.delivered_at ? `Dostarczono: ${fmtDate(a.delivered_at)}` : `Niedostarczono — prób: ${a.delivery_attempts}`}
                  </p>
                </li>
              ))}
            </ul>
            {data.alertCount > data.alerts.length && (
              <p className="mt-2 text-xs text-muted-foreground">Pokazano {data.alerts.length} najnowszych z {data.alertCount}.</p>
            )}
            {data.alertPage > 0 && (
              <button type="button" onClick={() => setAlertPage((p) => Math.max(0, p - 1))} className="mt-2 mr-3 text-sm text-gold underline-offset-4 hover:underline">← Poprzednia</button>
            )}
            {data.alertCount > (data.alertPage + 1) * 10 && (
              <button type="button" onClick={() => setAlertPage((p) => p + 1)} className="mt-2 text-sm text-gold underline-offset-4 hover:underline">Następna →</button>
            )}
            <div className="mt-3 flex gap-2">
              <button type="button" disabled={isFetching} onClick={async () => {
                const r = await deliverAlerts().catch(() => null);
                if (r) {
                  toast.success(`Dostarczono ${r.delivered}/${r.remaining} alarmów.`);
                  refetch();
                } else toast.error("Nie udało się dostarczyć alarmów.");
              }} className="text-sm text-gold underline-offset-4 hover:underline">Dostarcz alarmy</button>
            </div>
            <p className="mt-2 text-xs text-muted-foreground">Automatyczne dostarczanie alarmów wymaga integracji zewnętrznej czytającej kolejkę <code>security_alerts</code>. Przycisk „Dostarcz alarmy” wysyła przez webhook (TNB_ALERT_WEBHOOK), jeśli jest skonfigurowany.</p>
          </div>
        )}
      </section>

      {/* Security checks */}
      <section className="space-y-3">
        <h2 className="font-display text-xl font-semibold uppercase">Wszystkie mechanizmy</h2>
        <ul className="space-y-3">
          {data.checks.map((c) => {
            const Icon = STATE[c.state].icon;
            return (
              <li key={c.key} className="border border-border/60 p-4">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex items-center gap-2">
                    <Icon className={`size-4 ${STATE[c.state].cls.split(" ")[1]}`} />
                    <h3 className="font-semibold">{c.label}</h3>
                  </div>
                  <span className={`border px-2 py-0.5 text-xs uppercase tracking-wider ${STATE[c.state].cls}`}>{STATE[c.state].label}</span>
                </div>
                <p className="mt-2 text-sm text-foreground/80">{c.detail}</p>
              </li>
            );
          })}
        </ul>
      </section>

      {/* Events */}
      <section>
        <div className="flex items-center gap-2">
          <Activity className="size-5 text-gold" />
          <h2 className="font-display text-xl font-semibold uppercase">Odmowy i błędy (30 dni)</h2>
        </div>
        {data.events.length === 0 ? <p className="mt-2 text-sm text-muted-foreground">Brak odmów dostępu i błędów w ostatnich 30 dniach.</p> : (
          <ul className="mt-3 divide-y divide-border/60 border border-border/60">
            {data.events.map((e) => (
              <li key={e.id} className="p-3 text-sm">
                <div className="flex flex-wrap justify-between gap-2"><span>{EVENT_LABELS[e.type] ?? "Inne zdarzenie"}</span><span className="text-xs text-muted-foreground">{fmtDate(e.created_at)}</span></div>
                <p className="text-xs text-muted-foreground">{actorName(e.actor_email, e.actor)} · {RESULT[e.result] ?? e.result}{e.detail ? ` · ${e.detail}` : ""}</p>
              </li>
            ))}
          </ul>
        )}
        <Link to="/admin/dziennik" className="mt-3 inline-block text-sm text-gold underline">Pełny Dziennik zdarzeń</Link>
      </section>
    </div>
  );
}
