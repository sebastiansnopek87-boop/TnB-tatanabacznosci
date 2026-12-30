import { beforeEach, describe, expect, it, vi } from "vitest";

// Atrapa serwera: żadne zapytanie nie wychodzi z testu.
const { invoke } = vi.hoisted(() => ({ invoke: vi.fn() }));
vi.mock("@/integrations/supabase/client", () => ({ supabase: { functions: { invoke }, auth: { onAuthStateChange: vi.fn() } } }));

import { endOfDay, inDelivery, readView } from "@/components/admin/SalesAdmin";
import { needsDocument } from "@/components/tnb/Basket";
import { discounted, settings, type Order } from "@/lib/api/basket";

const order = (id: number, at: number) => ({ id: "o" + id, created_at: new Date(at).toISOString(), lines: [], mail_status: "sent" });
const page = (orders: unknown[]) => ({ data: { revision: 1, methods: [], orders }, error: null });

describe("panel sprzedaży", () => {
  beforeEach(() => { invoke.mockReset(); });

  it("adres otwiera właściwą zakładkę, także z dawnych linków", () => {
    const id = "00000000-0000-4000-8000-000000000001";
    expect(readView("")).toEqual({ tab: "pulpit" });
    expect(readView("#ostatnie-zamowienia").tab).toBe("zamowienia");
    expect(readView("magazyn").tab).toBe("produkty");
    expect(["sprzedawca", "operatorzy", "dostawy", "dokumenty"].map((h) => readView(h).tab)).toEqual(["sprzedawca", "operatorzy", "dostawy", "dokumenty"]);
    expect(readView("sprzedaz-" + id)).toEqual({ tab: "zamowienia", record: id });
    expect(readView("klient-" + encodeURIComponent("jan+1@example.pl"))).toEqual({ tab: "zamowienia", customer: "jan+1@example.pl" });
    expect(readView("klient-100%")).toEqual({ tab: "zamowienia", customer: "100%" });
    expect(readView("status-paid")).toEqual({ tab: "zamowienia", stage: "paid" });
    expect([readView("status-inny"), readView("toString")]).toEqual([{ tab: "pulpit" }, { tab: "pulpit" }]);
  });

  it("kod jest ważny do końca wybranego dnia w Polsce, zimą i latem", () => {
    expect([endOfDay("2027-01-31"), endOfDay("2027-07-31")]).toEqual(["2027-01-31T22:59:59.000Z", "2027-07-31T21:59:59.000Z"]);
  });

  it("rabat zaokrągla cenę do grosza i nigdy nie daje ceny zerowej", () => {
    expect([discounted(3333, 10), discounted(100, 90), discounted(1, 90), discounted(0, 50)]).toEqual([3000, 10, 1, 0]);
  });

  it("dołącza kolejne strony zamówień, bez powtórzeń i bez luk", async () => {
    // Trzy zamówienia z każdej chwili: granica strony wypada w środku takiej trójki.
    const all = Array.from({ length: 401 }, (_, i) => order(i, 1_800_000_000_000 - Math.floor(i / 3) * 1000));
    invoke.mockImplementation(async (_name: string, { body }: { body: { data: { before?: string } } }) => page(all.filter((o) => !body.data.before || o.created_at <= body.data.before).slice(0, 200)));
    const data = await settings();
    expect(data.orders.map((o) => o.id)).toEqual(all.map((o) => o.id));
    expect([invoke.mock.calls.length, data.partial]).toEqual([3, false]);
  });

  it("jedno zamówienie i krótka lista to jedno zapytanie, a błąd kolejnej strony nie udaje pełnej listy", async () => {
    invoke.mockResolvedValue(page([order(1, 1)]));
    await settings("x"); await settings();
    expect(invoke).toHaveBeenCalledTimes(2);
    invoke.mockReset();
    invoke.mockResolvedValueOnce(page(Array.from({ length: 200 }, (_, i) => order(i, 1_800_000_000_000 - i)))).mockResolvedValueOnce({ data: null, error: new Error("przerwane") });
    await expect(settings()).rejects.toThrow();
  });

  it("wie, co czeka na dokument i co jest jeszcze w dostawie", () => {
    const o = (more: Partial<Order>) => ({ stage: "paid", documents: [], parcel: [], billing: { kind: "consumer", name: "", address: "", nip: "" }, delivery: { method: "Kurier" }, ...more }) as unknown as Order;
    expect([needsDocument(o({})), needsDocument(o({ stage: "pending" })), needsDocument(o({ billing: null })), needsDocument(o({ documents: [{ type: "Faktura", number: "1", at: "" }] }))]).toEqual([true, false, false, false]);
    expect([inDelivery(o({})), inDelivery(o({ parcel: [{ at: "", label: "Doręczono" }] })), inDelivery(o({ delivery: null })), inDelivery(o({ stage: "refunded" }))]).toEqual([true, false, false, false]);
  });
});
