import { supabase } from "@/integrations/supabase/client";
import { isSignedFileUrl, libraryError } from "@/lib/library-files";

export type Product = {
  id: string;
  name: string;
  price: number;
  stock: number;
  physical: boolean;
  sample: boolean;
};
export type Line = Product & { qty: number };
export type Delivery = { id: string; name: string; enabled: boolean; point: boolean; fee: number };
export type Merchant = {
  name: string;
  address: string;
  email: string;
  nip: string;
  account: string;
  terms: string;
};
export type Goods = { id: string; name: string; price: number; stock: number; enabled: boolean };
export type Catalog = {
  active: boolean;
  seller: Merchant | null;
  products: Product[];
  methods: Delivery[];
  revision: number;
};
export type Order = {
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
  buyer?: string;
  email?: string;
  delivery?: { method: string; fee: number; street: string; city: string; code: string; point: string } | null;
};
export type History = { orders: Order[]; full?: boolean };
export type Settings = History & {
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
export const settings = (record?: string) => basket<Settings>("manage", record ? { record } : {});
export const merchant = (data: Record<string, unknown>) => basket<{ revision: number }>("merchant", data);
export const settle = (data: Record<string, unknown>) => basket<{ mailed: boolean }>("settle", data);
export const configure = (revision: number, methods: Delivery[]) =>
  basket<{ revision: number }>("configure", { revision, methods });
export const historyFor = (token: string) => basket<History>(token ? "receipt" : "mine", token ? { token } : {});
export async function checkout(input: Record<string, unknown>) {
  const r = await basket<{ ref: string; name: string; account: string; mailed: boolean; total: number }>(
    "checkout",
    input,
  );
  if (!/^TNB-[0-9]+$/.test(r.ref) || r.total !== input["total"] || typeof r.mailed !== "boolean") {
    throw new Error("Sprawdź potwierdzenie zamówienia.");
  }
  return r;
}
export async function openBook(order: string, item: string, token: string) {
  const r = await basket<{ url: string }>("file", { order, item, token });
  if (!isSignedFileUrl(r.url)) throw new Error("Brak dostępu do pliku.");
  return r.url;
}
