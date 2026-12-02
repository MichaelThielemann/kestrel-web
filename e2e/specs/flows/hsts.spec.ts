import { join } from "node:path";
import { EXTRA_PORTS, WORK_DIR } from "../../support/env.ts";
import { startExtraServer, type ExtraServer } from "../../support/extra-server.ts";
import { expect, test } from "../../support/fixtures.ts";

const HSTS_URL = `http://127.0.0.1:${EXTRA_PORTS.hsts}`;
let server: ExtraServer | undefined;

test.describe.configure({ mode: "serial" });

test.beforeAll(async () => {
  server = await startExtraServer(EXTRA_PORTS.hsts, join(WORK_DIR, "hsts"), { NUXT_KESTREL_HSTS_MAX_AGE: "300" });
});

test.afterAll(async () => {
  await server?.stop();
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
