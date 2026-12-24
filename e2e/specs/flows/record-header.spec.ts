import { join } from "node:path";
import type { Page, Route } from "@playwright/test";
import { Api, idOf } from "../../support/api.ts";
import { ADMIN, EXTRA_PORTS, SITE_URL, WORK_DIR } from "../../support/env.ts";
import { startExtraServer, type ExtraServer } from "../../support/extra-server.ts";
import { expect, test } from "../../support/fixtures.ts";
import { seenOutOfOrder } from "../../support/head-order.ts";
import { quiet } from "../../support/quiet.ts";

const SERVER_URL = `http://127.0.0.1:${EXTRA_PORTS.recordHeader}`;
const DIR = join(WORK_DIR, "record-header");
const WIDTHS = [1100, 1200, 1280, 1366, 1400, 1440, 1520, 1680, 1920];
const LONG = "Ein sehr langer Seitentitel, der in der Kopfzeile des Editors keinen Platz mehr hat und gekürzt werden muss";
const RAIL_OPENS = 1280;
const COLLEAGUES = ["Alexandra Beispiel", "Maximilian Muster"];
const AUTHOR = { username: "kopf-autor", password: "kopf autor passphrase" };

type Kind = "draft" | "published" | "review" | "live" | "copy" | "offline" | "new";
interface Entry { kind: Kind; type: "pages" | "blog"; title: string }

const ENTRIES: (Entry & { name: string })[] = [
  { name: "a draft", kind: "draft", type: "pages", title: LONG },
  { name: "a draft with a short title", kind: "draft", type: "pages", title: "Kurz" },
  { name: "a published page", kind: "published", type: "pages", title: LONG },
  { name: "an entry in review", kind: "review", type: "blog", title: LONG },
  { name: "a live entry", kind: "live", type: "blog", title: LONG },
  { name: "a live entry with a working copy", kind: "copy", type: "blog", title: LONG },
  { name: "an entry taken offline that has a working copy", kind: "offline", type: "blog", title: LONG },
  { name: "a new page", kind: "new", type: "pages", title: "" },
];

let server: ExtraServer | undefined;
let admin: Api;
let author: Api;
let made = 0;
const paths: string[] = [];

test.use({ baseURL: SERVER_URL, storageState: { cookies: [], origins: [] } });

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
  server = await startExtraServer(EXTRA_PORTS.recordHeader, DIR, { KESTREL_PLAYGROUND_WORKING_COPY: "1", KESTREL_PLAYGROUND_WORKFLOW: "review", NUXT_PUBLIC_SITE_URL: SITE_URL });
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
  await quiet(page);
  await page.evaluate(() => document.fonts.ready);
}

async function header(page: Page): Promise<{ height: number; actions: string[]; overlaps: string[]; outside: number; title: number; cut: boolean }> {
  await page.evaluate(() => new Promise((done) => requestAnimationFrame(() => requestAnimationFrame(done))));
  return page.locator("main header.admin-bar").first().evaluate((bar) => {
    const items = Array.from(bar.querySelectorAll<HTMLElement>(".record-actions button, .record-actions a, .record-title__back, .record-title__heading, .admin-bar__tools"))
      .filter((element) => element.getBoundingClientRect().width > 1);
    const name = (element: HTMLElement): string => element.matches("[type=submit]") ? "save"
      : element.matches(".editor-status-live") ? "live"
        : element.matches(".editor-status") ? "status"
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
      actions: items.filter((element) => element.closest(".record-actions") !== null).map(name),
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

async function oneRow(page: Page, state: string, wayToDetails = true): Promise<string[]> {
  const found = await settled(page);
  expect(found.height, `${state}: one row`).toBeLessThanOrEqual(45);
  expect(found.overlaps, `${state}: overlapping controls`).toEqual([]);
  expect(found.outside, `${state}: controls beyond the bar`).toBeLessThanOrEqual(0);
  if (found.cut) expect(found.title, `${state}: room of the title`).toBeGreaterThanOrEqual(90);
  expect(found.actions, `${state}: the save button stays`).toContain("save");
  if (wayToDetails) expect(found.actions.filter((action) => action === "status" || action === "live"), `${state}: one way to the status details`).toHaveLength(1);
  return found.actions;
}

for (const locale of ["de-DE", "en-US", "fr-FR"]) {
  test.describe(locale, () => {
    test.use({ locale });

    for (const [index, entry] of ENTRIES.entries()) {
      test(`keeps ${entry.name} in one row and folds the same on load and on resize`, async ({ page }) => {
        await signIn(page);
        const path = paths[index] ?? "";
        await page.setViewportSize({ width: 1100, height: 900 });
        await open(page, path);
        const rising: string[][] = [];
        for (const width of WIDTHS) {
          await page.setViewportSize({ width, height: 900 });
          rising.push(await oneRow(page, `${entry.kind} at ${width}`, entry.kind !== "new"));
        }
        for (const [step, width] of [...WIDTHS.entries()].reverse()) {
          await page.setViewportSize({ width, height: 900 });
          expect((await settled(page)).actions, `${entry.kind} narrowed to ${width}`).toEqual(rising[step]);
        }
        for (const width of [1280, 1920]) {
          await page.setViewportSize({ width, height: 900 });
          await open(page, path);
          expect(await oneRow(page, `${entry.kind} loaded at ${width}`, entry.kind !== "new"), `${entry.kind} loaded at ${width}`).toEqual(rising[WIDTHS.indexOf(width)]);
        }
      });
    }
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
      const button = page.locator(".record-actions button[type=submit]");
      const rest = await oneRow(page, `${width} at rest`);
      await expect(button).toHaveAttribute("data-state", "saved");
      const size = (await button.boundingBox())?.width;
      const same = async (state: string): Promise<void> => {
        expect(await oneRow(page, `${width} ${state}`), `${width} ${state}`).toEqual(rest);
        expect((await button.boundingBox())?.width, `${width} ${state}: width of the save button`).toBe(size);
      };
      await page.getByRole("textbox", { name: "Titel", exact: true }).fill(`${LONG} ${width}`);
      await expect(button).toHaveAttribute("data-state", "save");
      await expect(button).toBeEnabled();
      await same("unsaved");
      const release = await held(page);
      await button.click();
      await expect(button).toHaveAttribute("data-state", "saving");
      await same("saving");
      release();
      await expect(button).toHaveAttribute("data-state", "saved");
      await expect(button).toBeFocused();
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
  await settled(page);
  await page.keyboard.press("Enter");
  for (const name of ["Duplizieren", "Löschen", "Versionen", "Abbrechen"]) await expect(page.getByRole("menuitem", { name, exact: true })).toBeVisible();
  await expect(page.locator('.record-actions button[aria-label="Versionen"]')).toBeHidden();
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

const NARROW = [1099, 1060, 1024, 1000, 999, 820, 700, 641, 490, 480, 440, 400, 390, 360];

const CEILING: Record<string, Partial<Record<Kind, number[]>>> = {
  "de-DE": {
    draft: [71, 71, 71, 71, 99, 99, 99, 99, 105, 105, 105, 105, 105, 137],
    published: [71, 71, 71, 71, 99, 99, 99, 133, 105, 129, 129, 161, 169, 169],
    live: [71, 71, 71, 71, 99, 99, 99, 133, 105, 129, 129, 161, 169, 169],
    review: [44, 71, 71, 71, 99, 99, 99, 99, 105, 105, 105, 105, 137, 137],
    copy: [71, 71, 71, 71, 99, 131, 131, 163, 105, 129, 129, 161, 169, 169],
    offline: [71, 71, 71, 71, 99, 99, 99, 99, 105, 105, 105, 105, 105, 137],
    new: [71, 71, 71, 71, 99, 99, 99, 131, 105, 105, 105, 105, 105, 105],
  },
  "en-US": {
    draft: [44, 44, 44, 44, 99, 99, 99, 99, 105, 105, 105, 105, 105, 105],
    published: [71, 71, 71, 71, 99, 99, 99, 99, 105, 105, 105, 129, 129, 161],
    live: [71, 71, 71, 71, 99, 99, 99, 99, 105, 105, 105, 129, 129, 161],
    review: [44, 44, 44, 44, 99, 99, 99, 99, 105, 105, 105, 105, 105, 105],
    copy: [71, 71, 71, 71, 99, 99, 131, 131, 105, 105, 105, 129, 129, 161],
    offline: [44, 44, 71, 71, 99, 99, 99, 99, 105, 105, 105, 105, 105, 105],
    new: [44, 44, 44, 44, 99, 99, 99, 99, 105, 105, 105, 105, 105, 105],
  },
};

for (const locale of ["de-DE", "en-US"]) {
  test.describe(`${locale}, narrow`, () => {
    test.use({ locale });

    for (const [index, entry] of ENTRIES.entries()) {
      const extra = locale === "de-DE" && (entry.kind === "published" || entry.kind === "live") ? ", except at 641 px, where the published badge with its details and page link takes one line more" : "";
      test(`keeps every control of ${entry.name} in the bar and uncovered below 1100 px, without growing it${extra}`, async ({ page }) => {
        await signIn(page);
        await page.setViewportSize({ width: NARROW[0] ?? 1099, height: 900 });
        await open(page, paths[index] ?? "");
        for (const [step, width] of NARROW.entries()) {
          await page.setViewportSize({ width, height: 900 });
          const found = await settled(page);
          const state = `${entry.kind} at ${width}`;
          expect.soft(found.outside, `${state}: controls beyond the bar`).toBeLessThanOrEqual(0);
          expect.soft(found.overlaps, `${state}: covered controls`).toEqual([]);
          const dangling = await page.locator(".record-actions__sep:visible").evaluateAll((separators) => separators.filter((separator) => getComputedStyle(separator).opacity !== "0"
            && (separator.nextElementSibling?.getBoundingClientRect().top ?? 0) >= separator.getBoundingClientRect().bottom).length);
          expect.soft(dangling, `${state}: separators with nothing after them in their row`).toBe(0);
          const order = await seenOutOfOrder(page);
          expect.soft(order.document, `${state}: document order`).toEqual(order.shown);
          expect.soft(found.height, `${state}: height`).toBeLessThanOrEqual(CEILING[locale]?.[entry.kind]?.[step] ?? 0);
        }
      });
    }
  });
}

async function positions(page: Page): Promise<Record<string, number>> {
  await settled(page);
  return page.locator(".record-actions").evaluate((root) => Object.fromEntries(Array.from(root.querySelectorAll<HTMLElement>("button, a"))
    .filter((element) => element.getBoundingClientRect().width > 1 && element.closest("[inert]") === null && !element.matches(".editor-status"))
    .map((element) => [element.matches("[type=submit]") ? "save" : element.getAttribute("data-test") ?? element.getAttribute("aria-label") ?? element.textContent?.trim() ?? "", Math.round(element.getBoundingClientRect().left)])));
}

const SAVE_WIDTHS = [320, 390, 641, 700, 800, 999, 1000, 1040, 1100, 1440];

async function places(page: Page): Promise<{ height: number; buttons: Record<string, string> }> {
  await settled(page);
  return page.locator("main header.admin-bar").first().evaluate((bar) => ({
    height: Math.round(bar.getBoundingClientRect().height),
    buttons: Object.fromEntries(Array.from(bar.querySelectorAll<HTMLElement>(".record-actions button, .record-actions a"))
      .filter((element) => element.getBoundingClientRect().width > 1 && element.closest("[inert], .record-actions__status") === null)
      .map((element) => {
        const box = element.getBoundingClientRect();
        const name = element.matches("[type=submit]") ? "save" : element.getAttribute("data-test") ?? element.getAttribute("aria-label") ?? element.textContent?.trim() ?? "";
        return [name, `${String(Math.round(box.left))},${String(Math.round(box.top))}`];
      })),
  }));
}

const SAVED_TITLES = [["a long title", LONG, LONG], ["a short title", "Kurz", "Ein deutlich längerer neuer Titel"]] as const;

for (const [[name, kind, type], [size, stored, typed]] of ([["a live entry", "live", "blog"], ["a draft", "draft", "pages"], ["a published page", "published", "pages"]] as const)
  .flatMap((entry) => SAVED_TITLES.map((titles) => [entry, titles] as const))) {
  test(`moves no button and keeps the height of the head at the first save of ${name} with ${size}`, async ({ page }) => {
    test.setTimeout(300_000);
    await signIn(page, []);
    for (const width of SAVE_WIDTHS) {
      await page.setViewportSize({ width, height: 900 });
      await open(page, await create({ kind, type, title: stored }));
      if (kind === "live" && width > 640) {
        const apply = page.locator(".record-actions [data-test=working-copy-apply]");
        await expect(apply).toBeDisabled();
        await apply.locator("..").focus();
        await expect(page.getByRole("tooltip")).toContainText("Noch keine Arbeitskopie gespeichert");
        await apply.locator("..").blur();
        await expect(page.getByRole("tooltip")).toHaveCount(0);
      }
      const before = await places(page);
      const title = page.getByRole("textbox", { name: "Titel", exact: true });
      if (!(await title.isVisible())) await page.getByRole("button", { name: "Bearbeiten", exact: true }).click();
      await title.fill(`${typed} ${String(width)}`);
      const save = page.locator(".record-actions button[type=submit]");
      await save.click();
      await expect(save).toHaveAttribute("data-state", "saved");
      expect.soft(await places(page), `${kind} at ${String(width)}`).toEqual(before);
    }
  });
}

test("cuts the note of a translation before the title beside it", async ({ page }) => {
  await signIn(page);
  await page.setViewportSize({ width: 1100, height: 900 });
  const path = await create({ kind: "draft", type: "pages", title: "Sommerfest im Garten" });
  await open(page, path.replace("locale=de", "locale=en"));
  await expect(page.locator(".record-title__note")).toContainText("Sommerfest im Garten");
  for (const width of [1100, 1200, 1280, 1440, 1680]) {
    await page.setViewportSize({ width, height: 900 });
    expect.soft((await settled(page)).cut, `the title is cut at ${String(width)}`).toBe(false);
  }
});

test("stays one row beside a navigation rail the person opened", async ({ page }) => {
  await signIn(page);
  for (const index of [0, 5]) {
    await page.setViewportSize({ width: 1100, height: 900 });
    await open(page, paths[index] ?? "");
    await page.locator(".rail__toggle").click();
    await expect(page.locator(".admin--rail-collapsed")).toHaveCount(0);
    for (const width of [1100, 1110, 1150, 1200]) {
      await page.setViewportSize({ width, height: 900 });
      await oneRow(page, `rail open, ${ENTRIES[index]?.kind ?? ""} at ${width}`);
    }
  }
});

for (const [word, change] of [["Auslieferung wartet", null], ["Neu-Rendern fehlgeschlagen", { state: "live", stale: true, staleFailed: true }]] as const) {
  test(`stays one row when the delivery reads "${word}"`, async ({ page }) => {
    await signIn(page);
    await page.route(/\/publish-status\//, async (route) => {
      const response = await route.fetch();
      const entries: unknown = await response.json();
      await route.fulfill({ json: change === null || !Array.isArray(entries) ? [] : entries.map((entry: object) => ({ ...entry, ...change })) });
    });
    for (const index of [2, 5]) {
      await page.setViewportSize({ width: 1100, height: 900 });
      await open(page, paths[index] ?? "");
      await expect(page.locator(".editor-status-live")).toHaveText(word);
      for (const width of [1100, 1280, 1440, 1920]) {
        await page.setViewportSize({ width, height: 900 });
        await oneRow(page, `${word}, ${ENTRIES[index]?.kind ?? ""} at ${width}`);
      }
    }
  });
}

test("stays one row when a draft shows an older version than the stored one", async ({ page }) => {
  await signIn(page);
  const path = await create({ kind: "draft", type: "pages", title: LONG });
  const id = /pages\/([^?]+)/.exec(path)?.[1] ?? "";
  await page.setViewportSize({ width: 1100, height: 900 });
  await open(page, path);
  const title = page.getByRole("textbox", { name: "Titel", exact: true });
  await title.fill("Eigene Fassung");
  await admin.call("PATCH", `/pages/${id}?expectedUpdatedAt=${String(await admin.versionOf(`/pages/${id}?locale=de`))}`, { locale: "de", title: "Fremde Fassung" });
  await page.evaluate(() => document.dispatchEvent(new Event("visibilitychange")));
  await expect(page.locator(".stored-change")).toBeVisible();
  await title.focus();
  await page.keyboard.press("Control+z");
  await expect(page.locator(".record-actions .editor-status")).toHaveAttribute("data-state", "behind");
  for (const width of [1100, 1280, 1440]) {
    await page.setViewportSize({ width, height: 900 });
    await oneRow(page, `older version at ${width}`);
  }
});

test("hands the focus of the page link to More when the link folds", async ({ page }) => {
  await signIn(page);
  await page.setViewportSize({ width: 2400, height: 900 });
  await open(page, paths[2] ?? "");
  await page.locator(".editor-status-open").focus();
  await page.setViewportSize({ width: 1100, height: 900 });
  await expect(page.locator(".record-actions__more")).toBeFocused();
});

test("hands the focus of an action to More when the window shrinks to the phone header", async ({ page }) => {
  await signIn(page, []);
  await page.setViewportSize({ width: 2400, height: 900 });
  await open(page, paths[2] ?? "");
  const actions = page.locator(".record-actions");
  for (const name of ["Versionen", "Duplizieren", "Löschen", "Zurückziehen"]) {
    await page.setViewportSize({ width: 2400, height: 900 });
    await actions.getByRole("button", { name, exact: true }).focus();
    await page.setViewportSize({ width: 600, height: 900 });
    await expect(page.locator(".record-actions__more-phone, .record-actions__menu-phone > button"), name).toBeFocused();
  }
});

test("shows the progress of a folded workflow step on More", async ({ page }) => {
  await signIn(page);
  await page.setViewportSize({ width: 1100, height: 900 });
  await open(page, await create({ kind: "live", type: "blog", title: LONG }));
  let release = (): void => {};
  const gate = new Promise<void>((resolve) => { release = resolve; });
  await page.route(/\/transitions\//, async (route) => {
    await gate;
    await route.continue();
  });
  const more = page.locator(".record-actions__more");
  await more.click();
  await page.getByRole("menuitem", { name: "Zurückziehen", exact: true }).click();
  const dialog = page.getByRole("dialog");
  if (await dialog.isVisible()) await dialog.getByRole("button", { name: "Zurückziehen", exact: true }).click();
  await expect(more).toHaveAttribute("aria-busy", "true");
  release();
});

test("reaches the enabled Save and Publish in one tab stop each, with their full names in a tooltip", async ({ page }) => {
  await signIn(page);
  await page.setViewportSize({ width: 1000, height: 900 });
  await open(page, await create({ kind: "copy", type: "blog", title: LONG }));
  await page.locator(".rail__toggle").click();
  const save = page.locator(".record-actions button[type=submit]");
  const apply = page.locator(".record-actions [data-test=working-copy-apply]");
  await expect(save).toHaveText("Gespeichert");
  await page.locator(".record-actions__more").focus();
  const stops: boolean[] = [];
  for (let step = 0; step < 6; step += 1) {
    await page.keyboard.press("Tab");
    stops.push(await page.evaluate(() => {
      const active = document.activeElement;
      return active?.matches(".ui-disabled-hint") === true && active.querySelector("button:not(:disabled)") !== null;
    }));
  }
  expect(stops, "a stop on the wrapper of an enabled button").not.toContain(true);
  await apply.focus();
  await expect(page.getByRole("tooltip")).toContainText("Arbeitskopie veröffentlichen");
  await page.getByRole("textbox", { name: "Titel", exact: true }).fill(`${LONG} tab`);
  await save.focus();
  await expect(page.getByRole("tooltip")).toContainText("Arbeitskopie speichern");
  await apply.focus();
  await expect(page.getByRole("tooltip")).toContainText("Arbeitskopie veröffentlichen");
  const back = await page.locator(".record-title__back").boundingBox();
  expect(Math.min(back?.width ?? 0, back?.height ?? 0)).toBeGreaterThanOrEqual(24);
});

test("keeps the state badge while the delivery word folds and Save its word, and drops the word of Publish at 1100 px beside the open rail", async ({ page }) => {
  await signIn(page);
  await page.route(/\/publish-status\//, async (route) => {
    const entries: unknown = await (await route.fetch()).json();
    await route.fulfill({ json: Array.isArray(entries) ? entries.map((entry: object) => ({ ...entry, state: "live", stale: true, staleFailed: true })) : [] });
  });
  await page.setViewportSize({ width: 1100, height: 900 });
  await open(page, paths[5] ?? "");
  const badge = page.locator(".record-actions .editor-status-pill");
  const word = page.locator(".record-actions .editor-status__word");
  await expect(word).toHaveText("Neu-Rendern fehlgeschlagen");
  for (const rail of [false, true]) {
    if (rail) await page.locator(".rail__toggle").click();
    for (const width of rail ? [1100, 1280] : [1100, 1200]) {
      await page.setViewportSize({ width, height: 900 });
      await settled(page);
      await expect(badge).toHaveText("Veröffentlicht");
      await expect(badge).toBeVisible();
      const short = rail && width === 1100;
      await expect(page.locator(".record-actions button[type=submit]")).toHaveText("Gespeichert");
      await expect(page.locator(".record-actions [data-test=working-copy-apply]")).toHaveText(short ? "" : "Veröffentlichen");
    }
  }
  await page.setViewportSize({ width: 1100, height: 900 });
  await page.addStyleTag({ content: "main header.admin-bar .record-actions * { letter-spacing: 6px !important }" });
  await page.setViewportSize({ width: 1101, height: 900 });
  await expect(page.locator(".record-actions .editor-status-live")).toHaveClass(/ui-badge--wordless/);
  await expect(badge).toBeVisible();
  const [before, after] = await page.locator(".record-actions .editor-status-live").evaluate((live) => {
    const [box, icon] = [live.getBoundingClientRect(), live.querySelector(".ui-badge__icon")!.getBoundingClientRect()];
    return [icon.left - box.left, box.right - icon.right] as const;
  });
  expect(after, "room beside the icon alone").toBeCloseTo(before, 0);
  await page.unrouteAll({ behavior: "wait" });
  await page.setViewportSize({ width: 1440, height: 900 });
  await open(page, paths[0] ?? "");
  await expect(badge).toHaveText("Entwurf");
  await expect(page.locator(".record-actions .editor-status-live")).toHaveCount(0);
});

test("hands the focus to More when the window shrinks across 1100 px", async ({ page }) => {
  await signIn(page);
  for (const name of ["Abbrechen", "Versionen"]) {
    await page.setViewportSize({ width: 1920, height: 900 });
    await open(page, paths[0] ?? "");
    await page.locator(".record-actions").getByRole("button", { name, exact: true }).focus();
    await page.setViewportSize({ width: 1024, height: 900 });
    await expect(page.locator(".record-actions__more"), name).toBeFocused();
  }
});

test("centres the icon of every button that shows nothing else", async ({ page }) => {
  await signIn(page);
  await page.setViewportSize({ width: 1024, height: 900 });
  await open(page, paths[5] ?? "");
  await settled(page);
  const off = await page.locator(".record-actions button:visible").evaluateAll((buttons) => buttons.flatMap((button) => {
    const icon = button.querySelector("svg");
    if (icon === null || (button.textContent ?? "").trim() !== "") return [];
    const outer = button.getBoundingClientRect();
    const inner = icon.getBoundingClientRect();
    const by = Math.abs(inner.left + inner.width / 2 - (outer.left + outer.width / 2));
    return by > 1 ? [`${button.getAttribute("aria-label") ?? ""}: ${String(by)}`] : [];
  }));
  expect(off).toEqual([]);
});

test("says once that a save of a live entry went into the working copy, and then only that it is not live", async ({ page }) => {
  await signIn(page);
  await page.setViewportSize({ width: 1440, height: 900 });
  await open(page, await create({ kind: "live", type: "blog", title: "Gerade gespeichert" }));
  await page.locator(".record-actions .editor-status-sr").evaluate((region) => {
    new MutationObserver(() => {
      document.body.dataset.said = `${document.body.dataset.said ?? ""}${region.textContent ?? ""}\n`;
    }).observe(region, { childList: true, characterData: true, subtree: true });
  });
  await page.getByRole("textbox", { name: "Titel", exact: true }).fill("Gerade gespeichert, neu");
  await page.locator(".record-actions button[type=submit]").click();
  await expect(page.locator(".record-actions button[type=submit]")).toHaveText("Gespeichert");
  await expect(page.locator(".record-actions .editor-status-copy:not([aria-hidden]) .editor-status-copy__badge")).toHaveText("Änderungen nicht live");
  const said = (await page.evaluate(() => document.body.dataset.said ?? "")).split("\n").filter(Boolean);
  expect(said.filter((text) => !/werden gespeichert|Ungespeichert|nicht gespeichert/i.test(text))).toEqual([expect.stringMatching(/^Als Arbeitskopie gespeichert/)]);
});

for (const locale of ["de-DE", "en-US"]) {
  test.describe(`${locale}, folding`, () => {
    test.use({ locale });

    test("shows each header action in the bar or in the menu at every width, and keeps it in the bar once it is there", async ({ page }) => {
      test.setTimeout(300_000);
      await signIn(page, []);
      const names = locale === "de-DE" ? { cancel: "Abbrechen", unpublish: "Zurückziehen" } : { cancel: "Cancel", unpublish: "Unpublish" };
      for (const kind of ["published", "live"] as const) {
        const path = await create({ kind, type: kind === "published" ? "pages" : "blog", title: LONG });
        await page.setViewportSize({ width: 1920, height: 900 });
        await open(page, path);
        const all = (await settled(page)).actions.filter((action) => !["save", "status", "live", "more", "working-copy-apply"].includes(action));
        const first = new Map<string, number>();
        await page.setViewportSize({ width: 1100, height: 900 });
        for (let width = 1100; width <= 1920; width += 20) {
          await page.setViewportSize({ width, height: 900 });
          if (width === RAIL_OPENS) first.clear();
          const found = await settled(page);
          const shown = found.actions;
          if (shown.includes(names.cancel)) expect(found.title, `${kind}: the title beside ${names.cancel} at ${width}`).toBeGreaterThanOrEqual(250);
          const gone = all.filter((action) => !shown.includes(action));
          for (const action of all) {
            if (!shown.includes(action)) expect(first.get(action), `${kind}: ${action} left the bar again at ${width}`).toBeUndefined();
            else if (!first.has(action)) first.set(action, width);
          }
          if (gone.length === 0) continue;
          await page.locator(".record-actions__more").click();
          const items = await page.getByRole("menuitem").allInnerTexts();
          await page.keyboard.press("Escape");
          for (const action of gone) expect(items.some((item) => item.includes(action)), `${kind}: ${action} at ${width} in ${items.join(", ")}`).toBe(true);
        }
        const found = `${kind}: ${JSON.stringify([...first])}`;
        expect(first.get(names.unpublish), found).toBeLessThanOrEqual(1440);
        expect(first.get(names.cancel), found).toBeLessThanOrEqual(1640);
      }
    });

    test("moves no action when somebody else arrives on the page", async ({ page }) => {
      test.setTimeout(180_000);
      await signIn(page, []);
      const path = await create({ kind: "live", type: "blog", title: LONG });
      for (const width of [1100, 1280, 1440, 1560, 1920]) {
        await page.setViewportSize({ width, height: 900 });
        await page.unrouteAll({ behavior: "wait" });
        await page.route(/\/presence(\?.*)?$/, (route) => route.fulfill({ json: { present: [] } }));
        await open(page, path);
        const alone = await positions(page);
        await page.unrouteAll({ behavior: "wait" });
        await page.route(/\/presence(\?.*)?$/, (route) => route.fulfill({ json: { present: COLLEAGUES } }));
        await open(page, path);
        await expect(page.locator(".presence-notice .ui-alert")).toBeVisible();
        expect(await positions(page), String(width)).toEqual(alone);
      }
    });
  });
}

test("fills the main area with the editor, so nothing behind it can scroll", async ({ page }) => {
  await signIn(page);
  for (const size of [{ width: 1440, height: 900 }, { width: 390, height: 844 }]) {
    await page.setViewportSize(size);
    await open(page, paths[0] ?? "");
    await settled(page);
    const excess = await page.locator("main.admin__main--flush").evaluate((main) => main.scrollHeight - main.clientHeight);
    expect(excess, String(size.width)).toBe(0);
  }
});

test("keeps the phone header clear of the search button and in full rows with a second person at 320 and 330", async ({ page }) => {
  await signIn(page);
  await page.setViewportSize({ width: 390, height: 844 });
  const path = await create({ kind: "live", type: "blog", title: LONG });
  for (const width of [320, 330, 390]) {
    await page.setViewportSize({ width, height: 844 });
    await open(page, path);
    await expect(page.locator(".presence-notice .ui-alert")).toBeVisible();
    const found = await page.locator("main header.admin-bar").first().evaluate((bar) => {
      const rect = (selector: string) => Array.from(bar.querySelectorAll(selector), (element) => element.getBoundingClientRect()).filter((box) => box.width > 1);
      const tools = rect(".admin-bar__tools button, .admin-bar__tools a");
      const covered = rect(".record-title__heading").filter((box) => tools.some((tool) => Math.min(box.right, tool.right) - Math.max(box.left, tool.left) > 0.5 && Math.min(box.bottom, tool.bottom) - Math.max(box.top, tool.top) > 0.5)).length;
      const main = rect(".record-actions__main button").map((box) => Math.round(box.top + box.height / 2));
      return { covered, rows: new Set(main).size };
    });
    expect(found.covered, `${width}: covered by the tools`).toBe(0);
    expect(found.rows, `${width}: rows of the buttons`).toBe(1);
    await expect(page.locator(".record-actions__main").getByRole("button", { name: "Abbrechen" })).toBeVisible();
  }
});

test("leaves room for the focus ring of the last control in each column of the editor", async ({ page }) => {
  await signIn(page);
  await page.setViewportSize({ width: 1440, height: 640 });
  await open(page, paths[0] ?? "");
  await settled(page);
  for (const column of [".editor3__tree", ".editor3__fields"]) {
    const controls = page.locator(`${column} :is(a[href], button:not([disabled]), input:not([disabled]), textarea, select):visible`);
    await controls.last().focus();
    await page.keyboard.press("Shift+Tab");
    await controls.last().evaluate((control, selector) => {
      const scroller = control.closest(selector);
      if (!scroller) return;
      const box = control.getBoundingClientRect();
      scroller.scrollTop += box.bottom - scroller.getBoundingClientRect().bottom - box.height / 2;
    }, column);
    await page.keyboard.press("Tab");
    await expect(controls.last()).toBeFocused();
    const room = await controls.last().evaluate((control, selector) => {
      const style = getComputedStyle(control);
      const ring = Math.max(0, parseFloat(style.outlineOffset) + parseFloat(style.outlineWidth));
      const scroller = control.closest(selector);
      return (scroller?.getBoundingClientRect().bottom ?? 0) - control.getBoundingClientRect().bottom - ring;
    }, column);
    expect(room, column).toBeGreaterThanOrEqual(0);
  }
});

async function headRows(page: Page): Promise<{ title: number; tools: number }> {
  await settled(page);
  return page.locator("main header.admin-bar").first().evaluate((bar) => {
    const middle = (selector: string): number => {
      const box = bar.querySelector(selector)?.getBoundingClientRect();
      return box === undefined ? 0 : box.top + box.height / 2;
    };
    return { title: middle(".record-title__heading"), tools: middle(".admin-bell") };
  });
}

test("keeps the bell and the account on the line of the title between 999 and 1099 px", async ({ page }) => {
  await signIn(page, []);
  for (const index of [2, 5, 7]) {
    await page.setViewportSize({ width: 1099, height: 900 });
    await open(page, paths[index] ?? "");
    for (const width of [1099, 1040, 1000, 999]) {
      await page.setViewportSize({ width, height: 900 });
      const found = await headRows(page);
      expect.soft(Math.abs(found.title - found.tools), `${ENTRIES[index]?.kind ?? ""} at ${String(width)}: title against bell`).toBeLessThanOrEqual(2);
    }
  }
});

test("takes no room for notices where there is none", async ({ page }) => {
  await signIn(page, []);
  for (const width of [1440, 390]) {
    await page.setViewportSize({ width, height: 900 });
    await open(page, paths[0] ?? "");
    await settled(page);
    const strip = await page.locator(".editor__notices").evaluate((element) => element.getBoundingClientRect().height);
    expect(strip, String(width)).toBe(0);
  }
});

test("puts a failed delivery on the second row of a phone head, not below the place of the change badge", async ({ page }) => {
  await signIn(page, []);
  await page.route(/\/publish-status\//, async (route) => {
    const entries: unknown = await (await route.fetch()).json();
    await route.fulfill({ json: Array.isArray(entries) ? entries.map((entry: object) => ({ ...entry, state: "live", stale: true, staleFailed: true })) : [] });
  });
  await page.setViewportSize({ width: 390, height: 844 });
  await open(page, paths[2] ?? "");
  const failed = page.locator(".record-actions .editor-status-live");
  await expect(failed).toHaveText("Neu-Rendern fehlgeschlagen");
  await settled(page);
  const lead = await page.locator(".record-actions .editor-status-lead").boundingBox();
  const lamp = await failed.boundingBox();
  const place = await page.locator(".record-actions .editor-status-copy").boundingBox();
  expect((lamp?.y ?? 0) - ((lead?.y ?? 0) + (lead?.height ?? 0)), "no empty row above the failure").toBeLessThan(lamp?.height ?? 0);
  expect(place?.y, "the reserved place comes last").toBeGreaterThanOrEqual(lamp?.y ?? 0);
});

for (const [stopped, field, typed] of [["an empty field at the top", "title", ""], ["a time that is none far down", "doors", "25:99"]] as const) {
  test(`keeps the refusal in view after a publish that ${stopped} stopped on a phone`, async ({ page }) => {
    await signIn(page, []);
    await page.setViewportSize({ width: 390, height: 844 });
    await open(page, await create({ kind: "copy", type: "blog", title: LONG }));
    await page.locator(".editor3__switch").getByText("Bearbeiten").click();
    const input = page.locator(`[data-field-key="${field}"] input:not([type=hidden])`).first();
    await input.fill(typed);
    await input.blur();
    await page.locator(".record-actions__menu-phone > button").click();
    await page.getByRole("menuitem", { name: /eröffentlichen/ }).click();
    const refusal = page.locator(".editor__error");
    await expect(refusal).toBeVisible();
    await expect(input).toBeFocused();
    await quiet(page);
    await expect(refusal).toBeInViewport({ ratio: 1 });
    await expect(input).toBeInViewport({ ratio: 1 });
  });
}

test("keeps the refusal in view after the server named an empty field far down on a phone", async ({ page }) => {
  await signIn(page, []);
  await page.setViewportSize({ width: 390, height: 844 });
  await open(page, await create({ kind: "copy", type: "blog", title: LONG }));
  await page.route(/\/working-copy\/apply/, (route) => route.fulfill({ status: 422, json: { error: "incomplete", code: "VALIDATION", retryable: false, details: { reason: "incomplete", gaps: [{ locale: "de", paths: ["/doors"] }], total: 1 } } }));
  await page.locator(".editor3__switch").getByText("Bearbeiten").click();
  await page.locator(".record-actions__menu-phone > button").click();
  await page.getByRole("menuitem", { name: /eröffentlichen/ }).click();
  const refusal = page.locator(".editor__notices .ui-alert").filter({ hasText: "nicht veröffentlicht" });
  const input = page.locator('[data-field-key="doors"] input:not([type=hidden])').first();
  await expect(refusal).toBeVisible();
  await expect(input).toBeFocused();
  await quiet(page);
  await expect(refusal).toBeInViewport({ ratio: 1 });
  await expect(input).toBeInViewport({ ratio: 1 });
});

test("gives the title the room of the change badge until that badge is there, without moving a button", async ({ page }) => {
  await signIn(page, []);
  await page.setViewportSize({ width: 1440, height: 900 });
  await open(page, await create({ kind: "live", type: "blog", title: LONG }));
  await settled(page);
  const slot = page.locator(".record-actions .editor-status-copy");
  await expect(slot).toHaveAttribute("aria-hidden", "true");
  await expect(slot).toHaveCSS("position", "absolute");
  const before = await settled(page);
  const buttons = await positions(page);
  const badge = await page.locator(".record-actions .editor-status-pill").boundingBox();
  await page.getByRole("textbox", { name: "Titel", exact: true }).fill(`${LONG} neu`);
  await expect(slot).not.toHaveAttribute("aria-hidden", "true");
  const after = await settled(page);
  expect(await positions(page)).toEqual(buttons);
  expect(after.actions).toEqual(before.actions);
  expect((await page.locator(".record-actions .editor-status-pill").boundingBox())?.x).toBe(badge?.x);
  expect(after.title, "the title gives way").toBeLessThan(before.title);
});

test("keeps the open menu as it is while the window changes, and folds once it is closed", async ({ page }) => {
  await signIn(page);
  await page.setViewportSize({ width: 1440, height: 900 });
  await open(page, paths[0] ?? "");
  await settled(page);
  const more = page.locator(".record-actions__more");
  await more.click();
  const items = page.getByRole("menuitem");
  const shown = await items.allInnerTexts();
  await items.last().focus();
  await page.setViewportSize({ width: 1100, height: 900 });
  await page.evaluate(() => new Promise((done) => requestAnimationFrame(() => requestAnimationFrame(done))));
  expect(await items.allInnerTexts()).toEqual(shown);
  await expect(items.last()).toBeFocused();
  await page.keyboard.press("Escape");
  await more.click();
  await expect.poll(async () => (await items.allInnerTexts()).length).toBeGreaterThan(shown.length);
});

test("leaves full screen to show why a save was refused, and goes to the field", async ({ page }) => {
  await signIn(page, []);
  for (const size of [{ width: 1440, height: 900 }, { width: 390, height: 844 }]) {
    await page.setViewportSize(size);
    await page.goto("/admin/team/new?locale=de");
    await page.locator("[data-rt-fullscreen]").click();
    const dialog = page.getByRole("dialog");
    await dialog.locator(".ProseMirror").click();
    await page.keyboard.type("Text ohne Namen");
    await dialog.locator("button[type=submit]").click();
    await expect(dialog).toBeHidden();
    await expect(page.locator("input[aria-invalid=true]")).toBeFocused();
    page.once("dialog", (question) => void question.accept());
  }
});
