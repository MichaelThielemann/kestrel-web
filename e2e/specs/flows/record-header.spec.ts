import { join } from "node:path";
import type { Page, Route } from "@playwright/test";
import { Api, idOf } from "../../support/api.ts";
import { ADMIN, EXTRA_PORTS, WORK_DIR } from "../../support/env.ts";
import { startExtraServer, type ExtraServer } from "../../support/extra-server.ts";
import { expect, test } from "../../support/fixtures.ts";

const SERVER_URL = `http://127.0.0.1:${EXTRA_PORTS.recordHeader}`;
const DIR = join(WORK_DIR, "record-header");
const WIDTHS = [1100, 1200, 1280, 1366, 1400, 1440, 1520, 1680, 1920];
const LONG = "Ein sehr langer Seitentitel, der in der Kopfzeile des Editors keinen Platz mehr hat und gekürzt werden muss";
const COLLEAGUES = ["Alexandra Beispiel", "Maximilian Muster"];
const AUTHOR = { username: "kopf-autor", password: "kopf autor passphrase" };

type Kind = "draft" | "published" | "review" | "live" | "copy" | "offline" | "new";
interface Entry { kind: Kind; type: "pages" | "blog"; title: string }

const ENTRIES: Entry[] = [
  { kind: "draft", type: "pages", title: LONG },
  { kind: "draft", type: "pages", title: "Kurz" },
  { kind: "published", type: "pages", title: LONG },
  { kind: "review", type: "blog", title: LONG },
  { kind: "live", type: "blog", title: LONG },
  { kind: "copy", type: "blog", title: LONG },
  { kind: "offline", type: "blog", title: LONG },
  { kind: "new", type: "pages", title: "" },
];

let server: ExtraServer | undefined;
let admin: Api;
let author: Api;
let made = 0;
const paths: string[] = [];

test.use({ baseURL: SERVER_URL, storageState: { cookies: [], origins: [] } });
test.describe.configure({ mode: "serial" });

async function transition(api: Api, type: string, id: string, name: string): Promise<void> {
  const version = await api.versionOf(`/${type}/${id}?locale=de`);
  await api.call("POST", `/admin/${type}/${id}/transitions/${name}?locale=de&expectedUpdatedAt=${String(version)}`, {});
}

async function create({ kind, type, title }: Entry): Promise<string> {
  if (kind === "new") return `/admin/${type}/new?locale=de`;
  made += 1;
  const id = idOf(await admin.call("POST", `/${type}`, { locale: "de", slug: `kopf-${made}`, title, status: "draft", body: [] }));
  if (kind === "published") await transition(admin, type, id, "publish");
  if (kind === "review" || kind === "live" || kind === "copy" || kind === "offline") await transition(author, type, id, "submit");
  if (kind === "live" || kind === "copy" || kind === "offline") await transition(admin, type, id, "approve");
  if (kind === "copy" || kind === "offline") {
    const version = await author.versionOf(`/${type}/${id}?locale=de`);
    await author.call("PUT", `/admin/${type}/${id}/working-copy?locale=de&expectedUpdatedAt=${String(version)}`, { slug: `kopf-${made}`, title, body: [] });
  }
  if (kind === "offline") await transition(admin, type, id, "unpublish");
  return `/admin/${type}/${id}?locale=de`;
}

test.beforeAll(async () => {
  server = await startExtraServer(EXTRA_PORTS.recordHeader, DIR, { KESTREL_PLAYGROUND_WORKING_COPY: "1", KESTREL_PLAYGROUND_WORKFLOW: "review" });
  admin = await new Api(SERVER_URL).login(ADMIN.username, ADMIN.password);
  await admin.call("POST", "/users", { ...AUTHOR, roles: ["editor"] });
  author = await new Api(SERVER_URL).login(AUTHOR.username, AUTHOR.password);
  for (const entry of ENTRIES) paths.push(await create(entry));
});

test.afterAll(async () => {
  await server?.stop();
  server = undefined;
});

async function signIn(page: Page, present: readonly string[] = COLLEAGUES): Promise<void> {
  await page.route(/\/presence(\?.*)?$/, (route) => route.fulfill({ json: { present } }));
  await page.goto("/admin");
  await page.getByRole("textbox", { name: /Benutzername|Username/ }).fill(ADMIN.username);
  await page.getByLabel(/^(Passwort|Password)$/).fill(ADMIN.password);
  await page.getByRole("button", { name: /^(Anmelden|Sign in)$/ }).click();
  await expect(page).not.toHaveURL(/\/admin\/login/);
}

async function open(page: Page, path: string): Promise<void> {
  await page.goto(path);
  await expect(page.locator(".record-actions button[type=submit]")).toBeVisible();
  await page.waitForLoadState("networkidle");
  await page.evaluate(() => document.fonts.ready);
}

async function header(page: Page): Promise<{ height: number; actions: string[]; overlaps: string[]; outside: number; title: number; cut: boolean }> {
  await page.evaluate(() => new Promise((done) => requestAnimationFrame(() => requestAnimationFrame(done))));
  return page.locator("main header.admin-bar").first().evaluate((bar) => {
    const items = Array.from(bar.querySelectorAll<HTMLElement>(".record-actions button, .record-actions a, .record-title__back, .record-title__heading, .admin-bar__tools"))
      .filter((element) => element.getBoundingClientRect().width > 1);
    const name = (element: HTMLElement): string => element.matches("[type=submit]") ? "save"
      : element.matches(".editor-status") ? "status"
        : element.matches(".editor-status-live") ? "live"
          : element.matches(".presence-status") ? "presence"
            : element.matches(".record-actions__more") ? "more"
              : element.getAttribute("data-test") ?? element.getAttribute("aria-label") ?? element.textContent?.trim() ?? "";
    const overlaps: string[] = [];
    items.forEach((first, index) => {
      for (const second of items.slice(index + 1)) {
        const a = first.getBoundingClientRect();
        const b = second.getBoundingClientRect();
        if (Math.min(a.right, b.right) - Math.max(a.left, b.left) > 1 && Math.min(a.bottom, b.bottom) - Math.max(a.top, b.top) > 1) overlaps.push(`${name(first)} + ${name(second)}`);
      }
    });
    const title = bar.querySelector<HTMLElement>(".record-title__heading");
    return {
      height: bar.getBoundingClientRect().height,
      actions: items.filter((element) => element.closest(".record-actions") !== null && !element.matches(".presence-status")).map(name),
      overlaps,
      outside: Math.floor(Math.max(...items.map((element) => element.getBoundingClientRect().right)) - bar.getBoundingClientRect().right),
      title: title?.clientWidth ?? 0,
      cut: title !== null && title.scrollWidth > title.clientWidth,
    };
  });
}

async function settled(page: Page): ReturnType<typeof header> {
  let last = "";
  let found = await header(page);
  await expect.poll(async () => {
    found = await header(page);
    const now = JSON.stringify(found);
    const same = now === last;
    last = now;
    return same;
  }, { intervals: [150] }).toBe(true);
  return found;
}

async function oneRow(page: Page, state: string): Promise<string[]> {
  const found = await settled(page);
  expect(found.height, `${state}: one row`).toBeLessThanOrEqual(45);
  expect(found.overlaps, `${state}: overlapping controls`).toEqual([]);
  expect(found.outside, `${state}: controls beyond the bar`).toBeLessThanOrEqual(0);
  if (found.cut) expect(found.title, `${state}: room of the title`).toBeGreaterThanOrEqual(90);
  expect(found.actions, `${state}: the save button and the status stay`).toEqual(expect.arrayContaining(["save", "status"]));
  return found.actions;
}

for (const locale of ["de-DE", "en-US", "fr-FR"]) {
  test.describe(locale, () => {
    test.use({ locale });

    test("keeps every kind of entry in one row and folds the same on load and on resize", async ({ page }) => {
      test.setTimeout(180_000);
      await signIn(page);
      for (const [index, entry] of ENTRIES.entries()) {
        const path = paths[index] ?? "";
        await page.setViewportSize({ width: 1100, height: 900 });
        await open(page, path);
        const rising: string[][] = [];
        for (const width of WIDTHS) {
          await page.setViewportSize({ width, height: 900 });
          rising.push(await oneRow(page, `${entry.kind} at ${width}`));
        }
        for (const [step, width] of [...WIDTHS.entries()].reverse()) {
          await page.setViewportSize({ width, height: 900 });
          expect((await settled(page)).actions, `${entry.kind} narrowed to ${width}`).toEqual(rising[step]);
        }
        for (const width of [1280, 1920]) {
          await page.setViewportSize({ width, height: 900 });
          await open(page, path);
          expect(await oneRow(page, `${entry.kind} loaded at ${width}`), `${entry.kind} loaded at ${width}`).toEqual(rising[WIDTHS.indexOf(width)]);
        }
      }
    });
  });
}

async function held(page: Page): Promise<() => void> {
  let release = (): void => {};
  const gate = new Promise<void>((resolve) => { release = resolve; });
  await page.route(/\/api\/(admin\/)?(pages|blog)\/[^/?]+(\/working-copy)?(\?.*)?$/, async (route: Route) => {
    if (route.request().method() !== "GET") await gate;
    await route.continue();
  });
  return release;
}

for (const [label, index] of [["a draft", 0], ["a live entry with a working copy", 5]] as const) {
  test(`neither grows nor moves an action between the save states of ${label}`, async ({ page }) => {
    test.setTimeout(180_000);
    await signIn(page);
    for (const width of [1100, 1280, 1440, 1920]) {
      await page.setViewportSize({ width, height: 900 });
      await open(page, paths[index] ?? "");
      const status = page.locator(".record-actions .editor-status");
      const rest = await oneRow(page, `${width} at rest`);
      const same = async (state: string): Promise<void> => {
        expect(await oneRow(page, `${width} ${state}`), `${width} ${state}`).toEqual(rest);
      };
      await page.getByRole("textbox", { name: "Titel", exact: true }).fill(`${LONG} ${width}`);
      await expect(status).toHaveAttribute("data-state", "unsaved");
      await same("unsaved");
      const release = await held(page);
      await page.locator(".record-actions button[type=submit]").click();
      await expect(status).toHaveAttribute("data-state", "saving");
      await same("saving");
      release();
      await expect(status).not.toHaveAttribute("data-state", "saving");
      await expect(status).not.toHaveAttribute("data-state", "unsaved");
      await same("just saved");
      await page.unrouteAll({ behavior: "wait" });
      await page.route(/\/presence(\?.*)?$/, (route) => route.fulfill({ json: { present: [] } }));
      await open(page, paths[index] ?? "");
      await same("without colleagues");
      await page.unrouteAll({ behavior: "wait" });
      await page.route(/\/presence(\?.*)?$/, (route) => route.fulfill({ json: { present: COLLEAGUES } }));
    }
  });
}

test("reaches the folded actions by keyboard and keeps focus when an action folds away", async ({ page }) => {
  await signIn(page);
  await page.setViewportSize({ width: 1920, height: 900 });
  await open(page, paths[0] ?? "");
  await page.locator(".record-actions").getByRole("button", { name: "Duplizieren" }).focus();
  await page.setViewportSize({ width: 1100, height: 900 });
  const more = page.locator(".record-actions__more");
  await expect(more).toBeFocused();
  await page.keyboard.press("Enter");
  for (const name of ["Versionsverlauf", "Duplizieren", "Abbrechen", "Löschen"]) await expect(page.getByRole("menuitem", { name, exact: true })).toBeVisible();
  const remove = page.getByRole("menuitem", { name: "Löschen", exact: true });
  await expect(remove).toHaveClass(/ui-menu__item--danger/);
  await remove.focus();
  await page.keyboard.press("Enter");
  const dialog = page.getByRole("dialog");
  await expect(dialog).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(dialog).toBeHidden();
  await expect(more).toBeFocused();
});
