import type { Page } from "@playwright/test";
import { ADMIN_STATE } from "../../support/env.ts";
import { expect, test } from "../../support/fixtures.ts";

test.use({ storageState: ADMIN_STATE });

async function threeRules(page: Page) {
  await page.goto("/admin/system?tab=redirects");
  const add = page.locator(".ui-repeater__add");
  await expect(add).toBeVisible();
  while ((await page.locator(".ui-repeater__row").count()) < 3) await add.click();
  for (const row of await page.locator(".ui-repeater__row").all()) await expect(row).toBeInViewport();
  await expect(page.locator(".ui-repeater__row").last().locator(".redirect-note")).toBeVisible();
  await page.locator(".ui-repeater__add").blur();
  await page.mouse.move(0, 0);
}

async function geometry(page: Page, gap: number) {
  return page.locator(".ui-repeater__row-wrap").nth(gap).evaluate((wrap, previousExists) => {
    const box = (el: Element) => el.getBoundingClientRect();
    const button = box(wrap.querySelector(".ui-insert-divider__button")!);
    const line = box(wrap.querySelector(".ui-insert-divider__line")!);
    const below = box(wrap.querySelector(".ui-repeater__row")!);
    const above = previousExists ? box(wrap.previousElementSibling!.querySelector(".ui-repeater__row")!).bottom : null;
    return {
      above: above === null ? null : button.top - above,
      below: below.top - button.bottom,
      width: button.width,
      height: button.height,
      line: line.top - button.top,
      thickness: line.height,
    };
  }, gap > 0);
}

const EXPECTED = { below: 8, width: 24, height: 24, line: 12, thickness: 1 };

for (const deviceScaleFactor of [1, 2]) {
  for (const touch of [false, true]) {
    test(`an open insert divider has one geometry, ${touch ? "touch" : "mouse"} at ${deviceScaleFactor}x`, async ({ browser }) => {
      const context = await browser.newContext({ storageState: ADMIN_STATE, deviceScaleFactor, locale: "de-DE", viewport: touch ? { width: 390, height: 844 } : { width: 1440, height: 900 }, hasTouch: touch, isMobile: touch });
      const page = await context.newPage();
      await threeRules(page);
      for (const gap of [0, 1, 2]) {
        const zone = page.locator(".ui-repeater__row-wrap").nth(gap).locator(".ui-insert-divider");
        if (!touch) {
          await expect(zone).toHaveCSS("height", "4px");
          const above = page.locator(".ui-repeater__row").nth(Math.max(0, gap - 1));
          const before = await above.boundingBox();
          await zone.hover({ force: true });
          await expect(zone).toHaveCSS("height", "40px");
          if (gap > 0) expect((await above.boundingBox())!.y).toBe(before!.y);
        }
        expect(await geometry(page, gap)).toEqual({ ...EXPECTED, above: gap > 0 ? 8 : null });
        if (!touch) {
          await page.mouse.move(0, 0);
          await expect(zone).toHaveCSS("height", "4px");
        }
      }
      const last = (await page.locator(".ui-repeater__row").last().boundingBox())!;
      const add = (await page.locator(".ui-repeater__add").boundingBox())!;
      expect(add.y - (last.y + last.height)).toBe(8);
      await expect(page.locator(".ui-insert-divider")).toHaveCount(3);
      await context.close();
    });
  }
}

test("the gap opens for a resting pointer and for the keyboard, not for a pointer passing by", async ({ page }) => {
  await threeRules(page);
  const zone = page.locator(".ui-repeater__row-wrap").nth(1).locator(".ui-insert-divider");
  const button = zone.locator(".ui-insert-divider__button");
  const gap = (await zone.boundingBox())!;

  await page.mouse.move(gap.x + gap.width / 2, gap.y + 2);
  await page.mouse.move(0, 0);
  await page.waitForTimeout(400);
  await expect(zone).toHaveCSS("height", "4px");

  await page.mouse.move(gap.x + 40, gap.y + 2);
  await expect(zone).toHaveCSS("height", "40px");
  await page.mouse.click(gap.x + 40, gap.y + 2);
  await expect(page.locator(".ui-repeater__row")).toHaveCount(4);

  await page.mouse.move(0, 0);
  await button.focus();
  await page.keyboard.press("Shift+Tab");
  await page.keyboard.press("Tab");
  await expect(button).toBeFocused();
  await expect(zone).toHaveCSS("height", "40px");
});

test("no gap opens while a row is dragged, and the drop target shows a line", async ({ page }) => {
  await threeRules(page);
  const grip = page.locator(".ui-repeater__row").first().locator('[data-sort="grip"]');
  const from = (await grip.boundingBox())!;
  const last = (await page.locator(".ui-repeater__row").last().boundingBox())!;
  await page.mouse.move(from.x + from.width / 2, from.y + from.height / 2);
  await page.mouse.down();
  await page.mouse.move(from.x + from.width / 2, last.y + last.height - 2, { steps: 12 });
  await expect(page.locator(".ui-sort-row__drop")).toHaveCount(1);
  for (const zone of await page.locator(".ui-insert-divider").all()) await expect(zone).toHaveCSS("height", "4px");
  await page.mouse.up();
  await expect(page.locator(".ui-sort-row__drop")).toHaveCount(0);
});

test("with reduced motion the gap opens without a transition", async ({ page }) => {
  await page.emulateMedia({ reducedMotion: "reduce" });
  await threeRules(page);
  const zone = page.locator(".ui-repeater__row-wrap").nth(1).locator(".ui-insert-divider");
  expect(Number.parseFloat(await zone.evaluate((el) => getComputedStyle(el).transitionDuration))).toBeLessThan(0.001);
});
