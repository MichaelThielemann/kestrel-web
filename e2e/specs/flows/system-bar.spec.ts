import type { Page } from "@playwright/test";
import { ADMIN_STATE } from "../../support/env.ts";
import { expect, test } from "../../support/fixtures.ts";

test.use({ storageState: ADMIN_STATE });

async function tabRowTop(page: Page, tab: string): Promise<number> {
  const tabs = page.getByRole("tablist", { name: "System-Bereiche" });
  await tabs.getByRole("tab", { name: tab, exact: true }).click();
  await expect(tabs.getByRole("tab", { name: tab, exact: true })).toHaveAttribute("aria-selected", "true");
  const box = await tabs.boundingBox();
  if (box === null) throw new Error("the System tab row is not rendered");
  return box.y;
}

for (const width of [1440, 390]) {
  test(`the System tab row keeps its place between a singleton tab and a list tab at ${width} px`, async ({ page }) => {
    await page.setViewportSize({ width, height: 900 });
    await page.goto("/admin/system?tab=settings");
    await expect(page.getByRole("textbox", { name: "Website-Beschreibung", exact: true })).toBeVisible();
    const bar = page.locator("header.admin-bar");
    await expect(bar.getByRole("button", { name: "Speichern" }).or(bar.getByRole("button", { name: "Mehr Aktionen" }))).toBeVisible();
    const onSettings = (await page.getByRole("tablist", { name: "System-Bereiche" }).boundingBox())?.y;

    const onUsers = await tabRowTop(page, "Benutzer");
    await expect(page.locator("header.admin-bar").getByRole("button", { name: "Speichern" })).toHaveCount(0);
    expect(onUsers).toBe(onSettings);
    expect(await tabRowTop(page, "Einstellungen")).toBe(onSettings);
  });
}
