import { ADMIN_STATE, VISUAL_IMAGE } from "../../support/env.ts";
import { expect, test } from "../../support/fixtures.ts";

const SETUPS = [
  { name: "desktop-light", width: 1440, height: 900, scheme: "light" as const },
  { name: "desktop-dark", width: 1440, height: 900, scheme: "dark" as const },
  { name: "phone-light", width: 390, height: 844, scheme: "light" as const },
  { name: "phone-dark", width: 390, height: 844, scheme: "dark" as const },
];

test.skip(process.env.KESTREL_E2E_VISUAL !== "1", `screenshots are compared only inside ${VISUAL_IMAGE}; run pnpm test:e2e:visual`);

for (const setup of SETUPS) {
  test.describe(`moving several files, ${setup.name}`, () => {
    test.use({ storageState: ADMIN_STATE, colorScheme: setup.scheme, viewport: { width: setup.width, height: setup.height } });

    test("the library shows what moved before the second file failed", async ({ page, seed, adminApi }) => {
      let patches = 0;
      await page.route(/\/api\/media\/[0-9a-f-]+$/, (route) => {
        if (route.request().method() !== "PATCH") return route.fallback();
        patches += 1;
        return patches === 1 ? route.fallback() : route.fulfill({ status: 500, json: { error: "Der Speicher antwortet nicht", code: "INTERNAL", retryable: false } });
      });
      try {
        await page.goto("/admin/media");
        await page.getByRole("checkbox", { name: "Frei-eins.png auswählen" }).check();
        await page.getByRole("checkbox", { name: "Frei-zwei.png auswählen" }).check();
        await page.locator(`[data-test="file-${seed.fileFree}"]`).dragTo(page.locator('[data-test="folder-Entwuerfe"]'));
        const toasts = page.getByRole("region", { name: "Benachrichtigungen" });
        await expect(toasts.getByText(/1 Datei wurde bereits nach „Entwuerfe“ verschoben/)).toBeVisible();
        await expect(page.getByRole("button", { name: /^Frei-zwei\.png/ })).toBeHidden();
        await expect(page.getByRole("button", { name: /^Frei-eins\.png/ })).toBeVisible();
        await expect(page).toHaveScreenshot(`library-${setup.name}.png`, { mask: [toasts, page.locator(".ui-alert--error"), page.locator(".media-detail__facts")] });
      } finally {
        for (const id of [seed.fileFree, seed.fileFreeToo]) await adminApi.call("PATCH", `/media/${id}`, { folder: "" });
      }
    });
  });
}
