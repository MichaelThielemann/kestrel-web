import { mkdtempSync, rmSync } from "node:fs";
import { createServer } from "node:http";
import type { AddressInfo } from "node:net";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { afterAll, afterEach, beforeAll, describe, expect, it } from "vitest";
import { createApp, toNodeListener } from "h3";
import { boot, defineConfig, defineModule, silentLogger, type Kestrel } from "@michaelthielemann/kestrel";
import { boundaryCast } from "@michaelthielemann/kestrel/cast";
import { definePipeline } from "@michaelthielemann/kestrel/definePipeline";
import { ok } from "@michaelthielemann/kestrel/result";
import referencesDefault from "@michaelthielemann/kestrel-references-default";
import { presetModules } from "#kestrel/modules";
import { definePreset, presetModuleConfig } from "#kestrel/pipelines";
import { kestrelHandlers } from "./utils/kestrel-handlers";

const OWN_USE = "./modules/greet/module.ts";

const greet = defineModule({
  name: "greet/default",
  provides: [],
  requires: [],
  configSchema: referencesDefault.configSchema,
  setup: () => Promise.resolve({}),
  steps: () => ({
    say: (ctx) => Promise.resolve(ok({ ...ctx, result: { message: "hello from a module of the project" } })),
  }),
  describe: () => ({
    say: { summary: "Put a greeting on the result", reads: [], writes: ["result"], output: { type: "object", properties: { message: { type: "string" } }, required: ["message"] } },
  }),
});

let appRoot: string;
let close: (() => Promise<void>) | undefined;

beforeAll(() => {
  appRoot = mkdtempSync(join(tmpdir(), "kestrel-web-own-module-"));
  process.env.KESTREL_APP_ROOT = appRoot;
  process.env.KESTREL_BLOCK_SCHEMA = fileURLToPath(new URL("../pipelines/__fixtures__/pages.body.json", import.meta.url));
});

afterEach(async () => {
  await close?.();
  close = undefined;
});

afterAll(() => {
  delete process.env.KESTREL_APP_ROOT;
  delete process.env.KESTREL_BLOCK_SCHEMA;
  rmSync(appRoot, { recursive: true, force: true });
});

const PASSWORD_HASH =
  "scrypt$522f4ac87bfe4bcd100ba47a7d2aaec2$dbfc3f2d6cc38a76b21973d7c6f6d310a09506581c665f1f6601fd8fb3fa9bc3959689aea3e389f4d53eb8c7e70791ad4065e308763dd44609904134f0f5ee98";

function projectConfig() {
  const collections = { settings: { kind: "single" as const, fields: { title: { type: "text" } } } };
  const modules = [
    ...presetModuleConfig({
      dataDir: appRoot,
      blobstore: { use: "@michaelthielemann/kestrel-blobstore-filesystem", config: { root: resolve(appRoot, "blobs") } },
      model: { types: collections },
      features: [],
      roles: { roles: { admin: ["*"] }, anonymous: [] },
      bootstrap: { username: "admin", passwordHash: PASSWORD_HASH },
    }),
    { use: OWN_USE, config: { targets: {} } },
  ];
  const preset = definePreset({ modules, features: [], collections });
  const pipelines = [...preset.pipelines, definePipeline({ name: "greet", steps: ["authn.requireUser", "authz.requireRole", "authz.require:settings.read", "greet.say"] })];
  const triggers = [...preset.triggers, { http: "GET /greet", pipeline: "greet" }];
  return { config: defineConfig({ modules, triggers, http: null }), pipelines };
}

async function serve(kestrel: Kestrel): Promise<string> {
  const handlers = kestrelHandlers(Promise.resolve(kestrel), {
    logger: silentLogger,
    policy: () => ({ trustProxy: false, proxyHops: 1, trustedHeader: "", trustedProxies: [] }),
    inlineTypes: () => [],
    maxBodyBytes: () => undefined,
    onBootFailure: () => {},
    status: () => ({ state: "failed" as const }),
  });
  const handler = await handlers.kestrelHandler;
  const server = createServer(toNodeListener(createApp().use(handler)));
  await new Promise<void>((resolvePromise) => server.listen(0, "127.0.0.1", resolvePromise));
  close = () => new Promise((resolvePromise) => { server.closeAllConnections(); server.close(() => resolvePromise()); });
  return `http://127.0.0.1:${boundaryCast<AddressInfo>(server.address(), "host").port}`;
}

describe("a module and a pipeline of the project", () => {
  it("boots next to the preset and answers its route", async () => {
    const { config, pipelines } = projectConfig();
    const modules = presetModules(config.modules, { [OWN_USE]: greet });
    const kestrel = await boot({ config: { ...config, http: null }, modules, pipelines, logger: silentLogger });
    try {
      await kestrel.start();
      const base = await serve(kestrel);
      const login = await kestrel.run("login", { trigger: { kind: "http", name: "POST /login" }, body: { username: "admin", password: "change-me" } });
      const token = login.result !== null && typeof login.result === "object" && "token" in login.result ? String(login.result.token) : "";
      const response = await fetch(`${base}/api/greet`, { headers: { authorization: `Bearer ${token}` } });
      expect(response.status).toBe(200);
      expect(await response.json()).toEqual({ message: "hello from a module of the project" });
    } finally {
      await kestrel.stop();
    }
  }, 20000);

  it("is refused by presetModules() when kestrel.modules.ts does not pass it as extra", () => {
    const { config } = projectConfig();
    expect(() => presetModules(config.modules)).toThrow(/"\.\/modules\/greet\/module\.ts".*kestrel\.modules\.ts/);
  });
});
