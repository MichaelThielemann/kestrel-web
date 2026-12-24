import { describe, expect, it } from "vitest";
import { canonicalTriggers } from "./triggers";

describe("the schedules of the preset", () => {
  const crons = canonicalTriggers.flatMap(({ trigger }) => ("cron" in trigger ? [trigger] : []));

  it("name no hour that a daylight saving change skips or repeats", () => {
    const inTheChange = crons.filter(({ cron }) => /^[12]$/.test(cron.split(" ")[1] ?? ""));
    expect(inTheChange).toEqual([]);
  });

  it("scan the references at 03:05", () => {
    expect(crons.find((trigger) => trigger.pipeline === "scanReferences")?.cron).toBe("5 3 * * *");
  });
});
