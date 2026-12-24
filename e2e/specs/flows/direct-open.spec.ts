import type { Page } from "@playwright/test";
import { ADMIN_STATE } from "../../support/env.ts";
import { expect, test } from "../../support/fixtures.ts";

test.use({ storageState: ADMIN_STATE });

async function heldBack(page: Page, path: RegExp): Promise<() => void> {
  let release = (): void => {};
  const gate = new Promise<void>((resolve) => { release = resolve; });
  await page.route(path, async (route) => {
    await gate;
    await route.continue();
  });
  return release;
}

const LISTED = /\/api\/(admin\/)?(pages|blog)\?/;
const MANIFEST = /\/api\/admin\/insights\/manifest/;

for (const { url, heading, held, ready } of [
  { url: "/admin/pages?locale=de", heading: "Seiten", held: LISTED, ready: "main [role=treegrid]" },
  { url: "/admin/blog?locale=de", heading: "Blog", held: LISTED, ready: "main table" },
  { url: "/admin/insights?tab=modules", heading: "Insights", held: MANIFEST, ready: "main [role=tablist]" },
  { url: "/admin/insights/modules/authn/multi", heading: "authn/multi", held: MANIFEST, ready: ".insights-module__head" },
]) {
  test(`${url}, opened directly, shows its frame while the first answer is on its way`, async ({ page }) => {
    const release = await heldBack(page, held);
    await page.goto(url);
    await expect(page.locator("main").getByText("Wird geladen …")).toBeVisible();
    await expect(page.getByRole("heading", { level: 1, name: heading })).toBeVisible();
    await expect(page.locator("#admin-rail").getByRole("link", { name: "Mediathek" })).toBeVisible();
    await expect(page.locator(ready)).toHaveCount(0);

    release();
    await expect(page.locator(ready).first()).toBeVisible();
    await expect(page.locator("main").getByText("Wird geladen …")).toHaveCount(0);
  });
}

test("the rail works while a directly opened list still loads", async ({ page }) => {
  const release = await heldBack(page, LISTED);
  await page.goto("/admin/blog?locale=de");
  await expect(page.locator("main").getByText("Wird geladen …")).toBeVisible();
  await page.locator("#admin-rail").getByRole("link", { name: "Mediathek" }).click();
  await expect(page.getByRole("heading", { level: 1, name: "Mediathek" })).toBeVisible();
  release();
  await expect(page.getByRole("heading", { level: 1 })).toHaveText("Mediathek");
});

test("a list opened from another page keeps that page until its entries are there", async ({ page }) => {
  await page.goto("/admin/media");
  await expect(page.getByRole("heading", { level: 1, name: "Mediathek" })).toBeVisible();
  const release = await heldBack(page, LISTED);
  const asked = page.waitForRequest(LISTED);
  await page.locator("#admin-rail").getByRole("link", { name: "Blog" }).click();
  await asked;
  await expect(page.getByRole("heading", { level: 1 })).toHaveText("Mediathek");
  await expect(page).toHaveTitle(/^Mediathek/);
  release();
  await expect(page.getByRole("heading", { level: 1 })).toHaveText("Blog");
});
