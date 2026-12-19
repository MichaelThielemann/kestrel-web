import type { Page } from "@playwright/test";
import { ADMIN_STATE } from "../../support/env.ts";
import { expect, test } from "../../support/fixtures.ts";

test.use({ storageState: ADMIN_STATE });

const TABLIST = "System-Bereiche";

async function visibleTabLefts(page: Page): Promise<Record<string, number>> {
  const lefts: Record<string, number> = {};
  for (const tab of await page.getByRole("tablist", { name: TABLIST }).getByRole("tab").all()) {
    const box = await tab.boundingBox();
    if (box !== null) lefts[(await tab.textContent()) ?? ""] = Math.round(box.x);
  }
  return lefts;
}

async function open(page: Page, width: number, tab: string): Promise<void> {
  await page.setViewportSize({ width, height: 900 });
  await page.goto(`/admin/system?tab=${tab}`);
  await expect(page.getByRole("tab", { selected: true }).or(page.getByRole("button", { name: /^Weitere Bereiche/ }).and(page.locator("[data-current]")))).toBeVisible();
}

for (const width of [1440, 1100, 900]) {
  test(`the System bar is one 44 px row and puts every tab in the same place whichever tab is open at ${width} px`, async ({ page }) => {
    await open(page, width, "settings");
    const bar = page.locator("header.admin-bar");
    expect((await bar.boundingBox())?.height).toBe(44);
    const onSettings = await visibleTabLefts(page);
    expect(Object.keys(onSettings).length).toBeGreaterThan(1);

    await open(page, width, "users");
    expect((await bar.boundingBox())?.height).toBe(44);
    const onUsers = await visibleTabLefts(page);
    for (const [name, left] of Object.entries(onSettings)) {
      if (name in onUsers) expect(onUsers[name], name).toBe(left);
    }
    expect(Object.keys(onUsers).join()).toBe(Object.keys(onSettings).join());

    await open(page, width, "images");
    expect((await bar.boundingBox())?.height).toBe(44);
    expect(Object.keys(await visibleTabLefts(page)).join()).toBe(Object.keys(onSettings).join());
  });
}

test("tabs that do not fit move into their own menu, whose entry shows the open tab", async ({ page }) => {
  await open(page, 1100, "settings");
  const more = page.getByRole("button", { name: "Weitere Bereiche", exact: true });
  await expect(more).toBeVisible();
  await expect(page.getByRole("tab", { name: "Bilder", exact: true })).toHaveCount(0);

  await more.click();
  await page.getByRole("menuitemradio", { name: "Bilder" }).click();
  await expect(page).toHaveURL(/tab=images/);
  await expect(page.getByRole("button", { name: "Weitere Bereiche: Bilder", exact: true })).toBeVisible();
  await expect(page.getByRole("tabpanel")).toBeVisible();

  await page.getByRole("button", { name: "Weitere Bereiche: Bilder", exact: true }).click();
  await expect(page.getByRole("menuitemradio", { name: "Bilder" })).toBeChecked();
});

test("a tab row that stays in the row keeps its keyboard: arrows move, Tab reaches the menu entry", async ({ page }) => {
  await open(page, 1100, "settings");
  const tabs = page.getByRole("tablist", { name: TABLIST });
  await tabs.getByRole("tab", { selected: true }).focus();
  await page.keyboard.press("ArrowRight");
  await expect(tabs.getByRole("tab", { selected: true })).not.toHaveText("Einstellungen");
  await page.keyboard.press("Tab");
  await expect(page.getByRole("button", { name: /^Weitere Bereiche/ })).toBeFocused();
});

test("actions that do not fit after the tabs wait in the More menu and still save", async ({ page }) => {
  await open(page, 1100, "settings");
  const bar = page.locator("header.admin-bar");
  await expect(bar.getByRole("button", { name: "Speichern" })).toHaveCount(0);
  const more = bar.getByRole("button", { name: "Mehr Aktionen" });
  await expect(more).toBeVisible();

  await more.click();
  await expect(page.getByRole("menuitem", { name: "Speichern" })).toBeDisabled();
  await page.keyboard.press("Escape");

  const description = page.getByRole("textbox", { name: "Website-Beschreibung", exact: true });
  await description.fill("Beschreibung aus der Leiste");
  await expect(bar.locator('.admin-bar__mark[data-mark="attention"]')).toBeVisible();
  await more.click();
  await expect(page.getByRole("menuitem", { name: "Rückgängig" })).toBeEnabled();
  await page.getByRole("menuitem", { name: "Speichern" }).click();
  await expect(bar.locator('.admin-bar__mark:not([data-mark="none"])')).toHaveCount(0);

  await description.fill("");
  await more.click();
  await page.getByRole("menuitem", { name: "Speichern" }).click();
  await expect(bar.locator('.admin-bar__mark:not([data-mark="none"])')).toHaveCount(0);
  await expect(description).toHaveValue("");
});

test("the actions stay in the row when the tabs leave room for them", async ({ page }) => {
  await open(page, 1800, "settings");
  const bar = page.locator("header.admin-bar");
  await expect(bar.getByRole("button", { name: "Speichern" })).toBeVisible();
  await expect(bar.getByRole("button", { name: "Mehr Aktionen" })).toHaveCount(0);
});

test("the new-user action sits in the bar and in the More menu on a narrow bar", async ({ page }) => {
  await open(page, 1440, "users");
  await expect(page.locator("header.admin-bar").getByRole("button", { name: "Neuer Benutzer" })).toBeVisible();

  await open(page, 760, "users");
  await page.locator("header.admin-bar").getByRole("button", { name: "Mehr Aktionen" }).click();
  await page.getByRole("menuitem", { name: "Neuer Benutzer" }).click();
  await expect(page.getByRole("dialog", { name: "Neuer Benutzer" })).toBeVisible();
});
