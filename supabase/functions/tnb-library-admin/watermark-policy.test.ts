import { assertEquals, assertNotEquals } from "jsr:@std/assert@1";
import { getWatermarkPlacement, isPdfFile, WATERMARK_PRODUCER, WATERMARK_SPEC } from "./watermark-policy.ts";

Deno.test("uses the approved TNB footer dimensions and producer marker", () => {
  assertEquals(WATERMARK_SPEC, { sizeMm: 8, rightMm: 4, bottomMm: 3 });
  assertEquals(WATERMARK_PRODUCER, "TATA NA BACZNOŚCI — znak wodny TNB");
});

Deno.test("places the logo relative to a non-zero crop-box origin", () => {
  const placement = getWatermarkPlacement({ x: 10, y: 20, width: 600 });
  assertNotEquals(placement, null);
  const expectedSize = 8 * 72 / 25.4;
  assertEquals(placement?.width, expectedSize);
  assertEquals(placement?.height, expectedSize);
  assertEquals(placement?.x, 10 + 600 - 4 * 72 / 25.4 - expectedSize);
  assertEquals(placement?.y, 20 + 3 * 72 / 25.4);
});

Deno.test("rejects pages too narrow for a safe footer watermark", () => {
  assertEquals(getWatermarkPlacement({ x: 0, y: 0, width: 60 * 72 / 25.4 - 0.01 }), null);
  assertNotEquals(getWatermarkPlacement({ x: 0, y: 0, width: 60 * 72 / 25.4 }), null);
});

Deno.test("rejects invalid crop-box geometry", () => {
  assertEquals(getWatermarkPlacement({ x: Number.NaN, y: 0, width: 600 }), null);
  assertEquals(getWatermarkPlacement({ x: 0, y: Number.POSITIVE_INFINITY, width: 600 }), null);
  assertEquals(getWatermarkPlacement({ x: 0, y: 0, width: Number.NaN }), null);
});

Deno.test("recognizes a PDF signature without accepting arbitrary bytes", () => {
  assertEquals(isPdfFile(new TextEncoder().encode("%PDF-1.7")), true);
  assertEquals(isPdfFile(new TextEncoder().encode("not a pdf")), false);
  assertEquals(isPdfFile(new Uint8Array()), false);
});
