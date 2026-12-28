import { getAdminStatus } from "@/lib/api/admin";
import { ArrowRight, BookOpen, CalendarDays, Check, Package } from "lucide-react";
import type { Notice } from "@/lib/api/alerts";
import { useEffect, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { alerts, currentDevice, enableDevice, loadAlerts, muteDevice } from "@/lib/api/alerts";

export function useNotices(uid: string) {
  return useQuery({
    queryKey: ["alerts", uid],
    queryFn: loadAlerts,
    refetchInterval: 30000,
    retry: 1,
    staleTime: 15000,
  });
}
function destination(item: Notice, admin: boolean) {
  const [type, kind, raw] = item.source?.split(":") ?? [];
  const id = raw && /^[a-f0-9-]{36}$/i.test(raw) ? raw : "";
  const [first, ...rest] = item.message.split(" · ");
  if (type === "library" || /^(Bezpłatny odbiór|Opłacono zamówienie)/.test(item.message)) {
    const free = kind === "free" || item.message.startsWith("Bezpłatny");
    return {
      icon: BookOpen,
      category: "Biblioteka",
      title: free ? (admin ? "Odebrano bezpłatny materiał" : "Materiał jest w Twojej kolekcji") : first,
      detail: rest.join(" · "),
      url: !admin
        ? "/moje-tnb#moje-materialy"
        : free
        ? "/admin/biblioteka#odbior-" + id
        : "/admin/zamowienia?record=" + id,
      label: !admin ? "Moje materiały" : free ? "Zobacz zgłoszenie" : "Otwórz zamówienie",
    };
  }
  if (type === "sale") {
    const office = admin && kind === "office";
    return {
      icon: Package,
      category: office ? "Sprzedaż" : "Zakupy",
      title: first,
      detail: rest.join(" · "),
      url: office ? "/admin/platnosci#sprzedaz-" + id : "/moje-tnb#moje-materialy",
      label: office ? (first === "Nowe zamówienie" ? "Sprawdź wpłatę" : "Obsłuż zamówienie") : "Zobacz zakup",
    };
  }
  const time = rest.join(" · ");
  const info = /odwoł|anulow|zmian|nowy termin|przełoż|potwierdz|zapis|zaakcept|odrzu/i.test(first ?? "");
  const reminder = /za kwadrans/.test(time)
    ? "15 minut przed rozpoczęciem"
    : /zaczynamy/.test(time)
    ? "Godzina rozpoczęcia"
    : /jutro/.test(time)
    ? "Dzień przed spotkaniem"
    : "Przypomnienie o spotkaniu";
  return {
    icon: CalendarDays,
    category: "Spotkania",
    title: info ? first : reminder,
    detail: info
      ? time
      : item.message.replace("za kwadrans, godz.", "godz.").replace("zaczynamy o", "godz.").replace(
        "jutro o",
        "następnego dnia o",
      ),
    url: "/moje-tnb#moj-kalendarz",
    label: "Mój kalendarz",
  };
}
export function Reminders(
  { uid, compact = false, onClose }: { uid: string; compact?: boolean; onClose?: () => void },
) {
  const notices = useNotices(uid);
  const admin = useQuery({
    queryKey: ["admin-status", uid],
    queryFn: getAdminStatus,
    enabled: !!notices.data?.items.some((i) => /^(library|sale):/.test(i.source ?? "")),
    retry: false,
  });
  const [filter, select] = useState("Wszystkie");
  const qc = useQueryClient();
  const read = useMutation({
    mutationFn: (id: string | null) => alerts("read", { id }),
    onSuccess: () => qc.invalidateQueries({ queryKey: ["alerts", uid] }),
    onError: () => toast.error("Nie udało się oznaczyć wiadomości jako przeczytanej."),
  });
  const [expanded, setExpanded] = useState(false);
  const feed = (notices.data?.items ?? []).map((item) => ({
    item,
    ...destination(item, admin.data?.userId === uid && admin.data.isAdmin),
  }));
  const items = feed.filter((n) =>
    filter === "Wszystkie" || (filter === "Nowe" ? !n.item.seen : filter === n.category)
  );
  useEffect(() => {
    if (!compact && location.hash === "#powiadomienia") document.getElementById("powiadomienia")?.scrollIntoView();
  }, [compact]);
  return (
    <section
      id={compact ? undefined : "powiadomienia"}
      className={compact ? "space-y-2" : "mt-5 scroll-mt-28 space-y-3 rounded-xl border border-border p-4"}
    >
      {!compact && <h3 className="font-display text-xl text-gold">Powiadomienia</h3>}
      {feed.length > 0 && (
        <div className="flex flex-wrap gap-2 pb-2">
          {Array.from(new Set(["Wszystkie", "Nowe", ...feed.map((n) => n.category)])).map((t) => (
            <button
              key={t}
              aria-pressed={t === filter}
              onClick={() => {
                select(t);
                setExpanded(false);
              }}
              className={"rounded-full border px-3 py-2 text-sm " +
                (filter === t ? "bg-gold text-black border-gold" : "border-border text-foreground")}
            >
              {t}
            </button>
          ))}
        </div>
      )}
      {notices.isError
        ? <button onClick={() => notices.refetch()}>Wczytaj powiadomienia ponownie</button>
        : notices.isLoading
        ? <p>Ładowanie…</p>
        : !items.length
        ? <p className="text-sm text-muted-foreground">Brak wiadomości w tym widoku.</p>
        : null}
      {items.slice(0, expanded ? 40 : 5).map(({ item, icon: Icon, category, title, detail, url, label }) => (
        <article
          key={item.id}
          className={"flex gap-3 rounded-xl border p-3 sm:p-4 " +
            (item.seen ? "border-border bg-card" : "border-gold/50 bg-gold/5")}
        >
          <Icon className="mt-1 size-5 shrink-0 text-gold" aria-hidden />
          <div className="min-w-0 flex-1 space-y-1">
            <div className="flex flex-wrap justify-between gap-1 text-xs">
              <b className="text-gold">{category}{!item.seen ? " · Nowe" : ""}</b>
              <time className="text-muted-foreground" dateTime={item.created_at}>
                {new Date(item.created_at).toLocaleString("pl-PL", {
                  day: "numeric",
                  month: "short",
                  year: "numeric",
                  hour: "2-digit",
                  minute: "2-digit",
                })}
              </time>
            </div>
            <h4 className="break-words font-semibold leading-snug">{title}</h4>
            <p className="break-words text-sm text-foreground/85">{detail}</p>
            <div className="flex flex-wrap items-center justify-between gap-x-3 text-sm">
              <a
                className="inline-flex min-h-10 items-center gap-1 font-semibold text-gold"
                href={url}
                onClick={async (e) => {
                  e.preventDefault();
                  if (!item.seen) await read.mutateAsync(item.id).catch(() => {});
                  onClose?.();
                  if (url.startsWith(location.pathname + "#") && location.pathname === "/moje-tnb") {
                    document.getElementById(url.split("#")[1]!)?.scrollIntoView();
                  } else if (location.pathname.startsWith("/admin/") && url.startsWith(location.pathname + "#")) {
                    location.hash = url.split("#")[1]!;
                    location.reload();
                  } else location.assign(url);
                }}
              >
                {label}
                <ArrowRight size={15} />
              </a>
              {!item.seen && (
                <button
                  disabled={read.isPending}
                  className="inline-flex min-h-10 items-center gap-1 text-xs text-muted-foreground"
                  onClick={() => read.mutate(item.id)}
                >
                  <Check size={14} />Oznacz jako przeczytane
                </button>
              )}
            </div>
          </div>
        </article>
      ))}
      {items.length > 5 && (
        <button className="mr-3 text-sm underline" onClick={() => setExpanded(!expanded)}>
          {expanded ? "Zwiń" : "Pokaż więcej"}
        </button>
      )}
      {!compact && !!notices.data?.unread && (
        <button
          className="text-sm underline"
          onClick={() => read.mutate(null)}
        >
          Oznacz wszystkie przypomnienia jako przeczytane
        </button>
      )}
      <details className="border-t border-border pt-3">
        <summary className="cursor-pointer py-1 text-sm text-gold">Powiadomienia push</summary>
        <PushSetting uid={uid} />
      </details>
    </section>
  );
}
function PushSetting({ uid }: { uid: string }) {
  const supported = "serviceWorker" in navigator && "PushManager" in window && "Notification" in window;
  const qc = useQueryClient();
  const key = ["push-device", uid];
  const state = useQuery({
    queryKey: key,
    enabled: supported,
    queryFn: async () => {
      const sub = await currentDevice();
      return sub ? (await alerts<{ enabled: boolean }>("status", { endpoint: sub.endpoint })).enabled : false;
    },
  });
  const toggle = useMutation({
    mutationFn: async () => state.data ? muteDevice() : enableDevice(),
    onSuccess: () => {
      toast.success(state.data ? "Wyciszono push na tym urządzeniu." : "Włączono powiadomienia push.");
      void qc.invalidateQueries({ queryKey: key });
    },
    onError: () => {
      toast.error(
        Notification.permission === "denied"
          ? "Zezwól na powiadomienia w ustawieniach urządzenia."
          : "Nie udało się zmienić ustawienia push. Sprawdź uprawnienia przeglądarki.",
      );
      void state.refetch();
    },
  });
  return (
    <div className="py-2 text-sm">
      {supported
        ? state.isError
          ? <button onClick={() => state.refetch()}>Sprawdź ponownie dostęp do push</button>
          : (
            <button
              className="rounded border border-gold/60 px-3 py-2 text-gold"
              disabled={toggle.isPending || state.isPending}
              onClick={() => toggle.mutate()}
            >
              {toggle.isPending
                ? "Zapisywanie…"
                : state.data
                ? "Wycisz push na tym urządzeniu"
                : "Włącz powiadomienia push"}
            </button>
          )
        : (
          <p>
            Push wymaga obsługiwanej przeglądarki. Na iPhonie otwórz TnB w Safari, wybierz „Udostępnij” i „Dodaj do
            ekranu początkowego”. Otwórz TnB z ikony.
          </p>
        )}
      <p className="mt-1 text-xs text-muted-foreground">
        Wyciszenie push nie wyłącza e-maili ani wiadomości pod dzwonkiem.
      </p>
    </div>
  );
}
