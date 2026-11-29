import { describe, expect, it } from "vitest";
import { isPaymentMethodKind, isPaymentProviderId, type PaymentProviderSummary } from "./provider-contract";

describe("extensible payment provider contract", () => {
  it("accepts stable identifiers for providers added without a frontend release", () => {
    expect(isPaymentProviderId("p24")).toBe(true);
    expect(isPaymentProviderId("paypal")).toBe(true);
    expect(isPaymentProviderId("stripe_link")).toBe(true);
  });

  it("rejects unsafe or malformed provider identifiers", () => {
    expect(isPaymentProviderId("")).toBe(false);
    expect(isPaymentProviderId("../paypal")).toBe(false);
    expect(isPaymentProviderId("PayPal")).toBe(false);
    expect(isPaymentProviderId("a")).toBe(false);
  });

  it("keeps payment methods separate from provider identities", () => {
    expect(isPaymentMethodKind("blik")).toBe(true);
    expect(isPaymentMethodKind("pay_by_link")).toBe(true);
    expect(isPaymentMethodKind("paypal")).toBe(false);
  });

  it("models one gateway exposing several methods", () => {
    const provider: PaymentProviderSummary = {
      id: "payu",
      label: "PayU",
      enabled: true,
      isDefault: true,
      environment: "sandbox",
      methods: ["blik", "card", "pay_by_link"],
      capabilities: ["redirect_checkout", "refunds", "sandbox"],
      readiness: "ready_for_test",
      checkoutMode: "redirect",
    };
    expect(provider.methods).toContain("blik");
    expect(provider.methods).toContain("card");
  });
});
