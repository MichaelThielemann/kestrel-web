import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

interface FakeEvent {
  headers: Map<string, string>;
}

type RequestHook = (event: FakeEvent) => void;
type Plugin = (nitro: { hooks: { hook: (name: string, handler: RequestHook) => void } }) => void;

function isPlugin(value: unknown): value is Plugin {
  return typeof value === "function";
}

async function start(hstsMaxAge: unknown): Promise<RequestHook | undefined> {
  vi.stubGlobal("useRuntimeConfig", () => ({ kestrel: { hstsMaxAge } }));
  const module = await import("./hsts");
  if (!isPlugin(module.default)) throw new Error("the plugin does not export a function");
  let onRequest: RequestHook | undefined;
  module.default({ hooks: { hook: (name, handler) => { if (name === "request") onRequest = handler; } } });
  return onRequest;
}

function answer(onRequest: RequestHook | undefined): string | undefined {
  const event: FakeEvent = { headers: new Map() };
  onRequest?.(event);
  return event.headers.get("strict-transport-security");
}

describe("hsts plugin", () => {
  beforeEach(() => {
    vi.resetModules();
    vi.stubGlobal("defineNitroPlugin", (plugin: Plugin) => plugin);
    vi.stubGlobal("setResponseHeader", (event: FakeEvent, name: string, value: string) => event.headers.set(name, value));
  });

  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it("sends no header by default", async () => {
    expect(await start(0)).toBeUndefined();
    expect(answer(await start(0))).toBeUndefined();
  });

  it("takes an empty or missing value as the default", async () => {
    for (const value of ["", "  ", undefined, null]) expect(await start(value), String(value)).toBeUndefined();
  });

  it("sends max-age without includeSubDomains or preload on every answer once a value is set", async () => {
    const onRequest = await start(31536000);
    expect(answer(onRequest)).toBe("max-age=31536000");
    expect(answer(onRequest)).toBe("max-age=31536000");
  });

  it("reads the value from the environment as text", async () => {
    expect(answer(await start("86400"))).toBe("max-age=86400");
    expect(answer(await start(" 300 "))).toBe("max-age=300");
  });

  it("stops the start on a value that is not a whole number of seconds", async () => {
    for (const value of [-1, 1.5, "1y", "max-age=300", true, Number.MAX_SAFE_INTEGER + 2]) {
      vi.resetModules();
      await expect(start(value), String(value)).rejects.toThrow(/^hsts: hstsMaxAge \(NUXT_KESTREL_HSTS_MAX_AGE\) must be a whole number of seconds, 0 or more, got /);
    }
  });
});
