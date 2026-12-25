import { describe, expect, it } from "vitest";
import { checkoutFingerprint } from "../../supabase/functions/_shared/checkout-idempotency";
import { clearCheckoutKey, getOrCreateCheckoutKey, shouldClearCheckoutKey, type CheckoutKeyStorage } from "./checkout-idempotency";

function createMemoryStorage(): CheckoutKeyStorage {
  const values = new Map<string, string>();
  return {
    getItem: (key) => values.get(key) ?? null,
    setItem: (key, value) => { values.set(key, value); },
    removeItem: (key) => { values.delete(key); },
  };
}

describe("checkout idempotency key persistence", () => {
  it("reuses a valid key after a remount or page reload", () => {
    const storage = createMemoryStorage();
    const key = "11111111-1111-4111-8111-111111111111";
    expect(getOrCreateCheckoutKey(storage, "tnb:checkout:material", () => key)).toBe(key);
    expect(getOrCreateCheckoutKey(storage, "tnb:checkout:material", () => {
      throw new Error("A persisted key should be reused.");
    })).toBe(key);
  });

  it("replaces invalid stored values with a fresh UUID", () => {
    const values = new Map<string, string>([["checkout", "not-a-uuid"]]);
    const storage: CheckoutKeyStorage = {
      getItem: (key) => values.get(key) ?? null,
      setItem: (key, value) => { values.set(key, value); },
      removeItem: (key) => { values.delete(key); },
    };
    const fresh = "22222222-2222-4222-8222-222222222222";
    expect(getOrCreateCheckoutKey(storage, "checkout", () => fresh)).toBe(fresh);
    expect(values.get("checkout")).toBe(fresh);
  });

  it("clears the key only when explicitly requested", () => {
    const storage = createMemoryStorage();
    getOrCreateCheckoutKey(storage, "checkout", () => "33333333-3333-4333-8333-333333333333");
    clearCheckoutKey(storage, "checkout");
    expect(storage.getItem("checkout")).toBeNull();
  });
});

describe("checkout key lifecycle", () => {
  it("clears a persisted key after a terminal unsuccessful order", () => {
    expect(["paid", "failed", "cancelled", "refunded"].every(shouldClearCheckoutKey)).toBe(true);
  });

  it("keeps a key while payment is pending or needs manual review", () => {
    expect(shouldClearCheckoutKey("pending")).toBe(false);
    expect(shouldClearCheckoutKey("needs_review")).toBe(false);
  });
});

describe("checkout account opt-in fingerprint", () => {
  const request = { itemId: "test-item", method: "p24" as const, email: " buyer@example.com ", name: "Jan Kowalski", phone: "", amount: 4900, currency: "PLN", userId: null };
  it("keeps backward compatibility for guest purchases", async () => {
    expect(await checkoutFingerprint(request)).toBe(await checkoutFingerprint({ ...request, createAccount: false }));
  });
  it("binds consent to the same payment attempt", async () => {
    expect(await checkoutFingerprint({ ...request, createAccount: true })).not.toBe(await checkoutFingerprint(request));
  });
});
