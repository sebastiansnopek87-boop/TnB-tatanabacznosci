import { assertEquals, assertMatch, assertNotEquals } from "jsr:@std/assert";
import { createFreeMaterialToken, hashFreeMaterialToken } from "./token.ts";

Deno.test("free material tokens use 32 cryptographically random bytes in URL-safe base64", () => {
  const first = createFreeMaterialToken();
  const second = createFreeMaterialToken();
  assertEquals(first.length, 43);
  assertMatch(first, /^[A-Za-z0-9_-]{43}$/);
  assertNotEquals(first, second);
});

Deno.test("token hashing is deterministic SHA-256 and does not persist the raw token", async () => {
  assertEquals(await hashFreeMaterialToken("abc"), "ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad");
  assertNotEquals(await hashFreeMaterialToken("secret-token"), "secret-token");
  assertNotEquals(await hashFreeMaterialToken("secret-token"), await hashFreeMaterialToken("other-token"));
});
