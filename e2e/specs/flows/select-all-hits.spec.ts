import { join } from "node:path";
import type { Page } from "@playwright/test";
import { Api, idOf, isRecord } from "../../support/api.ts";
import { violations } from "../../support/axe.ts";
import { ADMIN, EXTRA_PORTS, WORK_DIR } from "../../support/env.ts";
import { startExtraServer, type ExtraServer } from "../../support/extra-server.ts";
import { expect, test } from "../../support/fixtures.ts";

const SERVER_URL = `http://127.0.0.1:${EXTRA_PORTS.selectAllHits}`;
const COUNT = 480;
const LIVE = 30;
let server: ExtraServer | undefined;
let api: Api;
let ids: string[] = [];

test.use({ baseURL: SERVER_URL, storageState: { cookies: [], origins: [] } });
test.describe.configure({ mode: "serial" });

test.beforeAll(async () => {
  test.setTimeout(120_000);
  server = await startExtraServer(EXTRA_PORTS.selectAllHits, join(WORK_DIR, "select-all-hits"), { KESTREL_PLAYGROUND_WORKING_COPY: "1" });
  api = await new Api(SERVER_URL).login(ADMIN.username, ADMIN.password);
  ids = [];
  for (let n = 0; n < COUNT; n += 1) {
    ids.push(idOf(await api.call("POST", "/pages", { locale: "de", slug: `ort-${n}`, title: `Ort ${String(n).padStart(3, "0")}`, status: n < LIVE ? "published" : "draft", body: [] })));
  }
  for (const id of ids.slice(0, 5)) {
    const version = await api.versionOf(`/admin/pages/${id}?locale=de`);
    await api.call("PUT", `/admin/pages/${id}/working-copy?locale=de&expectedUpdatedAt=${version}`, { locale: "de", title: "In der Arbeitskopie", body: [] });
  }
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

const rows = (page: Page) => page.locator("#admin-main tbody tr");
const bar = (page: Page) => page.getByRole("toolbar");
const chosen = (page: Page) => bar(page).locator(".ui-selection-count");

async function openList(page: Page): Promise<void> {
  await page.goto("/admin/pages?locale=de");
  await page.getByRole("button", { name: "Liste", exact: true }).click();
  await expect(rows(page)).toHaveCount(25);
}

async function chooseAll(page: Page, total: number): Promise<void> {
  await rows(page).first().getByRole("checkbox").check();
  await bar(page).getByRole("button", { name: `Alle ${total} auswählen` }).click();
  await expect(chosen(page)).toHaveText(`${total} ausgewählt, davon ${total - 25} nicht auf dieser Seite`);
}

async function expectAccessible(page: Page): Promise<void> {
  for (const [width, height, colorScheme] of [[1440, 900, "dark"], [390, 844, "light"], [1440, 900, "light"]] as const) {
    await page.setViewportSize({ width, height });
    await page.emulateMedia({ colorScheme, reducedMotion: "reduce" });
    expect(await violations(page), `${width} ${colorScheme}`).toEqual([]);
    expect(await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth), `${width} scrolls sideways`).toBe(0);
  }
}

async function states(): Promise<Map<string, unknown>> {
  const found = new Map<string, unknown>();
  for (let offset = 0; offset < COUNT + 10; offset += 200) {
    const { items } = await api.call("GET", `/admin/pages?locale=de&sort=id&limit=200&offset=${offset}`);
    for (const item of Array.isArray(items) ? items : []) if (isRecord(item)) found.set(idOf(item), item.status);
  }
  return found;
}

test("a list longer than a job takes says so and offers no choice of all", async ({ page }) => {
  await page.route(/\/api\/admin\/schema(\?|$)/, async (route) => {
    const answer = await route.fetch();
    const schema: unknown = await answer.json();
    await route.fulfill({ response: answer, json: { ...(isRecord(schema) ? schema : {}), bulkMaxEntries: 300 } });
  });
  await openList(page);
  await rows(page).first().getByRole("checkbox").check();
  await expect(bar(page).getByText("„Alle auswählen“ ist nicht möglich: Die Liste hat 480 Einträge, ein Auftrag bearbeitet höchstens 300.")).toBeVisible();
  await expect(bar(page).getByRole("button", { name: /^Alle/ })).toHaveCount(0);
  await expectAccessible(page);
});

test("every entry is chosen across the pages, two are taken out again, and one job publishes the others", async ({ page }) => {
  test.setTimeout(150_000);
  await openList(page);
  await rows(page).first().getByRole("checkbox").check();
  const actions = bar(page).locator(".ui-bulkbar__actions");
  const before = await actions.boundingBox();
  await bar(page).getByRole("button", { name: `Alle ${COUNT} auswählen` }).click();
  await expect(chosen(page)).toHaveText("480 ausgewählt, davon 455 nicht auf dieser Seite");
  expect((await actions.boundingBox())?.x ?? 0).toBeGreaterThanOrEqual(before?.x ?? Infinity);
  await expectAccessible(page);
  const gaps = await bar(page).evaluate((node) => {
    const [outer, button] = [node, node.querySelector("button") ?? node].map((element) => element.getBoundingClientRect());
    return outer === undefined || button === undefined ? [] : [button.top - outer.top, outer.bottom - button.bottom];
  });
  expect(gaps[0]).toBe(gaps[1]);

  await page.getByRole("button", { name: "Weiter", exact: true }).click();
  await expect(page).toHaveURL(/page=2/);
  await expect(chosen(page)).toHaveText("480 ausgewählt, davon 455 nicht auf dieser Seite");
  const spared = ["Ort 450", "Ort 440"];
  for (const name of spared) await rows(page).filter({ hasText: name }).getByRole("checkbox").uncheck();
  await expect(chosen(page)).toHaveText("478 ausgewählt, davon 455 nicht auf dieser Seite");
  await page.setViewportSize({ width: 390, height: 844 });
  await expect(bar(page).getByRole("button", { name: "Alle 480 auswählen" })).toHaveText("Alle 480");
  expect(await chosen(page).evaluate((node) => node.clientHeight / Number.parseFloat(getComputedStyle(node).lineHeight))).toBeLessThanOrEqual(2);
  await page.setViewportSize({ width: 1440, height: 900 });

  await bar(page).getByRole("button", { name: "Veröffentlichen" }).click();
  const dialog = page.getByRole("dialog", { name: "448 Einträge veröffentlichen?" });
  await expect(dialog.getByText("425 der 448 stehen nicht auf der angezeigten Seite.")).toBeVisible();
  await expect(dialog.getByText("30 sind bereits veröffentlicht und bleiben unverändert.")).toBeVisible();
  await expect(dialog.getByText("5 haben eine Arbeitskopie; sie geht nicht live.")).toBeVisible();
  await expect(dialog.getByText("Eingaben in geöffneten Einträgen bleiben erhalten.")).toBeVisible();
  const saving = dialog.getByText("Beim Speichern in einem geöffneten Eintrag steht dort, dass er veröffentlicht wurde.");
  await expect(saving).toBeHidden();
  await dialog.getByRole("button", { name: "Weitere Hinweise" }).click();
  await expect(saving).toBeVisible();
  await expectAccessible(page);
  await dialog.getByRole("button", { name: "448 Einträge veröffentlichen" }).click();
  await expect(page.locator(".ui-toasts").getByText("448 veröffentlicht")).toBeVisible({ timeout: 90_000 });

  const now = await states();
  expect(ids.filter((id) => now.get(id) !== "published")).toEqual([ids[440], ids[450]]);
});

test("a delete of every entry says beforehand what stays and why", async ({ page }) => {
  test.setTimeout(150_000);
  const extra = async (slug: string, title: string, over: Record<string, unknown>) => idOf(await api.call("POST", "/pages", { locale: "de", slug, title, status: "draft", body: [], ...over }));
  const child = await extra("darunter", "Seite darunter", { parent: ids[100] });
  const linking = await extra("verweist", "Seite mit Link", { body: [{ id: "v1", type: "prose", props: { body: `<p>Siehe <a href="kestrel:pages:${ids[200] ?? ""}">dort</a>.</p>` } }] });
  await openList(page);
  await chooseAll(page, COUNT + 2);
  for (const name of ["Seite darunter", "Seite mit Link"]) await rows(page).filter({ hasText: name }).getByRole("checkbox").uncheck();

  await bar(page).getByRole("button", { name: "Löschen", exact: true }).click();
  const dialog = page.getByRole("dialog", { name: "478 Einträge löschen?" });
  await expect(dialog.getByText("2 der 480 ausgewählten Einträge können nicht gelöscht werden und bleiben erhalten.")).toBeVisible();
  await expect(dialog.getByText(/^Ort \d+$/)).toHaveText(["Ort 100", "Ort 200"]);
  await expect(dialog.getByRole("link", { name: /Seite darunter/ })).toBeVisible();
  await expect(dialog.getByRole("link", { name: /Seite mit Link/ })).toBeVisible();
  await expect(dialog.getByText("476 Einträge sind danach nicht mehr öffentlich erreichbar.")).toBeVisible();
  await expect(dialog.getByText("5 haben eine Arbeitskopie; sie kommt beim Wiederherstellen zurück.")).toBeVisible();
  await expectAccessible(page);
  await dialog.getByRole("button", { name: "478 Einträge löschen" }).click();
  await expect(page.locator(".bulk-notice").getByText("478 Einträge aus „Seiten“ in den Papierkorb verschoben.")).toBeVisible({ timeout: 90_000 });
  expect([...(await states()).keys()].sort()).toEqual([ids[100] ?? "", ids[200] ?? "", child, linking].sort());
});
