import { DeliveryAdmin } from "@/components/tnb/Basket";
import { ShopTrials } from "@/components/admin/ShopTrials";
import { createFileRoute } from "@tanstack/react-router";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useEffect, useState } from "react";
import { toast } from "sonner";
import { listPaymentProviders, updatePaymentProvider } from "@/lib/api/payments";
import { errMsg } from "@/components/admin/format";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";

type Provider = Awaited<ReturnType<typeof listPaymentProviders>>["providers"][number];
type ProviderFieldKey = Provider["fields"][number]["key"];

export const Route = createFileRoute("/_authenticated/admin/platnosci")({ component: Payments });

function Payments() {
  const { data, isLoading, error } = useQuery({ queryKey: ["admin-payments"], queryFn: listPaymentProviders });
  return (
    <div className="space-y-6">
      <h1 className="font-display text-3xl font-semibold">Sprzedaż i płatności</h1>
      {data?.canEdit && <><DeliveryAdmin/><details><summary className="cursor-pointer py-3 text-gold">Laboratorium płatności i katalog produktów testowych</summary><ShopTrials/></details></>}
      <div id="operatorzy">
        <h2 className="font-display text-2xl">Operatorzy płatności</h2>
        <p className="mt-1 text-sm text-muted-foreground">Oddzielna konfiguracja sprzedaży z Biblioteki. Nie używaj tutaj fikcyjnych danych fundacji. Aktywacja płatności pozostaje zablokowana.</p>
      </div>
      {isLoading ? <p className="text-sm text-muted-foreground">Ładowanie…</p> : error ? <p className="text-sm text-destructive">{errMsg(error)}</p> :
        data?.providers.map((provider) => <ProviderCard key={provider.id} p={provider} canEdit={data.canEdit} />)}
    </div>
  );
}

function ProviderCard({ p, canEdit }: { p: Provider; canEdit: boolean }) {
  const qc = useQueryClient();
  const [f, setF] = useState<Record<ProviderFieldKey, string>>({
    merchant_id: p.merchant_id ?? "",
    pos_id: p.pos_id ?? "",
    client_id: p.client_id ?? "",
  });
  useEffect(() => {
    setF({
      merchant_id: p.merchant_id ?? "",
      pos_id: p.pos_id ?? "",
      client_id: p.client_id ?? "",
    });
  }, [p]);
  const done = () => qc.invalidateQueries({ queryKey: ["admin-payments"] });
  const s = useMutation({
    mutationFn: () => updatePaymentProvider({
      data: {
        id: p.id,
        enabled: false,
        isDefault: false,
        merchant_id: f.merchant_id,
        pos_id: f.pos_id,
        client_id: f.client_id,
      },
    }),
    onSuccess: () => { toast.success("Zapisano konfigurację."); done(); },
    onError: (e) => toast.error(errMsg(e)),
  });
  const live = p.environment === "live";
  return (
    <section className="border border-border/60 bg-card p-5 text-sm">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 className="font-display text-2xl font-semibold">{p.label}</h2>
        <div className="flex flex-wrap gap-2 text-xs uppercase tracking-wider">
          <span className={`border px-2 py-1 ${p.status.configured ? "border-gold text-gold" : "border-border text-muted-foreground"}`}>{p.status.configured ? "Skonfigurowany" : "Niekompletna konfiguracja"}</span>
          <span className="border border-border px-2 py-1">{p.enabled ? "Włączony" : "Wyłączony"}</span>
          {p.is_default && <span className="border border-gold px-2 py-1 text-gold">Domyślny</span>}
          <span className={`border px-2 py-1 ${live ? "border-destructive text-destructive" : "border-border"}`}>{live ? "Produkcja" : "Środowisko testowe"}</span>
        </div>
      </div>
      <div className="mt-4 grid gap-6 md:grid-cols-2">
        <div className="space-y-3">
          <p className="eyebrow text-gold">Dane identyfikacyjne</p>
          {p.fields.map((field) => (
            <label key={field.key} className="block">{field.label}
              <Input className="mt-1" value={f[field.key]} disabled={!canEdit} onChange={(ev) => setF({ ...f, [field.key]: ev.target.value })} maxLength={120} />
            </label>
          ))}
          {canEdit && <Button onClick={() => s.mutate()} disabled={s.isPending}>{s.isPending ? "Zapisywanie…" : "Zapisz dane identyfikacyjne"}</Button>}
        </div>
        <div className="space-y-3">
          <p className="eyebrow text-gold">Klucze tajne (magazyn sekretów)</p>
          <ul className="space-y-1">{p.status.secrets.map((secret) => <li key={secret.name} className="flex justify-between gap-2 border-b border-border/40 py-1"><span>{secret.label} <span className="font-mono text-xs text-muted-foreground">{secret.name}</span></span><span className={secret.set ? "text-gold" : "text-muted-foreground"}>{secret.set ? "Ustawiony" : "Brak"}</span></li>)}</ul>
          <p className="text-xs text-muted-foreground">Skąd wziąć dane: {p.docs}. Klucze dodaje się przez bezpieczny formularz sekretów (poproś o to w czacie z asystentem) — nie wpisuj ich w żadne pole strony.</p>
          {!p.status.configured && <p className="text-xs text-destructive">Brakuje: {p.status.missing.join(", ")}.</p>}
          <p className="text-xs">Adres powiadomień (webhook) do wpisania w panelu operatora:<br /><span className="break-all font-mono">{p.webhookUrl}</span></p>
          <p className="text-xs text-muted-foreground">Zwroty: {p.refunds}</p>
          <p className="text-xs text-muted-foreground">Dane próbne są przechowywane oddzielnie. Ta konfiguracja nie jest używana w symulacji.</p>
        </div>
      </div>
    </section>
  );
}
