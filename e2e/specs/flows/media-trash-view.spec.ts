import { idOf } from "../../support/api.ts";
import { ADMIN_STATE } from "../../support/env.ts";
import { expect, test } from "../../support/fixtures.ts";
import { blankPng } from "../../support/png.ts";

test.use({ storageState: ADMIN_STATE });

test("a media trash with more files than fit keeps the way back, the actions, the column head and the pager in view", async ({ page, adminApi }) => {
  const ids: string[] = [];
  try {
    for (let n = 1; n <= 44; n += 1) ids.push(idOf(await adminApi.upload(`trash-many-${n}.png`, blankPng(20, 20))));
    await adminApi.call("POST", "/media/trash", { ids });

    for (const viewport of [{ width: 1440, height: 900 }, { width: 700, height: 900 }, { width: 390, height: 844 }]) {
      await page.setViewportSize(viewport);
      await page.goto("/admin/media?trash=1");
      const last = page.getByRole("checkbox", { name: /^trash-many-\d+\.png auswählen$/ }).last();
      await last.check();
      await expect(last).toBeInViewport();
      await expect(page.getByRole("heading", { name: "Papierkorb" })).toBeInViewport({ ratio: 1 });
      await expect(page.getByRole("button", { name: "Wiederherstellen", exact: true })).toBeInViewport({ ratio: 1 });
      await expect(page.getByRole("checkbox", { name: "Alle auf dieser Seite auswählen" })).toBeInViewport({ ratio: 1 });
      await expect(page.locator(".list__pager")).toBeInViewport({ ratio: 1 });
    }
  } finally {
    if (ids.length > 0) await adminApi.call("POST", "/media/trash/purge", { ids });
  }
});
