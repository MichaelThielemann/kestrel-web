import { join } from "node:path";
import { EXTRA_PORTS, WORK_DIR } from "../../support/env.ts";
import { startExtraServer, type ExtraServer } from "../../support/extra-server.ts";
import { expect, test } from "../../support/fixtures.ts";

const REPORT_ONLY_URL = `http://127.0.0.1:${EXTRA_PORTS.adminCspReportOnly}`;
const OFF_URL = `http://127.0.0.1:${EXTRA_PORTS.adminCspOff}`;
const POLICY = /^script-src 'nonce-([A-Za-z0-9+/]{22}==)' 'strict-dynamic' 'self'; object-src 'none'; base-uri 'self'; frame-ancestors 'self'$/;
const servers: ExtraServer[] = [];

test.describe.configure({ mode: "serial" });

test.beforeAll(async () => {
  servers.push(await startExtraServer(EXTRA_PORTS.adminCspReportOnly, join(WORK_DIR, "admin-csp-report-only"), { NUXT_KESTREL_ADMIN_CSP: "report-only" }));
  servers.push(await startExtraServer(EXTRA_PORTS.adminCspOff, join(WORK_DIR, "admin-csp-off"), { NUXT_KESTREL_ADMIN_CSP: "off" }));
});

test.afterAll(async () => {
  await Promise.all(servers.map((server) => server.stop()));
  servers.length = 0;
});

test("with NUXT_KESTREL_ADMIN_CSP=report-only the admin sends the policy as report-only and enforces nothing", async () => {
  for (const path of ["/admin", "/admin/login"]) {
    const response = await fetch(`${REPORT_ONLY_URL}${path}`);
    const policy = response.headers.get("content-security-policy-report-only") ?? "";
    const nonce = POLICY.exec(policy)?.[1];
    expect(nonce, path).toBeDefined();
    expect(response.headers.get("content-security-policy"), path).toBeNull();
    expect(response.headers.get("cache-control"), path).toBe("no-store");
    const scripts = (await response.text()).match(/<script[\s>][^>]*>/g) ?? [];
    expect(scripts.length).toBeGreaterThan(0);
    for (const script of scripts) expect(script, script).toContain(` nonce="${nonce}"`);
  }
});

test("with NUXT_KESTREL_ADMIN_CSP=off the admin carries no policy at all", async () => {
  for (const path of ["/admin", "/admin/login"]) {
    const response = await fetch(`${OFF_URL}${path}`);
    expect(response.status, path).toBe(200);
    expect(response.headers.get("content-security-policy"), path).toBeNull();
    expect(response.headers.get("content-security-policy-report-only"), path).toBeNull();
    expect(await response.text(), path).not.toContain(" nonce=");
  }
});
