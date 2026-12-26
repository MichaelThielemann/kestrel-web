import type { Locator, Page } from "@playwright/test";
import { ADMIN_STATE } from "../../support/env.ts";
import { expect, test } from "../../support/fixtures.ts";
import { quiet } from "../../support/quiet.ts";
import { declareSingles, SINGLES } from "../../support/singles.ts";

test.use({ storageState: ADMIN_STATE });

async function box(locator: Locator): Promise<{ x: number; y: number; width: number; height: number }> {
  const found = await locator.first().boundingBox();
  if (found === null) throw new Error(`${String(locator)} is not shown`);
  return found;
}

async function frame(page: Page): Promise<{ head: number[]; editor: number[] }> {
  await quiet(page);
  const main = await box(page.locator("#admin-main"));
  const head = await box(page.locator("#admin-main .admin-bar"));
  const editor = await box(page.locator("#admin-main .editor3"));
  return { head: [head.x - main.x, head.y - main.y, main.width - head.width], editor: [editor.x - main.x, editor.y - head.y - head.height, main.width - editor.width] };
}

for (const width of [1440, 390]) {
  test(`a single with the block editor stands like the editor of a page at ${width} px`, async ({ page, seed }) => {
    await page.setViewportSize({ width, height: 900 });
    await declareSingles(page);
    await page.goto(`/admin/pages/${seed.about}?locale=de`);
    await expect(page.locator(".editor3")).toBeVisible();
    const record = await frame(page);
    await page.goto(`/admin/${SINGLES.blocks}`);
    await expect(page.locator(".editor3")).toBeVisible();
    const single = await frame(page);
    expect(single.head).toEqual(record.head);
    expect([single.editor[0], single.editor[2]]).toEqual([record.editor[0], record.editor[2]]);
    expect(single.editor[1]).toBe(0);
  });
}

test("a notice of a single stands under its head with the room of the editor of a page, and nothing between it and the editor", async ({ page }) => {
  await declareSingles(page);
  await page.goto(`/admin/${SINGLES.blocks}`);
  await page.locator(".block-tree__node-label").filter({ hasText: "Hero" }).click();
  await page.getByRole("textbox", { name: "Überschrift" }).fill("Ahoi");
  await page.getByRole("button", { name: "Speichern", exact: true }).first().click();
  const notice = page.locator(".editor__error");
  await expect(notice).toBeVisible();
  await quiet(page);
  const [main, head, alert, notices, editor] = await Promise.all(["#admin-main", "#admin-main .admin-bar", ".editor__error", ".editor__notices", ".editor3"].map((selector) => box(page.locator(selector))));
  expect([alert!.x - main!.x, alert!.y - head!.y - head!.height]).toEqual([12, 8]);
  expect(editor!.y - notices!.y - notices!.height).toBe(0);
});

for (const width of [1440, 390]) {
  test(`a System tab with the block editor reaches the edges of its panel at ${width} px`, async ({ page }) => {
    await page.setViewportSize({ width, height: 900 });
    await declareSingles(page, { system: true });
    await page.goto(`/admin/system?tab=${SINGLES.system}`);
    await expect(page.locator(".editor3")).toBeVisible();
    await quiet(page);
    const panel = await box(page.locator(`#system-panel-${SINGLES.system}`));
    const editor = await box(page.locator(".editor3"));
    expect([editor.x - panel.x, editor.y - panel.y, panel.width - editor.width]).toEqual([0, 0, 0]);
  });
}
