import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const FIRST_OF_DECEMBER_IN_BERLIN = 1796079600000;
const processZone = process.env.TZ;

async function load(kestrelTimeZone: unknown): Promise<typeof import("./field-date")> {
  vi.stubGlobal("useRuntimeConfig", () => ({ public: { kestrelTimeZone } }));
  return import("./field-date");
}

describe("formatFieldDate", () => {
  beforeEach(() => {
    vi.resetModules();
  });

  afterEach(() => {
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
    if (processZone === undefined) delete process.env.TZ;
    else process.env.TZ = processZone;
  });

  it("writes the day in the site time zone whatever zone the process runs in", async () => {
    const { formatFieldDate } = await load("Europe/Berlin");
    for (const zone of ["UTC", "America/Los_Angeles", "Pacific/Auckland"]) {
      process.env.TZ = zone;
      expect(formatFieldDate(FIRST_OF_DECEMBER_IN_BERLIN, "de-DE", "date"), zone).toBe("01.12.2026");
    }
  });

  it("writes the time of a datetime and of a time in the site time zone", async () => {
    process.env.TZ = "UTC";
    const { formatFieldDate } = await load("Europe/Berlin");
    expect(formatFieldDate(Date.UTC(2026, 11, 1, 17, 30), "de-DE", "datetime")).toBe("01.12.2026, 18:30");
    expect(formatFieldDate(Date.UTC(1970, 0, 1, 17, 30), "de-DE", "time")).toBe("18:30");
  });

  it("formats in UTC without a site time zone, so that server and browser agree", async () => {
    process.env.TZ = "Europe/Berlin";
    const { formatFieldDate } = await load("");
    expect(formatFieldDate(FIRST_OF_DECEMBER_IN_BERLIN, "de-DE", "date")).toBe("30.11.2026");
  });

  it("takes format options of the caller but keeps the site time zone", async () => {
    process.env.TZ = "UTC";
    const { formatFieldDate } = await load("Europe/Berlin");
    expect(formatFieldDate(FIRST_OF_DECEMBER_IN_BERLIN, "de-DE", "date", { dateStyle: "long", timeZone: "UTC" })).toBe("1. Dezember 2026");
  });

  it("takes the zone from its argument without reading the runtime config", async () => {
    process.env.TZ = "UTC";
    vi.stubGlobal("useRuntimeConfig", () => {
      throw new Error("no Nuxt app context");
    });
    const { formatFieldDate } = await import("./field-date");
    expect(formatFieldDate(FIRST_OF_DECEMBER_IN_BERLIN, "de-DE", "date", undefined, "Europe/Berlin")).toBe("01.12.2026");
    expect(formatFieldDate(FIRST_OF_DECEMBER_IN_BERLIN, "de-DE", "date", undefined, "")).toBe("30.11.2026");
  });

  it("gives an empty string for a value that is not a finite number", async () => {
    const { formatFieldDate } = await load("Europe/Berlin");
    for (const value of [null, undefined, Number.NaN, "2026-12-01", { start: 1 }]) expect(formatFieldDate(value, "de-DE"), String(value)).toBe("");
  });

  it("falls back to English for a locale Intl does not take", async () => {
    const { formatFieldDate } = await load("Europe/Berlin");
    expect(formatFieldDate(FIRST_OF_DECEMBER_IN_BERLIN, "not a locale", "date", { year: "numeric", month: "long", day: "numeric" })).toBe("December 1, 2026");
  });

  it("formats in UTC instead of throwing a RangeError for a zone the runtime does not know, and reports it once", async () => {
    const error = vi.spyOn(console, "error").mockImplementation(() => undefined);
    const { formatFieldDate, siteTimeZone } = await load("Europe/Berln");
    expect(formatFieldDate(FIRST_OF_DECEMBER_IN_BERLIN, "de-DE", "date")).toBe("30.11.2026");
    expect(formatFieldDate(FIRST_OF_DECEMBER_IN_BERLIN, "de-DE", "date")).toBe("30.11.2026");
    expect(siteTimeZone()).toEqual({ state: "unknown", name: "Europe/Berln" });
    expect(error).toHaveBeenCalledTimes(1);
    expect(String(error.mock.calls[0]?.[0])).toContain('"Europe/Berln" (runtimeConfig.public.kestrelTimeZone)');
  });
});

describe("siteTimeZone", () => {
  beforeEach(() => {
    vi.resetModules();
  });

  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it("reads an empty or missing value as no site time zone", async () => {
    for (const value of ["", "  ", undefined]) {
      vi.resetModules();
      expect((await load(value)).siteTimeZone(), String(value)).toEqual({ state: "unset" });
    }
  });

  it("reads a known name without the spaces around it", async () => {
    expect((await load(" Europe/Berlin ")).siteTimeZone()).toEqual({ state: "set", name: "Europe/Berlin" });
  });
});
