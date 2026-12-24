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
