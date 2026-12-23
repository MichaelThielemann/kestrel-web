import { existsSync, readFileSync, rmSync } from "node:fs";
import { createServer, type Server } from "node:http";
import { join, resolve } from "node:path";
import { DatabaseSync } from "node:sqlite";
import { fileURLToPath } from "node:url";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { createApp, toNodeListener } from "h3";
import { boot, defineConfig, silentLogger, type Kestrel } from "@michaelthielemann/kestrel";
import { createKestrelHandler } from "@michaelthielemann/kestrel-h3";
import { setNuxtRenderer, type NuxtTarget } from "@michaelthielemann/kestrel-renderer-nuxt";
import { RENDER_PROBLEMS_HEADER } from "@michaelthielemann/kestrel-renderer-nuxt/static-marker";
import { presetModules } from "#kestrel/modules";
import { definePreset, presetModuleConfig } from "#kestrel/pipelines";
import type { Feature } from "#kestrel/pipelines";
import fieldTypes from "../../../playground/shared/field-types";
import { contentModel, contentTypes } from "../../../playground/shared/model";
import { checkDeliveryBuild } from "./utils/build-check";
import { tempDir } from "../../../test-setup/temp-dir.ts";

const PASSWORD_HASH =
  "scrypt$522f4ac87bfe4bcd100ba47a7d2aaec2$dbfc3f2d6cc38a76b21973d7c6f6d310a09506581c665f1f6601fd8fb3fa9bc3959689aea3e389f4d53eb8c7e70791ad4065e308763dd44609904134f0f5ee98";
const SITE_URL = "https://www.example.test";

function objectField(value: unknown, key: string): unknown {
  return typeof value === "object" && value !== null ? Reflect.get(value, key) : undefined;
}

async function until(check: () => boolean | Promise<boolean>, label: string): Promise<void> {
  const deadline = Date.now() + 20_000;
  while (!(await check())) {
    if (Date.now() > deadline) throw new Error(`timed out waiting for ${label}`);
    await new Promise((done) => setTimeout(done, 100));
  }
}

function page(path: string, version: string): Response {
  const html = `<!doctype html><html><head></head><body>${path} ${version}<script id="__NUXT_DATA__" type="application/json">[]</script></body></html>`;
  return new Response(html, { headers: { "content-type": "text/html; charset=utf-8" } });
}

const working = (version: string): NuxtTarget["fetch"] => (path) => Promise.resolve(page(path, version));

const failing: NuxtTarget["fetch"] = (path, onProblem) => {
  onProblem?.({ kind: "error", type: "quote", id: "b7", position: "3", code: "TypeError" });
  const response = page(path, "with a gap");
  response.headers.set(RENDER_PROBLEMS_HEADER, "1");
  return Promise.resolve(response);
};

const failingWithoutReporter = (path: string): Promise<Response> => {
  const response = page(path, "with a gap");
  response.headers.set(RENDER_PROBLEMS_HEADER, "1");
  return Promise.resolve(response);
};

describe.each(["in the request", "through the events queue"] as const)("pages whose block fails to render, events delivered %s", (delivered) => {
  const queued = delivered === "through the events queue";
  let appRoot = "";
  let kestrel: Kestrel | undefined;
  let server: Server | undefined;
  let base = "";
  let token = "";

  const file = (slug: string) => join(appRoot, "blobs", "site", slug, "index.html");
  const exported = (slug: string) => (existsSync(file(slug)) ? readFileSync(file(slug), "utf8") : "");
  const sitemap = () => {
    const path = join(appRoot, "blobs", "site", "sitemap.xml");
    return existsSync(path) ? readFileSync(path, "utf8") : "";
  };

  async function call(method: string, path: string, body?: unknown): Promise<unknown> {
    const headers: Record<string, string> = { authorization: `Bearer ${token}`, ...(body === undefined ? {} : { "content-type": "application/json" }) };
    const response = await fetch(`${base}/api${path}`, { method, headers, ...(body === undefined ? {} : { body: JSON.stringify(body) }) });
    const text = await response.text();
    if (!response.ok) throw new Error(`${method} ${path} answered ${response.status}: ${text}`);
    return text === "" ? undefined : JSON.parse(text);
  }

  async function start(build: string, fetchPage: NuxtTarget["fetch"]): Promise<void> {
    setNuxtRenderer({ fetch: fetchPage, dev: false, baseURL: "/" });
    const features: Feature[] = ["delivery", "sanitizeSvg", ...(queued ? ["eventsQueue" as const] : [])];
    const modules = presetModuleConfig({
      dataDir: appRoot,
      blobstore: { use: "@michaelthielemann/kestrel-blobstore-filesystem", config: { root: resolve(appRoot, "blobs") } },
      model: contentModel,
      features,
      fieldTypes,
      roles: { roles: { admin: ["*"], writer: ["pages.read", "pages.write"], reader: ["pages.read", "pages.manage"], editor: ["pages.read", "pages.write", "pages.manage"] }, anonymous: ["pages.read", "blog.read", "settings.read", "media.read"] },
      bootstrap: { username: "admin", passwordHash: PASSWORD_HASH },
      robots: { policy: "allow" },
      overrides: { "@michaelthielemann/kestrel-delivery-static": { dependencies: { render: queued ? "events" : "background", maxAttempts: 1 } } },
      ...(queued ? { eventsQueue: { pollMs: 50, maxAttempts: 1 } } : {}),
    });
    const preset = definePreset({ modules, features, collections: contentTypes, fieldTypes });
    const config = defineConfig({ modules, triggers: preset.triggers, http: null });
    const started = await boot({ config, modules: presetModules(config.modules), pipelines: preset.pipelines, logger: silentLogger });
    kestrel = started;
    await started.start();
    const app = createApp();
    app.use(createKestrelHandler(started, { mountPath: "/api" }));
    server = createServer(toNodeListener(app));
    await new Promise<void>((done) => server?.listen(0, "127.0.0.1", done));
    const address = server.address();
    base = `http://127.0.0.1:${typeof address === "object" && address !== null ? address.port : 0}`;
    token = "";
    token = String(objectField(await call("POST", "/login", { username: "admin", password: "change-me" }), "token"));
    expect(await checkDeliveryBuild(started, { build, siteUrl: SITE_URL, dev: false, pipelines: preset.pipelines, logger: silentLogger })).toBe(true);
  }

  async function stop(): Promise<void> {
    await new Promise<void>((done) => {
      if (server === undefined) return done();
      server.closeAllConnections();
      server.close(() => done());
    });
    await kestrel?.stop();
    server = undefined;
    kestrel = undefined;
  }

  async function publish(slug: string): Promise<string> {
    return String(objectField(await call("POST", "/pages", { locale: "de", slug, title: slug, status: "published", body: [] }), "id"));
  }

  async function delivery(id: string): Promise<unknown> {
    const rows: unknown = await call("GET", `/admin/publish-status/pages/${id}`);
    return Array.isArray(rows) ? rows.find((row) => objectField(row, "locale") === "de") : undefined;
  }

  function openPageJobs(): number {
    if (!queued) return 0;
    const db = new DatabaseSync(join(appRoot, "kestrel.db"), { readOnly: true });
    try {
      return Number(objectField(db.prepare("SELECT count(*) AS open FROM events_queue WHERE state IN ('pending', 'running') AND pipeline NOT IN ('refreshIndexes', 'refreshLlms')").get(), "open"));
    } finally {
      db.close();
    }
  }

  const inState = (id: string, state: string) => until(async () => objectField(await delivery(id), "state") === state, `${id} in state ${state}`);
  const failedPages = async () => objectField(await call("GET", "/admin/publish-status/pages"), "failed");

  beforeEach(() => {
    appRoot = tempDir("kestrel-web-failed-render-");
    process.env.KESTREL_APP_ROOT = appRoot;
    process.env.KESTREL_BLOCK_SCHEMA = fileURLToPath(new URL("../pipelines/__fixtures__/pages.body.json", import.meta.url));
    vi.stubEnv("NUXT_PUBLIC_SITE_URL", SITE_URL);
  });

  afterEach(async () => {
    await stop();
    vi.unstubAllEnvs();
    delete process.env.KESTREL_APP_ROOT;
    delete process.env.KESTREL_BLOCK_SCHEMA;
    rmSync(appRoot, { recursive: true, force: true });
  });

  it("does not put a page online whose first publish fails, and names the block in its status", async () => {
    await start("one", failing);
    const id = await publish("neu");
    await inState(id, "error");
    expect(await delivery(id)).toMatchObject({ state: "error", path: null, publishedAt: null, error: '/neu: Block "quote" (position 3, id b7) failed to render: TypeError; the server log has the message' });
    expect(existsSync(file("neu"))).toBe(false);
    expect(sitemap()).not.toContain("/neu");
  }, 60_000);

  it("renders the pages that used up their attempts again after a deployment that repairs the block, and not after a restart of the same build", async () => {
    await start("one", working("first"));
    const kept = await publish("alt");
    await until(() => exported("alt").includes("first"), "the first export");
    await stop();

    await start("two", failing);
    const never = await publish("neu");
    await inState(kept, "error");
    await inState(never, "error");
    await until(async () => (await failedPages()) === 2 && openPageJobs() === 0, "both pages without attempts left and no page job queued");
    expect(exported("alt")).toContain("first");
    await stop();

    const asked = vi.fn(working("repaired"));
    await start("two", asked);
    await new Promise((done) => setTimeout(done, 1500));
    expect(asked).not.toHaveBeenCalled();
    expect(await failedPages()).toBe(2);
    await stop();

    await start("three", working("repaired"));
    await inState(kept, "live");
    await inState(never, "live");
    await until(() => exported("alt").includes("repaired") && exported("neu").includes("repaired"), "the repaired exports");
    await until(() => sitemap().includes(`${SITE_URL}/neu`), "the page in the sitemap");
    expect(await failedPages()).toBe(0);
  }, 90_000);

  it("renders one page that used up its attempts again on request and leaves the others alone", async () => {
    let target = failing;
    let askedAt = 0;
    await start("one", (path, onProblem) => {
      askedAt = Date.now();
      return target(path, onProblem);
    });
    const asked = await publish("neu");
    const other = await publish("alt");
    await until(async () => (await failedPages()) === 2 && Date.now() - askedAt > 1000, "both pages without attempts left");

    target = working("repaired");
    expect(await call("POST", `/admin/rerender/pages/${asked}`)).toEqual(await call("GET", `/admin/publish-status/pages/${asked}`));
    expect(objectField(await delivery(asked), "state")).toBe("live");
    expect(exported("neu")).toContain("repaired");
    expect(objectField(await delivery(other), "state")).toBe("error");
    expect(await failedPages()).toBe(1);
    await expect(call("POST", "/admin/rerender/pages/unknown")).rejects.toThrow("answered 404");
    expect(await call("GET", "/admin/publish-status/pages/unknown")).toEqual([]);
  }, 60_000);

  it("renders a page again only for a caller who may both write the page and read its publish status", async () => {
    const asked = vi.fn(working("first"));
    await start("one", asked);
    const id = await publish("neu");
    await until(() => exported("neu").includes("first"), "the first export");
    const answers: [string, number][] = [];
    for (const role of ["writer", "reader", "editor"]) {
      await call("POST", "/users", { username: role, password: `${role}-passphrase`, roles: [role] });
      const own = String(objectField(await call("POST", "/login", { username: role, password: `${role}-passphrase` }), "token"));
      asked.mockClear();
      const response = await fetch(`${base}/api/admin/rerender/pages/${id}`, { method: "POST", headers: { authorization: `Bearer ${own}` } });
      answers.push([role, response.status]);
      expect(asked.mock.calls.length > 0, role).toBe(response.ok);
    }
    expect(answers).toEqual([["writer", 403], ["reader", 403], ["editor", 200]]);
  }, 60_000);

  it("serves a render target that takes only the path: it exports whole pages and names the number of failures otherwise", async () => {
    const target = (path: string): Promise<Response> => (path.endsWith("/kaputt") ? failingWithoutReporter(path) : working("whole")(path));
    await start("one", target);
    const whole = await publish("ganz");
    const broken = await publish("kaputt");
    await inState(whole, "live");
    expect(exported("ganz")).toContain("whole");
    await inState(broken, "error");
    expect(objectField(await delivery(broken), "error")).toContain("/kaputt rendered without 1 part(s) of the page");
    expect(existsSync(file("kaputt"))).toBe(false);
  }, 60_000);
});
