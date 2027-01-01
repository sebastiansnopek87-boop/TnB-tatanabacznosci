import { commentAccess, setCommentApproval } from "@/lib/api/article-comment-access";
import { adminRecordSearch } from "@/lib/admin-record-search";
import { createFileRoute } from "@tanstack/react-router";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { Fragment, useState, useEffect, type MouseEvent } from "react";
import { toast } from "sonner";
import { listUsers, getUserDetail, setUserRole, banUser, suspendUser, adminResetPassword, resetUser2fa, unbanUser, ROLE_VALUES } from "@/lib/api/users";
import { errMsg, fmtDate } from "@/components/admin/format";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent, AlertDialogDescription, AlertDialogFooter, AlertDialogHeader, AlertDialogTitle } from "@/components/ui/alert-dialog";

export const Route = createFileRoute("/_authenticated/admin/uzytkownicy")({ validateSearch: adminRecordSearch, head: () => ({ meta: [{ title: "Użytkownicy — Tata Na Baczności" }, { name: "description", content: "Administracyjny podgląd kont użytkowników TNB." }, { property: "og:title", content: "Użytkownicy — Tata Na Baczności" }, { property: "og:description", content: "Panel administracyjny TNB — szczegóły i historia." }, { property: "og:type", content: "website" }, { name: "twitter:card", content: "summary" }, { name: "robots", content: "noindex, nofollow" }] }), component: UsersPage });

export const ROLE_LABELS: Record<string, string> = {
  superadmin: "Superadministrator", admin: "Administrator", moderator: "Moderator", editor: "Redaktor", support: "Obsługa użytkowników", premium: "Premium (podcast)",
};
const sel = "h-9 rounded-md border border-input bg-background px-2 text-sm";

function UsersPage() {
  const { record } = Route.useSearch();
  const [q, setQ] = useState(""); const [applied, setApplied] = useState("");
  const [role, setRole] = useState(""); const [status, setStatus] = useState(""); const [page, setPage] = useState(0);
  const [open, setOpen] = useState<string | null>(record ?? null);
  useEffect(() => { setOpen(record ?? null); }, [record]);
  const { data, error, isFetching } = useQuery({
    queryKey: ["admin-users", applied, role, status, page],
    queryFn: () => listUsers({ data: { q: applied, role: role as never, status: status as never, page } }),
  });
  const pages = data ? Math.max(1, Math.ceil(data.total / data.pageSize)) : 1;

  return (
    <div className="space-y-6">
      <h1 className="font-display text-3xl font-semibold uppercase">Użytkownicy</h1>
      <form className="flex flex-wrap gap-2" onSubmit={(e) => { e.preventDefault(); setPage(0); setApplied(q); }}>
        <Input className="max-w-xs" placeholder="E-mail, imię, nazwisko, nick, TNB ID" value={q} onChange={(e) => setQ(e.target.value)} aria-label="Szukaj" />
        <select className={sel} value={role} onChange={(e) => { setPage(0); setRole(e.target.value); }} aria-label="Rola">
          <option value="">Wszystkie role</option><option value="none">Użytkownik (bez roli)</option>
          {ROLE_VALUES.map((r) => <option key={r} value={r}>{ROLE_LABELS[r]}</option>)}
        </select>
        <select className={sel} value={status} onChange={(e) => { setPage(0); setStatus(e.target.value); }} aria-label="Status">
          <option value="">Każdy status</option><option value="confirmed">E-mail potwierdzony</option><option value="unconfirmed">E-mail niepotwierdzony</option>
        </select>
        <Button type="submit" variant="outline">Szukaj</Button>
      </form>
      {error && <p className="text-sm text-destructive">{errMsg(error)}</p>}
      {!data && !error && <p className="text-sm text-muted-foreground">Ładowanie…</p>}
      {data && (data.rows.length === 0
        ? <p className="border border-border/60 p-4 text-sm text-muted-foreground">Brak kont spełniających kryteria.</p>
        : <div className="divide-y divide-border/60 border border-border/60">
            {data.rows.map((u) => (
              <button key={u.id} type="button" onClick={() => setOpen(u.id)} className="flex w-full flex-wrap items-center gap-x-4 gap-y-1 p-3 text-left text-sm hover:bg-foreground/5">
                <span className="min-w-0 flex-1 truncate font-medium">{u.email ?? "—"}{u.name && <span className="ml-2 text-muted-foreground">{u.name}</span>}{u.tnb_id && <span className="ml-2 font-mono text-xs text-gold/80">{u.tnb_id}</span>}</span>
                <span className="text-xs text-muted-foreground">{fmtDate(u.created_at)}</span>
                <span className={u.confirmed ? "text-xs text-foreground/70" : "text-xs text-destructive"}>{u.confirmed ? "Potwierdzony" : "Niepotwierdzony"}</span>
                <span className="text-xs text-gold">{u.roles.length ? u.roles.map((r) => ROLE_LABELS[r] ?? r).join(", ") : "Użytkownik"}</span>
              </button>
            ))}
          </div>)}
      {data && (
        <div className="flex items-center gap-3 text-sm">
          <Button size="sm" variant="outline" disabled={page === 0 || isFetching} onClick={() => setPage(page - 1)}>Poprzednia</Button>
          <span className="text-muted-foreground">Strona {page + 1} z {pages} · {data.total} kont</span>
          <Button size="sm" variant="outline" disabled={page + 1 >= pages || isFetching} onClick={() => setPage(page + 1)}>Następna</Button>
        </div>
      )}
      <Dialog open={!!open} onOpenChange={(o) => !o && setOpen(null)}>
        <DialogContent className="max-h-[90vh] overflow-y-auto">
          <DialogHeader><DialogTitle>Szczegóły konta</DialogTitle></DialogHeader>
          {open && <UserDetail id={open} />}
        </DialogContent>
      </Dialog>
    </div>
  );
}

type AccountAction = "ban" | "suspend" | "reset" | "reset-2fa" | "unban";

function UserDetail({ id }: { id: string }) {
  const qc = useQueryClient();
  const { data: u, error } = useQuery({ queryKey: ["admin-user", id], queryFn: () => getUserDetail({ data: { id } }) });
  const [confirm, setConfirm] = useState<{ role: string; grant: boolean } | null>(null);
  const [accountAction, setAccountAction] = useState<AccountAction | null>(null);
  const [reason, setReason] = useState("");
  const [untilLocal, setUntilLocal] = useState("");
  const [resetAck, setResetAck] = useState(false);
  const [reset2faEventId, setReset2faEventId] = useState<string | null>(null);
  const m = useMutation({
    mutationFn: (v: { role: string; grant: boolean }) => setUserRole({ data: { id, role: v.role as never, grant: v.grant } }),
    onSuccess: () => { toast.success("Zapisano zmianę roli."); qc.invalidateQueries({ queryKey: ["admin-user", id] }); qc.invalidateQueries({ queryKey: ["admin-users"] }); },
    onError: (e) => toast.error(errMsg(e)),
  });
  const accountM = useMutation({
    mutationFn: async () => {
      if (accountAction === "ban") return banUser({ data: { id, reason: reason.trim() } });
      if (accountAction === "suspend") return suspendUser({ data: { id, until: new Date(untilLocal).toISOString(), reason: reason.trim() } });
      if (accountAction === "reset-2fa") {
        const key = `tnb:reset-2fa:${id}`;
        let eventId = sessionStorage.getItem(key);
        if (!eventId) {
          eventId = crypto.randomUUID();
          sessionStorage.setItem(key, eventId);
        }
        return resetUser2fa({ data: { id, eventId } });
      }
      if (accountAction === "unban") return unbanUser({ data: { id } });
      return adminResetPassword({ data: { id } });
    },
    onSuccess: (result) => {
      if (accountAction === "reset-2fa") {
        const authMfa = "authMfa" in result ? (result as { authMfa?: string }).authMfa : undefined;
        if (authMfa === "incomplete") {
          toast.warning("Nie usunięto wszystkich czynników Authenticator. Ponowne potwierdzenie wznowi reset z tym samym identyfikatorem.");
          qc.invalidateQueries({ queryKey: ["admin-user", id] });
          return;
        }
        if (authMfa === "retained") {
          toast.success("Zresetowano ustawienia 2FA TNB. Zachowano czynnik Authenticator administratora.");
          sessionStorage.removeItem(`tnb:reset-2fa:${id}`);
        } else if (authMfa === "cleared") {
          toast.success("Zresetowano weryfikację dwuskładnikową TNB.");
          sessionStorage.removeItem(`tnb:reset-2fa:${id}`);
        } else {
          toast.warning("Zresetowano tylko ustawienia 2FA TNB. Usunięcie czynnika Authenticator nie zostało potwierdzone.");
        }
      } else {
        toast.success(accountAction === "ban" ? "Konto zostało zablokowane." : accountAction === "suspend" ? "Konto zostało zawieszone." : accountAction === "unban" ? "Konto zostało odblokowane." : "Wysłano link do resetu hasła.");
      }
      setAccountAction(null); setReason(""); setUntilLocal(""); setResetAck(false); setReset2faEventId(null);
      qc.invalidateQueries({ queryKey: ["admin-user", id] });
      qc.invalidateQueries({ queryKey: ["admin-users"] });
    },
    onError: (e) => toast.error(errMsg(e)),
  });
  if (error) return <p className="text-sm text-destructive">{errMsg(error)}</p>;
  if (!u) return <p className="text-sm text-muted-foreground">Ładowanie…</p>;
  const accountBusy = accountM.isPending;
  const rows: Array<[string, string]> = [
    ["TNB ID", u.tnb_id ?? "—"], ["E-mail", u.email ?? "—"], ["Imię i nazwisko", u.name ?? "—"], ["Nick", u.nick ?? "—"],
    ["Rejestracja", fmtDate(u.created_at)], ["Ostatnie logowanie", fmtDate(u.last_sign_in_at)],
    ["E-mail potwierdzony", u.confirmed ? "Tak" : "Nie"],
    ["Status konta", u.banned ? (u.banned_until ? `Zablokowane do ${fmtDate(u.banned_until)}` : "Zablokowane") : u.confirmed ? "Aktywne" : "Czeka na potwierdzenie e-maila"],
    ["Sposób logowania", u.providers.map((p) => (p === "email" ? "e-mail i hasło" : p === "google" ? "Google" : p === "apple" ? "Apple" : p)).join(", ") || "—"],
  ];
  function openAccount(action: AccountAction) {
    setAccountAction(action); setReason(""); setUntilLocal(""); setResetAck(false);
    if (action === "reset-2fa") {
      // Resume an existing pending reset for this account if one was stored.
      setReset2faEventId(sessionStorage.getItem(`tnb:reset-2fa:${id}`));
    } else {
      setReset2faEventId(null);
    }
  }
  function submitAccount(e: MouseEvent<HTMLButtonElement>) {
    e.preventDefault();
    if (accountBusy) return;
    if (accountAction === "ban" && !reason.trim()) return;
    if (accountAction === "suspend") {
      if (!reason.trim() || !untilLocal) return;
      const untilMs = new Date(untilLocal).getTime();
      if (!Number.isFinite(untilMs) || untilMs <= Date.now()) return;
    }
    if (accountAction === "reset" && !resetAck) return;
    accountM.mutate();
  }
  return (
    <div className="space-y-5 text-sm">
      <dl className="grid grid-cols-[auto,1fr] gap-x-4 gap-y-1.5">
        {rows.map(([k, v]) => <Fragment key={k}><dt className="text-muted-foreground">{k}</dt><dd className="break-all">{v}</dd></Fragment>)}
      </dl>
      <div>
        <h3 className="eyebrow text-gold">Konto</h3>
        <p className="mt-2 text-xs text-muted-foreground">Blokada, zawieszenie i reset hasła są niezależne od zmiany ról. Reset wysyła link na zapisany adres konta — tylko po zweryfikowanym zgłoszeniu.</p>
        <div className="mt-3 flex flex-wrap gap-2">
          <Button size="sm" variant="outline" disabled={accountBusy} onClick={() => openAccount("ban")}>Zablokuj konto</Button>
          <Button size="sm" variant="outline" disabled={accountBusy} onClick={() => openAccount("suspend")}>Zawieś konto</Button>
          {u.banned && <Button size="sm" variant="outline" disabled={accountBusy} onClick={() => openAccount("unban")}>Odblokuj konto</Button>}
          <Button size="sm" variant="outline" disabled={accountBusy} onClick={() => openAccount("reset-2fa")}>Zresetuj 2FA</Button>
          <Button size="sm" variant="outline" disabled={accountBusy} onClick={() => openAccount("reset")}>Wyślij link do resetu hasła</Button>
        </div>
      </div>
      <CommentApproval id={id} />
      <div>
        <h3 className="eyebrow text-gold">Role</h3>
        {!u.canManage && <p className="mt-2 text-xs text-muted-foreground">Role może zmieniać tylko superadministrator.</p>}
        <ul className="mt-2 space-y-2">
          {ROLE_VALUES.map((r) => {
            const on = u.roles.includes(r);
            return (
              <li key={r} className="flex items-center justify-between gap-3 border border-border/60 px-3 py-2">
                <span className={on ? "text-gold" : "text-foreground/70"}>{ROLE_LABELS[r]}{on ? " ✓" : ""}</span>
                {u.canManage && <Button size="sm" variant={on ? "outline" : "default"} disabled={m.isPending} onClick={() => setConfirm({ role: r, grant: !on })}>{on ? "Odbierz" : "Nadaj"}</Button>}
              </li>
            );
          })}
        </ul>
        <p className="mt-2 text-xs text-muted-foreground">Moderator obsługuje zgłoszenia w zakładce Społeczność → Centrum moderacji. Dostęp do panelu administracyjnego wymaga roli Administrator.</p>
      </div>
      <AlertDialog open={!!confirm} onOpenChange={(o) => !o && setConfirm(null)}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>{confirm?.grant ? "Nadać rolę?" : "Odebrać rolę?"}</AlertDialogTitle>
            <AlertDialogDescription>
              {confirm && `${confirm.grant ? "Nadajesz" : "Odbierasz"} rolę „${ROLE_LABELS[confirm.role]}” kontu ${u.email ?? ""}.`}
              {u.isSelf && confirm && !confirm.grant ? " To Twoje własne konto." : ""} Zmiana zostanie zapisana w Dzienniku zdarzeń.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Anuluj</AlertDialogCancel>
            <AlertDialogAction onClick={() => { if (confirm) m.mutate(confirm); setConfirm(null); }}>Potwierdź</AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
      <AlertDialog open={!!accountAction} onOpenChange={(o) => { if (!o && !accountBusy) { setAccountAction(null); setReason(""); setUntilLocal(""); setResetAck(false); setReset2faEventId(null); } }}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>
              {accountAction === "ban" ? "Zablokować konto?" : accountAction === "suspend" ? "Zawiesić konto?" : accountAction === "reset-2fa" ? "Zresetować weryfikację dwuskładnikową TNB?" : accountAction === "unban" ? "Odblokować konto?" : "Wysłać link do resetu hasła?"}
            </AlertDialogTitle>
            <AlertDialogDescription asChild>
              <div className="space-y-3 text-sm text-muted-foreground">
                <p>Konto: <span className="text-foreground">{u.email ?? u.tnb_id ?? id}</span>{u.isSelf ? " — to Twoje własne konto." : ""}</p>
                {accountAction === "ban" && <p>Blokada jest długoterminowa (ok. 100 lat w Auth). Odcina nowe logowanie. Aktywne sesje mogą wygasnąć z opóźnieniem.</p>}
                {accountAction === "suspend" && <p>Zawieszenie odcina logowanie do podanego terminu. Nie skraca dłuższej, już aktywnej blokady.</p>}
                {accountAction === "reset" && <p>Na zapisany adres e-mail konta zostanie wysłany link do ustawienia nowego hasła. Nie zdejmuje blokady ani 2FA. Potwierdź, że zweryfikowałeś zgłoszenie (formularz lub e-mail).</p>}
                {accountAction === "reset-2fa" && <p>Resetuje weryfikację dwuskładnikową użytkownika do braku. Usuwa ustawienie metody (e-mail lub Authenticator) oraz dotychczasowe kody e-mail. Użytkownik będzie mógł się zalogować bez 2FA i ponownie ją włączyć w ustawieniach konta. Nie zmienia hasła ani blokady. Użyj, gdy użytkownik nie może się zalogować z powodu 2FA (np. utracił dostęp do aplikacji autoryzującej lub kod e-mail nie dociera).</p>}
                {accountAction === "unban" && <p>Zdejmuje aktywną blokadę lub zawieszenie konta. Użytkownik będzie mógł się ponownie zalogować po podaniu hasła. Nie zmienia 2FA.</p>}
                {(accountAction === "ban" || accountAction === "suspend") && (
                  <label className="block space-y-1 text-foreground">
                    <span>Powód</span>
                    <Input value={reason} maxLength={200} onChange={(e) => setReason(e.target.value)} aria-label="Powód" />
                  </label>
                )}
                {accountAction === "suspend" && (
                  <label className="block space-y-1 text-foreground">
                    <span>Do kiedy</span>
                    <Input type="datetime-local" value={untilLocal} onChange={(e) => setUntilLocal(e.target.value)} aria-label="Termin zawieszenia" />
                  </label>
                )}
                {accountAction === "reset" && (
                  <label className="flex items-start gap-2 text-foreground">
                    <input type="checkbox" checked={resetAck} onChange={(e) => setResetAck(e.target.checked)} className="mt-1" />
                    <span>Zweryfikowałem zgłoszenie i chcę wysłać link resetu na adres tego konta.</span>
                  </label>
                )}
              </div>
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel disabled={accountBusy}>Anuluj</AlertDialogCancel>
            <AlertDialogAction disabled={accountBusy || (accountAction === "ban" && !reason.trim()) || (accountAction === "suspend" && (!reason.trim() || !untilLocal)) || (accountAction === "reset" && !resetAck)} onClick={submitAccount}>
              {accountBusy ? "Zapisywanie…" : "Potwierdź"}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  );
}

function CommentApproval({ id }: { id: string }) {
  const qc = useQueryClient();
  const access = useQuery(commentAccess(id));
  const change = useMutation({
    mutationFn: (approve: boolean) => setCommentApproval(id, approve),
    onSuccess: async () => {
      await qc.invalidateQueries({ queryKey: commentAccess(id).queryKey });
      toast.success("Zapisano decyzję o komentowaniu.");
    },
    onError: (error) => toast.error(error.message),
  });
  const a = access.data;
  if (access.isError) return <Button onClick={() => access.refetch()}>Ponów sprawdzanie zgody</Button>;
  if (!a) return <p>Sprawdzam dostęp do komentarzy…</p>;
  return <section className="space-y-2">
    <h3 className="eyebrow text-gold">Komentarze pod artykułami oraz wpisy i komentarze w społeczności</h3>
    <p>{a.approved ? "Zgoda udzielona." : "Brak zgody administratora."}
      {!a.confirmed && " Konto musi być aktywne."}
      {!a.profile_complete && " Brakuje imienia lub nazwiska."}
      {!a.signed && " Brakuje podpisu."}</p>
    <Button size="sm" variant="outline" disabled={change.isPending || (!a.confirmed && !a.approved)}
      onClick={() => change.mutate(!a.approved)}>
      {a.approved ? "Cofnij zgodę na publikowanie" : "Zatwierdź konto do publikowania"}
    </Button>
  </section>;
}
