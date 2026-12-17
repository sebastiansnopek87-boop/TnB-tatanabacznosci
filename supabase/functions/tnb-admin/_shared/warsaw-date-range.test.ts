import { assertEquals, assertThrows } from "jsr:@std/assert@1";
import { warsawDayRange } from "./warsaw-date-range.ts";

Deno.test("Warsaw calendar day uses UTC+1 in winter", () => {
  assertEquals(warsawDayRange("2026-01-15"), {
    start: "2026-01-14T23:00:00.000Z",
    end: "2026-01-15T22:59:59.999Z",
  });
});

Deno.test("Warsaw calendar day uses UTC+2 in summer", () => {
  assertEquals(warsawDayRange("2026-07-15"), {
    start: "2026-07-14T22:00:00.000Z",
    end: "2026-07-15T21:59:59.999Z",
  });
});

Deno.test("spring DST transition day is 23 hours", () => {
  const range = warsawDayRange("2026-03-29");
  assertEquals(range.start, "2026-03-28T23:00:00.000Z");
  assertEquals(range.end, "2026-03-29T21:59:59.999Z");
});

Deno.test("autumn DST transition day is 25 hours", () => {
  const range = warsawDayRange("2026-10-25");
  assertEquals(range.start, "2026-10-24T22:00:00.000Z");
  assertEquals(range.end, "2026-10-25T22:59:59.999Z");
});

Deno.test("invalid calendar dates are rejected", () => {
  assertThrows(() => warsawDayRange("2026-02-30"), RangeError);
  assertThrows(() => warsawDayRange("not-a-date"), RangeError);
});
