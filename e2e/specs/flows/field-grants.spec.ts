import { join } from "node:path";
import type { Page } from "@playwright/test";
import { Api, idOf, isRecord } from "../../support/api.ts";
import { save, saveButton } from "../../support/editor.ts";
import { ADMIN, EXTRA_PORTS, WORK_DIR } from "../../support/env.ts";
import { startExtraServer, type ExtraServer } from "../../support/extra-server.ts";
import { expect, test } from "../../support/fixtures.ts";
import { headerAction } from "../../support/header.ts";
import { gradientPng } from "../../support/png.ts";

const SERVER_URL = `http://127.0.0.1:${EXTRA_PORTS.fieldGrants}`;
const CONTRIBUTOR = { username: "contributor", password: "contributor-passphrase" };
const HIDDEN = { accent: "#aa3366", seo: { title: "Titel für Suchmaschinen" } };
let server: ExtraServer | undefined;
let admin: Api;

test.use({ baseURL: SERVER_URL, storageState: { cookies: [], origins: [] } });

test.beforeAll(async () => {
  server = await startExtraServer(EXTRA_PORTS.fieldGrants, join(WORK_DIR, "field-grants"), { KESTREL_PLAYGROUND_FIELD_GRANTS: "1", KESTREL_PLAYGROUND_WORKFLOW: "1", KESTREL_PLAYGROUND_WORKING_COPY: "1" });
  admin = await new Api(SERVER_URL).login(ADMIN.username, ADMIN.password);
  await admin.call("POST", "/users", { ...CONTRIBUTOR, roles: ["contributor"] });
});

test.afterAll(async () => {
  await server?.stop();
  server = undefined;
});

test.beforeEach(async ({ page }) => {
  await page.goto("/admin");
  await page.getByRole("textbox", { name: "Benutzername" }).fill(CONTRIBUTOR.username);
  await page.getByLabel("Passwort", { exact: true }).fill(CONTRIBUTOR.password);
  await page.getByRole("button", { name: "Anmelden" }).click();
  await expect(page.getByRole("heading", { level: 1, name: "Übersicht" })).toBeVisible();
});

const stored = (id: string) => admin.call("GET", `/admin/pages/${id}?locale=de`);
const title = (page: Page) => page.getByRole("textbox", { name: "Titel", exact: true });

test("saving and restoring a page leaves the fields the account does not see as they are", async ({ page }) => {
  const id = idOf(await admin.call("POST", "/pages", { locale: "de", slug: "anteilig", title: "Erste Fassung", status: "draft", body: [], ...HIDDEN }));
  await page.goto(`/admin/pages/${id}?locale=de`);
  await expect(title(page)).toHaveValue("Erste Fassung");
  await expect(page.getByText("Akzentfarbe")).toHaveCount(0);
  await expect(page.getByText(HIDDEN.seo.title)).toHaveCount(0);

  await title(page).fill("Zweite Fassung");
  const sent: unknown = (await save(page)).request().postDataJSON();
  for (const field of Object.keys(HIDDEN)) expect(sent).not.toHaveProperty(field);
  expect(await stored(id)).toMatchObject({ title: "Zweite Fassung", ...HIDDEN });

  await admin.write("PATCH", `/pages/${id}`, { locale: "de", accent: "#113355" });
  await page.reload();
  await headerAction(page, "Versionen");
  const history = page.getByRole("dialog", { name: "Versionen" });
  await history.getByRole("listbox", { name: "Versionen, neueste zuerst" }).getByRole("option").last().click();
  await expect(history.getByText("Felder, die dieses Konto nicht sieht, fehlen in der Version und im Vergleich.")).toBeVisible();
  await history.getByRole("button", { name: "Wiederherstellen", exact: true }).click();
  const question = page.getByRole("dialog", { name: "Diese Version wiederherstellen?" });
  await expect(question).toContainText("Felder, die dieses Konto nicht sieht, bleiben unverändert.");
  await question.getByRole("button", { name: "Wiederherstellen", exact: true }).click();
  await expect(question).toBeHidden();
  await expect.poll(() => stored(id)).toMatchObject({ title: "Erste Fassung", seo: HIDDEN.seo, accent: "#113355" });
});

test("a post whose title the account does not see cannot be created, and says why it is not published", async ({ page }) => {
  const id = idOf(await admin.call("POST", "/blog", { locale: "de", slug: "ohne-titel", title: "", status: "draft", body: [] }));
  await page.goto("/admin/blog?locale=de");
  await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
  await expect(page.locator(".list-table tbody tr")).toHaveCount(1);
  await expect(page.locator(".list-table").getByRole("columnheader", { name: "Name" })).toBeVisible();
  await expect(page.locator(".list-table").getByRole("link", { name: "ohne-titel", exact: true })).toBeVisible();
  await expect(page.locator(".list-table").getByText("Ohne Titel")).toHaveCount(0);
  await expect(page.getByRole("button", { name: /anlegen$/ }).or(page.getByRole("link", { name: /anlegen$/ }))).toHaveCount(0);

  await page.goto(`/admin/blog/${id}?locale=de`);
  await expect(page.getByText("Ein Pflichtfeld ist leer, das dieses Konto nicht sieht.").first()).toContainText("Das Feld von einem Konto ausfüllen lassen, das alle Felder sieht.");
});

test("a change of an entry whose version the account does not see is not sent, and says which right is missing", async ({ page }) => {
  const id = idOf(await admin.call("POST", "/pages", { locale: "de", slug: "ohne-stand", title: "Ohne Stand", status: "draft", body: [] }));
  await page.route(`**/api/admin/pages/${id}?*`, async (route) => {
    const response = await route.fetch();
    const row: unknown = await response.json();
    await route.fulfill({ response, json: isRecord(row) ? Object.fromEntries(Object.entries(row).filter(([key]) => key !== "updatedAt")) : row });
  });
  const writes: string[] = [];
  page.on("request", (request) => { if (["PATCH", "PUT"].includes(request.method()) && request.url().includes(id)) writes.push(request.url()); });
  await page.goto(`/admin/pages/${id}?locale=de`);
  await expect(title(page)).toHaveValue("Ohne Stand");

  await title(page).fill("Neuer Titel");
  await saveButton(page).click();
  const notice = page.getByText("Dieses Konto sieht nicht, wann der Eintrag zuletzt geändert wurde.");
  await expect(notice).toBeVisible();
  await expect(page.getByText("Von einem Administrator das Feld „Geändert“ für die eigene Rolle freigeben lassen.")).toBeVisible();
  await expect(page.getByText(/gelöscht/)).toHaveCount(0);
  await expect(title(page)).toHaveValue("Neuer Titel");
  expect(writes).toEqual([]);
});

test("a file is uploaded, moved and described with the fields the account sees", async ({ page }) => {
  await page.goto("/admin/media");
  const chooser = page.waitForEvent("filechooser");
  await page.getByRole("button", { name: "Hochladen" }).click();
  await (await chooser).setFiles({ name: "teil.png", mimeType: "image/png", buffer: gradientPng(300, 200, [10, 120, 200], [200, 10, 90]) });
  const dialog = page.getByRole("dialog", { name: "Dateien hochladen" });
  await expect(dialog).toContainText("teil.png");
  await expect(dialog.getByText("Herkunft")).toHaveCount(0);
  const uploaded = page.waitForResponse((response) => response.request().method() === "POST" && new URL(response.url()).pathname === "/api/media");
  await dialog.getByRole("button", { name: "1 hochladen" }).click();
  const file: unknown = await (await uploaded).json();
  const id = isRecord(file) ? idOf(file) : "";

  await page.goto(`/admin/media?file=${id}`);
  await expect(page.getByLabel("Alternativtext").first()).toBeVisible();

  await page.goto("/admin/media");
  await page.getByRole("button", { name: "Tabelle", exact: true }).click();
  await expect(page.locator(".media-table__row")).toContainText("teil.png");
  await expect(page.locator(".media-table__col-uploaded")).toHaveCount(0);

  await admin.call("POST", "/media/trash", { ids: [id] });
  await page.goto("/admin/media?trash=1");
  await expect(page.locator(".media-trash-table tbody tr")).toContainText("teil.png");
});

test("the accounts show their names alone, and a new one is created without a role", async ({ page }) => {
  await page.goto("/admin/system?tab=users");
  await expect(page.locator(".users__table tbody tr")).toHaveCount(2);
  await expect(page.locator(".users__table thead th")).toHaveText(["Benutzername", "Aktionen"]);
  await page.getByRole("button", { name: "Benutzer anlegen" }).first().click();
  const dialog = page.getByRole("dialog");
  await expect(dialog.getByLabel("Benutzername")).toBeVisible();
  await expect(dialog.getByText("Rollen")).toHaveCount(0);
});

test("the schema leaves out what the account does not see for a browser that sends its cookie alone, too", async ({ page }) => {
  const cookie = (await page.context().cookies()).map(({ name, value }) => `${name}=${value}`).join("; ");
  const response = await fetch(`${SERVER_URL}/api/admin/schema`, { headers: { cookie } });
  const byCookie: unknown = await response.json();
  const contributor = await new Api(SERVER_URL).login(CONTRIBUTOR.username, CONTRIBUTOR.password);
  expect(byCookie).toEqual(await contributor.call("GET", "/admin/schema"));
  expect(JSON.stringify(byCookie)).not.toContain("Interne Telefonnummer");
});
