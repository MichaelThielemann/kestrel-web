import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { consoleLogger } from "@michaelthielemann/kestrel";

const project = vi.hoisted(() => ({ modules: [] as { use: string; config?: unknown }[] }));

vi.mock("~~/kestrel.config", () => ({ default: { modules: project.modules } }));

type Plugin = () => void;

function isPlugin(value: unknown): value is Plugin {
  return typeof value === "function";
}

const ACCESS = { admin: "", site: "", trustProxy: false, proxyHops: 1, trustedHeader: "", trustedProxies: "", probes: "listed", probeDetails: "all" };

async function loadWith(access: Record<string, unknown>): Promise<typeof import("./access")> {
  vi.stubGlobal("useRuntimeConfig", () => ({ kestrel: { access: { ...ACCESS, ...access } } }));
  const module = await import("./access");
  if (!isPlugin(module.default)) throw new Error("the plugin does not export a function");
  module.default();
  return module;
}

describe("access plugin probe settings", () => {
  beforeEach(() => {
    project.modules.length = 0;
    vi.resetModules();
    vi.stubGlobal("defineNitroPlugin", (plugin: Plugin) => plugin);
  });

  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it("defaults to listed probes and details for all callers", async () => {
    const access = await loadWith({});
    expect(access.accessLists()).toMatchObject({ probes: "listed", probeDetails: "all" });
    expect(access.probeDetailsSetting()).toBe("all");
  });

  it("reads probes minimal and probeDetails admin", async () => {
    const access = await loadWith({ probes: "minimal", probeDetails: "admin" });
    expect(access.accessLists()).toMatchObject({ probes: "minimal", probeDetails: "admin" });
    expect(access.probeDetailsSetting()).toBe("admin");
  });

  it("takes an empty value as the default", async () => {
    const access = await loadWith({ probes: "", probeDetails: "  " });
    expect(access.accessLists()).toMatchObject({ probes: "listed", probeDetails: "all" });
    vi.resetModules();
    const unset = await loadWith({ probes: undefined, probeDetails: undefined });
    expect(unset.accessLists()).toMatchObject({ probes: "listed", probeDetails: "all" });
  });

  it("stops the start on a value it does not know", async () => {
    await expect(loadWith({ probes: "open" })).rejects.toThrow('ip allowlist: probes must be one of "listed", "minimal", got "open"');
    vi.resetModules();
    await expect(loadWith({ probeDetails: "none" })).rejects.toThrow('ip allowlist: probeDetails must be one of "all", "admin", got "none"');
  });
});

describe("access plugin open admin warning", () => {
  beforeEach(() => {
    project.modules.length = 0;
    vi.resetModules();
    vi.stubGlobal("defineNitroPlugin", (plugin: Plugin) => plugin);
  });

  afterEach(() => {
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
  });

  function openAdminWarnings(warn: { mock: { calls: unknown[][] } }): unknown[] {
    return warn.mock.calls.map((call) => call[0]).filter((message) => typeof message === "string" && message.includes("NUXT_KESTREL_ACCESS_ADMIN"));
  }

  it("warns once at start when the admin list is empty and no second factor is active", async () => {
    const warn = vi.spyOn(consoleLogger, "warn").mockImplementation(() => undefined);
    await loadWith({});
    const warnings = openAdminWarnings(warn);
    expect(warnings).toHaveLength(1);
    expect(warnings[0]).toContain("no second factor is active");
  });

  it("leaves the second factor out of the warning when mfa-totp enforces it", async () => {
    project.modules.push({ use: "@michaelthielemann/kestrel-mfa-totp", config: { secretKey: "k" } });
    const warn = vi.spyOn(consoleLogger, "warn").mockImplementation(() => undefined);
    await loadWith({});
    const warnings = openAdminWarnings(warn);
    expect(warnings).toHaveLength(1);
    expect(warnings[0]).not.toContain("second factor");
  });

  it("does not warn when the admin list is set", async () => {
    const warn = vi.spyOn(consoleLogger, "warn").mockImplementation(() => undefined);
    await loadWith({ admin: "203.0.113.0/24" });
    expect(openAdminWarnings(warn)).toHaveLength(0);
  });
});
