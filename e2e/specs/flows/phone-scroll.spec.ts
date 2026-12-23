import type { Page } from "@playwright/test";
import { ADMIN_STATE } from "../../support/env.ts";
import { expect, test } from "../../support/fixtures.ts";
import { quiet } from "../../support/quiet.ts";

test.use({ storageState: ADMIN_STATE, viewport: { width: 390, height: 844 } });

const FOCUS_ROOM = 4;

async function settled(page: Page, url: string): Promise<void> {
  await page.goto(url);
  await expect(page.locator("main")).toBeVisible();
  await quiet(page);
}

async function unreachable(page: Page): Promise<number> {
  return page.locator("main").evaluate((main) => {
    if (["auto", "scroll"].includes(getComputedStyle(main).overflowY)) return 0;
    return main.scrollHeight - main.clientHeight;
  });
}

async function tabIds(page: Page, area: "system" | "insights"): Promise<string[]> {
  await settled(page, `/admin/${area}`);
  const ids = await page.locator(`[role=tab][id^="${area}-tab-"]`).evaluateAll((tabs, prefix) => tabs.map((tab) => tab.id.slice(prefix.length)), `${area}-tab-`);
  expect(ids.length).toBeGreaterThan(2);
  return ids;
}

test("no admin page is taller than a phone user can scroll", async ({ page, seed }) => {
  test.setTimeout(240_000);
  const urls = ["/admin", "/admin/pages", `/admin/pages/${seed.about}?locale=de`, "/admin/blog?locale=de", `/admin/blog/${seed.post}?locale=de`, "/admin/media", "/admin/media?trash=1", "/admin/pages?trash=1", "/admin/references"];
  for (const area of ["system", "insights"] as const) urls.push(...(await tabIds(page, area)).map((tab) => `/admin/${area}?tab=${tab}`));
  await settled(page, "/admin/insights?tab=modules");
  const modules = await page.locator('main a[href^="/admin/insights/modules/"]').evaluateAll((links) => [...new Set(links.map((link) => link.getAttribute("href") ?? ""))]);
  expect(modules.length).toBeGreaterThan(5);
  urls.push(...modules);

  for (const url of urls) {
    await settled(page, url);
    expect.soft(await unreachable(page), url).toBeLessThanOrEqual(FOCUS_ROOM);
  }
});

test("the last row of a long table comes into view without moving the page away", async ({ page }) => {
  for (const tab of ["triggers", "live"]) {
    await settled(page, `/admin/insights?tab=${tab}`);
    const row = page.locator(".insights__panel:not([hidden]) tbody tr").last();
    await row.evaluate((el) => {
      el.tabIndex = -1;
      el.scrollIntoView();
      el.focus();
    });
    await expect(row, tab).toBeInViewport();
    expect(await page.locator("main").evaluate((main) => main.scrollTop), tab).toBeLessThanOrEqual(FOCUS_ROOM);
    await expect(page.getByRole("heading", { name: "Insights", level: 1 }), tab).toBeInViewport();
  }
});
