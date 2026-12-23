import type { Page } from "@playwright/test";
import { ADMIN_STATE } from "../../support/env.ts";
import { expect, test } from "../../support/fixtures.ts";

test.use({ storageState: ADMIN_STATE });

async function rules(page: Page, targets: readonly string[]) {
  await page.goto("/admin/system?tab=redirects");
  const add = page.locator(".ui-repeater__add");
  await expect(add).toBeVisible();
  for (const [at, target] of targets.entries()) {
    await add.click();
    const body = page.locator(".ui-repeater__body").nth(at);
    await body.getByRole("textbox", { name: "Von" }).fill(`/regel-${at + 1}`);
    await body.getByRole("textbox", { name: "Nach" }).fill(target);
  }
}

test("the bin names itself in a tooltip like the arrows", async ({ page }) => {
  await rules(page, ["/ziel-1", "/ziel-2"]);
  await page.locator(".ui-repeater__row").first().locator(".ui-repeater__remove").hover();
  await expect(page.locator(".ui-tooltip")).toContainText("löschen");
});
