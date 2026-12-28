import { isSignedFileUrl } from "@/lib/library-files";
import { supabase } from "@/integrations/supabase/client";
export type Product = {
  id: string;
  name: string;
  variant: string;
  kind: string;
  price: number;
  activity: string;
  enabled: boolean;
  stock: number;
};
export type Seller = {
  name: string;
  address: string;
  email: string;
  account: string;
  krs: string;
  nip: string;
  regon: string;
};
export type Order = {
  id: string;
  number: string;
  date: string;
  lines: (Product & { qty: number })[];
  seller: Seller;
  method: string;
  shipping: string;
  fee: number;
  total: number;
  discount: number;
  status: string;
  sandbox: boolean;
  url: string;
  history: string[];
  paid: boolean;
  digital: boolean;
  physical: boolean;
};
export type Trials = {
  state: { seller: Seller; draft?: Seller; products: Product[]; orders: Order[]; code: string; percent: number };
  revision: number;
  ready: Record<string, boolean>;
};
export async function trial(body: Record<string, unknown>): Promise<Trials> {
  const { data, error } = await supabase.functions.invoke<Trials>("tnb-shop-trials", { body });
  if (error || !data) {
    const res = (error as { context?: Response } | null)?.context;
    const info = res instanceof Response ? await res.clone().json().catch(() => null) : null;
    throw new Error(info?.message || "Nie udało się połączyć z modułem testowym. Sprawdź sesję i odśwież panel.");
  }
  return data;
}

export async function trialBookUrl(orderId: string, itemId: string) {
  const { data, error } = await supabase.functions.invoke<{ url: string }>("tnb-shop-trials", {
    body: { op: "book", orderId, itemId },
  });
  if (error || !isSignedFileUrl(data?.url)) throw new Error("Nie udało się pobrać pliku. Odśwież zamówienia.");
  return data.url;
}
