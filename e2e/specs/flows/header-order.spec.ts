import { idOf } from "../../support/api.ts";
import { ADMIN_STATE } from "../../support/env.ts";
import { expect, test } from "../../support/fixtures.ts";
import { seenOutOfOrder } from "../../support/head-order.ts";

test.use({ storageState: ADMIN_STATE });

const HEADS = ["/admin/pages", "/admin/system?tab=users", "/admin/system", "/admin/media", "/admin/insights?tab=config"];

test("the controls of every page head come in the document in the order they are shown", async ({ page, seed, adminApi }) => {
  test.setTimeout(240_000);
  const published = idOf(await adminApi.call("POST", "/pages", { locale: "de", slug: `kopfzeile-${Date.now()}`, title: "Eine veröffentlichte Seite mit einem sehr langen Titel in der Kopfzeile", status: "published", body: [] }));
  for (const path of [...HEADS, `/admin/pages/${seed.home}?locale=de`, `/admin/blog/${seed.post}?locale=de`, `/admin/pages/${published}?locale=de`]) {
    await page.setViewportSize({ width: 1440, height: 800 });
    await page.goto(path);
    await expect(page.locator("main header.admin-bar .admin-account__trigger").first()).toBeVisible();
    for (const width of [1440, 1099, 1024, 1000, 900, 700, 390, 320]) {
      await page.setViewportSize({ width, height: 800 });
      await expect(async () => {
        const found = await seenOutOfOrder(page);
        expect(found.document, `${path} at ${width} px`).toEqual(found.shown);
      }).toPass({ timeout: 5_000 });
    }
  }
});

test("the line before the header tools stands 8 px after the last button, in the editor as on a list", async ({ page, seed }) => {
  for (const path of ["/admin/pages", `/admin/pages/${seed.home}?locale=de`]) {
    for (const width of [1440, 1100]) {
      await page.setViewportSize({ width, height: 800 });
      await page.goto(path);
      await expect(async () => {
        const gap = await page.locator("main header.admin-bar").first().evaluate((bar) => {
          const line = bar.querySelector(".admin-bar__divider")?.getBoundingClientRect();
          const before = Array.from(bar.querySelectorAll(".admin-bar__actions a, .admin-bar__actions button"), (element) => element.getBoundingClientRect()).filter((box) => box.width > 1);
          return line && line.width > 0 ? Math.round(line.left - Math.max(...before.map((box) => box.right))) : null;
        });
        expect(gap, `${path} at ${width} px`).toBe(8);
      }).toPass({ timeout: 5_000 });
    }
  }
});

test("a focused control of a page head keeps the focus while the head changes its order", async ({ page, seed }) => {
  const editor = `/admin/pages/${seed.home}?locale=de`;
  const held = [
    { path: editor, control: ".admin-bar .admin-bell", widths: [900, 320, 1440] },
    { path: "/admin/pages", control: ".admin-bar .admin-account__trigger", widths: [900, 320, 1440] },
  ];
  for (const { path, control, widths } of held) {
    await page.setViewportSize({ width: 1440, height: 800 });
    await page.goto(path);
    await page.locator(control).focus();
    for (const width of widths) {
      await page.setViewportSize({ width, height: 800 });
      await expect(page.locator(control), `${control} on ${path} at ${width} px`).toBeFocused();
    }
  }
});

test("a record head gives up the text of the way back before an action, and keeps a named arrow of at least 24 px", async ({ page, seed }) => {
  await page.setViewportSize({ width: 1520, height: 800 });
  await page.goto(`/admin/pages/${seed.home}?locale=de`);
  const back = page.locator(".record-title__back");
  const text = back.locator(".record-title__back-text");
  await expect.poll(async () => (await text.boundingBox())?.width).toBeGreaterThan(20);
  await page.setViewportSize({ width: 1100, height: 800 });
  await expect.poll(async () => (await text.boundingBox())?.width).toBeLessThanOrEqual(1);
  await expect(back).toHaveAccessibleName("Seiten");
  expect((await back.boundingBox())?.width).toBeGreaterThanOrEqual(24);
});
