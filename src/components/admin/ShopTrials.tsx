import { adminLibraryCoverUrl } from "@/lib/api/library";
import { type FormEvent, useEffect, useState } from "react";
import { type Order, type Product, type Seller, trial, trialBookUrl, type Trials } from "@/lib/api/trials";
import { ChartColumn, ClipboardList, Landmark, Package, ShoppingBag, Wallet } from "lucide-react";

const money = (n: number) => (n / 100).toLocaleString("pl-PL", { style: "currency", currency: "PLN" });
const areas = ["Nieodpłatna", "Odpłatna", "Gospodarcza"];
const titles = ["Fundacja", "Produkty", "Koszyk", "Zamówienia", "Płatności", "Raport"];
const icons = [Landmark, Package, ShoppingBag, ClipboardList, Wallet, ChartColumn];
const methods = ["Przelew", "BLIK", "PayU", "Stripe", "PayPal"];
const box = "min-w-0 space-y-3 rounded-xl border border-border bg-card p-4";
const btn =
  "inline-flex min-h-11 items-center justify-center gap-2 rounded-lg border border-border px-3 py-2 text-sm hover:border-gold disabled:opacity-50";
const primary = btn + " bg-gold font-semibold text-black";
const input = "mt-1 block min-h-11 w-full min-w-0 rounded-lg border border-border bg-background px-3 text-base";
const blank: Product = {
  name: "",
  kind: "PDF",
  price: 0,
  stock: 0,
  variant: "",
  activity: "Nieodpłatna",
  id: "",
  enabled: true,
};
const fields: Record<keyof Seller, string> = {
  name: "Nazwa fundacji",
  address: "Adres siedziby",
  email: "E-mail",
  krs: "KRS",
  nip: "NIP",
  regon: "REGON",
  account: "Numer rachunku (26 cyfr)",
};
const names = Object.keys(fields) as (keyof Seller)[];
function download(blob: Blob, name: string) {
  const url = URL.createObjectURL(blob), a = document.createElement("a");
  a.href = url;
  a.download = name;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 60000);
}
const winAnsi = new TextDecoder("windows-1252").decode(Uint8Array.from({ length: 256 }, (_, i) => i));
function pdf(o: Order) {
  const hex = (s: string) =>
    Array.from(s, (c) => {
      const b = winAnsi.indexOf(c);
      if (b < 0) throw new Error("Nie można pobrać PDF.");
      return b.toString(16).padStart(2, "0");
    }).join("");
  const lines = [
    "TnB   /   TEST PDF",
    o.number,
    "Przykladowy material do testu dostawy.",
    "Pytanie na dzis: co chcesz zrobic razem z dzieckiem?",
    "Plik testowy. Bez wartosci handlowej.",
  ];
  let content = "";
  lines.forEach((line, i) => { content += `BT /F1 12 Tf 50 ${790 - i * 18} Td <${hex(line)}> Tj ET\n`; });
  const objs = [
    "<< /Type /Catalog /Pages 2 0 R >>",
    "<< /Type /Pages /Kids [3 0 R] /Count 1 >>",
    "<< /Type /Page /Parent 2 0 R /MediaBox [0 0 595 842] /Contents 4 0 R /Resources << /Font << /F1 5 0 R >> >> >>",
    `<< /Length ${content.length} >>\nstream\n${content}endstream`,
    "<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica /Encoding /WinAnsiEncoding >>",
  ];
  let pdfStr = "%PDF-1.4\n";
  const offsets: number[] = [];
  for (let i = 0; i < objs.length; i++) { offsets.push(pdfStr.length); pdfStr += `${i + 1} 0 obj\n${objs[i]}\nendobj\n`; }
  const xref = pdfStr.length;
  pdfStr += `xref\n0 ${objs.length + 1}\n0000000000 65535 f \n`;
  for (const off of offsets) pdfStr += `${String(off).padStart(10, "0")} 00000 n \n`;
  pdfStr += `trailer\n<< /Size ${objs.length + 1} /Root 1 0 R >>\nstartxref\n${xref}\n%%EOF`;
  download(new Blob([pdfStr], { type: "application/pdf" }), o.number + ".pdf");
}
function receipt(o: Order) {
  download(
    new Blob([
      [
        "TEST TnB • To nie jest faktura ani dowód zapłaty",
        o.number,
        o.date,
        o.seller.name,
        o.seller.address,
        ...o.lines.map((l) => l.name + " × " + l.qty + " · " + money(l.price * l.qty)),
        o.shipping + " · " + money(o.fee),
        "Rabat " + money(o.discount),
        "Razem " + money(o.total),
        o.method,
        o.status,
        ...o.history,
      ].join("\n"),
    ], { type: "text/plain;charset=utf-8" }),
    o.number + ".txt",
  );
}
const books: Record<string, string> = {
  "6a8957cd-2933-4a66-af93-2ade1fc20927": "O życiu na własnych zasadach i presji cudzych oczekiwań.",
  "3eaee90b-377c-45e3-9044-cfd78e134334": "Siedem pomysłów na kwadrans z dzieckiem. Bez zakupów i bez ekranów.",
  "51df57e7-e799-4682-ab60-3bcf74d72ec0": "Karty pracy dla ojca. Jak wrócić do rozmowy, przeprosić i ustalić kolejny krok."
};

function BookCover({ id }: { id: string }) {
  const [url, setUrl] = useState<string | null>(null);
  useEffect(() => {
    let alive = true;
    adminLibraryCoverUrl({ data: { id } }).then(r => {
      if (alive) setUrl(r.url);
    }).catch(() => {});
    return () => { alive = false; };
  }, [id]);
  return url ? <img alt="" src={url} className="mx-auto h-44 max-w-full object-contain" />
    : <span className="text-xs tracking-widest text-gold">TnB · PDF</span>;
}

export function ShopTrials({ library = false, itemId }: { library?: boolean; itemId?: string } = {}) {
  const [data, set] = useState<Trials>(),
    [busy, lock] = useState(false),
    [error, fail] = useState(""),
    [message, tell] = useState("");
  const [page, go] = useState(library ? 1 : 0),
    [draft, setDraft] = useState(false),
    [edit, setEdit] = useState<Product | null>(null);
  const [cart, fill] = useState<Record<string, number>>({}),
    [code, coupon] = useState(""),
    [method, pay] = useState("Przelew"),
    [shipping, ship] = useState("Odbiór"),
    [sandbox, external] = useState(false);
  const [filter, search] = useState("");
  useEffect(() => {
    let alive = true;
    trial({ op: "read" }).then((d) => {
      if (alive) set(d);
    }).catch((e) => {
      if (alive) fail(e.message);
    });
    return () => {
      alive = false;
    };
  }, []);
  function tab(i: number) {
    go(i);
    if (library) document.getElementById("proby")?.scrollIntoView({ block: "start" });
    fail("");
    tell("");
    search("");
  }
  async function save(action: Record<string, unknown>, after?: () => void) {
    if (busy || !data) return;
    lock(true);
    fail("");
    tell("");
    try {
      const next = await trial({ revision: data.revision, action });
      set(next);
      after?.();
      tell("Zapisano w strefie testów.");
    } catch (e) {
      fail(e instanceof Error ? e.message : "Błąd zapisu");
    } finally {
      lock(false);
    }
  }
  if (!data) return <p role="status">{error || "Wczytuję strefę testów…"}</p>;
  const { seller, products, orders } = data.state;
  const chosen = products.filter((p) => p.enabled && cart[p.id]).map((p) => ({ ...p, qty: cart[p.id] || 0 }));
  const digital = chosen.some((p) => ["PDF", "Pakiet"].includes(p.kind)),
    physical = chosen.some((p) => p.kind !== "PDF");
  const sum = chosen.reduce((n, p) => n + p.qty * p.price, 0),
    fee = !physical || shipping === "Odbiór" ? 0 : shipping === "Kurier" ? 1999 : 1599;
  const discount = code === data.state.code ? Math.round(sum * data.state.percent / 100) : 0,
    total = sum + fee - discount;
  const available = !!data.ready[method] && total > 0;
  const profile = draft ? data.state.draft : seller;
  const paid = orders.filter((o) => o.paid);
  function sellerSave(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const f = new FormData(e.currentTarget);
    void save({
      op: "profile",
      draft,
      seller: Object.fromEntries(names.map((k) => [k, String(f.get(k) || "").trim()])),
    });
  }
  function itemSave(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (!edit) return;
    const f = new FormData(e.currentTarget);
    void save({
      op: "product",
      id: edit.id || undefined,
      item: {
        ...edit,
        name: f.get("name"),
        variant: f.get("variant"),
        stock: Number(f.get("stock")),
        price: edit.activity === areas[0] ? 0 : Math.round(Number(f.get("price")) * 100),
        enabled: f.has("enabled"),
      },
    }, () => {
      setEdit(null);
      fill({});
    });
  }
  function checkout(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const f = new FormData(e.currentTarget);
    void save({
      op: "checkout",
      cart: chosen.map(({ id, qty }) => ({ id, qty })),
      terms: f.has("terms"),
      instant: f.has("instant"),
      method,
      shipping,
      code,
      sandbox: sandbox && available,
    }, () => {
      fill({});
      coupon("");
      external(false);
      tab(3);
    });
  }
  return (
    <section id="proby" className="scroll-mt-32 mb-6 space-y-4 rounded-2xl border border-gold/40 p-3 sm:p-5">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 className="font-display text-2xl">{library ? "E-booki do kupienia" : "Sprzedaż fundacji"}</h2>
        <strong className="rounded-full bg-admin-hover px-3 py-2 text-xs text-gold">TYLKO TESTY · PLN</strong>
      </div>
      <p className="text-sm text-muted-foreground">
        Dane próbne pozostają w tej strefie. Bez pobierania pieniędzy, wysyłki do klientów i zmian w publicznej
        ofercie.
      </p>
      <fieldset disabled={busy} className="min-w-0 space-y-4">
        <div className={library ? "flex flex-wrap gap-2" : "grid grid-cols-2 gap-2 sm:grid-cols-3 2xl:grid-cols-6"}>
          {icons.map((Icon, i) => library && (i < 1 || i > 3) ? null : (
            <button
              type="button"
              className={page === i ? primary : btn}
              key={i}
              aria-pressed={page === i}
              onClick={() => tab(i)}
            >
              <Icon aria-hidden className="size-4 shrink-0" />
              {library && i === 1 ? "E-booki" : titles[i]}
              {i === 2 && chosen.length ? " (" + chosen.length + ")" : ""}
            </button>
          ))}
        </div>
        {page === 0 && (
          <div className={box}>
            <div className="flex flex-wrap gap-2">
              <button className={!draft ? primary : btn} onClick={() => setDraft(false)}>Dane testowe</button>
              <button className={draft ? primary : btn} onClick={() => setDraft(true)}>
                Dane docelowe · szkic
              </button>
            </div>
            <p className="text-sm">
              {draft
                ? "Pola na dane po rejestracji. Zapis nie uruchamia sprzedaży. Wpisz numery bez spacji."
                : "Fikcyjny sprzedawca. Numery zerowe są zablokowane. Dane docelowe wpiszesz w osobnej zakładce."}
            </p>
            <form key={String(draft)} onSubmit={sellerSave} className="grid gap-3 md:grid-cols-2">
              {names.map((k) => (
                <label key={k} className="min-w-0 text-sm">
                  {fields[k]}
                  <input
                    className={input}
                    name={k}
                    defaultValue={profile?.[k] || ""}
                    required
                    maxLength={120}
                    type={k === "email" ? "email" : "text"}
                    readOnly={!draft && k !== "name" && k !== "address"}
                    pattern={k === "regon"
                      ? "[0-9]{9}([0-9]{5})?"
                      : k === "account"
                      ? "[0-9]{26}"
                      : k === "krs" || k === "nip"
                      ? "[0-9]{10}"
                      : undefined}
                  />
                </label>
              ))}
              <button className={primary}>{draft ? "Zapisz szkic danych" : "Zapisz profil testowy"}</button>
            </form>
            <p className="text-sm text-muted-foreground">
              Rodzaj działalności wybierasz dla każdej pozycji w Produktach. Raport pokazuje wyniki osobno.
              Klasyfikacja jest przykładowa.
            </p>
            <button className={btn} onClick={() => tab(1)}>Przejdź do produktów →</button>
          </div>
        )}
        {library && page === 1 && (
          <div className={itemId ? "" : "grid gap-4 md:grid-cols-3"}>
            {products.filter(p => p.enabled && books[p.id] && (!itemId || itemId === p.id)).map(p => (
              <article key={p.id} className={box + " flex flex-col"}>
                <BookCover id={p.id} />
                <h3 className="font-display text-xl">{p.name}</h3>
                <p className="grow text-sm text-muted-foreground">{books[p.id]}</p>
                <b className="text-gold">{money(p.price)} · PDF</b>
                <button className={primary} onClick={() => {
                  fill({ ...cart, [p.id]: 1 });
                  tab(2);
                }}>{cart[p.id] ? "Zobacz koszyk" : "Kup testowo"}</button>
              </article>
            ))}
            {!products.some(p => p.enabled && books[p.id] && (!itemId || itemId === p.id)) &&
              <p>Włącz produkt w panelu testów sprzedaży.</p>}
          </div>
        )}
        {!library && page === 1 && (
          <>
            <button className={primary} onClick={() => setEdit(blank)}>+ Dodaj produkt</button>
            {edit && (
              <form key={edit.id} onSubmit={itemSave} className={box + " grid gap-2 md:grid-cols-2"}>
                <label>
                  Nazwa<input name="name" className={input} required defaultValue={edit.name} maxLength={120} />
                </label>
                <label>
                  Wariant / rozmiar<input
                    name="variant"
                    className={input}
                    defaultValue={edit.variant}
                    maxLength={60}
                  />
                </label>
                <label>
                  Rodzaj<select
                    className={input}
                    disabled={!!edit.id}
                    value={edit.kind}
                    onChange={(e) => setEdit({ ...edit, kind: e.target.value })}
                  >
                    {["PDF", "Książka", "Gadżet", "Pakiet"].map((t) => <option key={t}>{t}</option>)}
                  </select>
                </label>
                <label>
                  Działalność<select
                    className={input}
                    value={edit.activity}
                    onChange={(e) => setEdit({ ...edit, activity: e.target.value })}
                  >
                    {areas.map((t) => <option key={t}>{t}</option>)}
                  </select>
                </label>
                {edit.activity !== areas[0] && (
                  <label>
                    Cena w zł<input
                      className={input}
                      name="price"
                      type="number"
                      step="0.01"
                      min="0.01"
                      max="10000"
                      required
                      defaultValue={edit.price / 100}
                    />
                  </label>
                )}
                {edit.kind !== "PDF" && (
                  <label>
                    Dostępne sztuki<input
                      name="stock"
                      className={input}
                      type="number"
                      min="0"
                      max="10000"
                      required
                      defaultValue={edit.stock}
                    />
                  </label>
                )}
                <label>
                  <input name="enabled" type="checkbox" defaultChecked={edit.enabled} /> W ofercie próbnej
                </label>
                <div className="flex flex-wrap gap-2">
                  <button className={primary}>Zapisz produkt</button>
                  <button type="button" className={btn} onClick={() => setEdit(null)}>Anuluj</button>
                </div>
                <p className="text-xs text-muted-foreground">
                  Zapis czyści bieżący koszyk. Pakiet obejmuje jedną przesyłkę i plik próbny.
                </p>
              </form>
            )}
            <div className="grid gap-3 xl:grid-cols-2">
              {products.map((p) => (
                <article key={p.id} className={box + " break-words"}>
                  <p className="text-xs text-gold">{p.kind} · {p.activity} {p.enabled ? "" : " · Ukryty"}</p>
                  <h3 className="font-semibold">{p.name} {p.variant}</h3>
                  <p>{money(p.price)} · {p.kind === "PDF" ? "Plik próbny" : p.stock + " szt. dostępnych"}</p>
                  <div className="flex flex-wrap gap-2">
                    <button
                      className={btn}
                      onClick={() => setEdit(p)}
                    >
                      Edytuj
                    </button>
                    <button
                      className={primary}
                      disabled={!p.enabled || p.kind !== "PDF" && !p.stock}
                      onClick={() => {
                        fill({ ...cart, [p.id]: 1 });
                        tab(2);
                      }}
                    >
                      {cart[p.id] ? "Zobacz koszyk" : "Do koszyka"}
                    </button>
                  </div>
                </article>
              ))}
            </div>
            <form
              className={box}
              onSubmit={(e) => {
                e.preventDefault();
                const f = new FormData(e.currentTarget);
                void save({
                  op: "discount",
                  code: String(f.get("code")).toUpperCase(),
                  percent: Number(f.get("percent")),
                });
              }}
            >
              <h3>Kod rabatowy w próbach</h3>
              <label>
                Kod<input
                  className={input}
                  name="code"
                  defaultValue={data.state.code}
                  required
                  pattern="[A-Za-z0-9]{3,18}"
                />
              </label>
              <label>
                Rabat w %<input
                  className={input}
                  type="number"
                  required
                  name="percent"
                  min="1"
                  max="90"
                  defaultValue={data.state.percent}
                />
              </label>
              <button className={btn}>Zapisz rabat</button>
            </form>
          </>
        )}
        {page === 2 && (
          <form className={box} onSubmit={checkout}>
            <button type="button" className={btn} onClick={() => tab(1)}>← Wybierz produkty</button>
            {!chosen.length ? <p>Koszyk jest pusty.</p> : (
              <>
                {chosen.map((p) => (
                  <div key={p.id} className="flex flex-wrap items-center gap-3 border-b border-border py-2">
                    <span className="min-w-0 flex-1 break-words">{p.name} {p.variant}</span>
                    <select
                      aria-label={"Ilość " + p.name}
                      className="min-h-11 rounded-lg bg-background px-2"
                      value={p.qty}
                      onChange={(e) =>
                        fill({ ...cart, [p.id]: Number(e.target.value) })}
                    >
                      {Array.from(
                        { length: p.kind === "PDF" ? 1 : Math.min(20, p.stock) },
                        (_, i) => <option key={i}>{i + 1}</option>,
                      )}
                    </select>
                    {money(p.qty * p.price)}
                    <button
                      type="button"
                      className={btn}
                      onClick={() =>
                        fill({ ...cart, [p.id]: 0 })}
                    >
                      Usuń
                    </button>
                  </div>
                ))}
                {physical && (
                  <label className="block">
                    Dostawa próbna<select
                      className={input}
                      value={shipping}
                      onChange={(e) => ship(e.target.value)}
                    >
                      <option value="Odbiór">Odbiór osobisty · bezpłatnie</option>
                      <option value="Paczkomat">Paczkomat TEST01 · 15,99 zł</option>
                      <option value="Kurier">Kurier · ul. Przykładowa 0 · 19,99 zł</option>
                    </select>
                  </label>
                )}
                <label className="block">
                  Kod rabatowy<input
                    className={input}
                    placeholder={data.state.code}
                    value={code}
                    onChange={(e) => coupon(e.target.value.trim().toUpperCase())}
                  />
                </label>
                <p>Rabat {money(discount)} · Dostawa {money(fee)}</p>
                <p className="text-xl text-gold">Razem {money(total)}</p>
                {total > 0 && (
                  <>
                    <label className="block">
                      Płatność<select
                        className={input}
                        value={method}
                        onChange={(e) => {
                          pay(e.target.value);
                          external(false);
                        }}
                      >
                        {methods.map((m) => <option key={m}>{m}</option>)}
                      </select>
                    </label>
                    {available
                      ? (
                        <label className="block">
                          <input type="checkbox" checked={sandbox} onChange={(e) => external(e.target.checked)} />
                          {" "}
                          Użyj środowiska testowego operatora zamiast symulacji
                        </label>
                      )
                      : (
                        <p className="text-sm">
                          Symulacja bez kontaktu z bankiem. {method === "BLIK" ? "Kod nie jest potrzebny." : ""}
                        </p>
                      )}
                  </>
                )}
                <label className="block">
                  <input required type="checkbox" name="terms" />{" "}
                  Akceptuję warunki próby bez płatności rzeczywistej.
                </label>
                {digital && (
                  <label className="block">
                    <input required type="checkbox" name="instant" />{" "}
                    Chcę od razu otrzymać próbny PDF po potwierdzeniu.
                  </label>
                )}
                <button className={primary}>Złóż zamówienie testowe</button>
              </>
            )}
          </form>
        )}
        {page === 3 && (
          <>
            <input
              className={input}
              aria-label="Filtr zamówień"
              placeholder="Numer, produkt lub status"
              value={filter}
              onChange={(e) => search(e.target.value)}
            />
            {!orders.length && <p>Brak prób. Wybierz produkt i przejdź do koszyka.</p>}
            {orders.filter((o) =>
              [o.number, o.status, ...o.lines.map((l) => l.name)].join(" ").toLowerCase().includes(
                filter.toLowerCase(),
              )
            ).map((o) => {
              const action = (event: string, label = event) => (
                <button
                  key={event}
                  className={btn}
                  onClick={() => {
                    if (
                      !["Anulowanie", "Zwrot"].includes(event) ||
                      confirm("Przywrócić stan magazynu i wyłączyć dostęp w tej próbie?")
                    ) void save({ op: "action", event, id: o.id });
                  }}
                >
                  {label}
                </button>
              );
              return (
                <article className={box + " break-words"} key={o.id}>
                  <div className="flex flex-wrap justify-between gap-2">
                    <b>{o.number} · {money(o.total)}</b>
                    <span className="text-gold">{o.status}</span>
                  </div>
                  <p>{o.lines.map((l) => l.qty + " × " + l.name + " " + l.variant).join(", ")}</p>
                  <p className="text-sm text-muted-foreground">
                    {o.method} · {o.sandbox ? "Sandbox operatora" : "Symulacja"} · {o.shipping}
                  </p>
                  {o.status === "Oczekuje" && o.method === "Przelew" && (
                    <p>Tytuł przelewu {o.number}. Nie przelewaj pieniędzy. Potwierdź wpłatę poniżej.</p>
                  )}
                  <div className="flex flex-wrap gap-2">
                    {o.status === "Oczekuje" && (
                      <>
                        {o.sandbox
                          ? (
                            <>
                              <a className={primary} target="_blank" rel="noopener noreferrer" href={o.url}>
                                Otwórz sandbox
                              </a>
                              {action("Sprawdź", "Sprawdź i rozlicz w sandbox")}
                            </>
                          )
                          : (
                            <>
                              {action("Wpłata", "Potwierdź wpłatę testową")}
                              {action("Odrzucenie", "Odrzuć płatność")}
                            </>
                          )}
                        {action("Anulowanie")}
                      </>
                    )}
                    {o.paid && (
                      <>
                        {o.lines.filter(l => l.kind === "PDF" && books[l.id]).map(l => (
                          <button key={l.id} className={primary} onClick={() => {
                            void trialBookUrl(o.id, l.id).then(url => window.location.assign(url))
                              .catch(err => fail(err.message));
                          }}>Pobierz PDF · {l.name}</button>
                        ))}
                        {o.digital && o.lines.some(l => l.kind === "Pakiet" || (l.kind === "PDF" && !books[l.id])) && (
                          <button
                            className={primary}
                            onClick={() => { try { pdf(o); } catch { fail("Nie można pobrać PDF."); } }}
                          >
                            Pobierz próbny PDF
                          </button>
                        )}
                        {o.physical && o.status === "Przyjęte" && action("Przygotowanie", "Spakuj")}
                        {o.status === "Przygotowanie" &&
                          action("Wysyłka", o.shipping === "Odbiór" ? "Gotowe do odbioru" : "Nadaj próbnie")}
                        {o.status === "Wysyłka" && action("Odbiór", "Potwierdź odbiór")}
                        {action("Reklamacja", "Zgłoś reklamację")}
                        {action("Zwrot", "Symuluj pełny zwrot")}
                      </>
                    )}
                    <button className={btn} onClick={() => receipt(o)}>Pobierz podsumowanie</button>
                  </div>
                  <details>
                    <summary className="cursor-pointer py-2">Historia i podgląd wiadomości</summary>
                    <p className="mb-2">
                      {o.seller.name} · {o.number} ·{" "}
                      {o.paid
                        ? "Zamówienie przyjęte. " + (o.digital ? "PDF dostępny w zamówieniu." : "")
                        : o.status} {o.status === "Wysyłka" ? "TEST-PACZKA-" + o.number : ""} · Bez wysyłki e-mail
                    </p>
                    {o.history.map((h, i) => <p key={i} className="text-sm">{h}</p>)}
                  </details>
                </article>
              );
            })}
          </>
        )}
        {page === 4 && (
          <div className={box}>
            <h3>Metody próbne</h3>
            <p className="text-sm">
              Wszystkie można symulować. Po dodaniu kluczy testowych w sekretach serwera Stripe, PayPal i PayU
              pozwolą też przejść do własnej bramki testowej. Nie wpisuj kluczy w tym panelu.
            </p>
            {methods.map((m) => (
              <p key={m} className="flex flex-wrap justify-between gap-1 border-b border-border py-2">
                <b>{m}</b>
                <span>
                  {data.ready[m]
                    ? "Klucze testowe ustawione"
                    : m === "BLIK"
                    ? "Symulacja · osobny wybór w PayU zależy od konta"
                    : m === "Przelew"
                    ? "Ręczne potwierdzenie próbne"
                    : "Symulacja · brak kluczy testowych"}
                </span>
              </p>
            ))}
            <p className="text-sm">
              Po powrocie z bramki otwórz Zamówienia i wybierz „Sprawdź i rozlicz w sandbox”. Przycisk zwrotu
              zmienia wyłącznie stan w TnB.
            </p>
          </div>
        )}
        {page === 5 && (
          <div className={box}>
            <h3>Podsumowanie prób · bez zwrotów i dostaw</h3>
            {areas.map((a) => {
              const lines = paid.flatMap((o) => o.lines.filter((l) => l.activity === a));
              return (
                <p className="border-b border-border py-2" key={a}>
                  {a} · {lines.reduce((n, l) => n + l.qty, 0)} szt. · przed rabatem{" "}
                  {money(lines.reduce((n, l) => n + l.qty * l.price, 0))}
                </p>
              );
            })}
            <p>Rabaty {money(paid.reduce((n, o) => n + o.discount, 0))}</p>
            <b>Po rabatach {money(paid.reduce((n, o) => n + o.total - o.fee, 0))}</b>
            <p>Dostawy {money(paid.reduce((n, o) => n + o.fee, 0))}</p>
            <button
              className={btn}
              onClick={() =>
                download(
                  new Blob([
                    "\uFEFFNumer;Status;Razem_gr;Dostawa_gr;Rabat_gr;Metoda\n" +
                    orders.map((o) => [o.number, o.status, o.total, o.fee, o.discount, o.method].join(";")).join(
                      "\n",
                    ),
                  ], { type: "text/csv" }),
                  "TnB-proby.csv",
                )}
            >
              Eksport prób CSV
            </button>
          </div>
        )}
      </fieldset>
      <div className="sticky bottom-2 rounded-lg bg-background text-sm" role="status">
        {busy
          ? "Zapisywanie…"
          : error
          ? <p role="alert" className="p-3 text-red-400">{error}</p>
          : message && <p className="p-3 text-gold">{message}</p>}
      </div>
    </section>
  );
}
