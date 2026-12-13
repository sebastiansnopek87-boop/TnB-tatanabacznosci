import { assertEquals } from "jsr:@std/assert@1";
import { createRefundAccessDecision } from "./refund-access-policy.ts";

Deno.test("refund completion revokes access only when the administrator selected it", () => {
  const now = "2026-12-12T12:00:00.000Z";
  assertEquals(createRefundAccessDecision(now, true), {
    refunded_at: now,
    access_revoked_at: now,
  });
  assertEquals(createRefundAccessDecision(now, false), {
    refunded_at: now,
    access_revoked_at: null,
  });
});
