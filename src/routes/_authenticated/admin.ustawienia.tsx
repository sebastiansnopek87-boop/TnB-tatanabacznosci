import { IntroEditor } from "@/components/admin/IntroEditor";
import { PrelaunchIntro } from "@/components/tnb/PrelaunchIntro";
import { brandSrc, useBrand } from "@/hooks/use-brand-settings";
import logo from "@/assets/logo-384.webp";
import { getNotificationOverview } from "@/lib/api/notifications";
import { usePendingEdits } from "@/components/admin/usePendingEdits";
import { createFileRoute, Link } from "@tanstack/react-router";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useEffect, useState, type FormEvent } from "react";
import { toast } from "sonner";
import { getPlatformSettings, updatePlatformSettings, setPrelaunchSettings } from "@/lib/api/platform";
import { fmtDate, errMsg } from "@/components/admin/format";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Switch } from "@/components/ui/switch";
import { Textarea } from "@/components/ui/textarea";
import { ModuleVisibilitySettings } from "@/components/admin/ModuleVisibility";
import { BrandSettings } from "@/components/admin/BrandSettings";
import { VisualEffectsSettings } from "@/components/admin/VisualEffectsSettings";

export const Route = createFileRoute("/_authenticated/admin/ustawienia")({
  head: () => ({ meta: [
    { title: "Ustawienia platformy — Tata Na Baczności" },
    { name: "description", content: "Ustawienia i widoczność modułów Tata Na Baczności." },
    { property: "og:title", content: "Ustawienia platformy — Tata Na Baczności" },
    { property: "og:description", content: "Ustawienia i widoczność modułów TNB." },
    { property: "og:type", content: "website" }, { name: "twitter:card", content: "summary" },
  ] }), component: PlatformSettings });

type Form = { platform_name: string; contact_email: string; support_email: string; notice_enabled: boolean; maintenance_enabled: boolean; maintenance_message: string; social_youtube: string; social_spotify: string; social_tiktok: string; social_instagram: string;
  company_legal_name: string; company_legal_form: string; company_nip: string; company_regon: string; company_krs: string;
  company_address_street: string; company_address_postal: string; company_address_city: string; company_address_country: string;
  contact_phone: string; contact_hours: string;
  billing_same_as_company: boolean; billing_name: string; billing_nip: string; billing_address: string;
  footer_description: string; footer_copyright: string; footer_show_contact: boolean };

function Section({ title, hint, children }: { title: string; hint?: string; children: React.ReactNode }) {
  return (
    <section className="space-y-4 border border-border/60 p-4 sm:p-5">
      <div><h2 className="font-display text-xl font-semibold uppercase">{title}</h2>{hint && <p className="mt-1 text-xs text-muted-foreground">{hint}</p>}</div>
      {children}
    </section>
  );
}

function PrelaunchSettings({ initialEnabled, initialMessage, name }: { initialEnabled: boolean; initialMessage: string; name: string }) {
  const brand = useBrand();
  const qc = useQueryClient();
  const [enabled, setEnabled] = useState(initialEnabled);
  const [message, setMessage] = useState(initialMessage);
  const [busy, setBusy] = useState(false);

  usePendingEdits(enabled !== initialEnabled || message !== initialMessage || busy, "Strona przedpremierowa");
  useEffect(() => {
    setEnabled(initialEnabled);
    setMessage(initialMessage);
  }, [initialEnabled, initialMessage]);

  async function save() {
    if (!message.trim()) {
      toast.error("Wpisz tekst, który zobaczą odwiedzający.");
      return;
    }
    if (enabled && !initialEnabled && !window.confirm("Włączyć stronę przedpremierową? Goście zobaczą zapowiedź zamiast platformy. Administratorzy zachowają dostęp do pełnej strony.")) return;
    if (!enabled && initialEnabled && !window.confirm("Otworzyć platformę bez wysyłania powiadomień? Aby powiadomić zapisanych, wybierz premierę w panelu subskrybentów.")) return;
    setBusy(true);
    try {
      await setPrelaunchSettings({ data: { enabled, message } });
      const verified = await getPlatformSettings();
      if (verified.settings.maintenance_enabled !== enabled || verified.settings.maintenance_message.trim() !== message.trim()) throw new Error("Nie potwierdzono ustawień zapowiedzi.");
      qc.setQueryData(["admin-platform-settings"], verified);
      setMessage(verified.settings.maintenance_message);
      toast.success(enabled ? "Strona przedpremierowa została włączona." : "Strona przedpremierowa została wyłączona.");
      await qc.invalidateQueries({ queryKey: ["admin-platform-settings"] });
      await qc.invalidateQueries({ queryKey: ["platform-settings-public"] });
    } catch (error) {
      toast.error(errMsg(error));
    } finally {
      setBusy(false);
    }
  }

  return (
    <Section title="Tryb przedpremierowy" hint="Każdy administrator może zmienić te ustawienia. Goście zobaczą stronę zapowiedzi, a administratorzy po zalogowaniu zachowają dostęp do pełnej platformy.">
      <div className="flex items-center justify-between gap-4">
        <div className="space-y-1">
          <Label htmlFor="prelaunch-enabled">Pokaż stronę przedpremierową odwiedzającym</Label>
          <p className="text-xs text-muted-foreground">{enabled ? "Włączona — publiczna część platformy jest ukryta." : "Wyłączona — publiczna część platformy jest dostępna."}</p>
        </div>
        <Switch id="prelaunch-enabled" disabled={busy} checked={enabled} onCheckedChange={setEnabled} />
      </div>
      <div className="space-y-2">
        <Label htmlFor="prelaunch-message">Opis widoczny na stronie zapowiedzi</Label>
        <Textarea id="prelaunch-message" disabled={busy} rows={4} maxLength={500} value={message} onChange={(e) => setMessage(e.target.value)} placeholder="Napisz krótko, co powstaje i dlaczego warto tu wrócić." />
        <p className="text-xs text-muted-foreground">{message.length}/500 znaków</p>
      </div>
      <details className="rounded border border-border p-3">
        <summary className="cursor-pointer text-sm font-medium text-gold">Podgląd zapowiedzi z zapisanym logo</summary>
        <div className="mt-4 overflow-hidden rounded bg-[#171613] p-5 text-[#f4f0e7]">
          <PrelaunchIntro brand={brand} platformName={name} message={message} logoSrc={brandSrc(brand?.logo) || logo}/>
        </div>
      </details>
      <Button type="button" disabled={busy || (enabled === initialEnabled && message === initialMessage)} onClick={save}>{busy ? "Zapisywanie…" : "Zapisz i zastosuj ustawienia"}</Button>
    </Section>
  );
}

function PlatformSettings() {
  const delivery = useQuery({ queryKey: ["admin-notif-overview"], queryFn: () => getNotificationOverview() });
  const get = getPlatformSettings;
  const save = updatePlatformSettings;
  const qc = useQueryClient();
  const { data, error } = useQuery({ queryKey: ["admin-platform-settings"], queryFn: () => get() });
  const [f, setF] = useState<Form | null>(null);
  const [busy, setBusy] = useState(false);
  const [dirty, setDirty] = useState(false);
  usePendingEdits(dirty || busy, "Dane platformy");
  const [err, setErr] = useState<string | null>(null);

  useEffect(() => {
    if (!data || dirty || busy) return;
    const s = data.settings;
    setF({ platform_name: s.platform_name, contact_email: s.contact_email ?? "", support_email: s.support_email ?? "",
      notice_enabled: s.notice_enabled, maintenance_enabled: s.maintenance_enabled, maintenance_message: s.maintenance_message,
      social_youtube: s.social_youtube ?? "", social_spotify: s.social_spotify ?? "", social_tiktok: s.social_tiktok ?? "", social_instagram: s.social_instagram ?? "",
      company_legal_name: s.company_legal_name ?? "", company_legal_form: s.company_legal_form ?? "", company_nip: s.company_nip ?? "",
      company_regon: s.company_regon ?? "", company_krs: s.company_krs ?? "", company_address_street: s.company_address_street ?? "",
      company_address_postal: s.company_address_postal ?? "", company_address_city: s.company_address_city ?? "", company_address_country: s.company_address_country ?? "",
      contact_phone: s.contact_phone ?? "", contact_hours: s.contact_hours ?? "",
      billing_same_as_company: s.billing_same_as_company ?? true, billing_name: s.billing_name ?? "", billing_nip: s.billing_nip ?? "", billing_address: s.billing_address ?? "",
      footer_description: s.footer_description ?? "", footer_copyright: s.footer_copyright ?? "", footer_show_contact: s.footer_show_contact ?? true });
  }, [data, dirty, busy]);

  async function onSubmit(e: FormEvent) {
    e.preventDefault();
    if (!f || !dirty || busy) return;
    setBusy(true); setErr(null);
    try {
      const current = (await get()).settings;
      const payload = { ...f, maintenance_enabled: current.maintenance_enabled, maintenance_message: current.maintenance_message };
      await save({ data: payload });
      const verified = await get();
      for (const key of Object.keys(payload) as (keyof Form)[]) {
        const normalize = (v: unknown) => typeof v === "string" ? v.trim() : v ?? "";
        if (normalize(payload[key]) !== normalize(verified.settings[key])) throw new Error("Nie potwierdzono zapisu pola " + key);
      }
      qc.setQueryData(["admin-platform-settings"], verified);
      setDirty(false);
      toast.success("Zapisano dane platformy i stopki.");
      qc.invalidateQueries({ queryKey: ["platform-settings-public"] });
    } catch (e) {
      let text = errMsg(e);
      try { const p = JSON.parse((e as Error).message); if (Array.isArray(p)) text = p.map((i: { message: string }) => i.message).join(" · "); } catch { /* plain */ }
      setErr(text); toast.error("Nie zapisano zmian.");
    } finally { setBusy(false); }
  }

  if (error && !data) return <p className="text-sm text-destructive">{errMsg(error)}</p>;
  if (!f || !data) return <p className="text-sm text-muted-foreground">Ładowanie…</p>;
  const ro = !data.canEdit;
  const set = <K extends keyof Form>(k: K, v: Form[K]) => { setDirty(true); setF(old => old && ({ ...old, [k]: v })); };
  const em = data.email;

  return (
    <div className="max-w-3xl space-y-6">
      <h1 className="font-display text-3xl font-semibold uppercase">Ustawienia platformy</h1>
      {ro && <p className="border border-gold/50 p-3 text-sm">Tryb podglądu. Zmieniać ustawienia może tylko superadministrator.</p>}
      <nav className="flex flex-wrap gap-2 text-sm" aria-label="Sekcje ustawień">
        {Object.entries({marka:"Logo i nagłówek",premiera:"Przed premierą",moduly:"Widoczność",efekty:"Efekty",animacja:"Animacja wejścia",dane:"Dane i stopka"}).map(([id,label]) =>
          <Button key={id} type="button" variant="outline" onClick={() => document.getElementById(id)?.scrollIntoView({block:"start"})}>{label}</Button>)}
      </nav>
      <p className="text-sm text-muted-foreground">Każda sekcja ma własny zapis. Teksty, zdjęcia i wygląd podstron zmienisz w <Link className="text-gold underline" to="/admin/strony">edytorze stron</Link>.</p>
      <BrandSettings canEdit={!ro} />

      <a className="block rounded border border-gold/40 p-4 text-gold underline" href="/admin/subskrybenci">Lista premierowa i uruchomienie strony z powiadomieniem zapisanych</a>
      <div id="premiera"><PrelaunchSettings name={data.settings.platform_name} initialEnabled={data.settings.maintenance_enabled} initialMessage={data.settings.maintenance_message} /></div>

      <div id="moduly"><ModuleVisibilitySettings value={data.settings.module_visibility} canEdit={!ro} /></div>
      <div id="animacja"><IntroEditor canEdit={!ro} /></div>
      <div id="efekty"><VisualEffectsSettings value={data.settings.visual_effects} canEdit={!ro} /></div>
      <form id="dane" onSubmit={onSubmit}><fieldset disabled={busy} className="min-w-0 space-y-6">
      <Section title="Pasek informacyjny" hint="Opcjonalny komunikat wyświetlany nad właściwą stroną, gdy tryb przedpremierowy jest wyłączony.">
        <div className="flex items-center justify-between gap-4">
          <Label htmlFor="notice-enabled">Pokaż pasek informacyjny</Label>
          <Switch id="notice-enabled" disabled={ro} checked={f.notice_enabled} onCheckedChange={(v) => set("notice_enabled", v)} />
        </div>
      </Section>

      <Section title="Podstawowe informacje" hint="Nazwa pojawia się w stopce strony i na ekranie przerwy technicznej.">
        <div className="space-y-2"><Label htmlFor="pn">Nazwa platformy</Label>
          <Input id="pn" disabled={ro} value={f.platform_name} maxLength={100} onChange={(e) => set("platform_name", e.target.value)} /></div>
        <p className="text-xs text-muted-foreground">Adres strony: ustala go publikacja i ewentualna własna domena. Nie jest to ustawienie panelu.</p>
      </Section>

      <Section title="Kontakt" hint="Adresy pokazują się w stopce i na stronie Kontakt. Puste pole = adres ukryty.">
        <div className="space-y-2"><Label htmlFor="ce">Podstawowy adres e-mail do kontaktu</Label>
          <Input id="ce" type="email" disabled={ro} value={f.contact_email} onChange={(e) => set("contact_email", e.target.value)} placeholder="np. kontakt@twojadomena.pl" /></div>
        <div className="space-y-2"><Label htmlFor="se">Adres e-mail do obsługi użytkowników</Label>
          <Input id="se" type="email" disabled={ro} value={f.support_email} onChange={(e) => set("support_email", e.target.value)} placeholder="np. pomoc@twojadomena.pl" /></div>
        <div className="space-y-2"><Label htmlFor="cp">Telefon kontaktowy</Label>
          <Input id="cp" disabled={ro} value={f.contact_phone} maxLength={20} onChange={(e) => set("contact_phone", e.target.value)} placeholder="np. +48 600 000 000" /></div>
        <div className="space-y-2"><Label htmlFor="ch">Godziny / opis dostępności</Label>
          <Input id="ch" disabled={ro} value={f.contact_hours} maxLength={200} onChange={(e) => set("contact_hours", e.target.value)} placeholder="np. Pon–Pt 9:00–17:00" /></div>
      </Section>

      <Section title="Dane firmy i podmiotu prawnego" hint="Dane do stopki, kontaktu i szkiców regulaminu oraz polityki prywatności v2. Po zapisie sprawdź oba dokumenty w edytorze stron. Ręczne wyjątki pozostaną bez zmian. Publikacja wymaga zatwierdzenia.">
        <div className="space-y-2"><Label htmlFor="cln">Pełna nazwa prawna</Label>
          <Input id="cln" disabled={ro} value={f.company_legal_name} maxLength={200} onChange={(e) => set("company_legal_name", e.target.value)} /></div>
        <div className="space-y-2"><Label htmlFor="clf">Forma prawna</Label>
          <Input id="clf" disabled={ro} value={f.company_legal_form} maxLength={100} onChange={(e) => set("company_legal_form", e.target.value)} placeholder="np. jednoosobowa działalność gospodarcza" /></div>
        <div className="grid gap-4 sm:grid-cols-3">
          <div className="space-y-2"><Label htmlFor="nip">NIP</Label>
            <Input id="nip" disabled={ro} value={f.company_nip} maxLength={10} onChange={(e) => set("company_nip", e.target.value)} placeholder="10 cyfr" /></div>
          <div className="space-y-2"><Label htmlFor="regon">REGON</Label>
            <Input id="regon" disabled={ro} value={f.company_regon} maxLength={14} onChange={(e) => set("company_regon", e.target.value)} placeholder="9 lub 14 cyfr" /></div>
          <div className="space-y-2"><Label htmlFor="krs">KRS</Label>
            <Input id="krs" disabled={ro} value={f.company_krs} maxLength={10} onChange={(e) => set("company_krs", e.target.value)} placeholder="10 cyfr" /></div>
        </div>
        <div className="space-y-2"><Label htmlFor="cas">Ulica i numer</Label>
          <Input id="cas" disabled={ro} value={f.company_address_street} maxLength={200} onChange={(e) => set("company_address_street", e.target.value)} /></div>
        <div className="grid gap-4 sm:grid-cols-3">
          <div className="space-y-2"><Label htmlFor="cap">Kod pocztowy</Label>
            <Input id="cap" disabled={ro} value={f.company_address_postal} maxLength={6} onChange={(e) => set("company_address_postal", e.target.value)} placeholder="00-000" /></div>
          <div className="space-y-2"><Label htmlFor="cac">Miejscowość</Label>
            <Input id="cac" disabled={ro} value={f.company_address_city} maxLength={100} onChange={(e) => set("company_address_city", e.target.value)} /></div>
          <div className="space-y-2"><Label htmlFor="caco">Kraj</Label>
            <Input id="caco" disabled={ro} value={f.company_address_country} maxLength={100} onChange={(e) => set("company_address_country", e.target.value)} placeholder="np. Polska" /></div>
        </div>
      </Section>

      <Section title="Dane do faktur" hint="Te dane nie są publikowane na stronie — widzą je wyłącznie administratorzy.">
        <div className="flex items-center justify-between gap-4">
          <Label htmlFor="bsac">Dane do faktury takie same jak dane podmiotu</Label>
          <Switch id="bsac" disabled={ro} checked={f.billing_same_as_company} onCheckedChange={(v) => set("billing_same_as_company", v)} /></div>
        {!f.billing_same_as_company && (
          <>
            <div className="space-y-2"><Label htmlFor="bn">Nazwa nabywcy na fakturze</Label>
              <Input id="bn" disabled={ro} value={f.billing_name} maxLength={200} onChange={(e) => set("billing_name", e.target.value)} /></div>
            <div className="space-y-2"><Label htmlFor="bnip">NIP nabywcy</Label>
              <Input id="bnip" disabled={ro} value={f.billing_nip} maxLength={10} onChange={(e) => set("billing_nip", e.target.value)} placeholder="10 cyfr" /></div>
            <div className="space-y-2"><Label htmlFor="ba">Adres do faktury</Label>
              <Textarea id="ba" disabled={ro} rows={2} maxLength={300} value={f.billing_address} onChange={(e) => set("billing_address", e.target.value)} /></div>
          </>
        )}
      </Section>

      <Section title="Stopka strony" hint="Puste pola oznaczają dotychczasowe teksty domyślne.">
        <div className="space-y-2"><Label htmlFor="fd">Opis marki pod logo</Label>
          <Textarea id="fd" disabled={ro} rows={3} maxLength={500} value={f.footer_description} onChange={(e) => set("footer_description", e.target.value)} placeholder="Puste = dotychczasowy opis" /></div>
        <div className="space-y-2"><Label htmlFor="fc">Tekst praw autorskich</Label>
          <Input id="fc" disabled={ro} value={f.footer_copyright} maxLength={200} onChange={(e) => set("footer_copyright", e.target.value)} placeholder="Puste = „Wszelkie prawa zastrzeżone.”" /></div>
        <div className="flex items-center justify-between gap-4">
          <Label htmlFor="fsc">Pokaż kolumnę kontaktową w stopce</Label>
          <Switch id="fsc" disabled={ro} checked={f.footer_show_contact} onCheckedChange={(v) => set("footer_show_contact", v)} /></div>
      </Section>

      <Section title="Oficjalne kanały" hint="Używane na stronie Głos TNB. Puste pole = kanał nie jest pokazywany. Wpisz pełny adres https://.">
        {([["social_youtube", "YouTube"], ["social_spotify", "Spotify"], ["social_tiktok", "TikTok"], ["social_instagram", "Instagram"]] as const).map(([k, l]) => (
          <div key={k} className="space-y-2"><Label htmlFor={k}>{l}</Label>
            <Input id={k} type="url" disabled={ro} value={f[k]} maxLength={500} onChange={(e) => set(k, e.target.value)} placeholder="https://…" /></div>
        ))}
      </Section>

      <Section title="Poczta i powiadomienia" hint="Te ustawienia mają własną zakładkę — nie są powielane tutaj.">
        <ul className="space-y-1 text-sm text-foreground/80">
          <li>Nadawca: {em ? `${em.sender_name} <${em.sender_local_part}@${em.sender_domain || "…"}>` : "—"}</li>
          <li>Odbiorca powiadomień: {em?.notification_recipient ? "ustawiony" : "nieustawiony"}</li>
          <li>Powiadomienia o wiadomościach: {em?.contact_notifications_enabled ? "włączone" : "wyłączone"}; o zapisach do newslettera: {em?.newsletter_notifications_enabled ? "włączone" : "wyłączone"}</li>
          <li>{!delivery.data?.provider || !delivery.data.settings ? "Status poczty do sprawdzenia w ustawieniach powiadomień." : !delivery.data.provider.connected ? "Dostawca poczty nie jest połączony." : delivery.data.settings.delivery_mode === "live" ? "Dostawca połączony. Włączona wysyłka rzeczywista." : "Dostawca połączony. Tryb testowy."}</li>
        </ul>
        <Link to="/admin/ustawienia-email" className="text-sm text-gold underline">Przejdź do ustawień powiadomień</Link>
      </Section>


      {err && <p className="text-sm text-destructive">{err}</p>}
      <div className="flex flex-wrap items-center gap-4">
        {!ro && <Button type="submit" disabled={busy || !dirty}>{busy ? "Zapisywanie…" : "Zapisz dane platformy i stopki"}</Button>}
        <span className="text-xs text-muted-foreground">Ostatnia zmiana: {fmtDate(data.settings.updated_at)}</span>
      </div>
    </fieldset></form></div>
  );
}
