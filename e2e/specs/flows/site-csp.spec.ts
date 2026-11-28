import { spawn, type ChildProcess } from "node:child_process";
import { closeSync, mkdirSync, openSync, rmSync } from "node:fs";
import { join } from "node:path";
import { Api } from "../../support/api.ts";
import { ADMIN, PORT, REPO_ROOT, WORK_DIR } from "../../support/env.ts";
import { expect, test } from "../../support/fixtures.ts";

const SITE_CSP_PORT = PORT + 3;
const SITE_CSP_URL = `http://127.0.0.1:${SITE_CSP_PORT}`;
const SITE_CSP_DIR = join(WORK_DIR, "site-csp");
const POLICY = "default-src 'self'; img-src 'self' data:; report-uri /csp-reports";
let server: ChildProcess | undefined;

test.describe.configure({ mode: "serial" });

test.beforeAll(async () => {
  rmSync(SITE_CSP_DIR, { recursive: true, force: true });
  mkdirSync(join(SITE_CSP_DIR, "data"), { recursive: true });
  const log = openSync(join(SITE_CSP_DIR, "server.log"), "w");
  server = spawn(process.execPath, [join(REPO_ROOT, "playground", ".output", "server", "index.mjs")], {
    stdio: ["ignore", log, log],
    env: { ...process.env, NODE_ENV: "production", PORT: String(SITE_CSP_PORT), NITRO_PORT: String(SITE_CSP_PORT), NITRO_HOST: "127.0.0.1", KESTREL_DATA_DIR: join(SITE_CSP_DIR, "data"), NUXT_KESTREL_SITE_CSP_REPORT_ONLY: POLICY },
  });
  closeSync(log);
  for (let attempt = 0; attempt < 240; attempt++) {
    const ready = await fetch(`${SITE_CSP_URL}/api/ready`).then((r) => r.ok, () => false);
    if (ready) return;
    await new Promise((resolve) => setTimeout(resolve, 250));
  }
  throw new Error("the server with NUXT_KESTREL_SITE_CSP_REPORT_ONLY did not become ready");
});

test.afterAll(() => {
  server?.kill("SIGTERM");
  server = undefined;
});

test("with NUXT_KESTREL_SITE_CSP_REPORT_ONLY the site's pages and the preview report against the policy, and the admin keeps its own", async () => {
  const admin = await new Api(SITE_CSP_URL).login(ADMIN.username, ADMIN.password);
  await admin.call("POST", "/pages", { locale: "de", slug: "berichtet", title: "Berichtet", status: "published", body: [{ id: "b1", type: "prose", props: { body: "<p>Text</p>" } }] });
  await expect.poll(async () => (await fetch(`${SITE_CSP_URL}/berichtet`)).status).toBe(200);

  for (const path of ["/berichtet", "/_preview/anything"]) {
    const response = await fetch(`${SITE_CSP_URL}${path}`);
    expect(response.headers.get("content-security-policy-report-only"), path).toBe(POLICY);
    expect(response.headers.get("content-security-policy"), path).toBeNull();
  }
  const adminPage = await fetch(`${SITE_CSP_URL}/admin/login`);
  expect(adminPage.headers.get("content-security-policy-report-only")).toBeNull();
  expect(adminPage.headers.get("content-security-policy")).toMatch(/^script-src 'nonce-/);
});
