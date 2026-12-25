import { createHash } from "node:crypto";
import { join } from "node:path";
import type { Browser, Page, Request } from "@playwright/test";
import { Api, idOf } from "../../support/api.ts";
import { ADMIN, EXTRA_PORTS, WORK_DIR } from "../../support/env.ts";
import { startExtraServer, type ExtraServer } from "../../support/extra-server.ts";
import { expect, test } from "../../support/fixtures.ts";

const URL = `http://127.0.0.1:${EXTRA_PORTS.transfer}`;
const PARTS = /\/admin\/transfer\/uploads\/[^/]+\/parts$/;
const MIB = 1024 * 1024;
let server: ExtraServer | undefined;

test.beforeEach(async () => {
  server = await startExtraServer(EXTRA_PORTS.transfer, join(WORK_DIR, "import-resume"), { KESTREL_PLAYGROUND_TRANSFER: "1" });
});

test.afterEach(async () => {
  await server?.stop();
  server = undefined;
});

const file = (name: string, size: number, fill: string) => ({ name, mimeType: "application/zip", buffer: Buffer.alloc(size, fill) });
const partOf = (request: Request): string => /name="part"\r\n\r\n(\d+)/.exec(request.postDataBuffer()?.subarray(0, 400).toString("latin1") ?? "")?.[1] ?? "";

async function openImport(browser: Browser): Promise<Page> {
  const page = await browser.newPage({ baseURL: URL, locale: "de-DE" });
  await page.goto("/admin/login");
  await page.getByRole("textbox", { name: "Benutzername" }).fill(ADMIN.username);
  await page.getByLabel("Passwort", { exact: true }).fill(ADMIN.password);
  await page.getByRole("button", { name: "Anmelden" }).click();
  await expect(page).not.toHaveURL(/\/admin\/login/);
  await page.goto("/admin/system?tab=transfer");
  return page;
}

async function upload(page: Page, chosen: ReturnType<typeof file>): Promise<void> {
  await page.locator('input[type="file"][accept*=".zip"]').setInputFiles(chosen);
  await page.getByRole("button", { name: "Hochladen", exact: true }).click();
}

test("an import upload that was stopped goes on after a reload, with the part that is missing", async ({ browser }) => {
  const page = await openImport(browser);
  const parts: string[] = [];
  let hold = true;
  await page.route(PARTS, (route) => {
    parts.push(partOf(route.request()));
    return hold && parts.length > 1 ? undefined : route.fallback();
  });
  await upload(page, file("website.zip", 9 * MIB, "k"));
  await expect.poll(() => parts).toEqual(["0", "1"]);
  await page.getByRole("button", { name: "Anhalten" }).click();
  await expect(page.getByText("Das Hochladen wurde angehalten.")).toBeVisible();

  hold = false;
  await page.reload();
  const open = page.locator('[data-test="upload-kept"]');
  await expect(open).toHaveText(/Offenes Hochladen „website\.zip“: 4,0\sMB von 9,0\sMB hochgeladen\. Der Server behält ihn bis /);
  await upload(page, file("other.zip", MIB, "o"));
  const question = page.getByRole("dialog", { name: "Offenes Hochladen verwerfen?" });
  await expect(question).toContainText("„website.zip“");
  await expect(question).toContainText("„other.zip“ ist eine andere Datei");
  await question.getByRole("button", { name: "Hochladen behalten" }).click();
  await expect(page.getByRole("button", { name: "Hochladen", exact: true })).toBeFocused();
  await expect(open).toBeVisible();
  expect(parts).toEqual(["0", "1"]);

  await upload(page, file("website.zip", 9 * MIB, "k"));
  await expect(page.getByText("Die Datei kann nicht importiert werden")).toBeVisible({ timeout: 30_000 });
  expect(parts).toEqual(["0", "1", "1", "2"]);
  await page.close();
});

test("too many open uploads can be discarded where the upload was refused", async ({ browser }) => {
  const api = await new Api(URL).login(ADMIN.username, ADMIN.password);
  const open = async (text: string) => idOf(await api.call("POST", "/admin/transfer/uploads", { size: text.length, sha256: createHash("sha256").update(text).digest("hex") }));
  const [first, second] = [await open("abandoned"), await open("abandoned too")];
  const page = await openImport(browser);
  await upload(page, file("website.zip", MIB, "k"));

  const list = page.getByRole("region", { name: "Offene Uploads" });
  await expect(list.getByRole("listitem")).toHaveCount(2);
  await list.getByRole("button", { name: /^Verwerfen: Upload vom / }).first().click();
  await expect(list.getByRole("listitem")).toHaveCount(1);
  await expect(page.locator('[data-test="upload-discarded"]')).toHaveText("Der Upload wurde verworfen.");
  await expect(page.getByRole("button", { name: "Hochladen", exact: true })).toBeFocused();
  expect((await api.call("GET", `/admin/transfer/jobs/${first}`)).phase).toBe("cancelled");
  expect((await api.call("GET", `/admin/transfer/jobs/${second}`)).phase).toBe("uploading");

  await page.getByRole("button", { name: "Hochladen", exact: true }).click();
  await expect(page.getByText("Die Datei kann nicht importiert werden")).toBeVisible({ timeout: 30_000 });
  await page.close();
});
