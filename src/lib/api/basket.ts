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
export type Catalog = { products: Product[]; methods: Delivery[]; revision: number };
export type Order = {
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
export type Settings = History & { revision: number; methods: Delivery[] };

async function basket<T>(op: string, args: Record<string, unknown> = {}) {
  const { data, error } = await supabase.functions.invoke<T>("tnb-library-delivery", {
    body: { action: "basket", data: { ...args, op } },
  });
  if (error) throw await libraryError(error);
  if (!data) throw new Error("Brak odpowiedzi koszyka.");
  return data;
}
export const catalog = () => basket<Catalog>("catalog");
export const settings = () => basket<Settings>("manage");
export const configure = (revision: number, methods: Delivery[]) =>
  basket<{ revision: number }>("configure", { revision, methods });
export const historyFor = (token: string) => basket<History>(token ? "receipt" : "mine", token ? { token } : {});
export async function checkout(input: Record<string, unknown>) {
  const r = await basket<{ ref: string; mailed: boolean; total: number }>("checkout", input);
  if (!/^TEST-[A-F0-9]{8}$/.test(r.ref) || r.total !== input.total || typeof r.mailed !== "boolean") {
    throw new Error("Sprawdź potwierdzenie zamówienia.");
  }
  return r;
}
export async function openBook(order: string, item: string) {
  const r = await basket<{ url: string }>("file", { order, item });
  if (!isSignedFileUrl(r.url)) throw new Error("Brak dostępu do pliku.");
  return r.url;
}
