import { join } from "node:path";
import type { Page } from "@playwright/test";
import { Api, idOf, isRecord } from "../../support/api.ts";
import { ADMIN, EXTRA_PORTS, WORK_DIR } from "../../support/env.ts";
import { startExtraServer, type ExtraServer } from "../../support/extra-server.ts";
import { expect, test } from "../../support/fixtures.ts";

const SERVER_URL = `http://127.0.0.1:${EXTRA_PORTS.workingCopy}`;
const DIR = join(WORK_DIR, "working-copy");
let server: ExtraServer | undefined;

test.use({ baseURL: SERVER_URL, storageState: { cookies: [], origins: [] } });
test.describe.configure({ mode: "serial" });

test.beforeAll(async () => {
  server = await startExtraServer(EXTRA_PORTS.workingCopy, DIR, { KESTREL_PLAYGROUND_WORKING_COPY: "1", KESTREL_PLAYGROUND_WORKFLOW: "review" });
});

test.afterAll(async () => {
  await server?.stop();
  server = undefined;
});

async function signIn(page: Page, account: { username: string; password: string }): Promise<void> {
  await page.goto("/admin");
  await page.getByRole("textbox", { name: "Benutzername" }).fill(account.username);
  await page.getByLabel("Passwort", { exact: true }).fill(account.password);
  await page.getByRole("button", { name: "Anmelden" }).click();
  await expect(page.getByRole("heading", { level: 1, name: "Übersicht" })).toBeVisible();
}

test("a live entry saved by an editor stays as published until another person applies the working copy", async ({ page, request }) => {
  const admin = await new Api(SERVER_URL).login(ADMIN.username, ADMIN.password);
  const author = { username: "kopie-autor", password: "kopie autor passphrase" };
  await admin.call("POST", "/users", { ...author, roles: ["editor"] });
  const authorApi = await new Api(SERVER_URL).login(author.username, author.password);
  const id = idOf(await admin.call("POST", "/blog", { locale: "de", slug: "kopie", title: "Veröffentlicht", status: "draft", body: [] }));
  const transition = async (api: Api, name: string): Promise<void> => {
    const version = await api.versionOf(`/blog/${id}?locale=de`);
    await api.call("POST", `/admin/blog/${id}/transitions/${name}?locale=de&expectedUpdatedAt=${String(version)}`, {});
  };
  await transition(authorApi, "submit");
  await transition(admin, "approve");

  await signIn(page, author);
  await page.goto(`/admin/blog/${id}?locale=de`);
  const title = page.getByRole("textbox", { name: "Titel", exact: true });
  await expect(title).toHaveValue("Veröffentlicht");
  await title.fill("Neue Fassung");

  const saved = page.waitForResponse((response) => response.request().method() === "PUT" && /\/working-copy$/.test(new URL(response.url()).pathname));
  await page.getByRole("button", { name: "Arbeitskopie speichern" }).click();
  expect((await saved).status()).toBe(200);
  await expect(page.getByText("Arbeitskopie gespeichert").first()).toBeVisible();

  const stored = await admin.call("GET", `/admin/blog/${id}?locale=de`);
  expect(isRecord(stored) ? stored.title : null).toBe("Veröffentlicht");
  const published = async (): Promise<unknown> => {
    const body: unknown = await (await request.get(`/api/blog/${id}?locale=de`)).json();
    return isRecord(body) ? body.title : null;
  };
  expect(await published()).toBe("Veröffentlicht");

  const applied = await admin.raw("POST", `/admin/blog/${id}/working-copy/apply?locale=de&expectedUpdatedAt=${String((await admin.call("GET", `/admin/blog/${id}/working-copy?locale=de`)).updatedAt)}`, {});
  expect(applied.status, applied.text).toBeLessThan(300);

  expect(await published()).toBe("Neue Fassung");
  const after = await admin.raw("GET", `/admin/blog/${id}/working-copy?locale=de`);
  expect(after.status === 404 || after.text === "null" || after.text === "{}").toBe(true);
});

test("a working copy applied after the entry went offline warns first and is then saved as the ordinary version", async ({ page }) => {
  const admin = await new Api(SERVER_URL).login(ADMIN.username, ADMIN.password);
  const author = { username: "offline-autor", password: "offline autor passphrase" };
  await admin.call("POST", "/users", { ...author, roles: ["editor"] });
  const authorApi = await new Api(SERVER_URL).login(author.username, author.password);
  const id = idOf(await admin.call("POST", "/blog", { locale: "de", slug: "offline", title: "Veröffentlicht", status: "draft", body: [] }));
  const transition = async (api: Api, name: string): Promise<void> => {
    const version = await api.versionOf(`/blog/${id}?locale=de`);
    await api.call("POST", `/admin/blog/${id}/transitions/${name}?locale=de&expectedUpdatedAt=${String(version)}`, {});
  };
  await transition(authorApi, "submit");
  await transition(admin, "approve");
  const version = await authorApi.versionOf(`/blog/${id}?locale=de`);
  await authorApi.call("PUT", `/admin/blog/${id}/working-copy?locale=de&expectedUpdatedAt=${String(version)}`, { slug: "offline", title: "Aus der Kopie", body: [] });

  await signIn(page, ADMIN);
  await page.goto(`/admin/blog/${id}?locale=de`);
  await expect(page.getByRole("textbox", { name: "Titel", exact: true })).toHaveValue("Aus der Kopie");
  await transition(admin, "unpublish");

  await page.getByRole("button", { name: "Arbeitskopie veröffentlichen" }).click();
  const dialog = page.getByRole("dialog");
  await expect(dialog.getByText("Der Eintrag ist inzwischen offline; die Arbeitskopie wird als normaler Stand gespeichert und nicht veröffentlicht.")).toBeVisible();
  await expect(page.getByRole("button", { name: "Zur Prüfung einreichen", includeHidden: true })).toHaveCount(1);
  await expect(page.getByRole("button", { name: "Zurückziehen", includeHidden: true })).toHaveCount(0);
  await dialog.getByRole("button", { name: "Als Stand speichern" }).click();
  await expect(dialog).toBeHidden();

  const stored = await admin.call("GET", `/admin/blog/${id}?locale=de`);
  expect(isRecord(stored) ? stored.title : null).toBe("Aus der Kopie");
  expect(isRecord(stored) ? stored.status : null).not.toBe("published");
  const copy = await admin.raw("GET", `/admin/blog/${id}/working-copy?locale=de`);
  expect(copy.status === 404 || copy.text === "null" || copy.text === "{}").toBe(true);
});
