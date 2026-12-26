import { describe, expect, it, vi } from "vitest";
import { matchesCondition } from "./condition-engine";
import { re2Pattern } from "./condition-pattern";

vi.mock("./condition-pattern", async (importOriginal) => {
  const actual = await importOriginal<typeof import("./condition-pattern")>();
  return { ...actual, re2Pattern: vi.fn(actual.re2Pattern) };
});

describe("matchesCondition", () => {
  it("reads a pattern by the standard, whatever the browser does beside a surrogate pair", () => {
    expect(matchesCondition("\\B", "a😀a")).toBe(false);
  });

  it("leaves a pattern the engine cannot state to JavaScript, and matches nothing with an invalid one", () => {
    expect(matchesCondition("^a(?=b)", "ab")).toBe(true);
    expect(matchesCondition("^a(?=b)", "ac")).toBe(false);
    expect(matchesCondition("(", "(")).toBe(false);
  });

  it("translates a pattern once", () => {
    expect([matchesCondition("^once$", "once"), matchesCondition("^once$", "twice")]).toEqual([true, false]);
    expect(vi.mocked(re2Pattern).mock.calls.filter(([source]) => source === "^once$")).toHaveLength(1);
  });

  it("answers a backtracking pattern on a long value at once", () => {
    const started = performance.now();
    expect(matchesCondition("(a+)+$", `${"a".repeat(5000)}!`)).toBe(false);
    expect(matchesCondition("(.*a){12}$", `${"a".repeat(5000)}!`)).toBe(false);
    expect(performance.now() - started).toBeLessThan(500);
  });
});
