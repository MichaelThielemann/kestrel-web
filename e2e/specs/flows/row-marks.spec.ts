import type { Locator } from "@playwright/test";
import { idOf } from "../../support/api.ts";
import { ADMIN_STATE } from "../../support/env.ts";
import { expect, test } from "../../support/fixtures.ts";

test.use({ storageState: ADMIN_STATE });

const middle = async (target: Locator) => {
  const box = await target.boundingBox();
  if (!box) throw new Error("not on screen");
  return { x: box.x + box.width / 2, y: box.y + box.height / 2 };
};

test("keeps the mark of a block under the pointer that points at it", async ({ page, adminApi }) => {
  const id = idOf(await adminApi.call("POST", "/pages", { locale: "de", slug: "baummarke", title: "Baummarke", status: "draft", body: [{ id: "i1", type: "image", props: {} }] }));
  try {
    await page.setViewportSize({ width: 1440, height: 900 });
    await page.goto(`/admin/pages/${id}?locale=de`);
    await page.getByRole("button", { name: "Veröffentlichen", exact: true }).click();
    const mark = page.locator(".block-tree__row .block-tree__error-icon");
    await expect(mark).toBeVisible();
    await page.mouse.move(700, 600);
    const at = await middle(mark);
    await page.mouse.move(at.x, at.y);
    await expect(page.getByRole("tooltip")).toContainText("Pflichtfeld");
    expect(await middle(mark)).toEqual(at);
    expect(await mark.evaluate((icon, point) => icon.contains(document.elementFromPoint(point.x, point.y)), at)).toBe(true);
  } finally {
    await adminApi.raw("DELETE", `/pages/${id}`);
  }
});

for (const width of [1440, 390]) {
  test(`stands every mark of the block tree in one column beside the add and the menu buttons at ${width} px, and leaves it there under the pointer`, async ({ page, adminApi }) => {
    const image = (id: string) => ({ id, type: "image", props: {} });
    const body = [{ id: "h1", type: "hero", props: {} }, image("i1"), { id: "c1", type: "columns", props: {}, slots: { left: [image("i2")], right: [] } }];
    const id = idOf(await adminApi.call("POST", "/pages", { locale: "de", slug: "markenspalte", title: "Markenspalte", status: "draft", body }));
    try {
      await page.setViewportSize({ width: 1440, height: 900 });
      await page.goto(`/admin/pages/${id}?locale=de`);
      await page.getByRole("button", { name: "Veröffentlichen", exact: true }).click();
      await expect(page.locator(".block-tree__error-icon")).toHaveCount(3);
      await page.setViewportSize({ width, height: 900 });
      const switcher = page.locator(".editor3__switch button").first();
      if (width < 1100) await switcher.click();
      const row = (block: string) => page.locator(`[data-block-id='${block}'] > .block-tree__row`);
      const mark = (block: string) => row(block).locator(".block-tree__error-icon, .block-tree__error-dot");
      await page.mouse.move(0, 0);
      const add = (await middle(row("h1").locator(".block-tree__row-add button"))).x;
      const more = (await middle(row("h1").locator(".block-tree__row-more button"))).x;
      const column = (await middle(mark("h1"))).x;
      expect(add - column).toBeGreaterThanOrEqual(20);
      expect(more - add).toBe(24);
      for (const block of ["i1", "c1", "i2"]) expect((await middle(mark(block))).x, block).toBe(column);
      for (const block of ["h1", "i1", "c1", "i2"]) {
        const at = await middle(mark(block));
        await page.mouse.move(at.x, at.y);
        await expect(row(block).locator(".block-tree__row-more")).toHaveCSS("opacity", "1");
        expect(await middle(mark(block)), `${block} under the pointer`).toEqual(at);
      }
    } finally {
      await adminApi.raw("DELETE", `/pages/${id}`);
    }
  });
}

test("keeps the name, the icon and the mark of a deeply nested block", async ({ page, adminApi }) => {
  const image = (id: string) => ({ id, type: "image", props: {} });
  const columns = (id: string, left: unknown[]) => ({ id, type: "columns", props: {}, slots: { left, right: [] } });
  const body = [columns("c1", [columns("c2", [columns("c3", [image("i4"), columns("c4", [image("i5")])])])])];
  const id = idOf(await adminApi.call("POST", "/pages", { locale: "de", slug: "tiefe-marken", title: "Tiefe Marken", status: "draft", body }));
  try {
    await page.setViewportSize({ width: 1440, height: 900 });
    await page.goto(`/admin/pages/${id}?locale=de`);
    await page.getByRole("button", { name: "Veröffentlichen", exact: true }).click();
    await expect(page.locator(".block-tree__error-icon")).toHaveCount(2);
    await page.mouse.move(0, 0);
    const row = (block: string) => page.locator(`[data-block-id='${block}'] > .block-tree__row`);
    const cut = (block: string) => row(block).locator(".block-tree__node-name").evaluate((name) => name.scrollWidth - name.clientWidth);
    for (const block of ["c1", "c2", "c3"]) expect(await cut(block), block).toBe(0);
    for (const block of ["i4", "c4"]) expect((await row(block).locator(".block-tree__node-name").boundingBox())?.width, block).toBeGreaterThan(14);
    for (const block of ["i4", "i5"]) {
      const sizes = await row(block).locator(".block-tree__type-icon, .block-tree__error-icon").evaluateAll((icons) => icons.map((icon) => icon.getBoundingClientRect()).map(({ width, height }) => [width, height]));
      expect(sizes, block).toEqual([[16, 16], [16, 16]]);
    }
    const [mark, edge] = [await row("i5").locator(".block-tree__error-icon").boundingBox(), await row("i5").boundingBox()];
    expect((mark?.x ?? 0) + (mark?.width ?? 0)).toBeLessThanOrEqual((edge?.x ?? 0) + (edge?.width ?? 0));
  } finally {
    await adminApi.raw("DELETE", `/pages/${id}`);
  }
});

test("centres the mark of a row on a column of the row buttons beside it", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto("/admin/system?tab=redirects");
  const add = page.getByRole("button", { name: "Zeile hinzufügen" });
  await add.click();
  await page.getByRole("textbox", { name: "Von" }).last().fill("/marke-a");
  await page.getByRole("textbox", { name: "Nach" }).last().fill("/team");
  await add.click();
  await page.getByRole("textbox", { name: "Von" }).last().fill("/marke-b");
  await page.locator(".record-actions button[type=submit], button[type=submit]").locator("visible=true").first().click();
  const rows = page.locator(".ui-repeater__row");
  const mark = rows.last().locator(".ui-repeater__marker svg");
  await expect(mark).toBeVisible();
  const column = (await middle(mark)).x;
  const buttons = rows.first().locator(".ui-sort-row__head button:not(.ui-repeater__toggle):visible");
  const columns = await buttons.evaluateAll((found) => found.map((button) => button.getBoundingClientRect().x + button.getBoundingClientRect().width / 2));
  expect(Math.min(...columns.map((x) => Math.abs(x - column))), `mark at ${column}, buttons at ${columns.join(", ")}`).toBeLessThanOrEqual(1);
});
