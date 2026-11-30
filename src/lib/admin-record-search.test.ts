import { describe, expect, it } from "vitest";
import { adminRecordSearch } from "./admin-record-search";

describe("admin record search", () => {
  it("accepts one UUID and ignores absent, invalid or repeated parameters", () => {
    const id = "11111111-1111-4111-8111-111111111111";
    expect(adminRecordSearch({ record: id })).toEqual({ record: id });
    for (const value of [undefined, "", "invalid", [id], 42]) {
      expect(adminRecordSearch({ record: value })).toEqual({ record: undefined });
    }
  });
});
