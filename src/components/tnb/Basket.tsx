import { GuestChoice } from "@/components/tnb/EpisodeOpinions";
import { ProductOffer } from "@/components/admin/ProductOffer";
import { useEffect, useRef, useState, useSyncExternalStore } from "react";
import { createPortal } from "react-dom";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { BookOpen, Minus, Package, Plus, ShoppingBag, Trash2, X } from "lucide-react";
import { useAuth } from "@/hooks/use-auth";
import { toast } from "sonner";
import {
  catalog, operation,
  checkout,
  configure,
  type Delivery,
  type Goods,
  historyFor,
  type Line,
  merchant, inventory, productImage,
  openBook,
  type Order,
  type Product,
  type Settings,
  settings,
  settle,
} from "@/lib/api/basket";
import { createLibraryOrder, type CreateOrderInput } from "@/lib/api/orders";

const gold =
  "inline-flex min-h-11 items-center justify-center gap-2 rounded-lg bg-gold px-4 py-2 text-sm font-bold text-black disabled:opacity-50";
const outline =
  "inline-flex min-h-11 items-center justify-center gap-2 rounded-lg border border-gold/50 px-3 py-2 text-sm text-gold disabled:opacity-50";
const field =
  "mt-1 min-h-11 w-full min-w-0 rounded-lg border border-border bg-background px-3 text-base text-foreground";
const box = "min-w-0 space-y-3 rounded-xl border border-border bg-card p-4";
const money = (n: number) => (n / 100).toLocaleString("pl-PL", { style: "currency", currency: "PLN" });
const key = "tnb-cart-live-v1";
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
export function ExtraProducts({ digitalOnly,shop=false,access="",search="" }: { digitalOnly: boolean;search?:string;access?:string;shop?:boolean }) {
  const { user } = useAuth();
  const q = useQuery({ queryKey: ["cart-catalog", user?.id], queryFn: catalog });
  const modes=["Galeria","Lista","Tabela"];
  const [view,setView]=useState(()=>{try{const mode=localStorage.getItem("tnb-product-layout")||"";if(modes.includes(mode))return mode}catch{/* Bez dostępu do pamięci przeglądarki działa stan lokalny. */}return "Galeria"});
  const rows = q.data?.products.filter((p) => [p.name,p.description].join(" ").toLowerCase().includes(search.trim().toLowerCase())&&(shop?p.sector==="shop":p.sector!=="shop"&&(p.physical||p.extra))&&(!digitalOnly||!p.physical)&&(!access||(p.price?"premium":"public")===access));
  if (!rows?.length) return shop?<p className={box}>{q.isLoading?"Wczytuję produkty…":q.isError?"Nie udało się pobrać oferty.":"Brak dostępnych produktów."}</p>:null;
  return (
    <section className="mb-8 space-y-4">
      <h2 className="font-display text-2xl">{shop?"Oferta sklepu":"Książki i materiały"}</h2>
      <div className="flex flex-wrap items-center justify-between gap-2">
        <p className="text-sm text-muted-foreground">Wspólny koszyk dla Sklepu i Biblioteki.</p>
        <div role="group" aria-label="Widok produktów" className="flex flex-wrap gap-1">{modes.map(m=><button type="button" className={"min-h-11 rounded-lg border px-3 text-sm "+(view===m?"bg-gold text-black border-gold":"border-gold/30")} key={m} aria-pressed={view===m} onClick={()=>{setView(m);try{localStorage.setItem("tnb-product-layout",m)}catch{/* Bez dostępu do pamięci przeglądarki działa stan lokalny. */}}}>{m}</button>)}</div>
      </div>
      {view==="Tabela"?<div className="overflow-x-auto"><table className="w-full text-left text-sm">
       <thead><tr>{["Produkt","Rodzaj","Cena","Zakup"].map(h=><th className="p-2 text-gold" key={h}>{h}</th>)}</tr></thead>
       <tbody>{rows.map(p=><tr key={p.id} className="border-t border-gold/20"><th className="p-2 break-words">{p.slug?<a className="underline" href={"/biblioteka/"+p.slug}>{p.name}</a>:p.name}{p.description&&<details className="font-normal"><summary>Opis</summary>{p.description}</details>}</th>
       <td className="p-2">{p.physical?"Fizyczny":"Cyfrowy"}</td><td className="p-2">{p.price?money(p.price):"Bezpłatnie"}</td><td className="p-2">{p.slug&&!p.price?<a className={gold} href={"/biblioteka/"+p.slug}>Otwórz</a>:<AddProduct product={p}/>}</td></tr>)}</tbody></table></div>:
      <div className={view==="Galeria"?"grid grid-cols-[repeat(auto-fill,minmax(min(100%,14rem),1fr))] gap-3":"space-y-2"}>
        {rows.map(p=><article key={p.id} className={"rounded-xl border border-gold/20 bg-card p-3 "+(view==="Lista"?"flex flex-wrap items-center gap-3":"flex flex-col gap-2")}>
         {p.imageUrl&&<img src={p.imageUrl} alt={p.name} loading="lazy" className={"rounded-lg object-contain "+(view==="Lista"?"h-20 w-20":"h-36 w-full")}/>}
         <div className="min-w-0 flex-1 space-y-1">
          <div className="flex items-center gap-2 text-xs text-gold">{p.physical?<Package size={16}/>:<BookOpen size={16}/>}{p.physical?"Produkt fizyczny":p.extra?"Plik TXT":"Materiał cyfrowy"}</div>
          <h3 className="break-words font-display text-xl">{p.name}</h3>
          {p.description&&<details className="text-sm text-muted-foreground"><summary className="cursor-pointer">Opis produktu</summary><p className="whitespace-pre-line break-words">{p.description}</p></details>}
          {p.slug&&!!p.price&&<a href={"/biblioteka/"+p.slug} className="block text-gold underline">Zobacz pełny opis</a>}
         </div><b>{p.price?money(p.price):"Bezpłatnie"}</b>
         {p.slug&&!p.price?<a className={gold} href={"/biblioteka/"+p.slug}>Otwórz materiał</a>:<AddProduct product={p}/>}
        </article>)}
      </div>}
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
      className="fixed inset-0 m-0 ml-auto h-dvh max-h-dvh w-full max-w-[1060px] overflow-y-auto overscroll-contain border-l border-gold/30 bg-background text-foreground backdrop:bg-black/70"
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
  const [doc,selectDoc]=useState("");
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
  const seller = q.data?.seller;
  const digital = rows.some((l) => !l.physical);
  if (result) {
    return (
      <div className={box} role="status">
        <h3 className="font-display text-xl text-gold">Zamówienie przyjęte</h3>
        <b>{result.ref} · {money(result.total)}</b>
        {result.total===0?<p>Za to zamówienie nic nie płacisz. Przekazaliśmy je do realizacji.</p>:["payu","p24"].includes(result.payment)?result.redirect?<a className={gold} href={result.redirect}>Zapłać przez {methodsPL[result.payment]} →</a>:<p role="alert">Nie udało się rozpocząć płatności. Zachowaj numer zamówienia i skontaktuj się ze sprzedawcą.</p>:<><p>{methodsPL[result.payment]}</p><p>W tytule przelewu wpisz {result.ref}. Po potwierdzeniu wpłaty otrzymasz e-mail.</p>
        <p className="break-all">{result.name} · {result.account}</p></>}
        <p>
          {result.mailed
            ? "Wysłaliśmy potwierdzenie e-mailem. Link działa przez 7 dni."
            : "Brak potwierdzenia wysyłki e-maila. Zapisz numer zamówienia."}
        </p>
        {result.accountRequested&&<p>Sprawdź pocztę, aby ustawić hasło. Jeśli masz już konto, zaloguj się.</p>}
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
      className="grid items-start gap-5 lg:grid-cols-[1.2fr_1fr]"
      onSubmit={async (e) => {
        e.preventDefault();
        if (busy || !q.data?.active || stale || physical && !shipping) return;
        const fd = new FormData(e.currentTarget), val = (k: string) => String(fd.get(k) || "").trim();
        lock(true);
        fail("");
        try {
          request.current ||= crypto.randomUUID();
          const orderData: CreateOrderInput = {
            lines: rows.map(({ slug, id, qty }) => slug ? { slug, qty } : { id, qty }).filter((l) => l.slug || l.id),
            name: val("buyer"),
            email: val("email"),
            phone: val("phone"),
            method: total === 0 ? "p24" : (val("payment") as "p24" | "tpay" | "payu"),
            consent: true,
            idempotencyKey: request.current,
            createAccount: !auth.user && fd.has("createAccount"),
            deliveryFee: 0,
          };
          if (physical) orderData.shippingAddress = {
            street: val("street"), city: val("city"), code: val("code"),
            phone: val("phone"), ...(val("point") ? { point: val("point") } : {}),
          };
          orderData.billingKind = doc === "company" || doc === "receipt" ? doc : "consumer";
          if (val("billNip")) orderData.buyerNip = val("billNip");
          if (val("billName")) orderData.billingName = val("billName");
          if (val("billAddress")) orderData.billingAddress = val("billAddress");
          if (method) orderData.deliveryMethodId = method;
          const r = await createLibraryOrder({ data: orderData });
          if ("error" in r) throw new Error(r.error);
          done({ payment: r.redirectUrl ? val("payment") : "free", redirect: r.redirectUrl ?? "", ref: "", name: val("buyer"), account: "", mailed: false, total } as Awaited<ReturnType<typeof checkout>>);
          if (r.redirectUrl) { window.location.href = r.redirectUrl; return; }
          if (items === rows) update([]);
          void cache.invalidateQueries({ queryKey: ["basket-history"] });
        } catch (err) {
          fail(err instanceof Error ? err.message : "Nie udało się potwierdzić zamówienia.");
          void q.refetch();
        } finally {
          lock(false);
        }
      }}
    >
      <fieldset disabled={busy} className="min-w-0 space-y-4">
        <h3 className="font-display text-xl text-gold">Wybrane produkty</h3>
        {rows.map((l) => (
          <div key={l.id} className={box}>
            <div className="flex items-center justify-between gap-2">
              <span className="grid size-12 shrink-0 place-items-center rounded-lg border border-gold/25 bg-gold/10 text-gold">
                {l.imageUrl?<img className="size-12 object-contain" src={l.imageUrl} alt=""/>:l.physical ? <Package /> : <BookOpen />}
              </span>
              <strong className="min-w-0 grow break-words">
                {l.name}
                <small className="block font-normal text-muted-foreground">{money(l.price)} / szt.</small>
              </strong>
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
                : <span>Plik · 1 szt.</span>}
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
        <h3 className="border-t border-border pt-4 font-display text-xl text-gold">Dane do zamówienia</h3>
        <label className="block">
          Imię i nazwisko<input
            autoComplete="name"
            name="buyer"
            className={field}
            required
            minLength={2}
            maxLength={100}
            defaultValue={[auth.user?.user_metadata?.["first_name"], auth.user?.user_metadata?.["last_name"]]
              .filter(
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
        {!auth.user&&<GuestChoice/>}
        {total>0&&<div className={box}>
         <label>Dokument sprzedaży<select name="documentKind" className={field} value={doc} onChange={e=>selectDoc(e.target.value)}>
          <option value="">Bez dodatkowego zgłoszenia</option><option value="receipt">Potwierdzenie zakupu (niefiskalne)</option><option value="consumer">Faktura imienna</option><option value="company">Dane do faktury firmowej (projekt)</option>
         </select></label>
         {doc&&doc!=="receipt"&&<>
          <label className="block">{doc==="company"?"Pełna nazwa firmy":"Imię i nazwisko do faktury"}<input name="billName" className={field} required minLength={3} maxLength={120}/></label>
          {doc==="company"&&<label className="block">NIP firmy<input name="billNip" className={field} required maxLength={22}/></label>}
          <label className="block">Adres do faktury z kodem i miejscowością<input name="billAddress" className={field} required minLength={8} maxLength={180}/></label>
         </>}
         {doc&&<p className="text-sm">Po opłaceniu zamówienia status dokumentu znajdziesz w szczegółach zakupu.</p>}
        </div>}
        {physical && (
          <div className={box}>
            <h3 className="font-display text-xl">Dostawa w Polsce</h3>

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
            {(shipping?.pickup??shipping?.id==="pickup")?<p>Odbiór osobisty · bez wysyłki. Status sprawdzisz w zamówieniu.</p>:<>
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
            <label className="block">
              Telefon odbiorcy<input
                name="phone"
                className={field}
                required
                pattern="[0-9+ ]{9,20}"
                inputMode="tel"
                placeholder="500 000 000"
              />
            </label></>}
          </div>
        )}
      </fieldset>
      <fieldset
        disabled={busy}
        className="min-w-0 space-y-4 rounded-2xl border border-gold/40 bg-card p-4 sm:p-6 lg:sticky lg:top-24"
      >
        <h3 className="font-display text-2xl">Podsumowanie</h3>
        {rows.map((l) => (
          <div key={l.id} className="flex justify-between gap-3 text-sm">
            <span className="min-w-0 break-words">{l.qty} × {l.name}</span>
            <b className="shrink-0">{money(l.price * l.qty)}</b>
          </div>
        ))}
        {physical && (
          <p className="flex justify-between gap-2 text-sm">
            Dostawa <span>{shipping ? money(shipping.fee) : "wybierz metodę"}</span>
          </p>
        )}
        <div className="flex flex-wrap items-center justify-between gap-2 border-y border-gold/30 py-4">
          <span>Do zapłaty</span>
          <strong className="font-display text-3xl text-gold">{money(total)}</strong>
        </div>
        {q.data?.active && seller
          ? (
            <>
              {total===0?<p>Bezpłatnie · płatność nie jest wymagana.</p>:<div className="text-sm">
                <b>Wybierz płatność</b>
                {q.data.options.map(m=><label key={m} className="my-2 flex items-center gap-2 rounded-lg border p-3"><input type="radio" name="payment" value={m} required defaultChecked={q.data?.options.length===1}/>{methodsPL[m]} · {["bank","blik"].includes(m)?"potwierdzenie przez sprzedawcę":"online"}</label>)}
                {digital && "Link do pliku wyślemy po potwierdzeniu wpłaty."}
              </div>}
              <details className="text-sm">
                <summary className="cursor-pointer text-gold">Sprzedawca i kontakt</summary>
                <p className="break-words pt-2">
                  {seller.name} · {seller.address} · {seller.email} {seller.nip && " · NIP " + seller.nip}
                </p>
              </details>
              <label className="flex items-start gap-3 text-sm">
                <input required type="checkbox" className="mt-1" name="accept" />
                <span>
                  Akceptuję{" "}
                  <a className="text-gold underline" href="/regulamin" target="_blank" rel="noreferrer">
                    regulamin
                  </a>{" "}
                  ({seller.terms}).
                </span>
              </label>
              {digital && (
                <label className="flex items-start gap-3 text-sm">
                  <input type="checkbox" className="mt-1" required name="instant" />Proszę o dostarczenie treści
                  cyfrowej zaraz po potwierdzeniu płatności, przed upływem terminu odstąpienia. Przyjmuję do
                  wiadomości utratę prawa odstąpienia po spełnieniu świadczenia.
                </label>
              )}
              <a className="block text-xs underline" href="/polityka-prywatnosci" target="_blank" rel="noreferrer">
                Jak chronimy Twoje dane
              </a>
            </>
          )
          : (
            <p role="status" className="text-sm text-gold">
              {q.isLoading
                ? "Sprawdzam dostępność…"
                : "Sprzedaż jest obecnie zamknięta. Produkty pozostaną w koszyku."}
            </p>
          )}
        {error && <p role="alert" className="text-red-400">{error}</p>}
        {q.data?.active && (
          <button
            disabled={busy || q.isFetching || !!q.error || stale || (physical && !shipping) ||
              auth.status === "loading"}
            className={gold + " w-full"}
          >
            {busy ? "Zapisywanie…" : total===0?"Zamawiam bezpłatnie":"Zamawiam z obowiązkiem zapłaty"}
          </button>
        )}
      </fieldset>
    </form>
  );
}

const labels: Record<string, string> = {
  pending: "Oczekuje na płatność",
  paid: "Opłacono",
  cancelled: "Anulowano",
  refunded: "Zwrócono",
  shipped: "Nadano",
};
const methodsPL:Record<string,string>={free:"Bezpłatnie",bank:"Przelew tradycyjny",blik:"Przelew BLIK na telefon",payu:"PayU",p24:"Przelewy24"};
const parcelSteps=["Pakowanie","Oczekuje na nadanie","Odebrano od nadawcy","W drodze","W doręczeniu","Doręczono"];
function useOfficeAction(){
 const qc=useQueryClient();
 const [problem,report]=useState("");
 const [waiting,set]=useState(false);
 const save=async(op:string,args:Record<string,unknown>)=>{
 if(waiting)return;set(true);report("");
 try{const r=await operation(op,args);if(r.mailed===false)toast.error("Zapisano zmianę. Sprawdź pocztę.");else toast.success("Zapisano.");
 await Promise.all(["cart-settings","cart-catalog","basket-history"].map(k=>qc.invalidateQueries({queryKey:[k]})));}
 catch(e){report(e instanceof Error?e.message:"Błąd zapisu");}finally{set(false)}
 };
 return {waiting,save,problem};
}
function Invoice({d}:{d:Order["documents"][number]}){
 const v=d.invoice;
 if(!v)return <p>{d.type} · {d.number}</p>;
 const groups=Array.from(new Set(v.rows.map(r=>r.rate)));
 return <details><summary className="text-gold cursor-pointer">Faktura {d.number} · Otwórz i drukuj</summary>
 <div className="space-y-3 bg-white text-black p-4 break-words">
 <h2>Faktura nr {d.number}</h2><p>Data wystawienia {new Date(d.at).toLocaleDateString("pl-PL",{timeZone:"Europe/Warsaw"})} · Data sprzedaży {v.sale}</p>
 <p>Sprzedawca · {v.seller.name}, {v.seller.address}, NIP {v.seller.nip}</p>
 <p>Nabywca · {v.buyer}, {v.address}</p>
 {v.rows.map((r,i)=><p key={i}>{i+1}. {r.name} · {r.qty} szt. × {money(r.price)} brutto · netto {money(r.net)} · VAT {r.rate==="zw"?"zw.":r.rate+"%"} ({money(r.vat)}) · brutto {money(r.gross)}</p>)}
 {groups.map(g=>{const rows=v.rows.filter(r=>r.rate===g);return <p key={g}>Razem {g==="zw"?"zw.":g+"%"} · netto {money(rows.reduce((n,r)=>n+r.net,0))} · VAT {money(rows.reduce((n,r)=>n+r.vat,0))} · brutto {money(rows.reduce((n,r)=>n+r.gross,0))}</p>})}
 {v.basis&&<p>Podstawa zwolnienia · {v.basis}</p>}
 <strong>Razem {money(v.total)} · opłacono</strong>
 <button className="block underline" onClick={async()=>{
 try{
 const {PDFDocument,StandardFonts,rgb}=await import("pdf-lib");
 const doc=await PDFDocument.create();const page=doc.addPage([595,842]);const font=await doc.embedFont(StandardFonts.Helvetica);const bold=await doc.embedFont(StandardFonts.HelveticaBold);
 let y=800;const line=(t:string,size=11,f=font)=>{page.drawText(t,{x:42,y,size,font:f});y-=size+6};
 line("Faktura nr "+d.number,20,bold);
 line("Data wystawienia "+new Date(d.at).toLocaleDateString("pl-PL",{timeZone:"Europe/Warsaw"})+" · Data sprzedaży "+v.sale);
 line("Sprzedawca: "+v.seller.name+", "+v.seller.address+", NIP "+v.seller.nip);
 line("Nabywca: "+v.buyer+", "+v.address);
 y-=6;v.rows.forEach((r,i)=>{line((i+1)+". "+r.name+" · "+r.qty+" szt. × "+money(r.price)+" brutto · netto "+money(r.net)+" · VAT "+(r.rate==="zw"?"zw.":r.rate+"%")+" ("+money(r.vat)+") · brutto "+money(r.gross),9)});
 y-=6;groups.forEach(g=>{const rows=v.rows.filter(r=>r.rate===g);line("Razem "+(g==="zw"?"zw.":g+"%")+" · netto "+money(rows.reduce((n,r)=>n+r.net,0))+" · VAT "+money(rows.reduce((n,r)=>n+r.vat,0))+" · brutto "+money(rows.reduce((n,r)=>n+r.gross,0)),9)});
 if(v.basis)line("Podstawa zwolnienia: "+v.basis,9);
 y-=6;line("Razem "+money(v.total)+" · opłacono",13,bold);
 const blob=new Blob([new Uint8Array(await doc.save())],{type:"application/pdf"});const a=document.createElement("a");a.href=URL.createObjectURL(blob);a.download="Faktura-"+d.number+".pdf";document.body.appendChild(a);a.click();a.remove();setTimeout(()=>URL.revokeObjectURL(a.href),60000);
 }catch{toast.error("Nie udało się wygenerować pliku PDF.");}
 }}>Pobierz PDF (pdf-lib)</button>
 <button className="block underline" onClick={e=>{
 const page=window.open("","_blank");if(!page){toast.error("Zezwól na otwieranie okna wydruku.");return}
 page.opener=null;page.document.title="Faktura "+d.number;
 const copy=e.currentTarget.parentElement!.cloneNode(true) as HTMLElement;
 copy.querySelector("button")?.remove();page.document.body.append(copy);page.print()
 }}>Drukuj lub zapisz PDF</button></div></details>;
}
function Parcel({o}:{o:Order}){
 const {waiting,save,problem}=useOfficeAction();
 const index=o.parcel.length;
 const pickup=o.delivery?.pickup??/^odbiór osobisty/i.test(o.delivery?.method||"");
 const next=(pickup?["Przygotowanie","Gotowe do odbioru","Odebrano osobiście"]:parcelSteps)[index];
 const hasInpost=o.parcel.some(p=>p.carrier==="InPost");
 return <div className="space-y-3">
 {problem&&<p role="alert" className="text-red-300">{problem}</p>}
 {!pickup&&o.stage==="paid"&&!hasInpost&&<form onSubmit={e=>{e.preventDefault();if(confirm("Zlecić nadanie InPost API? Otrzymasz numer paczki i link do etykiety."))void save("inpost",{id:o.id})}}><button disabled={waiting} className={gold}>Zleć nadanie przez InPost</button></form>}
 {o.delivery&&next&&<form className="space-y-2" onSubmit={e=>{e.preventDefault();const f=new FormData(e.currentTarget);if(confirm("Potwierdzić etap „"+next+"”"+(!pickup&&index===2?" i wysłać e-mail o nadaniu?":" bez wysyłania e-maila?")))void save("parcel",{id:o.id,index,carrier:String(f.get("carrier")||""),number:String(f.get("number")||"")})}}>
 {!pickup&&index===2&&<><label>Przewoźnik<input className={field} name="carrier" required maxLength={48}/></label><label>Numer nadania<input className={field} name="number" maxLength={80} required/></label></>}
 <button disabled={waiting} className={gold}>Następny etap · {next}</button></form>}
 {o.billing?.kind!=="company"&&o.total>0&&!o.documents.some(d=>d.type==="Faktura")&&<details><summary className="cursor-pointer text-gold">Wystaw fakturę dla osoby prywatnej</summary>
 <form className="space-y-3" onSubmit={e=>{e.preventDefault();const fd=new FormData(e.currentTarget);
 if(confirm("Wystawić fakturę konsumencką na "+money(o.total)+"? Otrzyma trwały numer i będzie widoczna przy zamówieniu."))void save("invoice",{id:o.id,buyer:fd.get("buyer"),address:fd.get("address"),rates:fd.getAll("rate"),sale:fd.get("sale"),basis:fd.get("basis"),consumer:fd.has("consumer")})}}>
 <p>Sprzedawca · {o.seller.name}, {o.seller.address} · NIP {o.seller.nip||"brak"}</p>
 <label className="block">Imię i nazwisko nabywcy<input required minLength={3} maxLength={120} className={field} name="buyer" defaultValue={o.billing?.name||o.buyer}/></label>
 <label className="block">Pełny adres nabywcy<input required minLength={8} maxLength={180} className={field} name="address" defaultValue={o.billing?.address||(o.delivery?[o.delivery.street,o.delivery.code,o.delivery.city].join(" "):"")}/></label>
 <label className="block">Data sprzedaży<input type="date" name="sale" className={field} required/></label>
 {[...o.lines,...(o.delivery?.fee?[{name:"Dostawa",qty:1,price:o.delivery.fee}]:[])].map((r,i)=><label className="block" key={i}>{r.name} · {money(r.price*r.qty)} brutto<select name="rate" required className={field}><option value="">Wybierz stawkę VAT</option>{["23","8","5","0","zw"].map(g=><option key={g} value={g}>{g==="zw"?"Zwolnienie":g+"%"}</option>)}</select></label>)}
 <label className="block">Podstawa zwolnienia (dla zw.)<input className={field} name="basis" maxLength={200}/></label>
 <label className="block"><input type="checkbox" required name="consumer"/> Potwierdzam sprzedaż osobie prywatnej, dane stron i stawki VAT. Faktura powstanie poza KSeF.</label>
 <button disabled={waiting} className={gold}>Wystaw fakturę · {money(o.total)}</button></form></details>}

 <details><summary className="cursor-pointer text-gold">Zarejestruj wystawiony dokument</summary>
 <form onSubmit={e=>{e.preventDefault();const f=new FormData(e.currentTarget);void save("document",{id:o.id,type:f.get("type"),number:f.get("number")})}}>
 <p>Wpisz numer z systemu księgowego lub kasy. Zobaczy go kupujący.</p>
 <select aria-label="Dokument" name="type" className={field}><option>Faktura</option><option>Paragon</option><option>Korekta</option></select>
 <input aria-label="Numer dokumentu" className={field} name="number" required maxLength={90} placeholder="Numer dokumentu"/>
 <button className={outline} disabled={waiting}>Zapisz numer</button></form></details>
 </div>;
}
function Operator({g,data}:{g:string;data:Settings}){
 const {waiting,save,problem}=useOfficeAction();
 const enabled=data.gateways.includes(g),payu=g==="payu";
 return <section className={box}>
 <h3 className="font-display text-xl">{methodsPL[g]} · {enabled?"połączono":"wyłączony"}</h3>
 {problem&&<p role="alert" className="text-red-300">{problem}</p>}
 {enabled?<button className={outline} disabled={waiting} onClick={()=>{if(confirm("Wyłączyć dla kolejnych zakupów?"))void save("gateway",{g,revision:data.revision,credentials:null})}}>Wyłącz dla nowych zamówień</button>:
 <form className="space-y-2" autoComplete="off" onSubmit={e=>{e.preventDefault();const fd=new FormData(e.currentTarget);if(confirm("Połączyć konto produkcyjne i udostępnić operatora przy aktywnej sprzedaży?"))void save("gateway",{g,revision:data.revision,credentials:Object.fromEntries(fd)})}}>
 {Object.entries({pos:"ID punktu płatności (POS)",client:payu?"OAuth client_id":"ID sprzedawcy",a:payu?"OAuth client_secret":"Klucz API",b:payu?"Drugi klucz (MD5)":"CRC"}).map(([k,label])=><label key={k} className="block text-sm">{label}<input required type={["a","b"].includes(k)?"password":"text"} autoComplete="new-password" name={k} className={field}/></label>)}
 <button className={outline} disabled={waiting}>Sprawdź dostęp i połącz</button></form>}
 </section>;
}
function InPostPanel({data}:{data:Settings}){
 const {waiting,save,problem}=useOfficeAction();
 const connected=!!data.inpost?.key;
 return <section className={box}>
 <h3 className="font-display text-xl">InPost ShipX · {connected?"połączono":"nie skonfigurowano"}</h3>
 <p className="text-sm">Token API InPost i ID organizacji są przechowywane w sejfie serwera. Po skonfigurowaniu opłacone zamówienia fizyczne otrzymują automatyczne zlecenie nadania.</p>
 {problem&&<p role="alert" className="text-red-300">{problem}</p>}
 <form className="space-y-2" autoComplete="off" onSubmit={e=>{e.preventDefault();const fd=new FormData(e.currentTarget);if(confirm("Zapisać token InPost i przetestować połączenie?"))void save("inpostConfig",{token:String(fd.get("token")),organization:String(fd.get("organization")),revision:data.revision,test:true})}}>
 <label className="block text-sm">Token API InPost<input required type="password" autoComplete="new-password" name="token" className={field} minLength={10}/></label>
 <label className="block text-sm">ID organizacji InPost<input required name="organization" className={field} placeholder="np. 1234"/></label>
 <button className={outline} disabled={waiting}>Sprawdź połączenie i zapisz</button></form>
 </section>;
}
function exportOrders(orders:Order[]){
 const rows=[["Numer","Data zamówienia","Metoda","Status","Data wpłaty","Działalność","Miejsce","Pozycja","Ilość","Brutto PLN","Dokumenty"]];
 for(const o of orders){
 const add=(name:string,amount:number,qty:number,activity:string,place:string)=>rows.push(["TNB-"+o.receipt_no,o.created_at,methodsPL[o.payment]||"",o.total===0&&o.stage==="paid"?"Przyjęte bezpłatnie":labels[o.stage]||"",o.paid_on||"",activity,place,name,String(qty),(amount/100).toFixed(2).replace(".",","),o.documents.map(d=>d.type+" "+d.number).join(", ")]);
 for(const x of o.lines)add(x.name,x.price*x.qty,x.qty,x.price===0?"Nieodpłatna":x.activity==="paid"?"Odpłatna":"Gospodarcza",x.sector==="shop"?"Sklep":"Biblioteka");
 if(o.delivery)add(o.delivery.method,o.delivery.fee,1,"Dostawa","");}
 const csv=rows.map(row=>row.map(x=>'"'+x.replace(/^[\s=+@-]/,"'$&").replaceAll('"','""')+'"').join(";")).join("\r\n");
 const url=URL.createObjectURL(new Blob(["\uFEFF"+csv],{type:"text/csv;charset=utf-8"}));
 const a=document.createElement("a");a.href=url;a.download="Zamowienia-TnB.csv";a.click();setTimeout(()=>URL.revokeObjectURL(url),20000);
}
function ManageOrder({ o }: { o: Order }) {
  const cache = useQueryClient();
  const [busy, lock] = useState(false);
  async function act(action: string) {
    const bank = action === "paid"
      ? prompt("Po sprawdzeniu wpływu " + money(o.total) + " wpisz unikalny numer operacji z banku.")
      : "";
    if (bank === null || busy) return;
    if (
      !confirm(
        (action === "paid"
          ? "Potwierdzasz zaksięgowanie wpłaty i wydanie materiałów?"
          : action === "refunded"
          ? "Potwierdzasz wykonany już zwrot w banku? Ta czynność odbierze dostęp do PDF."
          : action === "resend"
          ? "Wysłać nowy link i unieważnić poprzedni?"
          : action === "cancelled"
          ? "Anulować zamówienie?"
          : "Potwierdzić nadanie przesyłki?") + " TNB-" + o.receipt_no,
      )
    ) return;
    lock(true);
    try {
      const r = await settle({ id: o.id, expected: o.stage, action, total: o.total, bank });
      if (r.mailed) toast.success("Zapisano i wysłano wiadomość.");
      else toast.error("Zapisano. Sprawdź status poczty.");
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Błąd zapisu");
    } finally {
      lock(false);
      void cache.invalidateQueries({ queryKey: ["cart-settings"] });
      void cache.invalidateQueries({ queryKey: ["basket-history"] });
    }
  }
  return (
    <fieldset disabled={busy} className="flex flex-wrap gap-2">
      {o.stage === "pending" && (
        <>
          {["bank","blik"].includes(o.payment)&&<button className={gold} onClick={() => void act("paid")}>Potwierdź wpływ</button>}
          {!o.payment_url&&<button className={outline} onClick={() => void act("cancelled")}>Anuluj</button>}
        </>
      )}

      {o.total>0&&["paid", "shipped"].includes(o.stage) && (
        <button className={outline} onClick={() => void act("refunded")}>Zarejestruj zwrot</button>
      )}
      <button className={outline} onClick={() => void act("resend")}>Wyślij ponownie na prośbę klienta</button>
    </fieldset>
  );
}
async function download(o: Order, l: Line, token: string) {
  try {
    const url=await openBook(o.id,l.id,token);if(url)window.location.assign(url);
  } catch {
    toast.error("Nie można pobrać pliku. Sprawdź aktualność linku.");
  }
}
function Orders({ orders, token = "", office = false }: { orders: Order[]; token?: string; office?: boolean }) {
  return (
    <div className="space-y-3">
      {orders.map((o) => (
        <article key={o.id} className={box + " break-words text-sm"}>
          <b className="text-gold">TNB-{o.receipt_no} · {money(o.total)}</b>
          <p>{new Date(o.created_at).toLocaleString("pl-PL")} · {o.total===0&&o.stage==="paid"?"Przyjęte do realizacji":labels[o.stage]}</p>
          <p>{methodsPL[o.payment]}</p>
          {o.stage==="pending"&&["payu","p24"].includes(o.payment)&&!o.payment_url&&<p role="alert">Brak linku do płatności. {office?"Sprawdź transakcję u operatora przed anulowaniem.":"Skontaktuj się ze sprzedawcą i podaj numer zamówienia."}</p>}
          {o.billing&&<div className="rounded-lg border border-gold/30 p-3">
           <b>{o.billing.kind==="company"?"Projekt faktury firmowej":o.billing.kind==="consumer"?"Faktura imienna":"Potwierdzenie zakupu"}</b>
           {office&&o.billing.name&&<p>{o.billing.name} · {o.billing.address} {o.billing.nip&&" · NIP "+o.billing.nip}</p>}
           {!o.documents.some(d=>d.internal||d.type===(o.billing?.kind==="receipt"?"Paragon":"Faktura"))&&<p>{o.stage==="pending"?"Oczekuje na płatność":["paid","shipped"].includes(o.stage)?office?"Do wystawienia · "+(o.billing.kind==="receipt"?"potwierdzenie zakupu":o.billing.kind==="company"?"obsługa faktury firmowej":"sprawdź dane i stawki VAT"):"W trakcie obsługi":"Zamówienie zamknięte"}</p>}
          </div>}
          {o.documents.map((d,i)=>d.internal?<details key={i} className="rounded-lg border border-gold/20 p-3"><summary className="cursor-pointer text-gold">{d.type} · {d.number}</summary>
          <div className="space-y-2 bg-white p-4 text-black"><h3>{d.type} · {d.number}</h3>
          <p>Dokument wewnętrzny TnB · nie jest paragonem fiskalnym ani fakturą.</p>
          <p>TNB-{o.receipt_no} · {new Date(d.at).toLocaleDateString("pl-PL")}</p>
          <p>Sprzedawca · {o.seller.name}, {o.seller.address} {o.seller.nip}</p>
          {o.billing?.name&&<p>Nabywca · {o.billing.name}, {o.billing.address} {o.billing.nip}</p>}
          {o.lines.map(l=><p key={l.id}>{l.name} · {l.qty} × {money(l.price)} = {money(l.qty*l.price)}</p>)}
          {!!d.delivery&&<p>Dostawa · {money(d.delivery)}</p>}
          <strong>Wpłata · {money(o.total)}</strong>
          <button className="block underline" onClick={e=>{const page=window.open("","_blank");if(!page){toast.error("Zezwól na wyświetlenie wydruku.");return}
          page.opener=null;page.document.title=d.number;const copy=e.currentTarget.parentElement!.cloneNode(true) as HTMLElement;copy.querySelector("button")?.remove();page.document.body.append(copy);page.print()}}>Drukuj lub zapisz PDF</button></div></details>:<Invoice key={i} d={d}/>)} 
          {!!o.parcel.length&&<ol className="border-l border-gold pl-3">{o.parcel.map((e,i)=><li key={i} className={i===o.parcel.length-1?"text-gold":"text-muted-foreground"}>{e.label} · {new Date(e.at).toLocaleString("pl-PL")}</li>)}</ol>}
          {o.parcel.at(-1)?.number&&<p>Przewoźnik i numer nadania · {o.parcel.at(-1)?.carrier} · <b className="select-all">{o.parcel.at(-1)?.number}</b></p>}
          {office&&["paid","shipped"].includes(o.stage)&&<Parcel o={o}/>}
          {o.stage==="pending"&&o.payment_url&&!office&&<a href={o.payment_url} className={gold}>Zapłać online</a>}
          {o.stage === "pending" && ["bank","blik"].includes(o.payment)&& (
            <p className="break-all">Przelew · {o.seller.name} · {o.seller.account} · Tytuł TNB-{o.receipt_no}</p>
          )}
          {office && o.bank_ref && <p>Operacja bankowa · {o.bank_ref}</p>}
          {o.lines.map((l) => (
            <div key={l.id} className="flex flex-wrap items-center justify-between gap-2">
              <span>{l.qty} × {l.name}</span>
              {!office && !l.physical && ["paid", "shipped"].includes(o.stage) && (
                <button
                  className={outline}
                  onClick={() => void download(o, l, token)}
                >
                  Pobierz plik
                </button>
              )}
            </div>
          ))}
          {office && (
            <>
              <p>{o.buyer} · {o.email}</p>
              <ManageOrder o={o} />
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
export function BasketHistory({ token = "",downloads=false }: { token?: string;downloads?:boolean }) {
  const { user } = useAuth();
  const q = useQuery({
    queryKey: ["basket-history", user?.id, token],
    queryFn: () => historyFor(token),refetchInterval:30000,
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
  if(downloads){
    const files=q.data?.orders.filter(o=>["paid","shipped"].includes(o.stage)).flatMap(o=>o.lines.filter(l=>!l.physical).map(l=>({o,l})))??[];
    return <div className="space-y-2">{files.map(({o,l})=><div key={o.id+l.id} className={box+" flex flex-wrap items-center justify-between gap-2"}><span className="break-words">{l.name}</span><button className={outline} onClick={()=>void download(o,l,token)}>Pobierz plik</button></div>)}</div>;
  }
  if (!q.data?.orders.length) {
    return token ? <p>{q.isLoading ? "Wczytuję…" : "Link jest nieprawidłowy lub wygasł."}</p> : <p>{q.isLoading?"Wczytuję zamówienia…":"Nie masz jeszcze zamówień."}</p>;
  }
  return (
    <div className="mb-5">
      <Orders orders={q.data.orders} token={token} />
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
                checked={m.point} disabled={m.pickup??m.id==="pickup"}
                onChange={(e) => patch(m.id, { point: e.target.checked })}
              />{" "}
              Wymaga punktu odbioru
            </label>
            <label><input type="checkbox" checked={m.pickup??m.id==="pickup"} onChange={e=>patch(m.id,{pickup:e.target.checked,point:false})}/> Odbiór osobisty bez wysyłki</label>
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

async function photo(file:File){
  if(!["image/jpeg","image/png","image/webp"].includes(file.type)||file.size>10*1024*1024)throw new Error("Wybierz JPG, PNG lub WebP do 10 MB.");
  const src=URL.createObjectURL(file);
  try{
    const img=new Image();
    img.src=src;
    await img.decode();
    const scale=Math.min(1,1500/Math.max(img.naturalWidth,img.naturalHeight));
    const canvas=document.createElement("canvas");
    canvas.width=Math.max(1,Math.round(img.naturalWidth*scale));
    canvas.height=Math.max(1,Math.round(img.naturalHeight*scale));
    const ctx=canvas.getContext("2d");
    if(!ctx)throw new Error("Nie udało się przygotować zdjęcia.");
    ctx.fillStyle="white";
    ctx.fillRect(0,0,canvas.width,canvas.height);
    ctx.drawImage(img,0,0,canvas.width,canvas.height);
    const image=canvas.toDataURL("image/jpeg",.85).split(",")[1];
    if(!image||image.length>2100000)throw new Error("Wybierz mniejsze zdjęcie.");
    return image;
  }finally{URL.revokeObjectURL(src)}
}
export function StockEditor({data,selected,close}:{data:Settings;selected:Goods;close:()=>void}){
  const [price,setPrice]=useState(selected.price?String(selected.price/100).replace(".",","):"");
  const [free,freeMode]=useState(selected.price===0&&data.goods.some(g=>g.id===selected.id));
  const isNew=!data.goods.some(g=>g.id===selected.id);
  const qc=useQueryClient();
  const [busy,lock]=useState(false);
  const [error,warn]=useState("");
  const [epoch,reset]=useState(0);

  const [draft,edit]=useState<Settings|null>(()=>isNew?{...data,goods:[...data.goods,selected]}:null);
  const base=draft??data;
  const {goods,placement:places}=base;

  const removed=useRef(new Map<string,Goods>());
  function undo(item:Goods){
    const order=data.goods.map(p=>p.id);
    const index=goods.findIndex(p=>!order.includes(p.id)||order.indexOf(p.id)>order.indexOf(item.id));
    const next=[...goods];
    next.splice(index<0?next.length:index,0,removed.current.get(item.id)??item);
    removed.current.delete(item.id);
    set(next);
  }
  const set=(items:Goods[])=>edit({...base,goods:items});
  const change=(id:string,v:Partial<Goods>)=>set(goods.map(p=>p.id===id?{...p,...v}:p));
  const fail=(e:unknown)=>warn(e instanceof Error?e.message:"Nie udało się zapisać zmian.");
  useEffect(()=>{
    if(!draft)return;
    const pending=(e:BeforeUnloadEvent)=>{e.preventDefault();e.returnValue=true};
    window.addEventListener("beforeunload",pending);
    return ()=>window.removeEventListener("beforeunload",pending);
  },[draft]);
  return <form className={box+" scroll-mt-24"} onSubmit={async e=>{
    e.preventDefault();
    if(busy||!draft)return;
    if(!free&&goods.some(g=>g.id===selected.id)&&(!/^\d{1,6}([.,]\d{1,2})?$/.test(price)||Number(price.replace(",","."))<1||Number(price.replace(",","."))>100000)){warn("Podaj cenę od 1 do 100 000 zł.");return}
    lock(true);warn("");
    try{
      await inventory(base.revision,goods,places);
      await Promise.all(["cart-settings","cart-catalog","library"].map(key=>qc.invalidateQueries({queryKey:[key]})));
      removed.current.clear();edit(null);close();toast.success("Zapisano zmiany w katalogu.");
    }catch(err){fail(err)}finally{lock(false)}
  }}>
    <button className={outline} type="button" disabled={busy} onClick={()=>{if(!draft||confirm("Porzucić zmiany?"))close()}}>← Wróć do listy</button>
    <h2 className="font-display text-2xl text-gold">{isNew?"Nowy produkt fizyczny":"Edycja produktu"}</h2>
    <fieldset key={epoch} disabled={busy} className="min-w-0 space-y-4">
      {goods.filter(g=>g.id===selected.id).map((p) => (
        <div key={p.id} className="grid items-end gap-3 rounded-xl border border-gold/25 bg-background/40 p-4 sm:grid-cols-2 lg:grid-cols-4">
          <ProductOffer value={p} change={v=>change(p.id,v)} price={price} legacy={["d34d94c1-3a39-4540-a991-58ca6082a104","d34d94c1-3a39-4540-a991-58ca6082a105"].includes(p.id)}
            mode={free?"public":"premium"} setMode={m=>{freeMode(m==="public");change(p.id,{price:m==="public"?0:Math.round(Number(price.replace(",","."))*100)})}}
            setPrice={v=>{setPrice(v);change(p.id,{price:Math.round(Number(v.replace(",","."))*100)})}}/>
          <label>
            Nazwa i wariant<input
              className={field}
              required
              minLength={2} maxLength={120} pattern={".*\\S.*\\S.*"} value={p.name}
              onChange={(e) => change(p.id, { name: e.target.value })}
            />
          </label>

          <label>
            {["d34d94c1-3a39-4540-a991-58ca6082a104","d34d94c1-3a39-4540-a991-58ca6082a105"].includes(p.id)?"Plik cyfrowy":"Stan magazynu"}<input
              type="number"
              min={0} max={100000}
              required
              className={field}
              disabled={["d34d94c1-3a39-4540-a991-58ca6082a104","d34d94c1-3a39-4540-a991-58ca6082a105"].includes(p.id)} defaultValue={p.stock}
              onChange={(e) => change(p.id, { stock: Number(e.target.value) })}
            />
          </label>
          <label className="sm:col-span-2">Opis produktu
            <textarea className={field+" py-2"} rows={4} maxLength={3000} value={p.description??""} onChange={e=>change(p.id,{description:e.target.value})}/>
          </label>
          <div className="min-w-0 space-y-2 sm:col-span-2">
            {p.imageUrl&&<img alt={p.name} src={p.imageUrl} className="h-40 w-full rounded-lg object-contain"/>}
            <label className="block">Zdjęcie produktu · JPG, PNG lub WebP do 10 MB
              <input type="file" className="block w-full text-sm" accept="image/jpeg,image/png,image/webp" onChange={async e=>{
                const file=e.target.files?.[0];e.target.value="";
                if(!file)return;
                lock(true);warn("");
                try{change(p.id,await productImage(p.id,await photo(file)));toast.success("Dodano podgląd. Zapisz produkty, aby użyć zdjęcia.");}
                catch(err){fail(err)}finally{lock(false)}
              }}/>
            </label>
            {p.image&&<button type="button" className={outline} onClick={()=>change(p.id,{image:"",imageUrl:""})}>Usuń zdjęcie</button>}
          </div>

          <button type="button" className={outline} onClick={()=>{if(confirm("Usunąć „"+(p.name||"Nowy produkt")+"”? Zatwierdź zmianę przyciskiem „Zapisz produkty”.")){if(isNew){close();return}removed.current.set(p.id,p);set(goods.filter(x=>x.id!==p.id));warn("")}}}>Usuń produkt</button>
          <label className="py-3">
            <input
              type="checkbox"
              checked={p.enabled}
              onChange={(e) => change(p.id, { enabled: e.target.checked })}
            />{" "}
            W ofercie
          </label>
        </div>
      ))}

    </fieldset>
    <div className="sticky bottom-0 flex flex-wrap items-center gap-2 border-t border-border bg-card py-3">
      {data.goods.filter(g=>!goods.some(item=>item.id===g.id)).map(g=><div key={g.id} className="w-full break-words text-sm">Do usunięcia po zapisie · {g.name} <button type="button" className="min-h-11 text-gold underline" disabled={busy} onClick={()=>undo(g)}>Cofnij usunięcie</button></div>)}
      {error&&<p role="alert" className="w-full text-destructive">{error}</p>}
      <button className={gold} type="submit" disabled={busy||!draft}>{busy?"Trwa zapis…":"Zapisz produkty"}</button>
      {draft&&<button className={outline} type="button" disabled={busy} onClick={()=>{if(confirm("Porzucić zmiany w produktach?")){removed.current.clear();edit(null);reset(epoch+1);close();warn("");void qc.invalidateQueries({queryKey:["cart-settings"]})}}}>Porzuć zmiany</button>}
    </div>
  </form>
}
function cleanNumber(v:string){return v.replace(/[\s-]/g,"").replace(/^PL/i,"")}
function cleanPhone(v:string){return v.replace(/[\s-]/g,"").replace(/^\+48/,"")}
function sellerIssues(m:{name:string;address:string;email:string;nip:string;account:string;terms:string},phone:string){
 const errors:Record<string,string>={};
 const n=cleanNumber(m.nip),a=cleanNumber(m.account);
 if(m.name.trim().length<4)errors["name"]="Podaj imię i nazwisko lub nazwę firmy (min. 4 znaki).";
 if(m.address.trim().length<8)errors["address"]="Podaj pełny adres z numerem budynku, kodem i miejscowością (min. 8 znaków).";
 if(!/^[^\s@<>"]+@[^\s@<>]+\.[a-z]{2,}$/i.test(m.email.trim()))errors["email"]="Podaj poprawny e-mail z nazwą i domeną.";
 if(!m.terms.trim())errors["terms"]="Wpisz wersję lub datę opublikowanego regulaminu.";
 if(m.nip.trim()&&!/^\d{10}$/.test(n))errors["nip"]="NIP musi zawierać 10 cyfr. Jeśli Cię nie dotyczy, pozostaw pole puste.";
 else if(n&&(/^0+$/.test(n)||[6,5,7,2,3,4,5,6,7].reduce((s,w,i)=>s+w*Number(n[i]),0)%11!==Number(n[9])))errors["nip"]="NIP ma błędną cyfrę kontrolną. Porównaj wszystkie 10 cyfr z dokumentem.";
 if(!/^\d{26}$/.test(a))errors["account"]="Rachunek musi zawierać 26 cyfr. Wpisano "+a.replace(/\D/g,"").length+" cyfr. Dopuszczalny jest prefiks PL.";
 else if(BigInt(a.slice(2)+"2521"+a.slice(0,2))%BigInt(97)!==BigInt(1))errors["account"]="Nie zgadza się suma kontrolna rachunku. Skopiuj cały numer z bankowości.";
 if(phone.trim()&&!/^\d{9}$/.test(cleanPhone(phone)))errors["blik"]="Wpisz 9 cyfr telefonu BLIK lub wyczyść pole, aby wyłączyć tę metodę.";
 for(const [k,v] of Object.entries(m))if(/(?:\btest\b|fikcyjn|example\.)/i.test(v))errors[k]="Zastąp dane przykładowe rzeczywistymi.";
 return errors;
}
function SalesSetup({data}:{data:Settings}){
 const qc=useQueryClient();
 const fields={name:"Imię i nazwisko lub pełna nazwa firmy",address:"Adres sprzedawcy",email:"E-mail do kontaktu",nip:"NIP (jeśli dotyczy)",account:"Rachunek do przelewów w PLN · 26 cyfr",terms:"Wersja lub data regulaminu sprzedaży",blik:"Przelew BLIK na telefon · 9 cyfr"};
 const limits={name:120,address:180,email:254,nip:24,account:60,terms:60,blik:22};
 const [values,set]=useState({...data.merchant??{name:"",address:"",email:"",nip:"",account:"",terms:""},blik:data.blik||""});
 const [busy,lock]=useState(false),[ack,confirmData]=useState(false),[show,reveal]=useState(!!data.merchant);
 const [message,report]=useState(""),[failed,fail]=useState(false);
 const {blik,...seller}=values;
 const errors=sellerIssues(seller,blik);
 const keys=Object.keys(fields) as (keyof typeof fields)[];
 const invalid=keys.filter(k=>errors[k]);
 async function save(active:boolean){
  if(busy)return;
  reveal(true);fail(true);
  if(active&&(invalid.length||!ack)){
   report(invalid.length?"Popraw pola przed włączeniem sprzedaży. "+invalid.map(k=>fields[k]).join(", "):"Potwierdź poprawność danych poniżej.");
   document.getElementById("seller-"+(invalid[0]||"ack"))?.focus();return;
  }
  if(active&&!confirm("Potwierdzić przyjmowanie zamówień na rachunek kończący się na "+cleanNumber(values.account).slice(-4)+"?"))return;
  if(!active&&data.sales_open&&!confirm("Wstrzymać sprzedaż i zapisać bieżące dane?"))return;
  lock(true);report("");
  try{
   const saved=await merchant({merchant:seller,blik,revision:data.revision,active,ack});
   if(saved.revision!==data.revision+1)throw new Error("Brak potwierdzenia zapisu. Sprawdź stan po odświeżeniu.");
   const msg=active?"Zapisano dane. Sprzedaż jest włączona.":"Zapisano szkic. Sprzedaż jest wyłączona.";
   fail(false);report(msg);toast.success(msg);confirmData(false);
   await Promise.all(["cart-settings","cart-catalog"].map(key=>qc.invalidateQueries({queryKey:[key]})));
  }catch(e){report(e instanceof Error?e.message:"Brak potwierdzenia zapisu. Sprawdź połączenie i odśwież dane.");}
  finally{lock(false)}
 }
 return <form className={box} noValidate onSubmit={e=>{e.preventDefault();void save(data.sales_open)}}>
 <h3 id="sprzedawca" className="scroll-mt-24 font-display text-xl text-gold">Sprzedawca i przelewy</h3>
 <p>{data.sales_open?"Sprzedaż włączona":"Sprzedaż wyłączona · możesz zapisać niepełne dane jako szkic."}</p>
 <div className="grid gap-3 md:grid-cols-2">{keys.map(k=><label key={k} className="min-w-0">{fields[k]}
 <input id={"seller-"+k} className={field+" scroll-mt-32"} disabled={busy} name={k} maxLength={limits[k]} type={k==="email"?"email":"text"} inputMode={k==="blik"?"tel":k==="account"||k==="nip"?"numeric":"text"} value={values[k]} aria-invalid={!!(show&&errors[k])} aria-describedby={"help-"+k} onBlur={()=>reveal(true)} onChange={e=>{set({...values,[k]:e.target.value});report("");confirmData(false)}}/>
 <span id={"help-"+k} className="block text-sm">{show&&errors[k]?<span className="text-red-300">{errors[k]}</span>:k==="address"?"Ulica, numer, kod pocztowy i miejscowość.":k==="blik"?"Puste pole wyłącza BLIK na telefon. Wpłatę potwierdzasz w banku.":""}</span></label>)}</div>
 <label className="block"><input id="seller-ack" type="checkbox" name="ack" checked={ack} disabled={busy} onChange={e=>{confirmData(e.target.checked);report("")}}/> Potwierdzam poprawność rachunku, danych sprzedawcy, cen, metod dostawy i opublikowanych warunków sprzedaży.</label>
 {message&&<p role={failed?"alert":"status"} className={failed?"text-red-300":"text-gold"}>{message}</p>}
 <div className="flex flex-wrap gap-3">
 {!data.sales_open&&<button type="submit" className={outline} disabled={busy}>Zapisz szkic</button>}
 <button type="button" className={gold} disabled={busy} onClick={()=>void save(true)}>{data.sales_open?"Zapisz zmiany":"Zapisz i włącz sprzedaż"}</button>
 {data.sales_open&&<button type="button" className={outline} disabled={busy} onClick={()=>void save(false)}>Zapisz i wstrzymaj sprzedaż</button>}
 </div></form>
}
function Ledger(){
 const [month,select]=useState(new Date().toLocaleDateString("sv-SE",{timeZone:"Europe/Warsaw"}).slice(0,7));
 const [status,report]=useState("");
 const [busy,lock]=useState(false);
 return <div className={box}><h3 className="text-xl text-gold">Ewidencja wpłat i zwrotów</h3>
 <p className="text-sm">Obejmuje operacje od uruchomienia rejestru. Pobierz miesiąc według daty operacji w Polsce.</p>
 <label>Miesiąc<input className={field} type="month" disabled={busy} value={month} onChange={e=>{select(e.target.value);report("")}}/></label>
 <button className={outline} disabled={busy||!month} onClick={async()=>{
 lock(true);report("");
 try{
 const {entries}=await operation("ledger",{month});
 if(!entries?.length){report("Brak operacji w tym miesiącu.");return}
 const rows=entries.map(e=>[e.date,e.ref,e.type==="paid"?"Wpłata":"Zwrot",e.payment,(e.amount/100).toFixed(2).replace(".",","),e.documents||""]);
 const csv=rows.map(row=>row.map((v,i)=>'"'+(i!==4&&/^[=+@\s-]/.test(v)?"'":"")+v.replaceAll('"','""')+'"').join(";")).join("\r\n");
 const url=URL.createObjectURL(new Blob(["\uFEFFData;Zamówienie;Operacja;Metoda;Brutto PLN;Dokumenty\r\n"+csv],{type:"text/csv;charset=utf-8"}));
 const a=document.createElement("a");a.href=url;a.download="TnB-"+month+".csv";a.click();setTimeout(()=>URL.revokeObjectURL(url),20000);
 report("Liczba operacji "+entries.length+" · saldo "+money(entries.reduce((n,e)=>n+e.amount,0)));
 }catch(e){report(e instanceof Error?e.message:"Błąd pobrania ewidencji.")}finally{lock(false)}
 }}>Pobierz ewidencję CSV</button><p role="status">{status}</p></div>
}
function Taxes({data}:{data:Settings}){
 const {save,waiting,problem}=useOfficeAction();
 const cfg=data.billing_config;
 const products=[...data.goods,...(data.books||[]).map(b=>({id:b.id,name:b.title})),{id:"shipping",name:"Dostawa płatna"}];
 return <details className={box} id="dokumenty">
 <summary className="text-gold cursor-pointer">Dokumenty i VAT · automatyczne faktury imienne {cfg?.enabled?"włączone":"wyłączone"}</summary>
 <form className="space-y-3" onSubmit={e=>{e.preventDefault();const fd=new FormData(e.currentTarget);
 const enabled=fd.has("enabled");
 if(enabled&&!confirm("Potwierdzasz stawki i stosowanie daty wpłaty jako daty sprzedaży dla nowych faktur imiennych?"))return;
 void save("taxSetup",{revision:data.revision,enabled,basis:String(fd.get("basis")||""),rates:Object.fromEntries(products.map(p=>[p.id,fd.get(p.id)]))})}}>
 <p>Wybierz stawki dla produktów i dostawy. Brak stawki na dowolnej pozycji oznacza ręczne wystawienie całej faktury. Ustawienia obowiązują dla nowych zamówień.</p>
 <div className="grid gap-3 md:grid-cols-2">{products.map(p=><label key={p.id} className="min-w-0 break-words">{p.name}<select name={p.id} className={field} defaultValue={cfg?.rates?.[p.id]||""}>
 <option value="">Weryfikacja ręczna</option>{["23","8","5","0","zw"].map(r=><option key={r} value={r}>{r==="zw"?"Zwolnienie":r+"%"}</option>)}</select></label>)}</div>
 <label className="block">Podstawa zwolnienia dla pozycji zw.<input className={field} name="basis" maxLength={200} defaultValue={cfg?.basis||""}/></label>
 <label className="block"><input type="checkbox" name="enabled" defaultChecked={!!cfg?.enabled}/> Wystawiaj faktury imienne po wpłacie. Data sprzedaży będzie datą wpłaty.</label>
 <p className="text-sm">Potwierdzenia niefiskalne i projekty dla firm powstają w TnB po zapłacie. Nie są przekazywane do zewnętrznych systemów.</p>
 {problem&&<p role="alert" className="text-red-300">{problem}</p>}
 <button className={gold} disabled={waiting}>Zapisz ustawienia dokumentów</button></form></details>
}
export function DeliveryAdmin({products}:{products?:(data:Settings)=>import("react").ReactNode}={}) {
  const { user } = useAuth();
  const [record, focus] = useState(() => location.hash.match(/^#sprzedaz-([0-9a-f-]{36})$/)?.[1]);
  const q = useQuery({
    queryKey: ["cart-settings", user?.id, record],
    queryFn: () => settings(record),
    retry: false,
    gcTime: 0,
  });
  const data = q.data;
  useEffect(() => {
    if (data && location.hash) {
      document.getElementById(record ? "sprzedaz-" + record : location.hash.slice(1))?.scrollIntoView();
    }
  }, [record, data]);
  return (
    <section id="sprzedaz" className="scroll-mt-28 space-y-5">
      <h2 className="font-display text-2xl">Sprzedaż i rozliczenia</h2>
      {q.error && <p role="alert">{q.error.message} <button className={outline} onClick={() => void q.refetch()}>Ponów odczyt</button></p>}
      {q.isLoading && <p>Wczytuję…</p>}
      {data && (
        <>
          <p className="text-gold">
            {data.sales_open
              ? "Sprzedaż aktywna"
              : "Sprzedaż zamknięta · bezpłatne materiały pozostają dostępne"}
          </p>
          <nav aria-label="Obsługa sprzedaży" className="flex flex-wrap gap-2">
           <a className={outline} href="#ostatnie-zamowienia" onClick={()=>document.getElementById("ostatnie-zamowienia")?.setAttribute("open","")}>Zamówienia i wysyłka</a>
           <a className={outline} href="#magazyn">Produkty i magazyn</a> <a className={outline} href="#sprzedawca">Sprzedawca</a>
           <a className={outline} href="#dokumenty">Dokumenty i VAT</a><a className={outline} href="#operatorzy">Operatorzy</a><a className={outline} href="#dostawy">Dostawy</a>
          </nav>
          <div id="magazyn" className="scroll-mt-24">{products?.(data)}</div>
          <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
            {Object.entries({
              pending: "Do zapłaty",
              paid: "Wpływy",
              returns: "Zwroty",
              balance: "Wpływy po zwrotach",
            }).map(([k, label]) => (
              <div key={k} className={box}>
                {label}
                <b className="block">{money(data.totals[k as keyof Settings["totals"]])}</b>
              </div>
            ))}
          </div>
          <Ledger/>
          <Taxes key={data.revision} data={data}/>
          <button className={outline} onClick={()=>exportOrders(data.orders)}>Eksport CSV · widoczne zamówienia ({data.orders.length}, maks. 200)</button>
          <details
            open={!!record||location.hash==="#ostatnie-zamowienia"}
            className={box + " scroll-mt-28"}
            id={record ? "sprzedaz-" + record : "ostatnie-zamowienia"}
          >
            <summary className="cursor-pointer font-semibold text-gold">
              {record ? "Szczegóły zamówienia" : "Ostatnie zamówienia (" + data.orders.length + ")"}
            </summary>
            <button className={outline} onClick={() => void q.refetch()}>Odśwież</button>
            {record && (
              <button
                className={outline}
                onClick={() => {
                  window.history.replaceState(window.history.state, "", "#sprzedaz");
                  focus(undefined);
                }}
              >
                Wszystkie ostatnie
              </button>
            )}
            {!data.orders.length && <p>Brak zamówień.</p>}
            <Orders orders={data.orders} office />
          </details>
          <div className="scroll-mt-28" id="operatorzy"><h3 className="font-display text-2xl">Płatności online</h3><p className="mb-3 text-sm">Wpisz dane produkcyjne. Klucze są przechowywane w sejfie na serwerze. BLIK na telefon ustawisz przy rachunku sprzedawcy.</p>
          <div className="grid gap-4 md:grid-cols-2">{["payu","p24"].map(g=><Operator key={g} g={g} data={data}/>)}</div></div>

          <InPostPanel data={data} />
          <SalesSetup key={JSON.stringify([data.merchant,data.blik,data.sales_open])} data={data} />
          <div className={box} id="dostawy">
            <h3 className="font-display text-xl">Dostawa w Polsce</h3>
            <p>
              Opłata za całe zamówienie. Wpisz 0 dla darmowej dostawy. Wyłączenie wszystkich metod blokuje
              zamawianie produktów fizycznych.
            </p>
            <Editor key={data.revision} revision={data.revision} initial={data.methods} />
          </div>
        </>
      )}
    </section>
  );
}

