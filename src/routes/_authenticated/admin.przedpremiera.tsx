import { createFileRoute } from "@tanstack/react-router";
import { useQuery } from "@tanstack/react-query";
import { useState } from "react";
import { listPrelaunchSignups, type PrelaunchStatus } from "@/lib/api/prelaunch";
import { fmtDate, errMsg } from "@/components/admin/format";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";

export const Route = createFileRoute("/_authenticated/admin/przedpremiera")({ component: PrelaunchAdmin });

const STATUS_LABEL: Record<Exclude<PrelaunchStatus, "all">, string> = {
  active: "Oczekuje",
  withdrawn: "Wycofana zgoda",
  notified: "Powiadomiono",
};

function csvCell(value: unknown) {
  const raw = value == null ? "" : String(value);
  const safe = ["=", "+", "-", "@", "\t", "\r"].includes(raw[0] ?? "") ? "'" + raw : raw;
  return `"${safe.replace(/"/g, '""')}"`;
}

function PrelaunchAdmin() {
  const [status, setStatus] = useState<PrelaunchStatus>("active");
  const [search, setSearch] = useState("");
  const [page, setPage] = useState(0);
  const [exporting, setExporting] = useState(false);
  const pageSize = 50;
  const { data, isLoading, error } = useQuery({
    queryKey: ["admin-prelaunch-signups", status, search, page],
    queryFn: () => listPrelaunchSignups({ data: { status, search, offset: page * pageSize, limit: pageSize } }),
  });

  async function exportCsv() {
    if (!data?.total || exporting) return;
    setExporting(true);
    try {
      const columns = ["first_name", "email", "status", "consent_version", "consent_given_at", "created_at", "withdrawn_at", "notified_at"] as const;
      const all = [];
      for (let offset = 0; offset < data.total; offset += 100) {
        const result = await listPrelaunchSignups({ data: { status, search, offset, limit: 100 } });
        all.push(...result.rows);
      }
      const lines = [columns.join(","), ...all.map((row) => columns.map((column) => csvCell(column === "status" ? STATUS_LABEL[row.status] : row[column])).join(","))];
      const blob = new Blob([String.fromCharCode(0xfeff) + lines.join("\r\n")], { type: "text/csv;charset=utf-8" });
      const anchor = document.createElement("a");
      const url = URL.createObjectURL(blob);
      anchor.href = url;
      anchor.download = `lista-przedpremierowa-${new Date().toISOString().slice(0, 10)}.csv`;
      anchor.click();
      URL.revokeObjectURL(url);
    } finally {
      setExporting(false);
    }
  }

  return (
    <div>
      <h1 className="font-display text-3xl font-semibold uppercase">Lista przedpremierowa</h1>
      <p className="mt-3 max-w-3xl text-sm text-muted-foreground">
        Osoby, które zapisały się, aby otrzymać jednorazową informację o uruchomieniu TNB. Ta lista jest oddzielona od newslettera.
      </p>
      {data && (
        <div className="mt-5 flex flex-wrap gap-5 text-sm">
          <span>Oczekuje: <strong>{data.counts.active}</strong></span>
          <span>Wycofane zgody: <strong>{data.counts.withdrawn}</strong></span>
          <span>Powiadomiono: <strong>{data.counts.notified}</strong></span>
          <span>Łącznie: <strong>{data.counts.active + data.counts.withdrawn + data.counts.notified}</strong></span>
        </div>
      )}
      <div className="mt-6 flex flex-wrap items-end gap-3">
        <div className="space-y-1">
          <label className="text-sm" htmlFor="prelaunch-search">Szukaj osoby lub e-maila</label>
          <input id="prelaunch-search" value={search} onChange={(event) => { setSearch(event.target.value); setPage(0); }} maxLength={100} placeholder="Imię lub adres e-mail" className="h-10 w-64 rounded-md border border-input bg-background px-3 text-sm" />
        </div>
        <div className="space-y-1">
          <label className="text-sm" htmlFor="prelaunch-status">Status</label>
          <Select value={status} onValueChange={(value) => { setStatus(value as PrelaunchStatus); setPage(0); }}>
            <SelectTrigger id="prelaunch-status" className="w-48"><SelectValue /></SelectTrigger>
            <SelectContent>
              <SelectItem value="active">Oczekuje</SelectItem>
              <SelectItem value="withdrawn">Wycofana zgoda</SelectItem>
              <SelectItem value="notified">Powiadomiono</SelectItem>
              <SelectItem value="all">Wszystkie</SelectItem>
            </SelectContent>
          </Select>
        </div>
        <Button type="button" onClick={exportCsv} disabled={!data?.total || exporting}>
          {exporting ? "Przygotowywanie CSV…" : `Eksportuj pełną listę CSV (${data?.total ?? 0})`}
        </Button>
      </div>
      {data && (
        <div className="mt-4 flex flex-wrap items-center justify-between gap-3 text-sm text-muted-foreground">
          <span>Wyświetlono {data.rows.length} z {data.total} pasujących zapisów · strona {page + 1} z {Math.max(1, Math.ceil(data.total / pageSize))}</span>
          <div className="flex gap-2">
            <Button variant="outline" disabled={page === 0 || isLoading} onClick={() => setPage((value) => Math.max(0, value - 1))}>Poprzednia</Button>
            <Button variant="outline" disabled={(page + 1) * pageSize >= data.total || isLoading} onClick={() => setPage((value) => value + 1)}>Następna</Button>
          </div>
        </div>
      )}
      <p className="mt-4 border border-border/60 bg-card p-4 text-sm text-muted-foreground">
        Wysyłka informacji o uruchomieniu nie jest aktywna. Lista służy do podglądu zapisów; wysyłka zostanie uruchomiona osobno po konfiguracji i testach poczty.
      </p>
      {error && <p role="alert" className="mt-4 text-sm text-destructive">{errMsg(error)}</p>}
      <div className="mt-6 overflow-x-auto border border-border/60">
        <table className="w-full text-sm">
          <thead className="text-left text-muted-foreground"><tr className="border-b border-border/60">
            <th className="p-3">Imię</th><th className="p-3">E-mail</th><th className="p-3">Status</th><th className="p-3">Data zapisu</th><th className="p-3">Zgoda</th>
          </tr></thead>
          <tbody>
            {isLoading && <tr><td className="p-3 text-muted-foreground" colSpan={5}>Ładowanie…</td></tr>}
            {!isLoading && data?.rows.length === 0 && <tr><td className="p-3 text-muted-foreground" colSpan={5}>Brak zapisów dla wybranych kryteriów.</td></tr>}
            {data?.rows.map((row) => (
              <tr key={row.id} className="border-b border-border/40">
                <td className="p-3">{row.first_name}</td>
                <td className="p-3">{row.email}</td>
                <td className="p-3"><Badge variant={row.status === "active" ? "default" : "outline"}>{STATUS_LABEL[row.status]}</Badge></td>
                <td className="p-3">{fmtDate(row.created_at)}</td>
                <td className="p-3">{fmtDate(row.consent_given_at)} · {row.consent_version}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}
