import { describe, expect, it } from "vitest";
import { boot, silentLogger, type ModuleManifest } from "@michaelthielemann/kestrel";
import rendererNuxt, { configSchema } from "./index.ts";

const USE = "@michaelthielemann/kestrel-renderer-nuxt";

async function describedConfig(entryConfig: Record<string, unknown>): Promise<ModuleManifest["config"] | undefined> {
  const kestrel = await boot({
    config: { modules: [{ use: USE, config: entryConfig }], triggers: [], http: null },
    modules: { [USE]: rendererNuxt },
    pipelines: [],
    logger: silentLogger,
  });
  try {
    return kestrel.describe().modules.find((entry) => entry.name === "renderer/nuxt")?.config;
  } finally {
    await kestrel.stop();
  }
}

const SCHEMA = {
  type: "object",
  properties: {
    assets: { type: "boolean", default: true },
    failOnRenderProblems: { type: "boolean", default: false },
    fetchTimeoutMs: { type: "integer", exclusiveMinimum: 0, default: 65_000 },
  },
  additionalProperties: false,
};

describe("renderer/nuxt config", () => {
  it("boots and describes assets and failOnRenderProblems as optional booleans that default to true and false, and fetchTimeoutMs as an optional integer that defaults to 65000", async () => {
    const config = await describedConfig({});
    expect(config?.schema).toEqual(SCHEMA);
    expect(config?.variables).toEqual([
      { path: "assets", type: "boolean", required: false, default: true, secret: false, set: false, status: "default", value: true, redacted: false },
      { path: "failOnRenderProblems", type: "boolean", required: false, default: false, secret: false, set: false, status: "default", value: false, redacted: false },
      { path: "fetchTimeoutMs", type: "integer", required: false, default: 65_000, secret: false, set: false, status: "default", value: 65_000, redacted: false },
    ]);
  });

  it("describes the values the entry sets", async () => {
    const config = await describedConfig({ assets: false, failOnRenderProblems: true, fetchTimeoutMs: 30_000 });
    expect(config?.schema).toEqual(SCHEMA);
    expect(config?.variables).toEqual([
      { path: "assets", type: "boolean", required: false, default: true, secret: false, set: true, status: "set", value: false, redacted: false },
      { path: "failOnRenderProblems", type: "boolean", required: false, default: false, secret: false, set: true, status: "set", value: true, redacted: false },
      { path: "fetchTimeoutMs", type: "integer", required: false, default: 65_000, secret: false, set: true, status: "set", value: 30_000, redacted: false },
    ]);
  });

  it("fills assets with true, failOnRenderProblems with false and fetchTimeoutMs with 65000 when the entry leaves them out", () => {
    expect(configSchema.parse({})).toEqual({ assets: true, failOnRenderProblems: false, fetchTimeoutMs: 65_000 });
  });

  it("refuses an unknown key and values that are not booleans", () => {
    expect(configSchema.safeParse({ assets: true, extra: 1 }).success).toBe(false);
    expect(configSchema.safeParse({ assets: "yes" }).success).toBe(false);
    expect(configSchema.safeParse({ failOnRenderProblems: "yes" }).success).toBe(false);
    expect(configSchema.safeParse({ fetchTimeoutMs: 0 }).success).toBe(false);
    expect(configSchema.safeParse({ fetchTimeoutMs: 1.5 }).success).toBe(false);
  });
});
