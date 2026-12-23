import { ADMIN_STATE } from "../../support/env.ts";
import { expect, test } from "../../support/fixtures.ts";

test.use({ storageState: ADMIN_STATE, viewport: { width: 390, height: 844 } });

test("on a phone the sort order of the media library opens on screen and takes a new order", async ({ page }) => {
  await page.goto("/admin/media");
  await page.getByRole("button", { name: "Sortierung: Neueste zuerst" }).click();
  const largest = page.getByRole("menuitemradio", { name: "Größte zuerst" });
  await expect(largest).toBeInViewport({ ratio: 1 });
  await largest.click();
  await expect(page.getByRole("button", { name: "Sortierung: Größte zuerst" })).toBeVisible();
});
