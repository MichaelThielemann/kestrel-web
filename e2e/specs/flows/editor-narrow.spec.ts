import { idOf } from "../../support/api.ts";
import { ADMIN_STATE } from "../../support/env.ts";
import { expect, test } from "../../support/fixtures.ts";

test.use({ storageState: ADMIN_STATE });

test("keeps the device buttons of the preview bar in one row, with their icons where there is room", async ({ page, adminApi }) => {
  const id = idOf(await adminApi.call("POST", "/pages", { locale: "de", slug: "vorschauleiste", title: "Vorschauleiste", status: "draft" }));
  try {
    await page.setViewportSize({ width: 1440, height: 900 });
    await page.goto(`/admin/pages/${id}?locale=de`);
    const buttons = page.locator(".block-preview-bar .ui-btngroup__item");
    await expect(buttons).toHaveCount(4);
    const found: Record<number, { rows: number; icons: boolean }> = {};
    for (const width of [1440, 1280, 1100, 1000, 390, 320]) {
      await page.setViewportSize({ width, height: 900 });
      const show = page.getByRole("button", { name: "Vorschau anzeigen" });
      if (await show.isVisible()) await show.click();
      await expect(buttons.first()).toBeVisible();
      found[width] = await buttons.evaluateAll((items) => ({
        rows: new Set(items.map((item) => Math.round(item.getBoundingClientRect().top))).size,
        icons: items.every((item) => (item.querySelector("svg")?.getBoundingClientRect().width ?? 0) > 0),
      }));
    }
    expect(found).toEqual({
      1440: { rows: 1, icons: true },
      1280: { rows: 1, icons: true },
      1100: { rows: 1, icons: true },
      1000: { rows: 1, icons: true },
      390: { rows: 1, icons: true },
      320: { rows: 1, icons: false },
    });
  } finally {
    await adminApi.raw("DELETE", `/pages/${id}`);
  }
});

test("keeps the view switch of a phone uncovered while the structure scrolls under it", async ({ page, adminApi }) => {
  const body = Array.from({ length: 20 }, (_, index) => ({ id: `p${index}`, type: "prose", props: { body: "<p>Absatz</p>" } }));
  const id = idOf(await adminApi.call("POST", "/pages", { locale: "de", slug: "umschalter", title: "Umschalter", status: "draft", body }));
  try {
    await page.setViewportSize({ width: 390, height: 600 });
    await page.goto(`/admin/pages/${id}?locale=de`);
    const views = page.locator(".editor3__switch button");
    await expect(views).toHaveCount(2);
    await page.locator("[data-block-id='p6'] > .block-tree__row").evaluate((row) => row.scrollIntoView({ block: "start" }));
    expect(await views.evaluateAll((buttons) => buttons.map((button) => {
      const box = button.getBoundingClientRect();
      return document.elementFromPoint(box.x + box.width / 2, box.y + box.height / 2)?.closest("button") === button;
    }))).toEqual([true, true]);
  } finally {
    await adminApi.raw("DELETE", `/pages/${id}`);
  }
});
