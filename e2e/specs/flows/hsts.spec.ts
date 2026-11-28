import { spawn, type ChildProcess } from "node:child_process";
import { closeSync, mkdirSync, openSync, rmSync } from "node:fs";
import { join } from "node:path";
import { PORT, REPO_ROOT, WORK_DIR } from "../../support/env.ts";
import { expect, test } from "../../support/fixtures.ts";

const HSTS_PORT = PORT + 2;
const HSTS_URL = `http://127.0.0.1:${HSTS_PORT}`;
const HSTS_DIR = join(WORK_DIR, "hsts");
let server: ChildProcess | undefined;

test.describe.configure({ mode: "serial" });

test.beforeAll(async () => {
  rmSync(HSTS_DIR, { recursive: true, force: true });
  mkdirSync(join(HSTS_DIR, "data"), { recursive: true });
  const log = openSync(join(HSTS_DIR, "server.log"), "w");
  server = spawn(process.execPath, [join(REPO_ROOT, "playground", ".output", "server", "index.mjs")], {
    stdio: ["ignore", log, log],
    env: { ...process.env, NODE_ENV: "production", PORT: String(HSTS_PORT), NITRO_PORT: String(HSTS_PORT), NITRO_HOST: "127.0.0.1", KESTREL_DATA_DIR: join(HSTS_DIR, "data"), NUXT_KESTREL_HSTS_MAX_AGE: "300" },
  });
  closeSync(log);
  for (let attempt = 0; attempt < 240; attempt++) {
    const ready = await fetch(`${HSTS_URL}/api/ready`).then((r) => r.ok, () => false);
    if (ready) return;
    await new Promise((resolve) => setTimeout(resolve, 250));
  }
  throw new Error("the server with NUXT_KESTREL_HSTS_MAX_AGE did not become ready");
});

test.afterAll(() => {
  server?.kill("SIGTERM");
  server = undefined;
});

test("with NUXT_KESTREL_HSTS_MAX_AGE every answer carries Strict-Transport-Security, and a route rule's own header replaces it", async () => {
  for (const path of ["/", "/admin/login", "/api/ready", "/missing-page"]) {
    const response = await fetch(`${HSTS_URL}${path}`);
    expect(response.headers.get("strict-transport-security"), path).toBe("max-age=300");
  }
  const own = await fetch(`${HSTS_URL}/own-hsts`);
  expect(own.headers.get("strict-transport-security")).toBe("max-age=60; includeSubDomains");
});
