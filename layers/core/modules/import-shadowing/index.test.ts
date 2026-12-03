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

const layerSitePage: ImportEntry = { name: "useSitePage", from: `${CORE_LAYER}/app/composables/useSitePage.ts`, priority: -1 };
const layerLinkHref: ImportEntry = { name: "useLinkHref", from: `${CORE_LAYER}/app/composables/useLinkHref.ts`, priority: -1 };
const appSitePage: ImportEntry = { name: "useSitePage", from: "/project/app/composables/useSitePage.ts", priority: 0 };
const presetLinkHref: ImportEntry = { name: "useLinkHref", from: "@scope/links" };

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

    await host.call("imports:extend", [layerSitePage, appSitePage]);
    expect(warn).toHaveBeenCalledTimes(1);
    expect(warn.mock.calls[0]?.[0]).toContain("app/composables/useSitePage.ts");

    await host.call("imports:extend", [layerSitePage, appSitePage]);
    expect(warn).toHaveBeenCalledTimes(1);

    await host.call("imports:extend", [layerSitePage, appSitePage, { name: "useSitePage", from: "@scope/ui" }]);
    expect(warn).toHaveBeenCalledTimes(2);
  });

  it("reports a preset name remembered from imports:context against a layer name from imports:extend", async () => {
    const host = fakeNuxt();
    await importShadowing({}, host.nuxt);
    await host.call("modules:done");
    await host.call("imports:context", { getImports: () => Promise.resolve([presetLinkHref]) });
    await host.call("imports:extend", [layerLinkHref]);
    expect(warn).toHaveBeenCalledTimes(1);
    expect(warn.mock.calls[0]?.[0]).toContain('"useLinkHref"');
    expect(warn.mock.calls[0]?.[0]).toContain("@scope/links");
  });

  it("stays silent when nothing collides and when the preset context cannot be read", async () => {
    const host = fakeNuxt();
    await importShadowing({}, host.nuxt);
    await host.call("modules:done");
    await host.call("imports:context", { getImports: () => Promise.reject(new Error("context failed")) });
    await host.call("imports:extend", [layerSitePage, layerLinkHref]);
    expect(warn).not.toHaveBeenCalled();
  });
});
