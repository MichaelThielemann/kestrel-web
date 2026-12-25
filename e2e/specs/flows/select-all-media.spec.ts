import { join } from "node:path";
import type { Locator, Page } from "@playwright/test";
import { Api, idOf, isRecord } from "../../support/api.ts";
import { violations } from "../../support/axe.ts";
import { ADMIN, EXTRA_PORTS, WORK_DIR } from "../../support/env.ts";
import { startExtraServer, type ExtraServer } from "../../support/extra-server.ts";
import { expect, test } from "../../support/fixtures.ts";
import { blankPng } from "../../support/png.ts";

const SERVER_URL = `http://127.0.0.1:${EXTRA_PORTS.selectAllMedia}`;
const COUNT = 300;
const TARGET = "archiv";
let server: ExtraServer | undefined;
let api: Api;
let ids: string[] = [];

test.use({ baseURL: SERVER_URL, storageState: { cookies: [], origins: [] } });
test.describe.configure({ mode: "serial" });

const nameOf = (n: number) => `bild-${String(n).padStart(3, "0")}.png`;

test.beforeAll(async () => {
  test.setTimeout(240_000);
  server = await startExtraServer(EXTRA_PORTS.selectAllMedia, join(WORK_DIR, "select-all-media"));
  api = await new Api(SERVER_URL).login(ADMIN.username, ADMIN.password);
  ids = [];
  for (let n = 0; n < COUNT; n += 1) ids.push(idOf(await api.upload(nameOf(n), blankPng(20, 20))));
  await api.upload("schon-da.png", blankPng(20, 20), TARGET);
  await api.call("POST", "/pages", { locale: "de", slug: "bilder", title: "Seite mit Bildern", status: "draft", body: ids.slice(100, 103).map((image, n) => ({ id: `b${n}`, type: "image", props: { image, alt: "Ein Bild" } })) });
});

test.afterAll(async () => {
  await server?.stop();
  server = undefined;
});

test.beforeEach(async ({ page }) => {
  await page.goto("/admin");
  await page.getByRole("textbox", { name: "Benutzername" }).fill(ADMIN.username);
  await page.getByLabel("Passwort", { exact: true }).fill(ADMIN.password);
  await page.getByRole("button", { name: "Anmelden" }).click();
  await expect(page.getByRole("heading", { level: 1, name: "Übersicht" })).toBeVisible();
});

const tiles = (page: Page) => page.locator('[data-test^="file-"]');
const bar = (page: Page) => page.getByRole("toolbar", { name: /ausgewählt/ });
const chosen = (page: Page) => bar(page).locator(".ui-selection-count");
const box = (page: Page) => page.getByRole("checkbox", { name: /^(bild-\d+|schon-da)\.png auswählen$/ });
const allFiles = (page: Page, total: number) => bar(page).getByRole("button", { name: `Alle ${total} Dateien auswählen` });

async function tickTwo(page: Page): Promise<void> {
  for (const n of [0, 1]) await box(page).nth(n).check();
}

async function withSchema(page: Page, change: (schema: Record<string, unknown>) => Record<string, unknown>): Promise<void> {
  await page.route(/\/api\/admin\/schema(\?|$)/, async (route) => {
    const answer = await route.fetch();
    const schema: unknown = await answer.json();
    await route.fulfill({ response: answer, json: change(isRecord(schema) ? schema : {}) });
  });
}

async function holdLists(page: Page): Promise<() => Promise<void>> {
  let release = (): void => undefined;
  const held = new Promise<void>((resolve) => { release = resolve; });
  const lists = /\/api\/media\?.*limit=200/;
  await page.route(lists, async (route) => {
    await held;
    await route.continue().catch(() => undefined);
  });
  return async () => {
    release();
    await page.unroute(lists);
  };
}

const countLines = (page: Page) => chosen(page).evaluate((node) => node.clientHeight / Number.parseFloat(getComputedStyle(node).lineHeight));

async function openLibrary(page: Page, query = ""): Promise<number> {
  await page.goto(`/admin/media${query}`);
  await expect(tiles(page).first()).toBeVisible();
  return tiles(page).count();
}

async function expectAccessible(page: Page): Promise<void> {
  for (const [width, height, colorScheme] of [[1440, 900, "dark"], [390, 844, "light"], [1440, 900, "light"]] as const) {
    await page.setViewportSize({ width, height });
    await page.emulateMedia({ colorScheme, reducedMotion: "reduce" });
    expect(await violations(page), `${width} ${colorScheme}`).toEqual([]);
    expect(await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth), `${width} scrolls sideways`).toBe(0);
  }
}

async function folders(): Promise<Map<string, unknown>> {
  const found = new Map<string, unknown>();
  for (const folder of ["", TARGET]) {
    for (let offset = 0; offset <= COUNT; offset += 200) {
      const { items } = await api.call("GET", `/media?folder=${folder}&limit=200&offset=${offset}`);
      for (const item of Array.isArray(items) ? items : []) if (isRecord(item)) found.set(idOf(item), item.folder);
    }
  }
  return found;
}

async function chooseFolder(dialog: Locator, page: Page, name: string): Promise<void> {
  await dialog.getByRole("combobox", { name: "Zielordner" }).click();
  await page.getByRole("option", { name, exact: true }).click();
}

test("a library with more files than a job takes says so and offers no choice of all", async ({ page }) => {
  await withSchema(page, (schema) => ({ ...schema, bulkMaxEntries: 200 }));
  await openLibrary(page);
  await tickTwo(page);
  await expect(bar(page).getByText(`„Alle auswählen“ ist nicht möglich: Die Liste hat ${COUNT} Dateien, ein Auftrag bearbeitet höchstens 200.`)).toBeVisible();
  await expect(bar(page).getByRole("button", { name: /^Alle \d+ Dateien/ })).toHaveCount(0);
  await expectAccessible(page);
});

test("Escape ends the reading of the other files and keeps the choice, a search lets go of it", async ({ page }) => {
  await openLibrary(page);
  await tickTwo(page);
  const release = await holdLists(page);
  await allFiles(page, COUNT).click();
  await expect(bar(page).locator('[aria-busy="true"]')).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(allFiles(page, COUNT)).toBeEnabled();
  await expect(chosen(page)).toHaveText("2 ausgewählt");
  await release();
  await page.getByRole("searchbox").first().fill("bild-01");
  await expect(bar(page)).toBeHidden();
  await expect(page.getByText("Auswahl aufgehoben")).toBeAttached();
});

test("letting go of the only chosen folder ends the reading of the files, and one chosen file is enough to offer all", async ({ page }) => {
  await openLibrary(page);
  const folder = page.getByRole("checkbox", { name: `${TARGET} auswählen` });
  await folder.check();
  const release = await holdLists(page);
  await allFiles(page, COUNT).click();
  await expect(bar(page).locator('[aria-busy="true"]')).toBeVisible();
  await folder.uncheck();
  await expect(bar(page)).toBeHidden();
  await release();
  await box(page).first().check();
  await expect(chosen(page)).toHaveText("1 ausgewählt");
  await expect(allFiles(page, COUNT)).toBeEnabled();
});

test("the files that are not in use are all chosen, and the bar of a phone counts them in two lines once one is let go", async ({ page }) => {
  await openLibrary(page);
  await page.locator('[data-test="media-filters"]').click();
  await page.getByRole("combobox").filter({ hasText: "Jede Verwendung" }).click();
  await page.getByRole("option", { name: "Nicht verwendet", exact: true }).click();
  await page.keyboard.press("Escape");
  await box(page).first().check();
  const all = bar(page).getByRole("button", { name: "Alle nicht verwendeten Dateien auswählen" });
  await all.click();
  await expect(chosen(page)).toContainText(`${COUNT - 3} ausgewählt, davon`);
  await expect(all).toHaveCount(0);
  await box(page).first().uncheck();
  await expect(chosen(page)).toContainText(`${COUNT - 4} ausgewählt, davon`);
  await page.setViewportSize({ width: 390, height: 844 });
  await expect(all).toBeVisible();
  expect(await countLines(page)).toBeLessThanOrEqual(2);
});

test("every file is chosen across the pages, two are taken out again, and one job moves the others", async ({ page }) => {
  test.setTimeout(150_000);
  const shown = await openLibrary(page);
  await tickTwo(page);
  await allFiles(page, COUNT).click();
  const all = `${COUNT} ausgewählt, davon ${COUNT - shown} nicht auf dieser Seite`;
  await expect(chosen(page)).toHaveText(all);
  await expectAccessible(page);

  await page.getByRole("button", { name: "Weiter", exact: true }).click();
  await expect(page.locator(".list__pager").getByText("Seite 2 von")).toBeVisible();
  await expect(chosen(page)).toHaveText(all);
  const spared = await tiles(page).evaluateAll((nodes) => nodes.slice(0, 2).map((node) => node.getAttribute("data-test")?.slice("file-".length) ?? ""));
  for (const id of spared) await page.getByRole("checkbox", { name: `${nameOf(ids.indexOf(id))} auswählen` }).uncheck();
  await expect(chosen(page)).toHaveText(`${COUNT - 2} ausgewählt, davon ${COUNT - shown} nicht auf dieser Seite`);

  await page.setViewportSize({ width: 390, height: 844 });
  await expect(allFiles(page, COUNT)).toHaveText(`Alle ${COUNT}`);
  expect(await countLines(page)).toBeLessThanOrEqual(2);
  await bar(page).getByRole("button", { name: "Verschieben", exact: true }).click();
  const dialog = page.getByRole("dialog", { name: `${COUNT - 2} Dateien verschieben` });
  await expect(dialog.getByText(`${COUNT - shown} der ${COUNT - 2} Dateien stehen nicht auf der angezeigten Seite.`)).toBeVisible();
  const confirm = dialog.getByRole("button", { name: `${COUNT - 2} Dateien verschieben` });
  await expect(confirm).toBeDisabled();
  await chooseFolder(dialog, page, TARGET);
  await expect(confirm).toBeEnabled();
  await expectAccessible(page);

  const sent: string[] = [];
  page.on("request", (request) => {
    const { pathname } = new URL(request.url());
    if (request.method() !== "GET" && pathname.includes("/media")) sent.push(`${request.method()} ${pathname}`);
  });
  await confirm.click();
  await expect(dialog).toBeHidden();
  await expect(bar(page)).toBeHidden();
  await expect(page.locator(".ui-toasts").getByText(`${COUNT - 2} Dateien nach „${TARGET}“ verschoben`)).toBeVisible({ timeout: 90_000 });
  expect(sent).toEqual(["POST /api/admin/media/bulk/move"]);
  const now = await folders();
  expect(ids.filter((id) => now.get(id) !== TARGET).sort()).toEqual([...spared].sort());
});

test("dropping files of other pages on a folder asks first, with the folder set", async ({ page }) => {
  const shown = await openLibrary(page, `?folder=${TARGET}`);
  const total = COUNT - 1;
  await tickTwo(page);
  await allFiles(page, total).click();
  await expect(chosen(page)).toHaveText(`${total} ausgewählt, davon ${total - shown} nicht auf dieser Seite`);
  await tiles(page).first().dragTo(page.locator('[data-test="tree-root"]'));
  const dialog = page.getByRole("dialog", { name: `${total} Dateien verschieben` });
  await expect(dialog.getByRole("combobox", { name: "Zielordner" })).toHaveText(/Alle Medien/);
  await expect(dialog.getByRole("button", { name: `${total} Dateien verschieben` })).toBeEnabled();
  await dialog.getByRole("button", { name: "Abbrechen" }).click();
  await expect(chosen(page)).toHaveText(`${total} ausgewählt, davon ${total - shown} nicht auf dieser Seite`);
});

test("a single file moves by keyboard alone", async ({ page }) => {
  await openLibrary(page);
  const [id = ""] = await tiles(page).evaluateAll((nodes) => nodes.map((node) => node.getAttribute("data-test")?.slice("file-".length) ?? ""));
  const name = nameOf(ids.indexOf(id));
  await box(page).first().focus();
  await page.keyboard.press("Space");
  await page.locator('[data-test="media-detail-move"]').focus();
  await page.keyboard.press("Enter");
  const dialog = page.getByRole("dialog", { name: `„${name}“ verschieben` });
  await dialog.getByRole("combobox", { name: "Zielordner" }).focus();
  await page.keyboard.press("ArrowDown");
  await expect(page.getByRole("option", { name: TARGET, exact: true })).toBeVisible();
  await page.keyboard.press("Enter");
  await expect(page.getByRole("option")).toHaveCount(0);
  await dialog.getByRole("button", { name: "Verschieben", exact: true }).focus();
  await page.keyboard.press("Enter");
  await expect(page.locator(".ui-toasts").getByText(`Datei nach „${TARGET}“ verschoben`)).toBeVisible();
  await expect(dialog).toBeHidden();
  expect(await page.evaluate(() => document.activeElement === null || document.activeElement === document.body)).toBe(false);
  expect((await api.call("GET", `/media/${id}`)).folder).toBe(TARGET);
});

test("a final delete says first that it cannot be undone, and a refused start comes into view on a phone", async ({ page }) => {
  await withSchema(page, ({ mediaTrash: _trash, ...schema }) => schema);
  await page.route(/\/api\/admin\/media\/bulk\/delete$/, (route) => route.fulfill({ status: 409, json: { error: "busy", code: "CONFLICT", retryable: false, step: "bulk.start", details: { reason: "too-many-jobs" } } }));
  await page.setViewportSize({ width: 390, height: 844 });
  await openLibrary(page, `?folder=${TARGET}`);
  await tickTwo(page);
  await allFiles(page, COUNT).click();
  await expect(chosen(page)).toContainText(`${COUNT} ausgewählt`);
  await bar(page).getByRole("button", { name: "Löschen", exact: true }).click();
  const dialog = page.getByRole("dialog", { name: `${COUNT - 3} ungenutzte Dateien endgültig löschen?` });
  const confirm = dialog.getByRole("button", { name: `${COUNT - 3} ungenutzte Dateien endgültig löschen`, exact: true });
  await expect(confirm).toBeEnabled();
  await expect(dialog.getByText("Das kann nicht rückgängig gemacht werden.")).toBeInViewport({ ratio: 1 });
  await expectAccessible(page);
  await page.setViewportSize({ width: 390, height: 844 });
  await confirm.click();
  await expect(dialog.getByRole("alert").filter({ hasText: "Lösung:" })).toBeInViewport({ ratio: 1 });
});

test("deleting every file says beforehand how many of them are in use", async ({ page }) => {
  test.setTimeout(150_000);
  const shown = await openLibrary(page, `?folder=${TARGET}`);
  await tickTwo(page);
  await allFiles(page, COUNT).click();
  await expect(chosen(page)).toHaveText(`${COUNT} ausgewählt, davon ${COUNT - shown} nicht auf dieser Seite`);
  await bar(page).getByRole("button", { name: "Löschen", exact: true }).click();
  const dialog = page.getByRole("dialog", { name: `${COUNT} Dateien löschen?` });
  await expect(dialog.getByText(`${COUNT - shown} der ${COUNT} Dateien stehen nicht auf der angezeigten Seite.`)).toBeVisible();
  await expect(dialog.getByText(`3 der ${COUNT} Dateien werden noch verwendet.`)).toBeVisible();
  await expect(dialog.getByRole("link", { name: "Seite mit Bildern" }).first()).toBeVisible();
  await expectAccessible(page);
  await dialog.getByRole("button", { name: `${COUNT} Dateien löschen` }).click();
  await expect(page.locator(".ui-toasts").getByText(`${COUNT} Dateien in den Papierkorb verschoben`)).toBeVisible({ timeout: 60_000 });
  expect((await api.call("GET", "/media/trash?limit=1")).total).toBe(COUNT);
});
