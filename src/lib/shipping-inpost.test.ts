import { afterEach, describe, expect, it, vi } from "vitest";
import { inpostStep, shipmentRequest, type InpostOrder, type Shipment, type ShipmentStore } from "../../supabase/functions/tnb-library-delivery/inpost";

const config = { token: "t", organization: "7", size: "A" as const, weight: 1.5 };
const MINUTE = 60_000;
type Parcel = { id: number; reference: string; status: string; tracking_number: string | null };

/** Sklep i InPost bez sieci. `create` mówi, co InPost odpowiada na zlecenie. */
function scene(over: Partial<InpostOrder> = {}) {
  const order: InpostOrder = {
    stage: "paid", receipt_no: 12, buyer: "Jan Maria Kowalski", email: "jan@example.test", shipment: null,
    delivery: { method: "Paczkomat", point: "kra010m", phone: "+48 500 600 700", street: "Długa 5", code: "30-001", city: "Kraków" }, ...over,
  };
  const s = {
    order, parcels: [] as Parcel[], posts: 0, clock: Date.parse("2026-12-30T10:00:00Z"), lostWrites: 0, down: false,
    create: "ok" as "ok" | "lost" | "refused" | "silent", numberAfter: 1, reads: 0, duringPost: () => {},
  };
  const store: ShipmentStore = {
    read: async () => structuredClone(s.order),
    swap: async (from, to) => {
      if (JSON.stringify(from) !== JSON.stringify(s.order.shipment) || (!from && s.order.stage !== "paid")) return false;
      if (s.lostWrites > 0 && to?.state === "created") { s.lostWrites--; return false; }
      s.order.shipment = structuredClone(to);
      return true;
    },
  };
  const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status });
  vi.stubGlobal("fetch", vi.fn(async (url: string, init: RequestInit) => {
    if (init.method === "POST") {
      s.posts++;
      s.duringPost();
      if (s.create === "refused") return json({ status: 400, error: "validation_failed", details: { custom_attributes: [{ target_point: ["does_not_exist"] }] } }, 400);
      if (s.create === "silent") throw new DOMException("timeout", "TimeoutError");
      const parcel: Parcel = { id: 900 + s.posts, reference: JSON.parse(String(init.body)).reference, status: "created", tracking_number: null };
      s.parcels.push(parcel);
      if (s.create === "lost") throw new DOMException("timeout", "TimeoutError");
      return json(parcel, 201);
    }
    if (s.down) return json({}, 503);
    if (url.includes("/shipments?")) return json({ items: s.parcels });
    const parcel = s.parcels.find((p) => url.endsWith("/" + p.id));
    if (!parcel) return json({}, 404);
    if (++s.reads >= s.numberAfter) parcel.tracking_number = "6300" + parcel.id;
    return json(parcel);
  }));
  const step = (tries = 1) => inpostStep(store, config, { tries, now: () => s.clock, wait: async () => {} });
  return { s, store, step };
}
afterEach(() => vi.unstubAllGlobals());

describe("nadanie paczki InPost", () => {
  it("numer, którego nie ma od razu, pobiera następne wywołanie, bez drugiego zlecenia", async () => {
    const { s, step } = scene();
    s.numberAfter = 3;
    expect(await step(2)).toMatchObject({ state: "waiting" });
    expect(s.order.shipment).toMatchObject({ state: "created", id: "901" });
    expect(await step(3)).toEqual({ state: "numbered", number: "6300901" });
    expect(s.order.shipment).toMatchObject({ state: "numbered", id: "901", number: "6300901" });
    expect(await step(3)).toEqual({ state: "numbered", number: "6300901" });
    expect(s.posts).toBe(1);
  });

  it("dwa równoczesne wywołania zlecają jedną paczkę", async () => {
    const { s, step } = scene();
    const answers = await Promise.all([step(1), step(1)]);
    expect(s.posts).toBe(1);
    expect(answers.map((a) => a.state).sort()).toEqual(["numbered", "waiting"]);
  });

  it("wyraźna odmowa zwalnia zlecenie i mówi, co poprawić", async () => {
    const { s, step } = scene();
    s.create = "refused";
    expect(await step()).toEqual({ state: "blocked", message: "InPost odrzucił zlecenie: custom_attributes.target_point: does_not_exist. Popraw dane i zleć ponownie." });
    expect(s.order.shipment).toBeNull();
    s.create = "ok";
    expect(await step()).toMatchObject({ state: "numbered" });
  });

  it("gdy odpowiedź zginie, następne wywołanie znajduje istniejącą paczkę", async () => {
    const { s, step } = scene();
    s.create = "lost";
    expect(await step()).toMatchObject({ state: "waiting" });
    expect(s.order.shipment).toMatchObject({ state: "reserved" });
    expect(await step()).toEqual({ state: "numbered", number: "6300901" });
    expect(s.posts).toBe(1);
  });

  it("bez śladu paczki ponawia zlecenie dopiero po 10 minutach, także przy dwóch kliknięciach naraz", async () => {
    const { s, step } = scene();
    s.create = "silent";
    await step();
    s.create = "ok";
    s.clock += 9 * MINUTE;
    expect(await step()).toMatchObject({ state: "waiting" });
    expect(s.posts).toBe(1);
    s.clock += 2 * MINUTE;
    await Promise.all([step(), step()]);
    expect(s.posts).toBe(2);
    expect(s.order.shipment).toMatchObject({ state: "numbered", id: "902" });
  });

  it("nie zleca niczego, dopóki nie wiadomo, czy InPost ma już paczkę", async () => {
    const { s, step } = scene({ shipment: { state: "reserved", at: "2026-12-30T08:00:00.000Z" } });
    s.down = true;
    expect(await step()).toMatchObject({ state: "waiting" });
    expect(s.posts).toBe(0);
  });

  it("paczkę, której identyfikatora nie udało się zapisać, odzyskuje po numerze zamówienia", async () => {
    const { s, step } = scene();
    s.lostWrites = 1;
    expect(await step()).toMatchObject({ state: "waiting" });
    expect(await step()).toEqual({ state: "numbered", number: "6300901" });
    expect(s.posts).toBe(1);
  });

  it("zwrot w trakcie zlecania nie gubi paczki, a nowej nie zleca", async () => {
    const during = scene();
    during.s.duringPost = () => { during.s.order.stage = "refunded"; };
    expect(await during.step()).toMatchObject({ state: "numbered" });
    const after = scene({ stage: "refunded" });
    expect(await after.step()).toEqual({ state: "blocked", message: "Zamówienie nie jest opłacone." });
    expect(after.s.posts).toBe(0);
  });

  it("anulowana w InPost albo cudza przesyłka nie jest przypisywana do zamówienia", async () => {
    const { s, step } = scene({ shipment: { state: "reserved", at: "2026-12-30T09:59:00.000Z" } });
    s.parcels = [{ id: 1, reference: "TNB-1", status: "created", tracking_number: "1" }, { id: 2, reference: "TNB-12", status: "canceled", tracking_number: "2" }];
    expect(await step()).toMatchObject({ state: "waiting" });
    expect(s.order.shipment).toMatchObject({ state: "reserved" });
  });

  it("braki w zamówieniu zgłasza przed zapisem i przed wysłaniem", async () => {
    const delivery = { method: "Kurier", street: "Polna 1", code: "00-001", city: "Warszawa", phone: "500600700" };
    for (const change of [{ ...delivery, phone: "" }, { ...delivery, street: "Polna" }, { ...delivery, pickup: true }, null]) {
      const { s, step } = scene({ delivery: change });
      expect((await step()).state).toBe("blocked");
      expect([s.posts, s.order.shipment]).toEqual([0, null]);
    }
    const none = scene();
    expect(await inpostStep(none.store, null, { tries: 1 })).toMatchObject({ state: "blocked" });
    expect(none.s.order.shipment).toBeNull();
  });

  it("wysyła dane w postaci, której wymaga ShipX", () => {
    const order = scene().s.order;
    expect(shipmentRequest(order, config)).toEqual({ body: {
      receiver: { first_name: "Jan", last_name: "Maria Kowalski", email: "jan@example.test", phone: "500600700" }, reference: "TNB-12",
      service: "inpost_locker_standard", parcels: [{ template: "small" }], custom_attributes: { target_point: "KRA010M" },
    } });
    const home = (street: string) => shipmentRequest({ ...order, delivery: { ...order.delivery!, method: "Kurier", point: "", street } }, { size: "C", weight: 2 }) as { body: { receiver: { address: { street: string; building_number: string } } } };
    expect(home("ul. 3 Maja 12/4").body).toMatchObject({
      service: "inpost_courier_standard", receiver: { address: { street: "ul. 3 Maja", building_number: "12/4", city: "Kraków", post_code: "30-001", country_code: "PL" } },
      parcels: [{ dimensions: { length: "640", width: "380", height: "410", unit: "mm" }, weight: { amount: "2", unit: "kg" } }],
    });
    const parts = (street: string) => { const a = home(street).body.receiver.address; return [a.street, a.building_number]; };
    expect(parts("Długa 5 m. 3")).toEqual(["Długa", "5 m. 3"]);
    expect(parts("Aleja Jana Pawła II 27A lok. 8")).toEqual(["Aleja Jana Pawła II", "27A lok. 8"]);
    expect(parts("Os. Tysiąclecia 14")).toEqual(["Os. Tysiąclecia", "14"]);
  });
});
