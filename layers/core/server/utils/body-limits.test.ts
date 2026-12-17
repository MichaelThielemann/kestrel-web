import { describe, expect, it } from "vitest";
import { bodyLimits } from "./body-limits";

describe("bodyLimits", () => {
  it("leaves Kestrel's defaults in place for unset, empty and zero values", () => {
    expect(bodyLimits(undefined)).toEqual({});
    expect(bodyLimits({ maxJsonBodyBytes: 0, jsonBodyReadTimeoutMs: 0 })).toEqual({});
    expect(bodyLimits({ maxJsonBodyBytes: "", jsonBodyReadTimeoutMs: " " })).toEqual({});
  });

  it("passes whole numbers, also from environment strings", () => {
    expect(bodyLimits({ maxJsonBodyBytes: 4194304, jsonBodyReadTimeoutMs: "60000" })).toEqual({ maxJsonBodyBytes: 4194304, jsonBodyReadTimeoutMs: 60000 });
  });

  it("refuses a value that is not a whole number of 0 or more, naming the variable", () => {
    expect(() => bodyLimits({ maxJsonBodyBytes: "1MiB" })).toThrow(/NUXT_KESTREL_LIMITS_MAX_JSON_BODY_BYTES/);
    expect(() => bodyLimits({ jsonBodyReadTimeoutMs: -1 })).toThrow(/NUXT_KESTREL_LIMITS_JSON_BODY_READ_TIMEOUT_MS/);
    expect(() => bodyLimits({ jsonBodyReadTimeoutMs: 1.5 })).toThrow(/whole number/);
  });
});
