import type { Page, Route } from "@playwright/test";
import { idOf, isRecord, type Api } from "../../support/api.ts";
import { ADMIN_STATE } from "../../support/env.ts";
import { expect, test } from "../../support/fixtures.ts";

test.use({ storageState: ADMIN_STATE });

const BAR = ".ui-bulkbar";
const MORE = "Mehr Aktionen";
const LIST = { url: "/admin/blog?locale=de", rows: ".list-table tbody tr" };
const TRASH = { url: "/admin/pages?trash=1&locale=de", rows: ".collection-trash-table tbody tr" };
const WALK = Array.from({ length: 281 }, (_, index) => 1440 - index * 4);

async function patchSchema(page: Page, change: (collection: Record<string, unknown>) => void): Promise<void> {
  await page.route("**/api/admin/schema", async (route) => {
    const response = await route.fetch();
    const schema: unknown = await response.json();
    if (isRecord(schema) && Array.isArray(schema.collections)) for (const entry of schema.collections) if (isRecord(entry)) change(entry);
    await route.fulfill({ response, json: schema });
  });
}

const reviewSteps = (collection: Record<string, unknown>) => {
  if (collection.name !== "blog") return;
  collection.transitions = [["submit", "review"], ["approve", "published"], ["reject", "draft"], ["unpublish", "draft"]].map(([name, to]) => ({ name, from: ["draft"], to, comment: "none", run: { method: "POST", path: `/admin/blog/:id/transitions/${name}` } }));
};

const purgeOnly = (collection: Record<string, unknown>) => {
  if (collection.name === "pages" && isRecord(collection.capabilities)) delete collection.capabilities.restoreFromTrash;
};

let batch = 0;

async function withRows(api: Api, run: () => Promise<void>): Promise<void> {
  batch += 1;
  const slug = `${Date.now().toString(36)}-${batch}`;
  const posts: string[] = [];
  const pages: string[] = [];
  try {
    for (const n of [1, 2, 3]) {
      posts.push(idOf(await api.call("POST", "/blog", { locale: "de", slug: `leiste-${slug}-${n}`, title: `Leiste ${n}`, status: "draft", body: [] })));
      const id = idOf(await api.call("POST", "/pages", { locale: "de", slug: `leiste-weg-${slug}-${n}`, title: `Weg ${slug}-${n}`, status: "draft", body: [] }));
      pages.push(id);
      await api.call("DELETE", `/pages/${id}`);
    }
    await run();
  } finally {
    for (const id of posts) await api.raw("DELETE", `/blog/${id}`);
    if (pages.length) await api.call("POST", "/admin/pages/trash/purge", { ids: pages });
  }
}

async function tick(page: Page, view: { url: string; rows: string }, width = 1440): Promise<void> {
  await page.setViewportSize({ width, height: 800 });
  await page.goto(view.url);
  await page.locator(view.rows).first().getByRole("checkbox").check();
  await expect(page.locator(BAR)).toBeVisible();
}

async function resize(page: Page, width: number): Promise<void> {
  await page.setViewportSize({ width, height: 800 });
  await page.evaluate(() => new Promise((done) => requestAnimationFrame(() => requestAnimationFrame(done))));
}

function geometry(page: Page): Promise<string[]> {
  return page.locator(BAR).evaluate((bar) => {
    const box = bar.getBoundingClientRect();
    const style = getComputedStyle(bar);
    const edge = (side: "Left" | "Right" | "Top" | "Bottom") => Number.parseFloat(style[`padding${side}`]) + Number.parseFloat(style[`border${side}Width`]);
    const inside = { left: box.left + edge("Left"), right: box.right - edge("Right"), top: box.top + edge("Top"), bottom: box.bottom - edge("Bottom") };
    const parts = Array.from(bar.querySelectorAll<HTMLElement>(".ui-bulkbar__count, button"), (node) => ({ name: node.getAttribute("aria-label") ?? node.textContent?.trim() ?? "", rect: node.getBoundingClientRect() })).filter((part) => part.rect.width > 0);
    const found: string[] = [];
    for (const [index, { name, rect }] of parts.entries()) {
      if (rect.left < inside.left - 0.5 || rect.right > inside.right + 0.5 || rect.top < inside.top - 0.5 || rect.bottom > inside.bottom + 0.5) found.push(`${name} lies on the padding`);
      for (const other of parts.slice(index + 1)) {
        if (Math.min(rect.right, other.rect.right) - Math.max(rect.left, other.rect.left) > 0.5 && Math.min(rect.bottom, other.rect.bottom) - Math.max(rect.top, other.rect.top) > 0.5) found.push(`${name} overlaps ${other.name}`);
      }
    }
    const lines: number[] = [];
    for (const { rect } of parts) {
      const middle = rect.top + rect.height / 2;
      if (!lines.some((line) => Math.abs(line - middle) < 8)) lines.push(middle);
    }
    if (lines.length > 2) found.push(`${lines.length} lines`);
    return found;
  });
}

test("no control of the selection bar lies on another or on the padding at any width", async ({ page, adminApi }) => {
  test.setTimeout(240_000);
  await withRows(adminApi, async () => {
    for (const [name, view, change] of [["five actions", LIST, reviewSteps], ["trash", TRASH, undefined], ["one action", TRASH, purgeOnly]] as const) {
      await page.unrouteAll({ behavior: "wait" });
      if (change) await patchSchema(page, change);
      await tick(page, view);
      if (name === "one action") await expect(page.locator(`${BAR} button:visible`)).toHaveCount(2);
      const found: string[] = [];
      for (const width of WALK.filter((value) => value >= 320)) {
        await resize(page, width);
        found.push(...(await geometry(page)).map((what) => `${width}: ${what}`));
      }
      expect.soft(found.slice(0, 12), name).toEqual([]);
    }
  });
});

test("with reduced motion the narrow bar settles on a form that holds its content", async ({ page, adminApi }) => {
  await page.emulateMedia({ reducedMotion: "reduce" });
  await withRows(adminApi, async () => {
    await tick(page, TRASH, 400);
    const found: string[] = [];
    for (const width of WALK.filter((value) => value >= 320 && value <= 400)) {
      await resize(page, width);
      found.push(...(await geometry(page)).map((what) => `${width}: ${what}`));
    }
    expect(found).toEqual([]);
  });
});

test("focus stays on an action or on the menu button while the bar folds and unfolds", async ({ page, adminApi }) => {
  await withRows(adminApi, async () => {
    await patchSchema(page, reviewSteps);
    await tick(page, LIST);
    const bar = page.locator(BAR);
    await bar.getByRole("button", { name: "Zurückweisen" }).focus();
    await resize(page, 420);
    await expect(bar.getByRole("button", { name: MORE })).toBeFocused();
    await resize(page, 1440);
    await expect(bar.getByRole("button", { name: "Freigeben" })).toBeFocused();
    await bar.getByRole("button", { name: "Zur Prüfung einreichen" }).focus();
    await resize(page, 420);
    await expect(bar.getByRole("button", { name: "Zur Prüfung einreichen" })).toBeFocused();
  });
});

test("an open menu closes when the bar changes its form and leaves no box behind", async ({ page, adminApi }) => {
  await withRows(adminApi, async () => {
    await patchSchema(page, reviewSteps);
    await tick(page, LIST, 420);
    const more = page.locator(BAR).getByRole("button", { name: MORE });
    await more.focus();
    await page.keyboard.press("Enter");
    await expect(page.getByRole("menu")).toBeVisible();
    await resize(page, 1440);
    await expect(page.locator(".ui-menu")).toHaveCount(0);
    await expect(page.locator(BAR).getByRole("button", { name: "Freigeben" })).toBeFocused();
    await resize(page, 700);
    await page.locator(BAR).getByRole("button", { name: MORE }).focus();
    await page.keyboard.press("Enter");
    await expect(page.getByRole("menu")).toBeVisible();
    await resize(page, 420);
    await expect(page.locator(".ui-menu")).toHaveCount(0);
    await expect(page.locator(BAR).getByRole("button", { name: MORE })).toBeFocused();
  });
});

function cut(page: Page): Promise<string[]> {
  return page.locator(`${BAR} .ui-button__label`).evaluateAll((labels) => labels.filter((label) => label.getBoundingClientRect().width > 0 && label.scrollWidth > label.clientWidth).map((label) => label.textContent?.trim() ?? ""));
}

test("the trash at 320 shows both labels whole", async ({ page, adminApi }) => {
  await withRows(adminApi, async () => {
    await tick(page, TRASH, 320);
    expect(await cut(page)).toEqual([]);
  });
});

test("a cut label is shown in a tooltip on focus, and the first button keeps a few letters beside a long danger label", async ({ page, adminApi }) => {
  await withRows(adminApi, async () => {
    await patchSchema(page, reviewSteps);
    await tick(page, LIST, 330);
    const first = page.locator(`${BAR} .ui-bulkbar__first`);
    await page.locator(`${BAR} .ui-button--danger .ui-button__label`).evaluate((label) => { label.textContent = "Endgültig und unwiderruflich löschen"; });
    await resize(page, 320);
    expect(await cut(page)).toContain("Zur Prüfung einreichen");
    expect((await first.boundingBox())?.width ?? 0).toBeGreaterThanOrEqual(64);
    expect(await geometry(page)).toEqual([]);
    await page.locator(`${BAR} .ui-bulkbar__clear`).focus();
    await page.keyboard.press("Shift+Tab");
    await page.keyboard.press("Shift+Tab");
    await page.keyboard.press("Shift+Tab");
    await expect(first).toBeFocused();
    await expect(page.getByRole("tooltip")).toContainText("Zur Prüfung einreichen");
  });
});

test.describe("on a touch screen", () => {
  test.use({ hasTouch: true });

  test("a tap on a cut label that opens a dialog leaves no tooltip over it", async ({ page, adminApi }) => {
    await withRows(adminApi, async () => {
      await patchSchema(page, reviewSteps);
      await tick(page, LIST, 330);
      const label = page.locator(`${BAR} .ui-button--danger .ui-button__label`);
      await label.evaluate((node) => { node.textContent = "Endgültig und unwiderruflich löschen"; });
      await resize(page, 320);
      expect(await cut(page)).toContain("Endgültig und unwiderruflich löschen");
      await page.locator(`${BAR} .ui-button--danger`).tap();
      await expect(page.getByRole("dialog")).toBeVisible();
      await page.evaluate(() => new Promise((done) => setTimeout(done, 500)));
      await expect(page.getByRole("tooltip")).toHaveCount(0);
    });
  });
});

test("a running action leaves the width of the bar and its labels alone", async ({ page, adminApi }) => {
  await withRows(adminApi, async () => {
    const held: Route[] = [];
    await page.route((url) => url.pathname.endsWith("/restore"), (route) => { held.push(route); });
    for (const width of [1440, 390, 320]) {
      await tick(page, TRASH, width);
      const bar = page.locator(BAR);
      const shape = async () => ({ bar: Math.round((await bar.boundingBox())?.width ?? 0), buttons: await bar.locator("button:visible").evaluateAll((buttons) => buttons.map((button) => Math.round(button.getBoundingClientRect().width))), cut: await cut(page) });
      const before = await shape();
      await bar.getByRole("button", { name: "Wiederherstellen" }).click();
      await expect(bar.locator(".ui-button__spinner")).toBeVisible();
      expect(await shape(), `at ${width}`).toEqual(before);
      await expect(bar.getByRole("button", { name: "Wiederherstellen" })).toBeVisible();
      await expect.poll(() => held.length, { message: `the restore is held at ${width}` }).toBeGreaterThan(0);
      await held.shift()?.abort();
    }
  });
});

for (const [name, view, confirm] of [["list", LIST, "Löschen"], ["trash", TRASH, "Endgültig löschen"]] as const) {
  test(`after clearing and after deleting, the ${name} puts focus on a row`, async ({ page, adminApi }) => {
    await withRows(adminApi, async () => {
      await page.setViewportSize({ width: 1440, height: 800 });
      await page.goto(view.url);
      const boxes = page.locator(view.rows).getByRole("checkbox");
      await boxes.nth(1).check();
      await boxes.nth(0).check();
      await page.locator(`${BAR} .ui-bulkbar__clear`).click();
      await expect(page.locator(BAR)).toBeHidden();
      await expect(boxes.nth(0)).toBeFocused();

      await boxes.nth(0).check();
      await boxes.nth(1).check();
      await page.keyboard.press("Tab");
      const [gone, after] = [await boxes.nth(1).getAttribute("aria-label"), await boxes.nth(2).getAttribute("aria-label")];
      await page.locator(BAR).getByRole("button", { name: confirm }).click();
      await page.getByRole("dialog").getByRole("button", { name: /löschen$/i }).click();
      await expect(page.getByRole("checkbox", { name: gone ?? "", exact: true })).toHaveCount(0);
      await expect(page.getByRole("checkbox", { name: after ?? "", exact: true })).toBeFocused();
    });
  });
}
