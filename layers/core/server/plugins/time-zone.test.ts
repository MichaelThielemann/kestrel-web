import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

type Plugin = () => void;

function isPlugin(value: unknown): value is Plugin {
  return typeof value === "function";
}

async function start(kestrelTimeZone: unknown): Promise<void> {
  vi.stubGlobal("useRuntimeConfig", () => ({ public: { kestrelTimeZone } }));
  const module = await import("./time-zone");
  if (!isPlugin(module.default)) throw new Error("the plugin does not export a function");
  module.default();
}

describe("time zone plugin", () => {
  beforeEach(() => {
    vi.resetModules();
    vi.stubGlobal("defineNitroPlugin", (plugin: Plugin) => plugin);
  });

  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it("starts without a time zone", async () => {
    for (const value of ["", "  ", undefined, null]) await expect(start(value), String(value)).resolves.toBeUndefined();
  });

  it("starts with a time zone the server knows", async () => {
    for (const value of ["Europe/Berlin", "UTC", "America/New_York", " Asia/Tokyo "]) await expect(start(value), value).resolves.toBeUndefined();
  });

  it("stops the start on a name the server does not know and names the key, the variable and the value", async () => {
    for (const value of ["Europe/Berln", "CET+1", 123]) {
      vi.resetModules();
      await expect(start(value), String(value)).rejects.toThrow(`time zone: public.kestrelTimeZone (NUXT_PUBLIC_KESTREL_TIME_ZONE) must be an IANA time zone name such as "Europe/Berlin", got ${JSON.stringify(value)}`);
    }
  });
});
