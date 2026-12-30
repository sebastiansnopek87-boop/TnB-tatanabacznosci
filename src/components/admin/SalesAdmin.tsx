import { useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { Link, useLocation } from "@tanstack/react-router";
import { useQuery } from "@tanstack/react-query";
import { BarChart3, Boxes, CreditCard, FileText, LayoutDashboard, Package, ReceiptText, RotateCcw, Settings2, Store, Tag, Truck, Users, type LucideIcon } from "lucide-react";
import { useAuth } from "@/hooks/use-auth";
import { settings, type Order, type Promo, type Settings } from "@/lib/api/basket";
import {
  box, Editor, exportOrders, field, gold, InPostPanel, labels, Ledger, methodsPL, money, needsDocument, Operator, Orders, outline,
  SalesSetup, Taxes, useOfficeAction,
} from "@/components/tnb/Basket";

const TABS = {
  pulpit: ["Pulpit", LayoutDashboard], zamowienia: ["Zamówienia", Package], produkty: ["Produkty", Store], stany: ["Magazyn", Boxes],
  operatorzy: ["Płatności", CreditCard], dokumenty: ["Faktury i dokumenty", FileText], dostawy: ["Dostawy", Truck], klienci: ["Klienci", Users],
  zwroty: ["Zwroty i reklamacje", RotateCcw], promocje: ["Promocje", Tag], raporty: ["Raporty", BarChart3], sprzedawca: ["Dane sprzedawcy", ReceiptText],
  konfiguracja: ["Konfiguracja", Settings2],
} satisfies Record<string, [string, LucideIcon]>;
export type Tab = keyof typeof TABS;
const STAGES = ["pending", "paid", "shipped", "cancelled", "refunded"] as const;
/** Adresy sprzed podziału na zakładki: prowadzą do nich menu, alerty i starsze zakładki przeglądarki. */
const OLD: Record<string, Tab> = { sprzedaz: "pulpit", "ostatnie-zamowienia": "zamowienia", magazyn: "produkty" };

/** Cały widok zapisany jest w adresie, więc działa przycisk „Wstecz”, a filtr nie zostaje po przejściu gdzie indziej. */
export function readView(hash: string): { tab: Tab; record?: string; customer?: string; stage?: string } {
  const h = hash.replace(/^#/, "");
  const record = /^sprzedaz-([0-9a-f-]{36})$/.exec(h)?.[1], customer = /^klient-(.+)$/.exec(h)?.[1], stage = /^status-(\w+)$/.exec(h)?.[1];
  if (record) return { tab: "zamowienia", record };
  if (customer) { try { return { tab: "zamowienia", customer: decodeURIComponent(customer) }; } catch { return { tab: "zamowienia", customer }; } }
  if (stage && STAGES.includes(stage as typeof STAGES[number])) return { tab: "zamowienia", stage };
  return { tab: (Object.hasOwn(OLD, h) ? OLD[h] : undefined) ?? (Object.hasOwn(TABS, h) ? h as Tab : "pulpit") };
}
const Go = ({ to, children, className = "text-gold underline" }: { to: string; children: ReactNode; className?: string }) =>
  <Link to="/admin/platnosci" hash={to} className={className}>{children}</Link>;
const customerHash = (o: Order) => "klient-" + encodeURIComponent((o.email ?? "").toLowerCase());
const day = (at: string) => new Date(at).toLocaleDateString("pl-PL", { timeZone: "Europe/Warsaw" });
const settled = (o: Order) => ["paid", "shipped"].includes(o.stage);
const complaintOpen = (o: Order) => !!o.complaints?.length && !o.complaints[o.complaints.length - 1]?.resolved_at;
/** Opłacone zamówienie z dostawą, którego kupujący jeszcze nie odebrał. */
export const inDelivery = (o: Order) => settled(o) && !!o.delivery && !["Doręczono", "Odebrano osobiście"].includes(o.parcel.at(-1)?.label ?? "");
const waitsForTransfer = (o: Order) => o.stage === "pending" && ["bank", "blik"].includes(o.payment);
const withoutLink = (o: Order) => o.stage === "pending" && ["payu", "p24"].includes(o.payment) && !o.payment_url;

/** Na telefonie każdy wiersz to osobny blok z podpisanymi polami, żeby nic nie chowało się za krawędzią. */
function Table({ head, rows, empty }: { head: string[]; rows: ReactNode[][]; empty: string }) {
  if (!rows.length) return <p className="text-sm text-muted-foreground">{empty}</p>;
  return (
    <div className="overflow-x-auto">
      <table className="block w-full text-left text-sm sm:table sm:min-w-max">
        <thead className="hidden sm:table-header-group"><tr>{head.map((h) => <th key={h} scope="col" className="border-b border-border py-2 pr-4 font-semibold text-gold">{h}</th>)}</tr></thead>
        <tbody className="block sm:table-row-group">{rows.map((r, i) => (
          <tr key={i} className="block border-b border-border py-2 last:border-0 sm:table-row sm:border-border/50">{r.map((c, j) => (
            <td key={j} data-label={head[j]} className="flex justify-between gap-4 py-1 text-right before:shrink-0 before:text-left before:text-muted-foreground before:content-[attr(data-label)] sm:table-cell sm:py-2 sm:pr-4 sm:text-left sm:align-top sm:before:hidden"><span className="min-w-0 break-words">{c}</span></td>
          ))}</tr>
        ))}</tbody>
      </table>
    </div>
  );
}
const orderLink = (o: Order) => <Go to={"sprzedaz-" + o.id}>TNB-{o.receipt_no}</Go>;
const orderRows = (orders: Order[]) => orders.map((o) => [orderLink(o), day(o.created_at), o.buyer ?? "", money(o.total), labels[o.stage] ?? o.stage]);
const ORDER_HEAD = ["Zamówienie", "Data", "Klient", "Kwota", "Status"];
function Card({ title, children }: { title: string; children: ReactNode }) {
  return <section className={box}><h3 className="font-display text-xl text-gold">{title}</h3>{children}</section>;
}
/** Długa lista po 25 pozycji. */
function useMore(resetKey: string) {
  const [seen, set] = useState({ key: resetKey, count: 25 });
  const count = seen.key === resetKey ? seen.count : 25;
  return { count, more: () => set({ key: resetKey, count: count + 25 }) };
}

function setupIssues(data: Settings): [string, Tab][] {
  const enabled = data.methods.some((m) => m.enabled);
  return ([
    [!data.sales_open, "Sprzedaż jest wyłączona", "sprzedawca"],
    [!data.merchant, "Brak danych sprzedawcy", "sprzedawca"],
    [!data.gateways.length, "Brak płatności online (PayU lub Przelewy24)", "operatorzy"],
    [!enabled, "Brak włączonej metody dostawy, więc produktów fizycznych nie można zamówić", "dostawy"],
    [enabled && !data.inpost, "InPost nie jest połączony, przesyłki nadajesz ręcznie", "dostawy"],
    [!data.billing_config?.enabled, "Automatyczne faktury imienne są wyłączone", "dokumenty"],
  ] as [boolean, string, Tab][]).filter(([wrong]) => wrong).map(([, text, tab]) => [text, tab]);
}

function Dashboard({ data }: { data: Settings }) {
  const o = data.orders, low = data.goods.filter((g) => g.enabled && g.stock <= 2);
  const todo = ([
    [o.filter(waitsForTransfer).length, "Przelewy do potwierdzenia", "status-pending"],
    [o.filter(withoutLink).length, "Zamówienia online bez linku do płatności", "status-pending"],
    [o.filter(inDelivery).length, "Przesyłki w realizacji", "dostawy"],
    [o.filter(needsDocument).length, "Dokumenty do wystawienia", "dokumenty"],
    [o.filter(complaintOpen).length, "Otwarte reklamacje", "zwroty"],
    [low.length, "Produkty na wyczerpaniu (2 sztuki lub mniej)", "stany"],
  ] as [number, string, string][]).filter(([n]) => n > 0);
  const issues = setupIssues(data);
  return (
    <>
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        {Object.entries({ pending: "Do zapłaty", paid: "Wpływy", returns: "Zwroty", balance: "Wpływy po zwrotach" }).map(([k, label]) => (
          <div key={k} className={box}>{label}<b className="block">{money(data.totals[k as keyof Settings["totals"]])}</b></div>
        ))}
      </div>
      <div className="grid gap-4 md:grid-cols-2">
        <Card title="Do zrobienia">
          {todo.length ? <ul className="space-y-2">{todo.map(([n, text, to]) => <li key={text}><Go to={to}>{text}</Go> · <b>{n}</b></li>)}</ul> : <p>Nic nie czeka na Twoją decyzję.</p>}
        </Card>
        <Card title="Ustawienia do uzupełnienia">
          {issues.length ? <ul className="space-y-2">{issues.map(([text, tab]) => <li key={text}><Go to={tab}>{text}</Go></li>)}</ul> : <p>Sklep jest w pełni skonfigurowany.</p>}
        </Card>
      </div>
      <Card title="Najnowsze zamówienia">
        <Table head={ORDER_HEAD} rows={orderRows(o.slice(0, 5))} empty="Brak zamówień." />
        {o.length > 5 && <Go to="zamowienia">Wszystkie zamówienia ({o.length})</Go>}
      </Card>
    </>
  );
}

function Complaint({ o }: { o: Order }) {
  const { waiting, save, problem } = useOfficeAction();
  const list = o.complaints ?? [], open = complaintOpen(o);
  if (!list.length && !settled(o) && o.stage !== "refunded") return null;
  return (
    <details className="rounded-lg border border-gold/20 p-3" open={open}>
      <summary className="cursor-pointer text-gold">Reklamacje · {open ? "otwarta" : list.length ? "zakończone: " + list.length : "brak"}</summary>
      <div className="space-y-3 pt-3">
        {list.map((c) => (
          <div key={c.at}>
            <p>{day(c.at)} · {c.note}</p>
            {c.resolved_at && <p className="text-muted-foreground">Zakończono {day(c.resolved_at)} · {c.answer}</p>}
          </div>
        ))}
        {problem && <p role="alert" className="text-red-300">{problem}</p>}
        <form key={list.length + String(open)} className="space-y-2" onSubmit={(e) => {
          e.preventDefault();
          void save("complaint", { id: o.id, state: open ? "resolved" : "open", note: String(new FormData(e.currentTarget).get("note")) });
        }}>
          <label className="block">{open ? "Jak zakończono reklamację" : "Opis zgłoszenia"}<textarea name="note" required minLength={3} maxLength={2000} rows={3} className={field + " py-2"} /></label>
          <p className="text-sm text-muted-foreground">Opis widzi tylko obsługa sklepu.</p>
          <button className={outline} disabled={waiting}>{open ? "Zakończ reklamację" : "Zarejestruj reklamację"}</button>
        </form>
      </div>
    </details>
  );
}

function OrdersTab({ data, record, customer, stage }: { data: Settings; record: string | undefined; customer: string | undefined; stage: string | undefined }) {
  const [text, search] = useState("");
  const scope = record ? data.orders.filter((o) => o.id === record) : customer ? data.orders.filter((o) => o.email?.toLowerCase() === customer) : data.orders;
  const words = record ? "" : text.trim().toLowerCase();
  const found = scope.filter((o) => (!stage || o.stage === stage) &&
    (!words || ["tnb-" + o.receipt_no, o.buyer, o.email, o.promo_code, o.parcel.at(-1)?.number, ...o.lines.map((l) => l.name), ...o.documents.map((d) => d.number)].some((v) => v?.toLowerCase().includes(words))));
  const { count, more } = useMore([record, customer, stage, words].join("|"));
  return (
    <>
      {record || customer
        ? <p>{record ? "Szczegóły zamówienia" : "Zamówienia klienta " + customer} · <Go to="zamowienia">Pokaż wszystkie</Go></p>
        : <nav aria-label="Status zamówień" className="flex flex-wrap gap-2">
          {[undefined, ...STAGES].map((s) => (
            <Go key={s ?? "all"} to={s ? "status-" + s : "zamowienia"} className={s === stage ? gold : outline}>
              {s ? labels[s] : "Wszystkie"} · {s ? data.orders.filter((o) => o.stage === s).length : data.orders.length}
            </Go>
          ))}
        </nav>}
      {!record && <label className="block text-sm">Szukaj po numerze, kliencie, e-mailu, produkcie lub dokumencie<input type="search" className={field} value={text} onChange={(e) => search(e.target.value)} /></label>}
      {!found.length && <p>{record ? "Nie ma takiego zamówienia." : "Brak zamówień."}</p>}
      <Orders orders={found.slice(0, count)} office inpost={!!data.inpost} footer={(o) => (
        <>
          <Complaint o={o} />
          {!customer && o.email && <p><Go to={customerHash(o)}>Wszystkie zamówienia tego klienta</Go></p>}
        </>
      )} />
      {found.length > count && <button className={outline} onClick={more}>Pokaż kolejne ({found.length - count})</button>}
      {!record && !customer && <p className="text-sm text-muted-foreground">Zakupy pojedynczych materiałów sprzed uruchomienia koszyka są w <Link to="/admin/zamowienia" className="text-gold underline">Archiwum Biblioteki</Link>.</p>}
    </>
  );
}

function StockTab({ data }: { data: Settings }) {
  const pieces = (id: string, wanted: (o: Order) => boolean) => data.orders.filter(wanted).reduce((n, o) => n + o.lines.filter((l) => l.id === id).reduce((v, l) => v + l.qty, 0), 0);
  return (
    <Card title="Stany magazynowe">
      <p className="text-sm">Zamówienie od razu zdejmuje sztuki ze stanu, a anulowanie je oddaje. Stan, cenę i widoczność zmienisz w <Go to="produkty">Produktach</Go>.</p>
      <Table head={["Produkt", "Cena", "Na stanie", "W nieopłaconych", "Sprzedano", "W sklepie"]} empty="Brak produktów fizycznych."
        rows={data.goods.map((g) => [g.name, g.price ? money(g.price) : "Bezpłatnie",
          <b key="stock" className={g.stock <= 2 ? "text-red-300" : ""}>{g.stock}{g.stock === 0 ? " · brak" : g.stock <= 2 ? " · mało" : ""}</b>,
          pieces(g.id, (o) => o.stage === "pending"), pieces(g.id, settled), g.enabled ? "Tak" : "Ukryty"])} />
    </Card>
  );
}

function PaymentsTab({ data }: { data: Settings }) {
  const paid = data.orders.filter(settled), waiting = data.orders.filter((o) => waitsForTransfer(o) || withoutLink(o));
  return (
    <>
      <Card title="Płatności do sprawdzenia">
        <Table head={[...ORDER_HEAD.slice(0, 4), "Metoda"]} empty="Żadna płatność nie czeka na sprawdzenie."
          rows={waiting.map((o) => [...(orderRows([o])[0] ?? []).slice(0, 4), methodsPL[o.payment] + (withoutLink(o) ? " · brak linku do płatności" : "")])} />
      </Card>
      <Card title="Wpływy według metody">
        <Table head={["Metoda", "Zamówienia", "Kwota"]} empty="Brak opłaconych zamówień."
          rows={Object.entries(methodsPL).map(([m, label]) => [label, paid.filter((o) => o.payment === m)] as const).filter(([, list]) => list.length).map(([label, list]) => [label, list.length, money(list.reduce((n, o) => n + o.total, 0))])} />
        <p className="text-sm text-muted-foreground">Bez zamówień zwróconych.</p>
      </Card>
      <p className="text-sm">Wpisz dane produkcyjne operatora. Klucze są przechowywane w sejfie na serwerze. Rachunek do przelewów i BLIK na telefon ustawisz w <Go to="sprzedawca">Danych sprzedawcy</Go>.</p>
      <div className="grid gap-4 md:grid-cols-2">{["payu", "p24"].map((g) => <Operator key={g} g={g} data={data} />)}</div>
    </>
  );
}

function DocumentsTab({ data }: { data: Settings }) {
  const missing = data.orders.filter(needsDocument), all = data.orders.flatMap((o) => o.documents.map((d) => ({ o, d }))).sort((a, b) => b.d.at.localeCompare(a.d.at));
  const { count, more } = useMore("documents");
  return (
    <>
      <Card title="Do wystawienia">
        <Table head={[...ORDER_HEAD.slice(0, 4), "Dokument"]} empty="Wszystkie opłacone zamówienia mają dokumenty."
          rows={missing.map((o) => [...(orderRows([o])[0] ?? []).slice(0, 4), o.billing?.kind === "receipt" ? "Potwierdzenie zakupu" : o.billing?.kind === "company" ? "Faktura dla firmy" : "Faktura imienna"])} />
      </Card>
      <Card title={"Wystawione dokumenty (" + all.length + ")"}>
        <Table head={["Dokument", "Numer", "Data", "Zamówienie", "Kwota"]} empty="Nie ma jeszcze dokumentów."
          rows={all.slice(0, count).map(({ o, d }) => [d.type, d.number, day(d.at), orderLink(o), money(o.total)])} />
        {all.length > count && <button className={outline} onClick={more}>Pokaż kolejne ({all.length - count})</button>}
      </Card>
      <Taxes key={data.revision} data={data} />
    </>
  );
}

function DeliveryTab({ data }: { data: Settings }) {
  return (
    <>
      <Card title="Przesyłki w realizacji">
        <Table head={["Zamówienie", "Klient", "Dostawa", "Etap", "Numer"]} empty="Wszystkie przesyłki są zakończone."
          rows={data.orders.filter(inDelivery).map((o) => [orderLink(o), o.buyer ?? "", o.delivery?.method ?? "", o.parcel.at(-1)?.label ?? "Do przygotowania", o.parcel.at(-1)?.number ?? o.shipment?.number ?? "—"])} />
      </Card>
      <InPostPanel data={data} />
      <Card title="Metody dostawy w Polsce">
        <p>Opłata za całe zamówienie. Wpisz 0 dla darmowej dostawy. Wyłączenie wszystkich metod blokuje zamawianie produktów fizycznych.</p>
        <Editor key={data.revision} revision={data.revision} initial={data.methods} />
      </Card>
    </>
  );
}

function CustomersTab({ data }: { data: Settings }) {
  const [text, search] = useState("");
  const people = useMemo(() => {
    const by = new Map<string, Order[]>();
    for (const o of data.orders) if (o.email) by.set(o.email.toLowerCase(), [...(by.get(o.email.toLowerCase()) ?? []), o]);
    return [...by.entries()].map(([email, orders]) => ({ email, orders, name: orders[0]?.buyer ?? "", spent: orders.filter(settled).reduce((n, o) => n + o.total, 0) }));
  }, [data.orders]);
  const words = text.trim().toLowerCase(), found = people.filter((p) => !words || p.email.includes(words) || p.name.toLowerCase().includes(words));
  const { count, more } = useMore(words);
  return (
    <Card title={"Klienci (" + people.length + ")"}>
      <label className="block text-sm">Szukaj po nazwisku lub e-mailu<input type="search" className={field} value={text} onChange={(e) => search(e.target.value)} /></label>
      <Table head={["Klient", "E-mail", "Zamówienia", "Zapłacono", "Ostatnie zamówienie"]} empty="Brak klientów."
        rows={found.slice(0, count).map((p) => [p.name, p.email, p.orders[0] ? <Go key="orders" to={customerHash(p.orders[0])}>Pokaż ({p.orders.length})</Go> : "", money(p.spent), p.orders[0] ? day(p.orders[0].created_at) : ""])} />
      {found.length > count && <button className={outline} onClick={more}>Pokaż kolejnych ({found.length - count})</button>}
    </Card>
  );
}

function ReturnsTab({ data }: { data: Settings }) {
  const refunded = data.orders.filter((o) => o.stage === "refunded");
  const entries = data.orders.filter((o) => o.complaints?.length).flatMap((o) => (o.complaints ?? []).map((c) => ({ o, c })));
  const rows = (list: typeof entries) => list.map(({ o, c }) => [orderLink(o), o.buyer ?? "", day(c.at), <span key="note" className="block max-w-md whitespace-normal">{c.note}{c.answer && " → " + c.answer}</span>]);
  const head = ["Zamówienie", "Klient", "Zgłoszono", "Opis"];
  return (
    <>
      <p className="text-sm">Reklamację i zwrot zapisujesz przy zamówieniu: otwórz je, a potem wybierz „Zarejestruj reklamację” albo „Zarejestruj zwrot”. <Go to="zamowienia">Przejdź do zamówień</Go></p>
      <Card title="Otwarte reklamacje"><Table head={head} rows={rows(entries.filter(({ c }) => !c.resolved_at))} empty="Nie ma otwartych reklamacji." /></Card>
      <Card title="Zakończone reklamacje"><Table head={head} rows={rows(entries.filter(({ c }) => c.resolved_at))} empty="Nie ma zakończonych reklamacji." /></Card>
      <Card title="Zwroty"><Table head={ORDER_HEAD} rows={orderRows(refunded)} empty="Nie ma zwrotów." /></Card>
    </>
  );
}

/** Data z pola kalendarza jako koniec tego dnia w Polsce. */
export function endOfDay(date: string) {
  const noon = new Date(date + "T12:00:00Z"), warsaw = Number(noon.toLocaleString("en-GB", { timeZone: "Europe/Warsaw", hour: "2-digit", hour12: false }));
  return new Date(Date.parse(date + "T23:59:59Z") - (warsaw - 12) * 3600000).toISOString();
}
function PromoForm({ promo, close }: { promo?: Promo; close?: () => void }) {
  const { waiting, save, problem } = useOfficeAction();
  return (
    <form className="grid gap-3 sm:grid-cols-2" onSubmit={(e) => {
      e.preventDefault();
      const form = e.currentTarget, fd = new FormData(form), limit = String(fd.get("limit")).trim(), until = String(fd.get("until"));
      void save("promoSave", { fresh: !promo, code: promo?.code ?? String(fd.get("code")), percent: Number(fd.get("percent")), limit: limit ? Number(limit) : null, until: until ? endOfDay(until) : null, active: promo?.active ?? true })
        .then((saved) => { if (saved) { form.reset(); close?.(); } });
    }}>
      {!promo && <label className="block text-sm">Kod<input name="code" required minLength={3} maxLength={24} pattern="[A-Za-z0-9_\-]+" title="Litery bez polskich znaków, cyfry i myślnik" autoCapitalize="characters" className={field + " uppercase"} placeholder="np. ZIMA10" /></label>}
      <label className="block text-sm">Rabat w %<input name="percent" type="number" required min={1} max={90} className={field} defaultValue={promo?.percent} /></label>
      <label className="block text-sm">Limit użyć (puste = bez limitu)<input name="limit" type="number" min={1} max={1000000} className={field} defaultValue={promo?.max_uses ?? ""} /></label>
      <label className="block text-sm">Ważny do końca dnia (puste = bezterminowo)<input name="until" type="date" className={field} defaultValue={promo?.valid_until ? new Date(promo.valid_until).toLocaleDateString("sv-SE", { timeZone: "Europe/Warsaw" }) : ""} /></label>
      {problem && <p role="alert" className="text-red-300 sm:col-span-2">{problem}</p>}
      <div className="flex flex-wrap gap-2 sm:col-span-2">
        <button className={gold} disabled={waiting}>{promo ? "Zapisz zmiany" : "Dodaj kod"}</button>
        {close && <button type="button" className={outline} onClick={close}>Anuluj</button>}
      </div>
    </form>
  );
}
function PromoRow({ promo: p }: { promo: Promo }) {
  const { waiting, save, problem } = useOfficeAction(), [editing, edit] = useState(false);
  const over = !!p.valid_until && Date.parse(p.valid_until) < Date.now(), used = p.max_uses !== null && p.used >= p.max_uses;
  return (
    <article className="space-y-2 rounded-lg border border-border p-3">
      <p className="break-words"><b className="text-gold">{p.code}</b> · −{p.percent}% · {!p.active ? "wyłączony" : over ? "po terminie" : used ? "limit wykorzystany" : "działa"}</p>
      <p className="text-sm">Użyto {p.used}{p.max_uses !== null && " z " + p.max_uses}{p.valid_until && " · ważny do " + day(p.valid_until)}</p>
      {problem && <p role="alert" className="text-red-300">{problem}</p>}
      {editing ? <PromoForm promo={p} close={() => edit(false)} /> : <div className="flex flex-wrap gap-2">
        <button className={outline} onClick={() => edit(true)}>Zmień</button>
        <button className={outline} disabled={waiting} onClick={() => void save("promoSave", { fresh: false, code: p.code, percent: p.percent, limit: p.max_uses, until: p.valid_until, active: !p.active })}>{p.active ? "Wyłącz" : "Włącz"}</button>
        <button className={outline} disabled={waiting} onClick={() => { if (confirm("Usunąć kod " + p.code + "? Zamówienia złożone z tym kodem się nie zmienią.")) void save("promoDelete", { code: p.code }); }}>Usuń</button>
      </div>}
    </article>
  );
}
function PromoTab({ data }: { data: Settings }) {
  return (
    <>
      <Card title="Nowy kod rabatowy">
        <p className="text-sm">Rabat obniża ceny produktów w koszyku, a dostawa zostaje w pełnej cenie. Użycie liczy się od złożenia zamówienia. Anulowanie i zwrot je oddają.</p>
        <PromoForm />
      </Card>
      <Card title={"Kody (" + data.promotions.length + ")"}>
        {data.promotions.length ? data.promotions.map((p) => <PromoRow key={p.code} promo={p} />) : <p>Nie ma jeszcze kodów.</p>}
      </Card>
    </>
  );
}

function ReportsTab({ data }: { data: Settings }) {
  const months = useMemo(() => {
    const by = new Map<string, { count: number; gross: number; refunded: number; saved: number }>();
    for (const o of data.orders) {
      if (!o.paid_on || !o.total) continue;
      const m = new Date(o.paid_on).toLocaleDateString("sv-SE", { timeZone: "Europe/Warsaw" }).slice(0, 7), row = by.get(m) ?? { count: 0, gross: 0, refunded: 0, saved: 0 };
      row.count++; row.gross += o.total;
      if (o.stage === "refunded") row.refunded += o.total;
      row.saved += o.lines.reduce((n, l) => n + (l.list ? (l.list - l.price) * l.qty : 0), 0);
      by.set(m, row);
    }
    return [...by.entries()].sort((a, b) => b[0].localeCompare(a[0]));
  }, [data.orders]);
  return (
    <>
      <Card title="Sprzedaż według miesiąca wpłaty">
        <Table head={["Miesiąc", "Zamówienia", "Wpłacono", "Z tego zwrócono", "Udzielone rabaty"]} empty="Brak opłaconych zamówień."
          rows={months.map(([m, r]) => [m, r.count, money(r.gross), money(r.refunded), money(r.saved)])} />
      </Card>
      <Ledger />
      <Card title="Zamówienia do arkusza">
        <p className="text-sm">Plik CSV z pozycjami wszystkich zamówień: ceny po rabacie, rabaty, metoda płatności, status i dokumenty.</p>
        <button className={outline} disabled={!data.orders.length} onClick={() => exportOrders(data.orders)}>Eksport CSV · wszystkie zamówienia ({data.orders.length})</button>
      </Card>
    </>
  );
}

function SetupTab({ data }: { data: Settings }) {
  const rows: [string, string, Tab][] = [
    ["Sprzedaż", data.sales_open ? "włączona" : "wyłączona", "sprzedawca"],
    ["Sprzedawca", data.merchant?.name || "brak danych", "sprzedawca"],
    ["Płatności online", data.gateways.map((g) => methodsPL[g] ?? g).join(", ") || "brak", "operatorzy"],
    ["Przelew BLIK na telefon", data.blik || "wyłączony", "sprzedawca"],
    ["Metody dostawy", data.methods.filter((m) => m.enabled).map((m) => m.name + " " + (m.fee ? money(m.fee) : "bezpłatnie")).join(", ") || "brak", "dostawy"],
    ["InPost", data.inpost ? "połączony, paczka " + data.inpost.size : "niepołączony", "dostawy"],
    ["Automatyczne faktury imienne", data.billing_config?.enabled ? "włączone" : "wyłączone", "dokumenty"],
    ["Kody rabatowe", "aktywne: " + data.promotions.filter((p) => p.active).length, "promocje"],
    ["Produkty z magazynu", "w sprzedaży: " + data.goods.filter((g) => g.enabled).length, "produkty"],
  ];
  return <Card title="Konfiguracja sklepu"><Table head={["Ustawienie", "Stan", ""]} empty="" rows={rows.map(([name, state, tab]) => [name, state, <Go key="go" to={tab}>Zmień</Go>])} /></Card>;
}

export function SalesAdmin({ products }: { products?: (data: Settings) => ReactNode }) {
  const { user } = useAuth();
  const hash = useLocation({ select: (l) => l.hash });
  const view = readView(hash), { tab } = view;
  const q = useQuery({ queryKey: ["cart-settings", user?.id], queryFn: () => settings(), enabled: !!user, retry: false, gcTime: 0 });
  const data = q.data, active = useRef<HTMLSpanElement>(null);
  useEffect(() => { active.current?.scrollIntoView?.({ block: "nearest", inline: "center" }); }, [tab]);
  return (
    <section className="space-y-5">
      <header className="flex flex-wrap items-center justify-between gap-3">
        <h2 className="font-display text-2xl">Sprzedaż i rozliczenia</h2>
        <button className={outline} disabled={q.isFetching} onClick={() => void q.refetch()}>{q.isFetching ? "Wczytuję…" : "Odśwież"}</button>
      </header>
      <nav aria-label="Obsługa sprzedaży" className="-mx-1 flex gap-2 overflow-x-auto px-1 pb-2 lg:flex-wrap lg:overflow-visible">
        {(Object.entries(TABS) as [Tab, [string, LucideIcon]][]).map(([id, [label, Icon]]) => (
          <span key={id} ref={id === tab ? active : undefined} className="shrink-0">
            <Link to="/admin/platnosci" hash={id} aria-current={id === tab ? "page" : undefined} className={id === tab ? gold : outline}><Icon size={16} aria-hidden /> {label}</Link>
          </span>
        ))}
      </nav>
      {q.error && <p role="alert">{q.error.message} <button className={outline} onClick={() => void q.refetch()}>Ponów odczyt</button></p>}
      {q.isPending && <p role="status">Wczytuję…</p>}
      {data && (
        <div className="space-y-5">
          {!data.sales_open && tab !== "pulpit" && <p className="text-gold">Sprzedaż jest wyłączona. Bezpłatne materiały pozostają dostępne.</p>}
          {data.partial && <p role="alert">Zamówień jest więcej niż {data.orders.length}. Panel pokazuje najnowsze, a pełną ewidencję pobierzesz w <Go to="raporty">Raportach</Go> miesiącami.</p>}
          {tab === "pulpit" && <Dashboard data={data} />}
          {tab === "zamowienia" && <OrdersTab data={data} record={view.record} customer={view.customer} stage={view.stage} />}
          {tab === "produkty" && products?.(data)}
          {tab === "stany" && <StockTab data={data} />}
          {tab === "operatorzy" && <PaymentsTab data={data} />}
          {tab === "dokumenty" && <DocumentsTab data={data} />}
          {tab === "dostawy" && <DeliveryTab data={data} />}
          {tab === "klienci" && <CustomersTab data={data} />}
          {tab === "zwroty" && <ReturnsTab data={data} />}
          {tab === "promocje" && <PromoTab data={data} />}
          {tab === "raporty" && <ReportsTab data={data} />}
          {tab === "sprzedawca" && <SalesSetup key={JSON.stringify([data.merchant, data.blik, data.sales_open])} data={data} />}
          {tab === "konfiguracja" && <SetupTab data={data} />}
        </div>
      )}
    </section>
  );
}
