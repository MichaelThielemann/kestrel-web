import { join } from "node:path";
import { Api, idOf } from "../../support/api.ts";
import { ADMIN, EXTRA_PORTS, WORK_DIR } from "../../support/env.ts";
import { startExtraServer, type ExtraServer } from "../../support/extra-server.ts";
import { expect, test } from "../../support/fixtures.ts";

const URL = `http://127.0.0.1:${EXTRA_PORTS.adminCspDirectives}`;
const DIRECTIVES = "default-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data: blob:; font-src 'self' data:; media-src 'self' blob:; frame-src 'self'; connect-src 'self'; worker-src 'self' blob:";
let server: ExtraServer | undefined;

test.describe.configure({ mode: "serial" });
test.use({ baseURL: URL, storageState: { cookies: [], origins: [] } });

test.beforeAll(async () => {
  server = await startExtraServer(EXTRA_PORTS.adminCspDirectives, join(WORK_DIR, "admin-csp-directives"), { NUXT_KESTREL_ADMIN_CSP_DIRECTIVES: DIRECTIVES });
});

test.afterAll(async () => {
  await server?.stop();
  server = undefined;
});

test("with NUXT_KESTREL_ADMIN_CSP_DIRECTIVES the admin policy carries the directives after its own, and the public site and the preview never get them", async () => {
  const admin = await fetch(`${URL}/admin/login`);
  expect(admin.headers.get("content-security-policy")).toMatch(new RegExp(`frame-ancestors 'self'; ${DIRECTIVES.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}$`));
  for (const path of ["/", "/_preview/home"]) {
    const site = await fetch(`${URL}${path}`);
    expect(site.headers.get("content-security-policy") ?? "", path).not.toContain("default-src");
  }
});

test("the admin and its rich-text editor run under the recommended directives without a policy violation", async ({ page }) => {
  const api = await new Api(URL).login(ADMIN.username, ADMIN.password);
  const id = idOf(await api.call("POST", "/pages", { locale: "de", slug: "richtlinie", title: "Richtlinie", status: "draft", body: [{ id: "r1", type: "prose", props: { body: "<p>Absatz</p>" } }] }));
  await page.goto("/admin/login");
  await page.getByRole("textbox", { name: "Benutzername" }).fill(ADMIN.username);
  await page.getByLabel("Passwort", { exact: true }).fill(ADMIN.password);
  await page.getByRole("button", { name: "Anmelden" }).click();
  await expect(page).not.toHaveURL(/\/admin\/login/);
  for (const path of ["/admin", "/admin/pages", `/admin/pages/${id}`, "/admin/media", "/admin/system"]) {
    await page.goto(path);
    await expect(page.locator("main").first(), path).toBeVisible();
  }
});
