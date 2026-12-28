import { useEffect, useRef, useState, useSyncExternalStore } from "react";
import { createPortal } from "react-dom";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { BookOpen, Minus, Package, Plus, ShoppingBag, Trash2, X } from "lucide-react";
import { useAuth } from "@/hooks/use-auth";
import { toast } from "sonner";
import {
  catalog,
  checkout,
  configure,
  type Delivery,
  historyFor,
  type Line,
  openBook,
  type Order,
  type Product,
  settings,
} from "@/lib/api/basket";

const gold =
  "inline-flex min-h-11 items-center justify-center gap-2 rounded-lg bg-gold px-4 py-2 text-sm font-bold text-black disabled:opacity-50";
const outline =
  "inline-flex min-h-11 items-center justify-center gap-2 rounded-lg border border-gold/50 px-3 py-2 text-sm text-gold disabled:opacity-50";
const field =
  "mt-1 min-h-11 w-full min-w-0 rounded-lg border border-border bg-background px-3 text-base text-foreground";
const box = "min-w-0 space-y-3 rounded-xl border border-border bg-card p-4";
const money = (n: number) => (n / 100).toLocaleString("pl-PL", { style: "currency", currency: "PLN" });
const key = "tnb-basket-v1";
function read(): Line[] {
  try {
    const rows = JSON.parse(localStorage.getItem(key) || "[]");
    if (Array.isArray(rows)) {
      return rows.filter((x) =>
        x && typeof x.id === "string" && typeof x.name === "string" && Number.isInteger(x.qty) && x.qty > 0 &&
        Number.isInteger(x.price)
      ).slice(0, 30);
    }
  } catch { /* pamięć sesji */ }
  return [];
}
let items = read();
const listeners = new Set<() => void>();
function subscribe(fn: () => void) {
  listeners.add(fn);
  return () => {
    listeners.delete(fn);
  };
}
function update(next: Line[]) {
  items = next;
  try {
    localStorage.setItem(key, JSON.stringify(next));
  } catch { /* pamięć sesji */ }
  listeners.forEach((fn) => fn());
}
function useItems() {
  return useSyncExternalStore(subscribe, () => items);
}
function add(p: Product, open: boolean) {
  if (!items.some((x) => x.id === p.id)) update([...items, { ...p, qty: 1 }]);
  if (open) window.dispatchEvent(new Event("tnb-basket"));
  else toast.success("Dodano do koszyka");
}
export function AddProduct({ product: p }: { product: Product }) {
  const included = useItems().some((l) => l.id === p.id);
  return (
    <div className="mt-3 flex flex-wrap gap-2">
      <button disabled={!p.stock} className={gold} onClick={() => add(p, included)}>
        <ShoppingBag size={17} />
        {!p.stock ? "Brak w magazynie" : included ? "Zobacz koszyk" : "Dodaj do koszyka"}
      </button>
      {!included && !!p.stock && (
        <button className={outline} onClick={() => add(p, true)}>Przejdź do kasy →</button>
      )}
    </div>
  );
}
export function ExtraProducts({ digitalOnly }: { digitalOnly: boolean }) {
  const { user } = useAuth();
  const q = useQuery({ queryKey: ["cart-catalog", user?.id], queryFn: catalog });
  const rows = q.data?.products.filter((p) => p.sample && (!digitalOnly || !p.physical));
  if (!rows?.length) return null;
  return (
    <section className="mb-8 space-y-4">
      <h2 className="font-display text-2xl">Produkty do testów</h2>
      <p className="text-sm text-muted-foreground">
        Zakupy próbne bez opłat i wysyłki paczek. Użyj przykładowego adresu dostawy.
      </p>
      <div className="grid gap-3 sm:grid-cols-2">
        {rows.map((p) => (
          <article key={p.id} className={box}>
            <div className="flex items-center gap-2 text-xs uppercase tracking-widest text-gold">
              {p.physical ? <Package /> : <BookOpen />}
              {p.physical ? "Produkt fizyczny" : "PDF"}
            </div>
            <h3 className="font-display text-xl">{p.name}</h3>
            <b>{money(p.price)}</b>
            <AddProduct product={p} />
          </article>
        ))}
      </div>
    </section>
  );
}
export function BasketButton() {
  const rows = useItems(), count = rows.reduce((n, x) => n + x.qty, 0);
  const [open, show] = useState(false), [token, setToken] = useState("");
  const auth = useAuth();
  useEffect(() => {
    function start() {
      setToken("");
      show(true);
    }
    function receipt() {
      const t = location.hash.match(/^#odbior=([A-Za-z0-9_-]{43})$/)?.[1];
      if (t) {
        setToken(t);
        show(true);
        window.history.replaceState(window.history.state, "", location.pathname + location.search);
      }
    }
    function sync(e: StorageEvent) {
      if (e.key === key) {
        items = read();
        listeners.forEach((f) => f());
      }
    }
    receipt();
    window.addEventListener("hashchange", receipt);
    window.addEventListener("storage", sync);
    window.addEventListener("tnb-basket", start);
    return () => {
      window.removeEventListener("hashchange", receipt);
      window.removeEventListener("storage", sync);
      window.removeEventListener("tnb-basket", start);
    };
  }, []);
  return (
    <>
      <button
        type="button"
        className="relative grid size-10 place-items-center text-gold"
        aria-label={"Koszyk, produktów " + count}
        onClick={() => {
          setToken("");
          show(true);
        }}
      >
        <ShoppingBag size={21} />
        {count > 0 && (
          <span className="absolute -right-0.5 -top-0.5 min-w-5 rounded-full bg-red-700 px-1 text-center text-xs leading-5 text-white">
            {count}
          </span>
        )}
      </button>
      {open && createPortal(
        <Drawer
          key={auth.user?.id ?? "guest"}
          close={() => show(false)}
          token={token}
        />,
        document.body,
      )}
    </>
  );
}
function Drawer({ close, token }: { close: () => void; token: string }) {
  const dialog = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    const d = dialog.current!;
    d.showModal();
    const old = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => {
      d.close();
      document.body.style.overflow = old;
    };
  }, []);
  return (
    <dialog
      ref={dialog}
      onCancel={close}
      aria-label="Koszyk TnB"
      className="fixed inset-0 m-0 ml-auto h-dvh max-h-dvh w-full max-w-[550px] overflow-y-auto overscroll-contain border-l border-gold/30 bg-background text-foreground backdrop:bg-black/70"
    >
      <div className="sticky top-0 z-10 flex items-center justify-between border-b border-border bg-background px-5 py-3">
        <h2 className="font-display text-2xl">{token ? "Twoje zamówienie" : "Twój koszyk"}</h2>
        <button aria-label="Zamknij koszyk" className="grid size-11 place-items-center" onClick={close}>
          <X />
        </button>
      </div>
      <div className="space-y-5 p-5 pb-12">{token ? <BasketHistory token={token} /> : <Cart close={close} />}</div>
    </dialog>
  );
}
function Cart({ close }: { close: () => void }) {
  const rows = useItems(), auth = useAuth(), cache = useQueryClient();
  const q = useQuery({
    queryKey: ["cart-catalog", auth.user?.id],
    queryFn: catalog,
    staleTime: 0,
    refetchOnMount: "always",
  });
  const [method, choose] = useState(""), [busy, lock] = useState(false), [error, fail] = useState("");
  const [result, done] = useState<Awaited<ReturnType<typeof checkout>>>();
  const request = useRef("");
  const physical = rows.some((x) => x.physical), methods = q.data?.methods ?? [];
  const shipping = physical ? methods.find((m) => m.id === method) : undefined;
  const sum = rows.reduce((v, x) => v + x.price * x.qty, 0), total = sum + (shipping?.fee ?? 0);
  const current = (l: Line) => q.data?.products.find((p) => p.id === l.id);
  const stale = rows.some((l) => {
    const p = current(l);
    return !p || p.price !== l.price || p.physical !== l.physical || p.stock < l.qty;
  });
  if (result) {
    return (
      <div className={box} role="status">
        <h3 className="font-display text-xl text-gold">Próba zakończona</h3>
        <b>{result.ref} · {money(result.total)}</b>
        <p>Nie pobraliśmy pieniędzy. Paczka nie zostanie wysłana.</p>
        <p>
          {result.mailed
            ? "Wysłaliśmy potwierdzenie e-mailem. Link działa przez 7 dni."
            : "Brak potwierdzenia wysyłki e-maila. Zapisz numer próby."}
        </p>
        {auth.user && <a href="/moje-tnb#moje-materialy" className={gold}>Moje materiały</a>}
        <button className={outline} onClick={close}>Zamknij</button>
      </div>
    );
  }
  if (!rows.length) {
    return (
      <div className={box}>
        <p>Twój koszyk jest pusty.</p>
        <a className={gold} href="/biblioteka">Przejdź do Biblioteki</a>
      </div>
    );
  }
  function qty(id: string, n: number) {
    update(rows.map((l) => l.id === id ? { ...l, qty: n } : l).filter((l) => l.qty > 0));
  }
  return (
    <form
      className="space-y-5"
      onSubmit={async (e) => {
        e.preventDefault();
        if (busy || !q.data || stale || physical && !shipping) return;
        const fd = new FormData(e.currentTarget), val = (k: string) => String(fd.get(k) || "").trim();
        lock(true);
        fail("");
        try {
          request.current ||= crypto.randomUUID();
          const r = await checkout({
            request: request.current,
            lines: rows.map(({ id, qty, price }) => ({ id, qty, price })),
            buyer: val("buyer"),
            email: val("email"),
            accept: fd.has("accept"),
            revision: q.data.revision,
            total,
            address: physical
              ? { method, street: val("street"), city: val("city"), code: val("code"), point: val("point") }
              : null,
          });
          done(r);
          if (items === rows) update([]);
          void cache.invalidateQueries({ queryKey: ["basket-history"] });
        } catch (err) {
          fail(err instanceof Error ? err.message : "Nie udało się potwierdzić próby.");
          void q.refetch();
        } finally {
          lock(false);
        }
      }}
    >
      <p className="text-sm text-gold">
        Tryb testowy · Bez opłaty i nadania paczki. Zamiast płatnych treści otrzymasz próbny PDF. Potwierdzenie
        trafi na podany e-mail.
      </p>
      <fieldset disabled={busy} className="min-w-0 space-y-4">
        {rows.map((l) => (
          <div key={l.id} className={box}>
            <div className="flex items-center justify-between gap-2">
              <strong className="break-words">{l.name}</strong>
              <button
                className="grid size-10 shrink-0 place-items-center"
                type="button"
                aria-label={"Usuń " + l.name}
                onClick={() => qty(l.id, 0)}
              >
                <Trash2 size={18} />
              </button>
            </div>
            <div className="flex items-center justify-between gap-2">
              {l.physical
                ? (
                  <div className="flex items-center gap-3">
                    <button
                      type="button"
                      className={outline}
                      aria-label="Zmniejsz ilość"
                      disabled={l.qty <= 1}
                      onClick={() => qty(l.id, l.qty - 1)}
                    >
                      <Minus size={15} />
                    </button>
                    {l.qty}
                    <button
                      type="button"
                      className={outline}
                      aria-label="Zwiększ ilość"
                      disabled={l.qty >= Math.min(20, current(l)?.stock ?? 0)}
                      onClick={() => qty(l.id, l.qty + 1)}
                    >
                      <Plus size={15} />
                    </button>
                  </div>
                )
                : <span>PDF · 1 szt.</span>}
              <b>{money(l.price * l.qty)}</b>
            </div>
          </div>
        ))}
        <button type="button" onClick={close} className="text-sm text-gold">← Kontynuuj zakupy</button>
        {q.error && (
          <button type="button" className={outline} onClick={() => void q.refetch()}>Ponów wczytywanie</button>
        )}
        {q.data && stale && (
          <button
            type="button"
            className={outline}
            onClick={() =>
              update(rows.flatMap((l) => {
                const p = current(l);
                return p?.stock ? [{ ...p, qty: Math.min(p.stock, l.qty) }] : [];
              }))}
          >
            Zaktualizuj ceny i usuń niedostępne pozycje
          </button>
        )}
        <label className="block">
          Imię i nazwisko<input
            autoComplete="name"
            name="buyer"
            className={field}
            required
            minLength={2}
            maxLength={100}
            defaultValue={[auth.user?.user_metadata?.["first_name"], auth.user?.user_metadata?.["last_name"]].filter(
              Boolean,
            ).join(" ")}
          />
        </label>
        <label className="block">
          Adres e-mail<input
            autoComplete="email"
            name="email"
            type="email"
            className={field}
            required
            maxLength={254}
            defaultValue={auth.user?.email ?? ""}
          />
        </label>
        {physical && (
          <div className={box}>
            <h3 className="font-display text-xl">Dostawa w Polsce</h3>
            <p className="text-sm text-gold">Do próby wpisz fikcyjny adres.</p>
            {methods.map((m) => (
              <label key={m.id} className="flex items-center gap-2 py-2">
                <input
                  type="radio"
                  name="delivery"
                  checked={method === m.id}
                  onChange={() => choose(m.id)}
                  required
                />
                <span className="grow">{m.name}</span>
                <b>{m.fee ? money(m.fee) : "Bezpłatnie"}</b>
              </label>
            ))}
            {q.data && !methods.length && (
              <p role="alert">Brak dostępnej dostawy. Usuń produkty fizyczne lub wróć później.</p>
            )}
            {shipping?.point && (
              <label className="block">
                Numer lub nazwa punktu<input name="point" required className={field} maxLength={120} />
              </label>
            )}
            <label className="block">
              Ulica, numer domu i lokalu<input
                name="street"
                className={field}
                minLength={3}
                maxLength={130}
                required
              />
            </label>
            <label className="block">
              Kod pocztowy<input
                name="code"
                className={field}
                required
                pattern="[0-9]{2}-[0-9]{3}"
                placeholder="00-000"
              />
            </label>
            <label className="block">
              Miejscowość<input name="city" className={field} required minLength={2} maxLength={80} />
            </label>
          </div>
        )}
        <div className={box}>
          <p>Produkty · {money(sum)}</p>
          {physical && <p>Dostawa · {shipping ? money(shipping.fee) : "wybierz metodę"}</p>}
          <p className="font-display text-2xl text-gold">Razem {money(total)}</p>
        </div>
        <label className="flex items-start gap-3 text-sm">
          <input className="mt-1" required type="checkbox" name="accept" />Zamawiam próbę bez opłat i proszę o
          przesłanie potwierdzenia na mój e-mail.
        </label>
        {error && <p role="alert" className="text-red-400">{error}</p>}
        <button
          disabled={busy || q.isFetching || !!q.error || stale || (physical && !shipping) ||
            auth.status === "loading"}
          className={gold + " w-full"}
        >
          {busy ? "Zapisywanie…" : "Złóż zamówienie testowe"}
        </button>
      </fieldset>
    </form>
  );
}

async function download(o: Order, l: Line, full: boolean) {
  try {
    if (full) {
      window.location.assign(await openBook(o.id, l.id));
      return;
    }
    const { PDFDocument, rgb } = await import("pdf-lib");
    const doc = await PDFDocument.create(), page = doc.addPage();
    page.drawText("TnB   /   TEST PDF", { x: 48, y: 735, size: 26, color: rgb(.6, .4, .1) });
    page.drawText(l.name.normalize("NFD").replace(/ł/g, "l").replace(/[^ -~]/g, "").slice(0, 55), {
      x: 48,
      y: 675,
      size: 16,
    });
    page.drawText("TEST-" + o.id.slice(0, 8).toUpperCase() + "   /   Plik testowy. Bez pobrania oplaty.", {
      x: 48,
      y: 630,
      size: 12,
    });
    const a = document.createElement("a");
    a.href = URL.createObjectURL(new Blob([new Uint8Array(await doc.save())], { type: "application/pdf" }));
    a.download = "TnB-test.pdf";
    a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 60000);
  } catch {
    toast.error("Nie udało się pobrać PDF.");
  }
}
function Orders({ orders, full = false, office = false }: { orders: Order[]; full?: boolean; office?: boolean }) {
  return (
    <div className="space-y-3">
      {orders.map((o) => (
        <article key={o.id} className={box + " break-words text-sm"}>
          <b className="text-gold">TEST-{o.id.slice(0, 8).toUpperCase()} · {money(o.total)}</b>
          <p>{new Date(o.created_at).toLocaleString("pl-PL")} · Symulacja bez opłat</p>
          {o.lines.map((l) => (
            <div key={l.id} className="flex flex-wrap items-center justify-between gap-2">
              <span>{l.qty} × {l.name}</span>
              {!office && !l.physical && (
                <button
                  className={outline}
                  onClick={() => void download(o, l, full)}
                >
                  {full ? "Pobierz PDF" : "Pobierz próbny PDF"}
                </button>
              )}
            </div>
          ))}
          {office && (
            <>
              <p>{o.buyer} · {o.email}</p>
              {o.delivery && (
                <p>
                  {o.delivery.method} · {money(o.delivery.fee)} · {o.delivery.point} {o.delivery.street},{" "}
                  {o.delivery.code} {o.delivery.city}
                </p>
              )}
              <p>
                Wysyłka do klienta / administratora ·{" "}
                {o.mail_status.replaceAll("sent", "wysłano").replaceAll("failed", "błąd").replaceAll(
                  "simulated",
                  "symulacja",
                ).replaceAll("pending", "oczekuje").replaceAll("skipped", "pominięto")}
              </p>
            </>
          )}
        </article>
      ))}
    </div>
  );
}
export function BasketHistory({ token = "" }: { token?: string }) {
  const { user } = useAuth();
  const q = useQuery({
    queryKey: ["basket-history", user?.id, token],
    queryFn: () => historyFor(token),
    enabled: !!token || !!user,
    gcTime: 0,
    retry: false,
  });
  if (q.error) {
    return (
      <p role="alert">
        Nie udało się pobrać zamówień. <button onClick={() => void q.refetch()}>Spróbuj ponownie</button>
      </p>
    );
  }
  if (!q.data?.orders.length) {
    return token ? <p>{q.isLoading ? "Wczytuję…" : "Link jest nieprawidłowy lub wygasł."}</p> : null;
  }
  return (
    <div className="mb-5">
      <Orders orders={q.data.orders} full={!!q.data.full} />
    </div>
  );
}
function Editor({ initial, revision }: { initial: Delivery[]; revision: number }) {
  const [rows, set] = useState(initial), [busy, lock] = useState(false);
  const cache = useQueryClient();
  function patch(id: string, changes: Partial<Delivery>) {
    set(rows.map((m) => m.id === id ? { ...m, ...changes } : m));
  }
  return (
    <form
      className="space-y-4"
      onSubmit={async (e) => {
        e.preventDefault();
        lock(true);
        try {
          await configure(revision, rows);
          await Promise.all(
            ["cart-catalog", "cart-settings"].map((key) => cache.invalidateQueries({ queryKey: [key] })),
          );
          toast.success("Zapisano metody dostawy.");
        } catch (err) {
          toast.error(err instanceof Error ? err.message : "Zapis nie powiódł się.");
        } finally {
          lock(false);
        }
      }}
    >
      {rows.map((m) => (
        <div key={m.id} className={box}>
          <div className="grid gap-3 sm:grid-cols-[1fr_140px]">
            <label>
              Nazwa<input
                required
                minLength={2}
                maxLength={65}
                className={field}
                value={m.name}
                onChange={(e) => patch(m.id, { name: e.target.value })}
              />
            </label>
            <label>
              Koszt w zł<input
                type="number"
                step="0.01"
                min={0}
                max={1000}
                required
                className={field}
                defaultValue={(m.fee / 100).toFixed(2)}
                onChange={(e) => patch(m.id, { fee: Math.round(Number(e.target.value) * 100) })}
              />
            </label>
          </div>
          <div className="flex flex-wrap items-center gap-4 text-sm">
            <label>
              <input
                type="checkbox"
                checked={m.enabled}
                onChange={(e) => patch(m.id, { enabled: e.target.checked })}
              />{" "}
              Aktywna
            </label>
            <label>
              <input
                type="checkbox"
                checked={m.point}
                onChange={(e) => patch(m.id, { point: e.target.checked })}
              />{" "}
              Wymaga punktu odbioru
            </label>
            <button type="button" className={outline} onClick={() => set(rows.filter((x) => x.id !== m.id))}>
              Usuń
            </button>
          </div>
        </div>
      ))}
      <div className="flex flex-wrap gap-3">
        <button
          type="button"
          className={outline}
          disabled={rows.length >= 30 || busy}
          onClick={() =>
            set([...rows, { id: crypto.randomUUID(), enabled: true, point: false, name: "", fee: 0 }])}
        >
          Dodaj metodę
        </button>
        <button disabled={busy} className={gold}>Zapisz dostawy</button>
      </div>
    </form>
  );
}
export function DeliveryAdmin() {
  const { user } = useAuth();
  const q = useQuery({ queryKey: ["cart-settings", user?.id], queryFn: settings, retry: false, gcTime: 0 });
  return (
    <section className={box} id="dostawy">
      <h2 className="font-display text-2xl">Koszyk i dostawa</h2>
      <p>
        Opłata za całe zamówienie. Wpisz 0 dla darmowej dostawy. Wyłączenie wszystkich metod blokuje zamawianie
        produktów fizycznych.
      </p>
      {q.error && <button className={outline} onClick={() => void q.refetch()}>Ponów odczyt dostaw</button>}
      {q.isLoading && <p>Wczytuję…</p>}
      {q.data && (
        <>
          <Editor key={q.data.revision} revision={q.data.revision} initial={q.data.methods} />
          <details className="space-y-4">
            <summary className="cursor-pointer text-gold">
              Ostatnie zamówienia testowe ({q.data.orders.length})
            </summary>
            <button className={outline} onClick={() => void q.refetch()}>Odśwież</button>
            <Orders orders={q.data.orders} office />
          </details>
        </>
      )}
    </section>
  );
}
