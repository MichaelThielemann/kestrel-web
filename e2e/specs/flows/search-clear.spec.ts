import { ADMIN_STATE } from "../../support/env.ts";
import { expect, test } from "../../support/fixtures.ts";

test.use({ storageState: ADMIN_STATE });

test("clears a search by its own button from the keyboard, and with Escape", async ({ page }) => {
  await page.goto("/admin/media");
  const search = page.getByRole("searchbox", { name: "Dateien suchen in allen Ordnern" });
  await search.fill("zzz");
  await search.press("Tab");
  const clear = page.getByRole("button", { name: "Suchfeld leeren" });
  await expect(clear).toBeFocused();
  await clear.press("Enter");
  await expect(search).toHaveValue("");
  await expect(search).toBeFocused();
  await expect(clear).toHaveCount(0);

  await search.fill("zzz");
  await search.press("Escape");
  await expect(search).toHaveValue("");
});
