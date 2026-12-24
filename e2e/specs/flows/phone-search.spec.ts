import type { Locator, Page } from "@playwright/test";
import { ADMIN_STATE } from "../../support/env.ts";
import { expect, test } from "../../support/fixtures.ts";
import { quiet } from "../../support/quiet.ts";

test.use({ storageState: ADMIN_STATE, viewport: { width: 390, height: 844 } });

async function boxOf(locator: Locator) {
  const box = await locator.boundingBox();
  if (!box) throw new Error("nothing to measure");
  return box;
}

async function opened(page: Page, url: string): Promise<Locator> {
  await page.goto(url);
  const field = page.locator("main input[type=search]");
  await expect(field).toBeVisible();
  await quiet(page);
  return field;
}

test("a search takes the whole row", async ({ page }) => {
  for (const url of ["/admin/pages?locale=de", "/admin/blog?locale=de", "/admin/insights?tab=graph"]) {
    const box = await boxOf(await opened(page, url));
    const room = await boxOf(page.locator("main"));
    expect.soft(box.x - room.x, `${url}: start`).toBeLessThanOrEqual(8);
    expect.soft(room.x + room.width - (box.x + box.width), `${url}: end`).toBeLessThanOrEqual(8);
  }
});

test("the trash of a list stands in the row of its language and view, ahead of the search", async ({ page }) => {
  for (const url of ["/admin/pages?locale=de", "/admin/blog?locale=de"]) {
    const field = await opened(page, url);
    const trash = page.locator("main").getByRole("link", { name: /^Papierkorb/ });
    const language = await boxOf(page.getByRole("group", { name: "Inhaltssprache" }));
    const box = await boxOf(trash);
    expect.soft(Math.abs(box.y + box.height / 2 - (language.y + language.height / 2)), url).toBeLessThanOrEqual(1);
    await trash.focus();
    await page.keyboard.press("Tab");
    await expect.soft(field, url).toBeFocused();
  }
});
