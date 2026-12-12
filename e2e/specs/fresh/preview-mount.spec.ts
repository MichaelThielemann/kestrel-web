import type { Page } from "@playwright/test";
import { ADMIN_STATE } from "../../support/env.ts";
import { expect, test } from "../../support/fixtures.ts";

test.use({ storageState: ADMIN_STATE });

function watchPreviewRequests(page: Page): { started: string[]; failed: string[] } {
  const watch = { started: [] as string[], failed: [] as string[] };
  page.on("request", (request) => {
    if (request.url().includes("_preview")) watch.started.push(request.url());
  });
  page.on("requestfailed", (request) => {
    if (request.url().includes("_preview")) watch.failed.push(request.url());
  });
  return watch;
}

test("a phone viewport with the preview closed starts no preview request", async ({ page, seed }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  const watch = watchPreviewRequests(page);
  await page.goto(`/admin/pages/${seed.about}?locale=de`);
  await expect(page.getByRole("button", { name: "Vorschau anzeigen" })).toBeVisible();
  await page.waitForLoadState("networkidle");
  expect(watch.started).toEqual([]);
  expect(watch.failed).toEqual([]);
});

test("a wide viewport loads the preview exactly once", async ({ page, seed }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  const watch = watchPreviewRequests(page);
  await page.goto(`/admin/pages/${seed.about}?locale=de`);
  await expect(page.getByRole("region", { name: "Live-Vorschau" }).locator("iframe")).toBeVisible();
  await page.waitForLoadState("networkidle");
  expect(watch.started).toHaveLength(1);
  expect(watch.failed).toEqual([]);
});
