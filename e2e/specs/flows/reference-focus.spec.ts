import type { Locator, Page } from "@playwright/test";
import { idOf } from "../../support/api.ts";
import { ADMIN_STATE } from "../../support/env.ts";
import { expect, test } from "../../support/fixtures.ts";
import { headerAction } from "../../support/header.ts";
import { purgeTrashed } from "../../support/trash.ts";

test.use({ storageState: ADMIN_STATE });

const USED = /^Titelbild-Startseite\.png/;

async function openLibraryAtUsed(page: Page): Promise<void> {
  await page.goto("/admin/media");
  await page.getByPlaceholder("Dateien suchen").fill("Titelbild-Startseite");
  await expect(page.getByRole("button", { name: USED })).toBeVisible();
}

async function ringRoom(target: Locator): Promise<{ cut: number; sideways: number }> {
  return target.evaluate((element) => {
    const own = element.getBoundingClientRect();
    let cut = 0;
    let sideways = 0;
    for (let box = element.parentElement; box && box !== document.body; box = box.parentElement) {
      const style = getComputedStyle(box);
      if (style.overflowX === "visible") continue;
      const left = box.getBoundingClientRect().left + box.clientLeft;
      cut = Math.max(cut, left - own.left, own.right - (left + box.clientWidth));
      sideways = Math.max(sideways, box.scrollWidth - box.clientWidth);
    }
    return { cut: Math.round(cut), sideways };
  });
}

async function focusByKeyboard(page: Page, target: Locator): Promise<void> {
  await target.focus();
  await page.keyboard.press("Shift+Tab");
  await page.keyboard.press("Tab");
  await expect(target).toBeFocused();
  await expect(target).toHaveCSS("outline-style", "solid");
}

async function expectWholeRings(page: Page, links: Locator, where: string): Promise<void> {
  await expect(links.first()).toBeVisible();
  for (const link of await links.all()) {
    await focusByKeyboard(page, link);
    expect(await ringRoom(link), where).toEqual({ cut: 0, sideways: 0 });
  }
}

const left = async (locator: Locator): Promise<number> => Math.round((await locator.boundingBox())?.x ?? NaN);

for (const [width, height] of [[1440, 900], [390, 844]] as const) {
  test(`the file viewer shows the whole focus ring of a use, with the texts on one edge, at ${width} px`, async ({ page }) => {
    await page.setViewportSize({ width, height });
    await openLibraryAtUsed(page);
    await page.getByRole("button", { name: USED }).dblclick();
    const details = page.locator(".media-viewer__details");
    const links = details.locator("a.ui-reference-list__chip");
    await expectWholeRings(page, links, `viewer ${width}`);
    const edge = await left(details.locator(".media-usage__title"));
    expect(await left(links.first().locator(".ui-reference-list__label"))).toBe(edge);
    expect(await left(details.locator("dt").first())).toBe(edge);
  });
}

for (const [width, height] of [[1440, 900], [390, 844]] as const) {
  test(`the file viewer shows the whole focus ring of its last field, at ${width} px`, async ({ page }) => {
    await page.setViewportSize({ width, height });
    await openLibraryAtUsed(page);
    await page.getByRole("button", { name: USED }).dblclick();
    const field = page.locator(".media-viewer__details input").last();
    await focusByKeyboard(page, field);
    const { ring, room } = await field.evaluate((element) => {
      const style = getComputedStyle(element);
      const bottom = element.getBoundingClientRect().bottom;
      let room = Infinity;
      for (let box = element.parentElement; box && box !== document.body; box = box.parentElement) {
        if (getComputedStyle(box).overflowY !== "visible") room = Math.min(room, box.getBoundingClientRect().top + box.clientTop + box.clientHeight - bottom);
      }
      return { ring: parseFloat(style.outlineWidth) + parseFloat(style.outlineOffset), room };
    });
    expect(ring).toBeGreaterThan(0);
    expect(room).toBeGreaterThanOrEqual(ring);
  });
}

test("the file panel of the library shows the whole focus ring of a use", async ({ page }) => {
  await openLibraryAtUsed(page);
  await page.getByRole("button", { name: USED }).click();
  await expectWholeRings(page, page.locator(".media-detail a.ui-reference-list__chip"), "panel");
});

test("the file details dialog of a phone shows the whole focus ring of a use", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await openLibraryAtUsed(page);
  await page.getByRole("checkbox", { name: "Titelbild-Startseite.png auswählen" }).check({ force: true });
  await page.locator('[data-test="media-selection-details"]').click();
  await expectWholeRings(page, page.getByRole("dialog").locator(".media-detail a.ui-reference-list__chip"), "details dialog");
});

test("the dialog for deleting a file in use shows the whole focus ring of a use", async ({ page }) => {
  await openLibraryAtUsed(page);
  await page.getByRole("button", { name: USED }).click();
  await page.locator('[data-test="media-detail-delete"]').click();
  await expectWholeRings(page, page.getByRole("dialog").locator("a.ui-reference-list__chip"), "file delete dialog");
});

test("the dialog for deleting a page in use shows the whole focus ring of a use", async ({ page, seed }) => {
  await page.goto(`/admin/pages/${seed.about}?locale=de`);
  await headerAction(page, "Löschen");
  await expectWholeRings(page, page.getByRole("dialog").locator("a.ui-reference-list__chip"), "page delete dialog");
});

test("the refusal to restore a page shows the whole focus ring of the entry that holds its address", async ({ page, adminApi }) => {
  const body = [{ id: "f1", type: "prose", props: { body: "<p>Fokus.</p>" } }];
  const address = { locale: "de", slug: "fokus-adresse", status: "published", body };
  const first = idOf(await adminApi.call("POST", "/pages", { ...address, title: "Fokus erste Seite" }));
  let second = "";
  try {
    expect((await adminApi.raw("DELETE", `/pages/${first}`)).status).toBeLessThan(300);
    second = idOf(await adminApi.call("POST", "/pages", { ...address, title: "Fokus zweite Seite" }));
    await page.goto("/admin/pages?locale=de&trash=1");
    await page.getByRole("checkbox", { name: "Fokus erste Seite auswählen" }).check();
    await page.getByRole("button", { name: "Wiederherstellen", exact: true }).click();
    const refusal = page.getByRole("dialog", { name: "Es wurde nichts wiederhergestellt" });
    await expectWholeRings(page, refusal.locator("a.ui-reference-list__chip"), "trash refusal");
  } finally {
    if (second !== "") await adminApi.raw("DELETE", `/pages/${second}`);
    await purgeTrashed(adminApi, [first, second]);
  }
});
