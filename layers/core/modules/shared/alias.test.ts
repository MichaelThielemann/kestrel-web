import { describe, expect, it } from "vitest";
import { boundaryCast } from "@michaelthielemann/kestrel/cast";
import type { Nuxt } from "@nuxt/schema";
import { addViteAlias, registerKestrelAlias } from "./alias";

type Handler = (config: Record<string, unknown>) => void;

function fakeNuxt() {
  const hooks = new Map<string, Handler[]>();
  const options = { alias: boundaryCast<Record<string, string>>({}, "host") };
  const nuxt = {
    options,
    hook(name: string, handler: Handler) {
      hooks.set(name, [...(hooks.get(name) ?? []), handler]);
    },
  };
  return {
    nuxt: boundaryCast<Nuxt>(nuxt, "host"),
    options,
    runHook(name: string, config: Record<string, unknown>) {
      for (const handler of hooks.get(name) ?? []) handler(config);
      return config;
    },
    hookNames: () => [...hooks.keys()].sort(),
  };
}

describe("registerKestrelAlias", () => {
  it("sets Nuxt, Vite and Nitro by default", () => {
    const host = fakeNuxt();
    registerKestrelAlias(host.nuxt, "#kestrel/x", "/build/x.mjs");
    expect(host.options.alias).toEqual({ "#kestrel/x": "/build/x.mjs" });
    expect(host.runHook("vite:extendConfig", {})).toEqual({ resolve: { alias: { "#kestrel/x": "/build/x.mjs" } } });
    expect(host.runHook("nitro:config", {})).toEqual({ alias: { "#kestrel/x": "/build/x.mjs" } });
  });

  it("sets only the chosen targets", () => {
    const viteOnly = fakeNuxt();
    registerKestrelAlias(viteOnly.nuxt, "#kestrel/images", "/images.mjs", { nuxt: false, nitro: false });
    expect(viteOnly.options.alias).toEqual({});
    expect(viteOnly.hookNames()).toEqual(["vite:extendConfig"]);

    const noNitro = fakeNuxt();
    registerKestrelAlias(noNitro.nuxt, "#kestrel/canvas", "/canvas.vue", { nitro: false });
    expect(noNitro.options.alias).toEqual({ "#kestrel/canvas": "/canvas.vue" });
    expect(noNitro.hookNames()).toEqual(["vite:extendConfig"]);

    const bundlersOnly = fakeNuxt();
    registerKestrelAlias(bundlersOnly.nuxt, "#kestrel/blocks", "/blocks.mjs", { nuxt: false });
    expect(bundlersOnly.options.alias).toEqual({});
    expect(bundlersOnly.hookNames()).toEqual(["nitro:config", "vite:extendConfig"]);
  });

  it("keeps an existing Nitro alias of the same id and every other one", () => {
    const host = fakeNuxt();
    registerKestrelAlias(host.nuxt, "#kestrel/x", "/build/x.mjs");
    expect(host.runHook("nitro:config", { alias: { "#kestrel/x": "/other.mjs", "#other": "/o" } })).toEqual({ alias: { "#kestrel/x": "/other.mjs", "#other": "/o" } });
  });

  it("keeps an existing Vite object entry of the same id", () => {
    const host = fakeNuxt();
    registerKestrelAlias(host.nuxt, "#kestrel/x", "/build/x.mjs");
    expect(host.runHook("vite:extendConfig", { resolve: { alias: { "#kestrel/x": "/other.mjs" } } })).toEqual({ resolve: { alias: { "#kestrel/x": "/other.mjs" } } });
  });

  it("registers each id on its own", () => {
    const host = fakeNuxt();
    registerKestrelAlias(host.nuxt, "#kestrel/a", "/a.mjs");
    registerKestrelAlias(host.nuxt, "#kestrel/b", "/b.mjs", { nitro: false });
    expect(host.runHook("nitro:config", {})).toEqual({ alias: { "#kestrel/a": "/a.mjs" } });
    expect(host.runHook("vite:extendConfig", {})).toEqual({ resolve: { alias: { "#kestrel/b": "/b.mjs", "#kestrel/a": "/a.mjs" } } });
  });
});

describe("addViteAlias", () => {
  it("puts the new entry first in an alias array", () => {
    const config = { resolve: { alias: [{ find: "#old", replacement: "/old" }] } };
    addViteAlias(config, "#kestrel/x", "/x.mjs");
    expect(config.resolve.alias).toEqual([
      { find: "#kestrel/x", replacement: "/x.mjs" },
      { find: "#old", replacement: "/old" },
    ]);
  });
});
