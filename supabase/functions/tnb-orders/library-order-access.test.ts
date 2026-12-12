import { assertEquals } from "jsr:@std/assert@1";
import { hasLibraryOrderAccess } from "./library-order-access.ts";

Deno.test("grants access only for paid states with a payment timestamp", () => {
  for (const status of ["paid", "refund_pending", "refunded"]) {
    assertEquals(hasLibraryOrderAccess({ status, paid_at: "2026-12-01T10:00:00.000Z", access_revoked_at: null }), true, status);
  }
});

Deno.test("denies access before payment and for unpaid or failed states", () => {
  for (const status of ["pending", "failed", "cancelled", "needs_review", "unknown"]) {
    assertEquals(hasLibraryOrderAccess({ status, paid_at: null, access_revoked_at: null }), false, status);
    assertEquals(hasLibraryOrderAccess({ status, paid_at: "2026-12-01T10:00:00.000Z", access_revoked_at: null }), false, status);
  }
});

Deno.test("revoked access stays denied regardless of the paid status", () => {
  for (const status of ["paid", "refund_pending", "refunded"]) {
    assertEquals(hasLibraryOrderAccess({ status, paid_at: "2026-12-01T10:00:00.000Z", access_revoked_at: "2026-12-02T10:00:00.000Z" }), false, status);
  }
});
