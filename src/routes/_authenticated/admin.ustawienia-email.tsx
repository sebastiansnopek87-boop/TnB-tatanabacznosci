import { usePendingEdits } from "@/components/admin/usePendingEdits";
import { createFileRoute } from "@tanstack/react-router";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useEffect, useState, type FormEvent } from "react";
import { toast } from "sonner";
import { getEmailSettings, updateEmailSettings } from "@/lib/api/admin";
import { fmtDate , errMsg } from "@/components/admin/format";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Switch } from "@/components/ui/switch";
import { configureSmtp, getNotificationOverview, runDuplicateCheck, sendTestMessage, updateDeliveryConfig } from "@/lib/api/notifications";

export const Route = createFileRoute("/_authenticated/admin/ustawienia-email")({ component: EmailSettings });

type Form = { notification_recipient: string; sender_name: string; sender_local_part: string; sender_domain: string; admin_inbox_url: string; contact_notifications_enabled: boolean; newsletter_notifications_enabled: boolean; newsletter_double_opt_in: boolean };

function EmailSettings() {
  const get = getEmailSettings;
  const save = updateEmailSettings;
  const qc = useQueryClient();
  const { data, error } = useQuery({ queryKey: ["admin-email-settings"], queryFn: () => get() });
  const [dirty, setDirty] = useState(false);
  usePendingEdits(dirty, "Ustawienia e-mail");
  const [f, setF] = useState<Form | null>(null);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);

  useEffect(() => {
    if (data && !dirty) setF({
      notification_recipient: data.notification_recipient ?? "", sender_name: data.sender_name, sender_local_part: data.sender_local_part,
      sender_domain: data.sender_domain ?? "", admin_inbox_url: data.admin_inbox_url ?? "",
      contact_notifications_enabled: data.contact_notifications_enabled, newsletter_notifications_enabled: data.newsletter_notifications_enabled,
      newsletter_double_opt_in: data.newsletter_double_opt_in,
    });
  }, [data]);

  async function onSubmit(e: FormEvent) {
    e.preventDefault();
    if (!f) return;
    setBusy(true); setErr(null);
    try {
      await save({ data: f }); setDirty(false);
      toast.success("Ustawienia zapisane.");
      qc.invalidateQueries({ queryKey: ["admin-email-settings"] });
    } catch (e) {
      const msg = (e as Error).message;
      let text = msg;
      try { const parsed = JSON.parse(msg); if (Array.isArray(parsed)) text = parsed.map((i: { message: string }) => i.message).join(" · "); } catch { /* plain */ }
      setErr(text); toast.error("Nie zapisano ustawień.");
    } finally { setBusy(false); }
  }

  if (error && !data) return <p className="text-sm text-destructive">{errMsg(error)}</p>;
  if (!f) return <p className="text-sm text-muted-foreground">Ładowanie…</p>;
  const set = <K extends keyof Form>(k: K, v: Form[K]) => { setDirty(true); setF({ ...f, [k]: v }); };

  return (
    <div className="max-w-2xl space-y-6">
      <h1 className="font-display text-3xl font-semibold uppercase">Ustawienia e-mail</h1>
      <ProviderSection />
      <form onSubmit={onSubmit}><fieldset disabled={busy} className="min-w-0 space-y-6">
      <div className="space-y-2"><Label htmlFor="rcpt">Adres odbiorcy powiadomień</Label>
        <Input id="rcpt" type="email" value={f.notification_recipient} onChange={(e) => set("notification_recipient", e.target.value)} placeholder="np. kontakt@twojadomena.pl" /></div>
      <div className="grid gap-4 sm:grid-cols-2">
        <div className="space-y-2"><Label htmlFor="sn">Nazwa nadawcy</Label><Input id="sn" value={f.sender_name} onChange={(e) => set("sender_name", e.target.value)} /></div>
        <div className="space-y-2"><Label htmlFor="sl">Adres nadawcy (przed @)</Label><Input id="sl" value={f.sender_local_part} onChange={(e) => set("sender_local_part", e.target.value)} /></div>
      </div>
      <div className="space-y-2"><Label htmlFor="sd">Domena nadawcy</Label>
        <Input id="sd" value={f.sender_domain} onChange={(e) => set("sender_domain", e.target.value)} placeholder="np. powiadomienia.twojadomena.pl" />
        <p className="text-xs text-muted-foreground">Nadawca: {f.sender_name} &lt;{f.sender_local_part}@{f.sender_domain || "…"}&gt;</p></div>
      <div className="space-y-2"><Label htmlFor="iu">Adres skrzynki w panelu (odnośnik w powiadomieniu)</Label>
        <Input id="iu" value={f.admin_inbox_url} onChange={(e) => set("admin_inbox_url", e.target.value)} placeholder="https://twojadomena.pl/admin/wiadomosci" /></div>
      <div className="space-y-4 border-t border-border/60 pt-6">
        <Toggle id="t1" label="Powiadomienia o nowych wiadomościach z Kontaktu" checked={f.contact_notifications_enabled} onChange={(v) => set("contact_notifications_enabled", v)} />
        <Toggle id="t2" label="Powiadomienia o nowych zapisach do newslettera" checked={f.newsletter_notifications_enabled} onChange={(v) => set("newsletter_notifications_enabled", v)} />
        <Toggle id="t3" label="Potwierdzanie zapisu do newslettera przez e-mail (double opt-in)" checked={f.newsletter_double_opt_in} onChange={(v) => set("newsletter_double_opt_in", v)} />
        {f.newsletter_double_opt_in && (
          <p className="text-xs text-destructive">Uwaga: dopóki rzeczywista wysyłka nie jest włączona, nowi subskrybenci nie dostaną linku potwierdzającego i pozostaną w statusie „oczekuje”.</p>
        )}
      </div>
      {err && <p className="text-sm text-destructive">{err}</p>}
      <div className="flex items-center gap-4">
        <Button type="submit" disabled={busy}>{busy ? "Zapisywanie…" : "Zapisz ustawienia"}</Button>
        <span className="text-xs text-muted-foreground">Ostatnia zmiana: {fmtDate(data?.updated_at)}</span>
      </div>
    </fieldset></form></div>
  );
}

function Toggle({ id, label, checked, onChange }: { id: string; label: string; checked: boolean; onChange: (v: boolean) => void }) {
  return (
    <div className="flex items-center justify-between gap-4">
      <Label htmlFor={id}>{label}</Label>
      <Switch id={id} checked={checked} onCheckedChange={onChange} />
    </div>
  );
}

function ProviderSection() {
  const overview = getNotificationOverview;
  const saveCfg = updateDeliveryConfig;
  const saveSmtp = configureSmtp;
  const test = sendTestMessage;
  const dup = runDuplicateCheck;
  const qc = useQueryClient();
  const { data } = useQuery({ queryKey: ["admin-notif-overview"], queryFn: () => overview() });
  const [replyTo, setReplyTo] = useState<string | null>(null);
  const [to, setTo] = useState("");
  const [host, setHost] = useState("");
  const [port, setPort] = useState("465");
  const [secure, setSecure] = useState(true);
  const [username, setUsername] = useState("");
  const [password, setPassword] = useState("");
  const [from, setFrom] = useState("");
  const [busy, setBusy] = useState(false);
  useEffect(() => {
    if (!data) return;
    setHost(data.smtp.host); setPort(String(data.smtp.port)); setSecure(data.smtp.secure);
    setUsername(data.smtp.username); setFrom(data.smtp.from);
  }, [data?.smtp.host, data?.smtp.port, data?.smtp.secure, data?.smtp.username, data?.smtp.from]);
  if (!data) return null;
  const rt = replyTo ?? data.settings.reply_to ?? "";
  const live = data.settings.delivery_mode === "live";
  async function act(fn: () => Promise<string>) {
    setBusy(true);
    try { toast.success(await fn()); qc.invalidateQueries({ queryKey: ["admin-notif-overview"] }); qc.invalidateQueries({ queryKey: ["admin-log"] }); }
    catch (e) { toast.error(errMsg(e)); } finally { setBusy(false); }
  }
  return (
    <section className="space-y-4 border border-gold/50 p-4 text-sm" aria-label="Dostawca poczty">
      <h2 className="font-display text-xl uppercase">Konfiguracja SMTP</h2>
      <p className="text-muted-foreground">Dane serwera są zapisywane w Supabase Vault. Hasło nie jest odczytywane z powrotem do przeglądarki.</p>
      <div className="grid gap-3 sm:grid-cols-2">
        <div className="space-y-1"><Label htmlFor="smtp-host">Serwer SMTP</Label><Input id="smtp-host" value={host} onChange={e => setHost(e.target.value)} placeholder="np. smtp.twojadomena.pl" autoComplete="off" /></div>
        <div className="space-y-1"><Label htmlFor="smtp-port">Port</Label><Input id="smtp-port" type="number" min="1" max="65535" value={port} onChange={e => setPort(e.target.value)} /></div>
        <div className="space-y-1"><Label htmlFor="smtp-user">Login SMTP</Label><Input id="smtp-user" value={username} onChange={e => setUsername(e.target.value)} autoComplete="username" /></div>
        <div className="space-y-1"><Label htmlFor="smtp-pass">Hasło SMTP</Label><Input id="smtp-pass" type="password" value={password} onChange={e => setPassword(e.target.value)} placeholder="Puste pole zachowuje obecne hasło" autoComplete="new-password" /></div>
        <div className="space-y-1 sm:col-span-2"><Label htmlFor="smtp-from">Adres nadawcy SMTP</Label><Input id="smtp-from" type="email" value={from} onChange={e => setFrom(e.target.value)} placeholder="kontakt@tatanabacznosci.pl" /></div>
      </div>
      <div className="flex items-center gap-3"><Switch id="smtp-secure" checked={secure} onCheckedChange={setSecure} /><Label htmlFor="smtp-secure">SSL/TLS</Label></div>
      {data.canEdit && <Button type="button" disabled={busy || !host.trim() || !username.trim() || !from.trim() || !/^\d+$/.test(port)} onClick={() => act(async () => {
        await saveSmtp({ data: { host: host.trim(), port: Number(port), secure, username: username.trim(), password, from: from.trim() } });
        setPassword("");
        return "Konfiguracja SMTP zapisana w Vault, połączenie zweryfikowane.";
      })}>{busy ? "Zapisywanie i sprawdzanie…" : "Zapisz i sprawdź połączenie"}</Button>}
      <dl className="grid gap-2 border-t border-border/60 pt-3 sm:grid-cols-[12rem_1fr]">
        <dt className="text-muted-foreground">Status SMTP</dt><dd>{data.provider.connected ? <span className="text-gold">Skonfigurowane</span> : <span className="text-destructive">Brak konfiguracji</span>}</dd>
        <dt className="text-muted-foreground">Tryb wysyłki</dt><dd>{live ? "Rzeczywista wysyłka" : "Tryb testowy — wiadomości nie trafiają do odbiorców"}</dd>
      </dl>
      {data.canEdit && <>
        <div className="grid gap-4 sm:grid-cols-2">
          <div className="space-y-2"><Label htmlFor="rt">Adres odpowiedzi (Reply-To)</Label><Input id="rt" type="email" value={rt} onChange={e => setReplyTo(e.target.value)} placeholder="kontakt@tatanabacznosci.pl" /></div>
          <div className="flex items-end gap-3"><Switch id="live" checked={live} disabled={!data.provider.connected || busy}
            onCheckedChange={v => act(async () => { await saveCfg({ data: { reply_to: rt, delivery_mode: v ? "live" : "test" } }); return v ? "Włączono rzeczywistą wysyłkę." : "Włączono tryb testowy."; })} />
            <Label htmlFor="live">Rzeczywista wysyłka{!data.provider.connected && " (najpierw zweryfikuj SMTP)"}</Label></div>
        </div>
        <Button type="button" variant="outline" disabled={busy} onClick={() => act(async () => { await saveCfg({ data: { reply_to: rt, delivery_mode: data.settings.delivery_mode } }); return "Zapisano adres odpowiedzi."; })}>Zapisz adres odpowiedzi</Button>
        <div className="space-y-2 border-t border-border/60 pt-4">
          <Label htmlFor="tt">Wiadomość testowa</Label>
          <div className="flex gap-2"><Input id="tt" type="email" value={to} onChange={e => setTo(e.target.value)} placeholder="adres@example.com" />
            <Button type="button" variant="outline" disabled={busy || !to} onClick={() => act(async () => {
              const r = await test({ data: { key: "test_message", to } });
              if (r.status === "simulated") return "Tryb testowy: wiadomość przechwycona, nie została wysłana.";
              if (r.status === "sent") return "Wiadomość testowa wysłana.";
              throw new Error(`Nie wysłano: ${r.reason ?? r.status}`);
            })}>Wyślij test</Button>
            <Button type="button" variant="outline" disabled={busy} onClick={() => act(async () => {
              const r = await dup();
              if (r.second !== "duplicate") throw new Error(`Ochrona przed duplikatami nie zadziałała (druga próba: ${r.second}).`);
              return "Ochrona przed duplikatami działa.";
            })}>Test duplikatów</Button></div>
        </div>
      </>}
    </section>
  );
}
