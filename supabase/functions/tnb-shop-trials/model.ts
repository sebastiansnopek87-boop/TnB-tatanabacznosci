import { z } from "npm:zod@3.25.76";
const name = z.string().trim().min(1).max(120);
const product = z.object({
  name,
  kind: z.enum(["PDF", "Książka", "Gadżet", "Pakiet"]),
  activity: z.enum(["Nieodpłatna", "Odpłatna", "Gospodarcza"]),
  price: z.number().int().min(0).max(1000000),
  stock: z.number().int().min(0).max(10000),
  variant: z.string().trim().max(60),
  enabled: z.boolean(),
}).refine((p) => (p.activity === "Nieodpłatna") === (p.price === 0));
const profile = z.object({
  name,
  address: name,
  email: z.string().email().max(120),
  nip: z.string().regex(/^\d{10}$/),
  krs: z.string().regex(/^\d{10}$/),
  regon: z.string().regex(/^\d{9}(\d{5})?$/),
  account: z.string().regex(/^\d{26}$/),
});
const line = z.object({ id: name, qty: z.number().int().min(1).max(20) });
const id = z.string().uuid();
const actions = z.discriminatedUnion("op", [
  z.object({ op: z.literal("product"), item: product, id: name.optional() }),
  z.object({ op: z.literal("profile"), seller: profile, draft: z.boolean() }),
  z.object({
    op: z.literal("discount"),
    code: z.string().regex(/^[A-Z0-9]{3,18}$/),
    percent: z.number().int().min(1).max(90),
  }),
  z.object({
    op: z.literal("checkout"),
    cart: z.array(line).min(1).max(30),
    terms: z.literal(true),
    instant: z.boolean(),
    method: z.enum(["Przelew", "BLIK", "PayU", "Stripe", "PayPal"]),
    shipping: z.enum(["Odbiór", "Paczkomat", "Kurier"]),
    code: z.string().max(18),
    sandbox: z.boolean(),
  }),
  z.object({
    op: z.literal("action"),
    event: z.enum([
      "Wpłata",
      "Odrzucenie",
      "Anulowanie",
      "Sprawdź",
      "Przygotowanie",
      "Wysyłka",
      "Odbiór",
      "Reklamacja",
      "Zwrot",
      "Ponów dostęp",
    ]),
    id,
  }),
]);
export const command = z.object({ revision: z.number().int().nonnegative(), action: actions });
export type Command = z.infer<typeof actions>;
type Product = z.infer<typeof product> & { id: string };
type Seller = z.infer<typeof profile>;
export const seed: Seller = {
  name: "Fundacja Tata na Baczności • TEST",
  address: "ul. Przykładowa 0, 00-000 Miasto Testowe",
  email: "fundacja@example.invalid",
  nip: "0000000000",
  regon: "000000000",
  krs: "0000000000",
  account: "0".repeat(26),
};
type Order = {
  id: string;
  is_test: true;
  number: string;
  date: string;
  lines: (Product & { qty: number })[];
  seller: Seller;
  method: string;
  shipping: string;
  fee: number;
  total: number;
  discount: number;
  instant: boolean;
  terms: boolean;
  status: string;
  sandbox: boolean;
  ref: string;
  url: string;
  history: string[];
  paid: boolean;
  digital: boolean;
  physical: boolean;
  released: boolean;
};
export type State = {
  seller: Seller;
  draft?: Seller;
  products: Product[];
  orders: Order[];
  code: string;
  percent: number;
};
export function initial(): State {
  return {
    seller: seed,
    orders: [],
    code: "TNB10",
    percent: 10,
    products: [
      {
        id: "pdf",
        name: "Próbny poradnik TnB",
        kind: "PDF",
        activity: "Odpłatna",
        price: 1900,
        stock: 0,
        variant: "",
        enabled: true,
      },
      {
        id: "book",
        name: "Książka TnB",
        kind: "Książka",
        activity: "Gospodarcza",
        price: 4900,
        stock: 5,
        variant: "Miękka oprawa",
        enabled: true,
      },
      {
        id: "cup",
        name: "Kubek TnB",
        kind: "Gadżet",
        activity: "Gospodarcza",
        price: 3500,
        stock: 3,
        variant: "Czarny",
        enabled: true,
      },
      {
        id: "free",
        name: "Karta rozmowy",
        kind: "PDF",
        activity: "Nieodpłatna",
        price: 0,
        stock: 0,
        variant: "",
        enabled: true,
      },
    ],
  };
}
export class Invalid extends Error {}
function log(o: Order, event: string) {
  o.history.unshift(new Date().toISOString() + " · " + event);
}
export function change(s: State, a: Command, ready: Record<string, boolean>) {
  if (a.op === "profile") {
    if (a.draft) s.draft = a.seller;
    else {
      if (
        ["nip", "regon", "krs", "account", "email"].some((k) =>
          a.seller[k as keyof Seller] !== seed[k as keyof Seller]
        )
      ) throw new Invalid("Identyfikatory testowe są zablokowane.");
      s.seller = a.seller;
    }
  } else if (a.op === "product") {
    const i = s.products.findIndex((p) => p.id === a.id);
    if (a.id && i < 0) throw new Invalid("Nie ma produktu.");
    if (i < 0) {
      if (s.products.length >= 80) throw new Invalid("Limit 80 produktów próbnych.");
      s.products.push({ ...a.item, id: crypto.randomUUID() });
    } else {
      if (s.products[i].kind !== a.item.kind) throw new Invalid("Dodaj nowy rodzaj jako osobny produkt.");
      s.products[i] = { ...a.item, id: a.id! };
    }
  } else if (a.op === "discount") {
    s.code = a.code;
    s.percent = a.percent;
  } else if (a.op === "checkout") {
    if (s.orders.length >= 300) throw new Invalid("Limit 300 prób w tej serii.");
    if (new Set(a.cart.map((l) => l.id)).size !== a.cart.length) throw new Invalid("Powtórzona pozycja.");
    const lines = a.cart.map((l) => {
      const p = s.products.find((p) => p.id === l.id && p.enabled);
      if (!p || (p.kind === "PDF" ? l.qty !== 1 : p.stock < l.qty)) {
        throw new Invalid("Sprawdź dostępność i ilość.");
      }
      return { ...p, qty: l.qty };
    });
    const physical = lines.some((l) => l.kind !== "PDF"),
      digital = lines.some((l) => ["PDF", "Pakiet"].includes(l.kind));
    if (digital && !a.instant) throw new Invalid("Potwierdź dostawę cyfrową w symulacji.");
    if (a.code && s.code !== a.code) throw new Invalid("Kod rabatowy jest nieprawidłowy.");
    const fee = physical ? { Odbiór: 0, Paczkomat: 1599, Kurier: 1999 }[a.shipping] : 0;
    const sum = lines.reduce((n, l) => n + l.qty * l.price, 0),
      discount = a.code ? Math.round(sum * s.percent / 100) : 0,
      total = sum + fee - discount;
    if (a.sandbox && (!ready[a.method] || !total)) throw new Invalid("Brakuje konfiguracji testowej lub kwoty.");
    for (const l of lines) if (l.kind !== "PDF") s.products.find((p) => p.id === l.id)!.stock -= l.qty;
    const o: Order = {
      id: crypto.randomUUID(),
      is_test: true,
      number: "TEST-" + String(s.orders.length + 1).padStart(5, "0"),
      date: new Date().toISOString(),
      seller: { ...s.seller },
      lines,
      physical,
      digital,
      method: total ? a.method : "Bezpłatnie",
      shipping: physical ? a.shipping : "Online",
      fee,
      discount,
      total,
      instant: a.instant,
      terms: true,
      status: total ? "Oczekuje" : "Przyjęte",
      sandbox: a.sandbox,
      ref: "",
      url: "",
      history: [],
      paid: !total,
      released: false,
    };
    log(o, o.status);
    s.orders.unshift(o);
    return o;
  } else {
    const o = s.orders.find((t) => t.id === a.id);
    if (!o) throw new Invalid("Brak zamówienia.");
    const e = a.event;
    if (o.status === "Oczekuje" && e === "Sprawdź" && o.sandbox) return o;
    if (o.status === "Oczekuje" && e === "Wpłata" && !o.sandbox) {
      o.paid = true;
      o.status = "Przyjęte";
    } else if (o.status === "Oczekuje" && (e === "Anulowanie" || (!o.sandbox && e === "Odrzucenie"))) o.status = e;
    else if (o.paid && o.physical && o.status === "Przyjęte" && e === "Przygotowanie") o.status = e;
    else if (o.status === "Przygotowanie" && e === "Wysyłka") o.status = e;
    else if (o.status === "Wysyłka" && e === "Odbiór") o.status = e;
    else if (o.paid && e === "Zwrot") {
      o.paid = false;
      o.status = e;
    } else if (o.paid && (e === "Reklamacja" || e === "Ponów dostęp" && o.digital)) {
      log(o, e);
      return;
    } else throw new Invalid("Operacja niedostępna dla tego statusu.");
    if (!o.paid && !o.released) {
      for (const l of o.lines) if (l.kind !== "PDF") s.products.find((p) => p.id === l.id)!.stock += l.qty;
      o.released = true;
    }
    log(o, e);
  }
}
