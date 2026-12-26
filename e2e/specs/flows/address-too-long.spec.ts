import { idOf } from "../../support/api.ts";
import { ADMIN_STATE } from "../../support/env.ts";
import { expect, test } from "../../support/fixtures.ts";

test.use({ storageState: ADMIN_STATE });

test("an address the storage cannot hold is named in the delivery status, which leads to its field", async ({ page, adminApi }) => {
  const id = idOf(await adminApi.call("POST", "/pages", { locale: "de", slug: `zu-lang-${Date.now()}`, title: "Zu lang", status: "published" }));
  await page.route(/\/publish-status\//, async (route) => {
    const entries: unknown = await (await route.fetch()).json();
    const failed = { state: "error", path: null, failedPath: "/zu-lang", reason: "storage-name-too-long", publishedAt: null, stale: true, staleFailed: true };
    await route.fulfill({ json: Array.isArray(entries) ? entries.map((entry: object) => ({ ...entry, ...failed })) : [] });
  });
  await page.goto(`/admin/pages/${id}?locale=de`);

  await page.locator(".editor-status").click();
  await expect(page.locator(".editor-status-details")).toContainText("Die Adresse /zu-lang ist länger, als der Speicher zulässt.");
  await expect(page.locator(".editor-status-open")).toHaveCount(0);
  await page.getByRole("button", { name: "Zum Adressfeld" }).click();

  await expect(page.locator(".field-slug__input")).toBeFocused();
});
