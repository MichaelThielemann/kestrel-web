import { ADMIN_STATE } from "../../support/env.ts";
import { expect, test } from "../../support/fixtures.ts";

test.use({ storageState: ADMIN_STATE });

test("the buttons with a label in the head of a list and of System are 30 px tall", async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 800 });
  for (const path of ["/admin/pages", "/admin/blog", "/admin/system?tab=users", "/admin/system"]) {
    await page.goto(path);
    const buttons = page.locator("main header.admin-bar").first().locator(".admin-bar__actions .ui-button--primary");
    await expect(buttons.first(), path).toBeVisible();
    await expect.poll(async () => buttons.evaluateAll((all) => all.map((button) => button.getBoundingClientRect().height).filter((height) => height > 1)), { message: path }).toEqual([30]);
  }
});
