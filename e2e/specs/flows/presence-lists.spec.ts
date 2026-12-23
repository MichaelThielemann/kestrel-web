import { mkdirSync } from "node:fs";
import { join } from "node:path";
import type { Page } from "@playwright/test";
import { Api, idOf, isRecord } from "../../support/api.ts";
import { ADMIN, EXTRA_PORTS, WORK_DIR } from "../../support/env.ts";
import { startExtraServer, type ExtraServer } from "../../support/extra-server.ts";
import { expect, test } from "../../support/fixtures.ts";

const URL = `http://127.0.0.1:${EXTRA_PORTS.presenceLists}`;
const DIR = join(WORK_DIR, "presence-lists");
const SHOTS = process.env.KESTREL_E2E_SHOTS;
const PEOPLE = ["Ada Lovelace", "Grace Hopper", "Alan Turing"].map((username) => ({ username, password: `${username} passphrase` }));
const IDLE_SECONDS = 120;
let server: ExtraServer | undefined;
let people: Api[] = [];
let pageIds: string[] = [];
let newsIds: string[] = [];

test.use({ baseURL: URL, storageState: { cookies: [], origins: [] } });
test.describe.configure({ mode: "serial" });

test.beforeAll(async () => {
  server = await startExtraServer(EXTRA_PORTS.presenceLists, DIR, { KESTREL_PLAYGROUND_PRESENCE_LISTS: "1", KESTREL_PLAYGROUND_IDLE_TIMEOUT: String(IDLE_SECONDS) });
  const admin = await new Api(URL).login(ADMIN.username, ADMIN.password);
  for (const [i, person] of PEOPLE.entries()) await admin.call("POST", "/users", { ...person, roles: [i < 2 ? "admin" : "editor"] });
  people = await Promise.all(PEOPLE.map((person) => new Api(URL).login(person.username, person.password)));
  pageIds = [];
  for (let i = 0; i < 30; i++) {
    const number = String(i + 1).padStart(2, "0");
    pageIds.push(idOf(await admin.call("POST", "/pages", { locale: "de", slug: `seite-${number}`, title: i === 2 ? "Eine Seite mit einem sehr langen Titel, der in einer schmalen Ansicht umbrechen oder gekürzt werden muss" : `Seite ${number}`, status: "draft" })));
  }
  newsIds = [idOf(await admin.call("POST", "/blog", { locale: "de", slug: "eins", title: "Erster Beitrag", status: "draft" })), idOf(await admin.call("POST", "/blog", { locale: "de", slug: "zwei", title: "Zweiter Beitrag", status: "draft" }))];
});

test.afterAll(async () => {
  await server?.stop();
  server = undefined;
});

async function hold(): Promise<void> {
  const [ada, grace, alan] = people;
  if (!ada || !grace || !alan) throw new Error("the accounts are not there");
  await ada.call("POST", `/pages/${pageIds[1] ?? ""}/presence`);
  for (const person of [ada, grace, alan]) await person.call("POST", `/pages/${pageIds[2] ?? ""}/presence`);
  await ada.call("POST", `/blog/${newsIds[1] ?? ""}/presence`);
  await ada.call("POST", "/settings/presence");
  await grace.call("POST", "/settings/presence");
}

async function release(): Promise<void> {
  for (const person of people) {
    for (const id of [pageIds[1], pageIds[2]]) await person.call("DELETE", `/pages/${id ?? ""}/presence`);
    await person.call("DELETE", `/blog/${newsIds[1] ?? ""}/presence`);
  }
  for (const person of people.slice(0, 2)) await person.call("DELETE", "/settings/presence");
}

async function signIn(page: Page): Promise<void> {
  await page.goto("/admin");
  await page.getByRole("textbox", { name: "Benutzername" }).fill(ADMIN.username);
  await page.getByLabel("Passwort", { exact: true }).fill(ADMIN.password);
  await page.getByRole("button", { name: "Anmelden" }).click();
  await expect(page.getByRole("heading", { level: 1, name: "Übersicht" })).toBeVisible();
}

async function shot(page: Page, name: string): Promise<void> {
  if (SHOTS === undefined) return;
  mkdirSync(SHOTS, { recursive: true });
  await page.screenshot({ path: join(SHOTS, `${name}.png`), scale: "device" });
}

const THREE = "Wird gerade von Ada Lovelace, Alan Turing und Grace Hopper bearbeitet";

async function offsets(page: Page): Promise<number[]> {
  return page.locator("main tbody tr:has(.presence-mark button)").evaluateAll((rows) => rows.map((row) => {
    const middle = (element: Element | null | undefined): number => {
      const box = element?.getBoundingClientRect();
      return box ? box.top + box.height / 2 : Number.NaN;
    };
    return Math.floor(Math.abs(middle(row.querySelector(".presence-mark button")) - middle(row.querySelector(".presence-mark ~ a, .presence-mark ~ button"))));
  }));
}

async function overflow(page: Page): Promise<number> {
  return page.evaluate(() => Math.max(0, ...Array.from(document.querySelectorAll("main .ui-table"), (table) => (table.parentElement ? table.parentElement.scrollWidth - table.parentElement.clientWidth : 0))));
}

async function tooltipOutside(page: Page): Promise<number> {
  const box = await page.getByRole("tooltip").locator("xpath=ancestor-or-self::*[contains(@class, 'ui-tooltip')][1]").or(page.locator(".ui-tooltip")).first().boundingBox();
  const width = page.viewportSize()?.width ?? 0;
  return box ? Math.ceil(Math.max(0, -box.x, box.x + box.width - width)) : Number.NaN;
}

async function rowBoxes(page: Page): Promise<string> {
  return page.locator("main tbody tr").evaluateAll((rows) => JSON.stringify(rows.slice(0, 6).map((row) => [row.getBoundingClientRect().height, ...Array.from(row.querySelectorAll("td"), (cell) => cell.getBoundingClientRect().width)])));
}

for (const view of [{ theme: "light", width: 1440 }, { theme: "dark", width: 1440 }, { theme: "light", width: 390 }, { theme: "dark", width: 390 }, { theme: "light", width: 320 }] as const) {
  test.describe(`${view.theme} at ${String(view.width)}`, () => {
    test.use({ colorScheme: view.theme, viewport: { width: view.width, height: view.width === 1440 ? 900 : 844 }, deviceScaleFactor: 2 });
    const suffix = `${view.theme}-${String(view.width)}`;

    test("marks the tree, the list and the overview without moving anything", async ({ page }) => {
      await release();
      await signIn(page);
      await expect(page.locator(".presence-mark").first()).toBeAttached();
      await shot(page, `overview-${suffix}-nobody`);
      await page.goto("/admin/blog");
      await expect(page.locator(".presence-mark").first()).toBeAttached();
      await expect(page.locator(".presence-mark button")).toHaveCount(0);
      await shot(page, `list-${suffix}-nobody`);
      await page.goto("/admin/pages");
      await expect(page.locator("main tbody tr").first()).toBeVisible();
      await expect(page.locator(".presence-mark").first()).toBeAttached();
      await expect(page.locator(".presence-mark button")).toHaveCount(0);
      await shot(page, `tree-${suffix}-nobody`);
      const before = await rowBoxes(page);
      await hold();
      await page.reload();
      await expect(page.getByRole("button", { name: THREE })).toBeAttached();
      await expect(page.getByRole("button", { name: "Wird gerade von Ada Lovelace bearbeitet" })).toBeAttached();
      expect(await rowBoxes(page)).toBe(before);
      await shot(page, `tree-${suffix}-names`);
      expect(await offsets(page)).toEqual([0, 0]);
      await page.getByRole("button", { name: THREE }).focus();
      await expect(page.getByRole("tooltip")).toContainText(THREE);
      await shot(page, `tree-${suffix}-focus`);

      await page.goto("/admin/blog");
      await expect(page.getByRole("button", { name: "Wird gerade von Ada Lovelace bearbeitet" })).toBeAttached();
      await shot(page, `list-${suffix}-names`);
      expect(await overflow(page)).toBe(0);
      if (view.width > 320) expect(await offsets(page)).toEqual([0]);
      await page.getByRole("button", { name: "Wird gerade von Ada Lovelace bearbeitet" }).focus();
      await expect(page.getByRole("tooltip")).toBeVisible();
      await shot(page, `list-${suffix}-focus`);

      await page.goto("/admin");
      const card = page.getByRole("button", { name: "Wird gerade von Ada Lovelace und Grace Hopper bearbeitet" });
      await expect(card).toBeAttached();
      await shot(page, `overview-${suffix}-names`);
      await card.focus();
      await expect(page.getByRole("tooltip")).toBeVisible();
      await shot(page, `overview-${suffix}-focus`);
      expect(await tooltipOutside(page)).toBe(0);

      await page.goto("/admin/system?tab=settings");
      await expect(page.getByText("Anzeige in Listen und Übersicht, wer gerade bearbeitet: ein")).toBeVisible();
      await expect(page.locator(".system__loading")).toHaveCount(0);
      await expect(page.locator("#system-panel-settings input").first()).toBeVisible();
      await shot(page, `system-${suffix}-on`);
    });
  });
}

test("the list view of pages marks its rows", async ({ page }) => {
  await signIn(page);
  await hold();
  await page.goto("/admin/pages");
  await page.getByRole("button", { name: "Liste", exact: true }).or(page.getByRole("radio", { name: "Liste", exact: true })).click();
  await expect(page.locator("main tbody input[type=checkbox]").first()).toBeAttached();
  await page.getByRole("searchbox").first().fill("sehr langen");
  await expect(page.locator("main tbody tr")).toHaveCount(1);
  await expect(page.getByRole("button", { name: THREE })).toBeAttached();
  await shot(page, "list-pages-light-1440-names");
});

test("a list left open keeps asking in the background and the session still ends after the idle limit", async ({ page, context }) => {
  test.setTimeout((IDLE_SECONDS + 150) * 1000);
  const asked: { status: number; background: string | undefined }[] = [];
  page.on("response", (response) => {
    if (response.url().includes("/api/admin/presence/")) asked.push({ status: response.status(), background: response.request().headers()["x-kestrel-background"] });
  });
  await signIn(page);
  await page.goto("/admin/pages");
  await expect(page.locator("main tbody tr").first()).toBeVisible();
  const cookie = (await context.cookies()).find((entry) => entry.name === "__Host-kestrel_token");
  const session = new Api(URL);
  session.token = cookie?.value ?? null;
  expect(session.token).not.toBeNull();
  await page.waitForTimeout((IDLE_SECONDS + 75) * 1000);
  expect(asked.length).toBeGreaterThanOrEqual(3);
  expect(asked.every((answer) => answer.background !== undefined)).toBe(true);
  const after = await session.raw("GET", "/me");
  expect(after.status).toBe(401);
  expect(isRecord(after.body)).toBe(true);
});
