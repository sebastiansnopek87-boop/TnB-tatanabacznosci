import { assertEquals } from "jsr:@std/assert";
import {
  FREE_MATERIAL_TTL_HOURS,
  isBotSubmission,
  isFreeMaterialTokenExpired,
  resolveFreeMaterialMode,
} from "./delivery-policy.ts";

Deno.test("only published public materials configured for form or email delivery are eligible", () => {
  assertEquals(resolveFreeMaterialMode(null), null);
  assertEquals(resolveFreeMaterialMode({ status: "draft", access: "public", free_delivery: "email" }), null);
  assertEquals(resolveFreeMaterialMode({ status: "published", access: "premium", free_delivery: "email" }), null);
  assertEquals(resolveFreeMaterialMode({ status: "published", access: "public", free_delivery: "direct" }), null);
  assertEquals(resolveFreeMaterialMode({ status: "published", access: "public", free_delivery: "form_download" }), "form_download");
  assertEquals(resolveFreeMaterialMode({ status: "published", access: "public", free_delivery: "email" }), "email");
});

Deno.test("free material links retain the configured 24-hour and 72-hour lifetimes", () => {
  assertEquals(FREE_MATERIAL_TTL_HOURS.form_download, 24);
  assertEquals(FREE_MATERIAL_TTL_HOURS.email, 72);
});

Deno.test("honeypot and minimum elapsed-time checks reject bot-like submissions", () => {
  assertEquals(isBotSubmission("spam", 5000), true);
  assertEquals(isBotSubmission("", 2499), true);
  assertEquals(isBotSubmission("", 2500), false);
});

Deno.test("missing, malformed, and elapsed token expirations fail closed", () => {
  const now = Date.parse("2026-11-28T12:00:00.000Z");
  assertEquals(isFreeMaterialTokenExpired(null, now), true);
  assertEquals(isFreeMaterialTokenExpired("not-a-date", now), true);
  assertEquals(isFreeMaterialTokenExpired("2026-11-28T11:59:59.000Z", now), true);
  assertEquals(isFreeMaterialTokenExpired("2026-11-28T12:00:00.000Z", now), true);
  assertEquals(isFreeMaterialTokenExpired("2026-11-28T12:00:01.000Z", now), false);
});
