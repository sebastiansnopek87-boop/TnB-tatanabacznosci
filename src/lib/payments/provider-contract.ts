/**
 * Stable client-side payment contract.
 *
 * Provider identifiers are intentionally open-ended: checkout UI must render the
 * methods returned by the trusted Edge Function, not maintain a second provider
 * allowlist in the browser. This file contains metadata types only; it never
 * implements payment processing or handles provider credentials.
 */
export type PaymentEnvironment = "sandbox" | "live";
export type PaymentMethodKind =
  | "card"
  | "blik"
  | "bank_transfer"
  | "wallet"
  | "pay_by_link"
  | "other";

export type PaymentProviderCapability =
  | "redirect_checkout"
  | "embedded_checkout"
  | "refunds"
  | "recurring"
  | "sandbox";

export type PaymentProviderReadiness =
  | "not_configured"
  | "ready_for_test"
  | "tested"
  | "disabled"
  | "attention_required";

export type PaymentProviderSummary = {
  /** Stable server-owned identifier, e.g. "payu" or "paypal". */
  id: string;
  label: string;
  enabled: boolean;
  isDefault: boolean;
  environment: PaymentEnvironment;
  methods: PaymentMethodKind[];
  capabilities: PaymentProviderCapability[];
  readiness: PaymentProviderReadiness;
  /** Public checkout hint only. Never contains credentials or private URLs. */
  checkoutMode: "redirect" | "embedded";
};

const PROVIDER_ID = /^[a-z][a-z0-9_-]{1,47}$/;

export function isPaymentProviderId(value: unknown): value is string {
  return typeof value === "string" && PROVIDER_ID.test(value);
}

export function isPaymentMethodKind(value: unknown): value is PaymentMethodKind {
  return value === "card" || value === "blik" || value === "bank_transfer"
    || value === "wallet" || value === "pay_by_link" || value === "other";
}
