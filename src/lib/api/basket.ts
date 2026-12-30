import { supabase } from "@/integrations/supabase/client";
import { isSignedFileUrl, libraryError } from "@/lib/library-files";

export type LocationInfo={sector:"library"|"shop";activity:"business"|"paid"};
export type Product = {access?:string;description?:string;imageUrl?:string;slug?:string;sector?:string;extra?:boolean;activity?:string;
  id: string;
  name: string;
  price: number;
  stock: number;
  physical: boolean;
  sample: boolean;
};
/** list = cena sprzed rabatu, zapisana przy pozycji zamówienia z kodem. */
export type Line = Product & { qty: number; list?: number };
export type Promo = { code: string; percent: number; max_uses: number | null; valid_until: string | null; active: boolean; used: number };
export type Complaint = { at: string; note: string; resolved_at?: string; answer?: string };
/** Cena po rabacie. Ten sam wzór liczy serwer przy zapisie zamówienia. */
export const discounted = (price: number, percent: number) => price > 0 ? Math.max(1, Math.round(price * (100 - percent) / 100)) : price;
export type Delivery = { pickup?:boolean; id: string; name: string; enabled: boolean; point: boolean; fee: number };
export type Merchant = {
  name: string;
  address: string;
  email: string;
  nip: string;
  account: string;
  terms: string;
};
export type Goods = LocationInfo & {description?:string;image?:string;imageUrl?:string; id: string; name: string; price: number; stock: number; enabled: boolean };
export type Catalog = {options:string[];
  active: boolean;
  seller: Merchant | null;
  products: Product[];
  methods: Delivery[];
  revision: number;
};
export type Order = {billing?:{kind:"consumer"|"company"|"receipt";name:string;address:string;nip:string}|null;payment:string;payment_url?:string;parcel:{at:string;label:string;carrier?:string;number?:string}[];documents:{internal?:boolean;delivery?:number;invoice?:{seller:{name:string;address:string;nip:string};buyer:string;address:string;sale:string;basis:string;total:number;rows:{name:string;qty:number;price:number;rate:string;net:number;vat:number;gross:number}[]};at:string;number:string;type:string}[];
  receipt_no: number;
  stage: string;
  seller: Merchant;
  bank_ref?: string;
  paid_on?: string;
  id: string;
  lines: Line[];
  created_at: string;
  total: number;
  mail_status: string;
  promo_code?: string | null;
  complaints?: Complaint[];
  buyer?: string;
  email?: string;
  delivery?: { pickup?:boolean; method: string; fee: number; street: string; city: string; code: string; point: string; phone?: string } | null;
  shipment?: { state: "reserved" | "created" | "numbered"; at: string; number?: string } | null;
};
export type History = { orders: Order[]; full?: boolean };
export type Settings = History & {billing_config?:{rates?:Record<string,string>;enabled?:boolean;basis?:string};blik:string;gateways:string[];inpost?:{organization:string;size:"A"|"B"|"C";weight:number}|null;placement:Record<string,LocationInfo>;books:{id:string;title:string}[];
  promotions: Promo[];
  /** Prawda, gdy zamówień jest więcej, niż panel wczytuje. */
  partial?: boolean;
  merchant: Merchant | null;
  goods: Goods[];
  sales_open: boolean;
  totals: { paid: number; returns: number; balance: number; pending: number };
  revision: number;
  methods: Delivery[];
};

async function basket<T>(op: string, args: Record<string, unknown> = {}) {
  const { data, error } = await supabase.functions.invoke<T>("tnb-library-delivery", {
    body: { action: "basket", data: { ...args, op } },
  });
  if (error) throw await libraryError(error);
  if (!data || typeof data !== "object" || Array.isArray(data)) throw new Error("Brak odpowiedzi koszyka.");
  const row = data as Record<string, unknown>;
  const malformed = new Error("Niepełne dane koszyka. Spróbuj ponownie.");
  if (op === "catalog" || op === "manage") {
    if (
      !Number.isInteger(row["revision"]) || !Array.isArray(row["methods"]) ||
      !row["methods"].every((m) => m && typeof m.name === "string" && Number.isInteger(m.fee))
    ) throw malformed;
  }
  if (
    op === "catalog" && (!Array.isArray(row["products"]) ||
      !row["products"].every((p) =>
        p && typeof p.id === "string" && typeof p.name === "string" && Number.isInteger(p.price)
      ))
  ) throw malformed;
  if (
    ["mine", "receipt", "manage"].includes(op) && (!Array.isArray(row["orders"]) ||
      !row["orders"].every((o) =>
        o && typeof o.id === "string" && Array.isArray(o.lines) && typeof o.mail_status === "string"
      ))
  ) throw malformed;
  return data;
}
export const catalog = () => basket<Catalog>("catalog");
const PAGE = 200, PAGES = 50;
/** Ustawienia sklepu i wszystkie zamówienia: serwer oddaje je po 200, więc kolejne strony są dołączane tutaj. */
export async function settings(record?: string): Promise<Settings> {
  const first = await basket<Settings>("manage", record ? { record } : {});
  const all = new Map(first.orders.map((o) => [o.id, o]));
  let page = first.orders, pages = 1;
  while (!record && page.length >= PAGE && pages < PAGES) {
    const known = all.size;
    page = (await basket<Settings>("manage", { before: page[page.length - 1]?.created_at })).orders;
    for (const o of page) if (!all.has(o.id)) all.set(o.id, o);
    pages++;
    if (all.size === known) break;
  }
  return { ...first, orders: [...all.values()], partial: pages >= PAGES && page.length >= PAGE };
}
export const promoCheck = (code: string) => basket<{ code: string; percent: number }>("promoCheck", { code });
export const merchant = (data: Record<string, unknown>) => basket<{ revision: number }>("merchant", data);
export const operation=(op:string,data:Record<string,unknown>)=>basket<{mailed?:boolean;note?:string;entries?:{date:string;ref:string;type:string;amount:number;payment:string;documents:string|null}[]}>(op,data);
export const settle = (data: Record<string, unknown>) => basket<{ mailed: boolean }>("settle", data);
export const configure = (revision: number, methods: Delivery[]) =>
  basket<{ revision: number }>("configure", { revision, methods });
export const historyFor = (token: string) => basket<History>(token ? "receipt" : "mine", token ? { token } : {});
export async function checkout(input: Record<string, unknown>) {
  const r = await basket<{ accountRequested?:boolean;payment:string;redirect:string;ref: string; name: string; account: string; mailed: boolean; total: number }>(
    "checkout",
    input,
  );
  if (!/^TNB-[0-9]+$/.test(r.ref) || r.total !== input["total"] || typeof r.mailed !== "boolean") {
    throw new Error("Sprawdź potwierdzenie zamówienia.");
  }
  return r;
}
export async function openBook(order: string, item: string, token: string) {
  const r = await basket<{ url: string;text?:string }>("file", { order, item, token });
  if(r.text){const url=URL.createObjectURL(new Blob([r.text],{type:"text/plain;charset=utf-8"}));const a=document.createElement("a");a.href=url;a.download="TnB.txt";a.click();setTimeout(()=>URL.revokeObjectURL(url),60000);return "";}
  if (!isSignedFileUrl(r.url)) throw new Error("Brak dostępu do pliku.");
  return r.url;
}


export const productImage=(id:string,image:string)=>basket<{image:string;imageUrl:string}>("productImage",{id,image});
export const inventory=(revision:number,goods:Goods[],placement:Settings["placement"])=>basket<{revision:number}>("inventory",{revision,goods,placement});

export const opinions=(episode:string|undefined,state:string)=>basket<{items:{id:string;signature:string;stars:number|null;body:string;created_at:string;podcast_episodes?:{title:string}}[]}>(episode?"opinions":"opinionAdmin",episode?{episode}:{state});
