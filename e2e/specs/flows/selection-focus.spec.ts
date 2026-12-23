import { idOf } from "../../support/api.ts";
import { ADMIN_STATE } from "../../support/env.ts";
import { expect, test } from "../../support/fixtures.ts";
import { BAR, LIST, TRASH, tick, withRows } from "../../support/selection.ts";

test.use({ storageState: ADMIN_STATE });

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
