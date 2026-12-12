import { assertEquals, assertFalse, assertTrue } from "jsr:@std/assert@1";
import { p24NotifySign, p24RegisterSign, payuCheckSignature, safeEq, tpayMd5 } from "./signatures.ts";

Deno.test("P24 registration signature matches a fixed SHA-384 vector", () => {
  assertEquals(
    p24RegisterSign("order-123", 98765, 12345, "PLN", "crc-test"),
    "d4cd516eb07f9fadebe13092bf8676c06001b9592aaa01f77901361a71d46b201a6d3224e2497e38c955e0cff3a61456",
  );
});

Deno.test("P24 notification signature uses the documented ordered fields", () => {
  assertEquals(
    p24NotifySign({
      merchantId: 98765, posId: 98765, sessionId: "order-123", amount: 12345,
      originAmount: 12345, currency: "PLN", orderId: 54321, methodId: 1, statement: "test",
    }, "crc-test"),
    "3dc2e47e9ef8797f7ac056ef6cd78d9b887a53eab4fb5dc6d93ceafbdb55ea593456a8967a405062714d3a36904ee335",
  );
});

Deno.test("Tpay notification MD5 matches a fixed vector", () => {
  assertEquals(
    tpayMd5({ id: "123", tr_id: "456", tr_amount: "10.00", tr_crc: "order-123" }, "security"),
    "566bec02d3908c0320793a3a8c4b2d52",
  );
});

Deno.test("PayU accepts supported MD5 and SHA-256 signatures", () => {
  const raw = '{"order":"ok"}';
  assertTrue(payuCheckSignature(raw, "signature=8e9dc425e2ba4d5587227fda573d45ac; algorithm=MD5", "second"));
  assertTrue(payuCheckSignature(raw, "algorithm=SHA-256; signature=d036526ca724dbcccdaf7e3d0605b7be5d0c46e4621f7dd6cd6071333c16e12e", "second"));
  assertFalse(payuCheckSignature(raw, "algorithm=SHA-512; signature=anything", "second"));
});

Deno.test("PayU rejects malformed, missing and mismatched signatures", () => {
  const raw = '{"order":"ok"}';
  assertFalse(payuCheckSignature(raw, "", "second"));
  assertFalse(payuCheckSignature(raw, "signature=00", "second"));
  assertFalse(payuCheckSignature(raw, "algorithm=SHA-256; signature=00", "second"));
});

Deno.test("safeEq rejects empty, unequal and mismatched values", () => {
  assertTrue(safeEq("same", "same"));
  assertFalse(safeEq("", ""));
  assertFalse(safeEq("short", "longer"));
  assertFalse(safeEq("abc", "abd"));
});
