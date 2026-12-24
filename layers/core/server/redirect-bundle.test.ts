import { existsSync, readFileSync, rmSync } from "node:fs";
import { join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { boot, defineConfig, type Kestrel, type ModuleDefinition } from "@michaelthielemann/kestrel";
import { boundaryCast } from "@michaelthielemann/kestrel/cast";
import { silentLogger } from "@michaelthielemann/kestrel/logger";
import { ok } from "@michaelthielemann/kestrel/result";
import { PERSISTENCE } from "@michaelthielemann/kestrel-contracts/persistence2";
import type { Renderer } from "@michaelthielemann/kestrel-contracts/renderer2";
import { expectOk } from "@michaelthielemann/kestrel-contracts/testing/result";
import rendererNuxt from "@michaelthielemann/kestrel-renderer-nuxt";
import insights from "@michaelthielemann/kestrel-insights";
import { presetModules } from "#kestrel/modules";
import { definePreset, presetModuleConfig } from "#kestrel/pipelines";
import type { Feature } from "#kestrel/pipelines";
import { tempDir } from "../../../test-setup/temp-dir.ts";

const PASSWORD_HASH = "scrypt$522f4ac87bfe4bcd100ba47a7d2aaec2$dbfc3f2d6cc38a76b21973d7c6f6d310a09506581c665f1f6601fd8fb3fa9bc3959689aea3e389f4d53eb8c7e70791ad4065e308763dd44609904134f0f5ee98";
const NO_POLLING_MS = 3_600_000;

interface Render {
  path: string;
  outcome: string;
}

interface QueueRow {
  id: string;
  name: string;
  payload: Record<string, unknown>;
  pipeline: string;
}

function resolvingRenderer(kestrel: () => Kestrel, renders: Render[]): ModuleDefinition {
  const renderer: Renderer = {
    formats: () => ["html"],
    render: async ({ path, document }) => {
      const { result } = await kestrel().run("resolvePage", { trigger: { kind: "http", name: "GET /site/*path" }, params: { path } });
      const target = boundaryCast<{ redirect?: { to: string } } | undefined>(result, "host")?.redirect?.to;
      renders.push({ path, outcome: target ?? String(document.title) });
      if (target !== undefined) return ok({ kind: "withheld", reason: "redirected", target });
      return ok({ kind: "rendered", data: `<html><body><h1>${String(document.title)}</h1></body></html>`, contentType: "text/html", extension: "html" });
    },
  };
  return { ...rendererNuxt, setup: () => Promise.resolve(renderer) };
}

describe("a redirect that comes and goes before redirects.json is written, with the events queue", () => {
  let appRoot: string;

  beforeEach(() => {
    appRoot = tempDir("kestrel-web-redirect-bundle-");
    process.env.KESTREL_APP_ROOT = appRoot;
    process.env.KESTREL_BLOCK_SCHEMA = fileURLToPath(new URL("../pipelines/__fixtures__/pages.body.json", import.meta.url));
  });

  afterEach(() => {
    delete process.env.KESTREL_APP_ROOT;
    delete process.env.KESTREL_BLOCK_SCHEMA;
    rmSync(appRoot, { recursive: true, force: true });
  });

  async function site() {
    const { contentModel, contentTypes, features } = await import("../../../playground/shared/model");
    const { default: collectionsUi } = await import("../../../playground/shared/collections-ui");
    const { default: fieldTypes } = await import("../../../playground/shared/field-types");
    const activeFeatures = [...features, "eventsQueue"] as readonly Feature[];
    const modules = presetModuleConfig({
      dataDir: appRoot,
      blobstore: { use: "@michaelthielemann/kestrel-blobstore-filesystem", config: { root: resolve(appRoot, "blobs") } },
      model: contentModel,
      features: activeFeatures,
      replication: { siteId: "test-site" },
      collectionsUi,
      fieldTypes,
      audit: { retentionDays: 365 },
      eventsQueue: { pollMs: NO_POLLING_MS },
      roles: { roles: { admin: ["*"] }, anonymous: ["pages.read", "blog.read", "media.read", "settings.read"] },
      bootstrap: { username: "admin", passwordHash: PASSWORD_HASH },
    });
    const preset = definePreset({ modules, features: activeFeatures, collections: contentTypes, collectionsUi, fieldTypes });
    const renders: Render[] = [];
    const booted: { kestrel?: Kestrel } = {};
    const kestrel = await boot({
      config: { ...defineConfig({ modules, triggers: preset.triggers, http: null }), http: null },
      modules: presetModules(modules, {
        "@michaelthielemann/kestrel-insights": insights,
        "@michaelthielemann/kestrel-renderer-nuxt": resolvingRenderer(() => booted.kestrel!, renders),
      }),
      pipelines: preset.pipelines,
      logger: silentLogger,
    });
    booted.kestrel = kestrel;
    await kestrel.start();
    const queue = kestrel.contracts.find(PERSISTENCE)!;

    async function run(pipeline: string, input: { params?: Record<string, string>; query?: Record<string, string>; body?: Record<string, unknown> } = {}, headers: Record<string, string> = {}): Promise<Record<string, unknown>> {
      const done = await kestrel.run(pipeline, { trigger: { kind: "http", name: pipeline }, headers, ...input });
      if (done.status !== 200) throw new Error(`${pipeline} answered ${done.status}: ${done.error ?? ""}`);
      return boundaryCast<Record<string, unknown>>(done.result, "host");
    }
    const { token } = await run("login", { body: { username: "admin", password: "change-me" } });
    const headers = { authorization: `Bearer ${String(token)}` };

    async function deliver(chosen: (pipeline: string) => boolean = () => true): Promise<void> {
      for (;;) {
        const waiting = expectOk(await queue.findMany("events_queue", { state: "pending" }, { sort: { createdAt: "asc" } })).items;
        const rows = boundaryCast<QueueRow[]>(waiting, "host").filter((row) => chosen(row.pipeline));
        if (rows.length === 0) return;
        for (const row of rows) {
          expectOk(await queue.updateOne("events_queue", row.id, { state: "done", coalesceKey: null, finishedAt: Date.now() }));
          const done = await kestrel.run(row.pipeline, { trigger: { kind: "event", name: row.name }, payload: row.payload });
          if (done.status !== 200) throw new Error(`${row.pipeline} answered ${done.status}: ${done.error ?? ""}`);
        }
      }
    }

    const file = (name: string): string => {
      const at = join(appRoot, "blobs", "site", name);
      return existsSync(at) ? readFileSync(at, "utf8") : "";
    };
    return {
      kestrel,
      renders,
      deliver,
      file,
      run: (pipeline: string, input?: Parameters<typeof run>[1]) => run(pipeline, input, headers),
      publish: (slug: string, title: string) => run("createPage", { body: { locale: "de", slug, title, status: "published", body: [], accent: "#123456" } }, headers),
    };
  }

  it("shows the page that took over the address on the public site", async () => {
    const { kestrel, renders, deliver, file, run, publish } = await site();
    try {
      const first = await publish("termine", "Termine");
      await deliver();
      expect(file("termine/index.html")).toContain("<h1>Termine</h1>");
      await run("refreshRedirects");
      expect(await run("refreshRedirects")).toMatchObject({ skipped: "current" });

      await run("updatePage", { params: { id: String(first.id) }, query: { locale: "de", expectedUpdatedAt: String(first.updatedAt) }, body: { slug: "termine-archiv" } });
      await deliver((pipeline) => pipeline === "pathsMovedRedirects");
      await publish("termine", "Neue Termine");
      await deliver((pipeline) => pipeline !== "pathsMovedRedirects" && pipeline !== "refreshRedirects");
      expect(renders.filter(({ path }) => path === "/termine").at(-1)).toEqual({ path: "/termine", outcome: "/termine-archiv" });

      await deliver((pipeline) => pipeline !== "refreshRedirects");
      await deliver();
      expect(file("termine/index.html")).toContain("<h1>Neue Termine</h1>");
      expect(file("termine-archiv/index.html")).toContain("<h1>Termine</h1>");
      expect(JSON.parse(file("redirects.json"))).toEqual([]);
    } finally {
      await kestrel.stop();
    }
  });
});
