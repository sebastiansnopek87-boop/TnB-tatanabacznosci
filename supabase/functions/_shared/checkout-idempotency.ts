export type CheckoutFingerprintInput = {
  itemId: string | null;
  method: "p24" | "tpay" | "payu";
  email: string;
  name: string;
  phone: string;
  amount: number;
  currency: string;
  userId: string | null;
  createAccount?: boolean;
  lines?: Array<{ title: string; kind: string; qty: number; unitPrice: number }>;
};

export async function checkoutFingerprint(input: CheckoutFingerprintInput): Promise<string> {
  const canonical = JSON.stringify({
    itemId: input.itemId,
    method: input.method,
    email: input.email.trim().toLowerCase(),
    name: input.name.trim(),
    phone: input.phone.trim(),
    amount: input.amount,
    currency: input.currency,
    userId: input.userId,
    ...(input.createAccount ? { createAccount: true } : {}),
    ...(input.lines ? { lines: input.lines } : {}),
  });
  const bytes = new TextEncoder().encode(canonical);
  const digest = await crypto.subtle.digest("SHA-256", bytes);
  return Array.from(new Uint8Array(digest), (byte) => byte.toString(16).padStart(2, "0")).join("");
}
