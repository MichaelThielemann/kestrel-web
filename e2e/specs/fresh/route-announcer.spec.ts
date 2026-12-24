import type { Page } from "@playwright/test";
import { ADMIN_STATE } from "../../support/env.ts";
import { expect, test } from "../../support/fixtures.ts";

const announcement = (page: Page) => page.locator(".nuxt-route-announcer [role='status']");
const activeId = (page: Page): Promise<string> => page.evaluate(() => document.activeElement?.id || document.activeElement?.tagName || "");

async function navigateInApp(page: Page, path: string): Promise<void> {
  await page.waitForFunction("window.useNuxtApp?.().isHydrating === false");
  await page.evaluate(`window.useNuxtApp().$router.push(${JSON.stringify(path)})`);
}

async function tabTo(page: Page, name: string): Promise<void> {
  for (let presses = 0; presses < 20; presses += 1) {
    await page.keyboard.press("Tab");
    const label = await page.evaluate(() => document.activeElement?.textContent?.trim() ?? "");
    if (label === name) return;
  }
  throw new Error(`no tab stop named ${name}`);
}

test("the first load of a page leaves the focus where the browser puts it", async ({ page }) => {
  await page.goto("/");
  await expect(announcement(page)).toHaveText(/^Startseite/);
  expect(await activeId(page)).toBe("BODY");
});

test("a navigation by mouse announces the new title and moves the focus to the main landmark", async ({ page }) => {
  await page.goto("/");
  await page.getByRole("navigation", { name: "Hauptnavigation" }).getByRole("link", { name: "Über uns" }).click();
  await expect(page).toHaveURL(/\/ueber-uns$/);
  await expect(announcement(page)).toHaveText(/^Über uns/);
  await expect.poll(() => activeId(page)).toBe("site-main");
  await expect(page.getByRole("main")).toBeFocused();
});

test("a navigation by keyboard announces the new title, focuses the main landmark and continues from there", async ({ page }) => {
  await page.goto("/en");
  await tabTo(page, "About us");
  await page.keyboard.press("Enter");
  await expect(page).toHaveURL(/\/en\/about$/);
  await expect(announcement(page)).toHaveText(/^About us/);
  await expect.poll(() => activeId(page)).toBe("site-main");
  await page.keyboard.press("Tab");
  expect(await activeId(page)).not.toBe("site-main");
});

test("going back announces the earlier page and focuses the main landmark again", async ({ page }) => {
  await page.goto("/");
  await navigateInApp(page, "/ueber-uns");
  await expect(announcement(page)).toHaveText(/^Über uns/);
  await page.goBack();
  await expect(page).toHaveURL(/\/$/);
  await expect(announcement(page)).toHaveText(/^Startseite/);
  await expect.poll(() => activeId(page)).toBe("site-main");
});

test("a navigation to an anchor of the same page leaves the focus alone", async ({ page }) => {
  await page.goto("/");
  await navigateInApp(page, "/#willkommen");
  await expect(page).toHaveURL(/#willkommen$/);
  expect(await activeId(page)).toBe("BODY");
});

test("a navigation to a missing page focuses the error page's main landmark, a direct request does not", async ({ page }) => {
  await page.goto("/");
  await navigateInApp(page, "/fehlt");
  await expect(page.getByRole("heading", { level: 1, name: "Seite nicht gefunden" })).toBeVisible();
  await expect.poll(() => activeId(page)).toBe("site-main");
  await page.keyboard.press("Tab");
  await expect(page.getByRole("link", { name: "Zur Startseite" })).toBeFocused();

  await page.goto("/fehlt");
  await expect(page.getByRole("heading", { level: 1, name: "Seite nicht gefunden" })).toBeVisible();
  expect(await activeId(page)).toBe("BODY");
});

test.describe("in the admin", () => {
  test.use({ storageState: ADMIN_STATE });

  test("a navigation keeps the live region and moves no focus to a site landmark", async ({ page }) => {
    await page.goto("/admin/pages");
    await expect(page.getByRole("treegrid")).toBeVisible();
    await expect(announcement(page)).toBeAttached();
    await page.getByRole("link", { name: "Mediathek" }).first().click();
    await expect(page).toHaveURL(/\/admin\/media$/);
    await expect(announcement(page)).toBeAttached();
    expect(await activeId(page)).not.toBe("site-main");
  });
});
