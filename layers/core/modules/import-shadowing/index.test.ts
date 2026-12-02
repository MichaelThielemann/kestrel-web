import { fileURLToPath } from "node:url";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { boundaryCast } from "@michaelthielemann/kestrel/cast";
import type { Nuxt } from "@nuxt/schema";
import type { ImportEntry } from "./shadowing";

const warn = vi.fn<(message: string) => void>();

vi.mock("@nuxt/kit", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@nuxt/kit")>()),
  useLogger: () => ({ warn }),
}));

const { default: importShadowing } = await import("./index");

const CORE_LAYER = fileURLToPath(new URL("../..", import.meta.url)).replace(/\/$/, "");

type Handler = (...args: never[]) => unknown;

function fakeNuxt() {
  const handlers = new Map<string, Handler[]>();
  const nuxt = {
    options: {
      rootDir: "/project",
      _layers: [
        { cwd: "/project", config: { srcDir: "/project/app" } },
        { cwd: CORE_LAYER, config: { srcDir: `${CORE_LAYER}/app` } },
      ],
    },
    hook(name: string, handler: Handler) {
      handlers.set(name, [...(handlers.get(name) ?? []), handler]);
    },
  };
  return {
    nuxt: boundaryCast<Nuxt>(nuxt, "host"),
    registered: (name: string) => (handlers.get(name) ?? []).length,
    async call(name: string, ...args: unknown[]) {
      for (const handler of [...(handlers.get(name) ?? [])]) await boundaryCast<(...values: unknown[]) => unknown>(handler, "host")(...args);
    },
  };
}

const layerToast: ImportEntry = { name: "useToast", from: `${CORE_LAYER}/app/composables/useToast.ts`, priority: -1 };
const layerQuery: ImportEntry = { name: "useMediaQuery", from: `${CORE_LAYER}/app/composables/useMediaQuery.ts`, priority: -1 };
const appToast: ImportEntry = { name: "useToast", from: "/project/app/composables/useToast.ts", priority: 0 };
const presetQuery: ImportEntry = { name: "useMediaQuery", from: "@vueuse/core" };

beforeEach(() => warn.mockClear());

describe("kestrel-import-shadowing", () => {
  it("registers the check in modules:done, so that imports added by other modules in setup are in the list", async () => {
    const host = fakeNuxt();
    await importShadowing({}, host.nuxt);
    expect(host.registered("imports:extend")).toBe(0);
    expect(host.registered("imports:context")).toBe(1);
    await host.call("modules:done");
    expect(host.registered("imports:extend")).toBe(1);
  });

  it("only warns, once per name and source, over repeated runs of imports:extend", async () => {
    const host = fakeNuxt();
    await importShadowing({}, host.nuxt);
    await host.call("modules:done");
    await host.call("imports:context", { getImports: () => Promise.resolve([]) });

    await host.call("imports:extend", [layerToast, appToast]);
    expect(warn).toHaveBeenCalledTimes(1);
    expect(warn.mock.calls[0]?.[0]).toContain("app/composables/useToast.ts");

    await host.call("imports:extend", [layerToast, appToast]);
    expect(warn).toHaveBeenCalledTimes(1);

    await host.call("imports:extend", [layerToast, appToast, { name: "useToast", from: "@scope/ui" }]);
    expect(warn).toHaveBeenCalledTimes(2);
  });

  it("reports a preset name remembered from imports:context against a layer name from imports:extend", async () => {
    const host = fakeNuxt();
    await importShadowing({}, host.nuxt);
    await host.call("modules:done");
    await host.call("imports:context", { getImports: () => Promise.resolve([presetQuery]) });
    await host.call("imports:extend", [layerQuery]);
    expect(warn).toHaveBeenCalledTimes(1);
    expect(warn.mock.calls[0]?.[0]).toContain('"useMediaQuery"');
    expect(warn.mock.calls[0]?.[0]).toContain("@vueuse/core");
  });

  it("stays silent when nothing collides and when the preset context cannot be read", async () => {
    const host = fakeNuxt();
    await importShadowing({}, host.nuxt);
    await host.call("modules:done");
    await host.call("imports:context", { getImports: () => Promise.reject(new Error("context failed")) });
    await host.call("imports:extend", [layerToast, layerQuery]);
    expect(warn).not.toHaveBeenCalled();
  });
});
