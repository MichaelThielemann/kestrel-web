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

for (const width of [1440, 1280, 1100]) {
  test(`the System bar is one 44 px row and puts every tab in the same place whichever tab is open at ${width} px`, async ({ page }) => {
    await open(page, width, "settings");
    const bar = page.locator("header.admin-bar");
    expect((await bar.boundingBox())?.height).toBe(44);
    const onSettings = await visibleTabLefts(page);
    expect(Object.keys(onSettings).length).toBeGreaterThan(0);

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
  const current = page.getByRole("button", { name: "Weitere Bereiche: Bilder", exact: true });
  await expect(current).toBeVisible();
  await expect(current.locator(".ui-tabs__more-label")).toHaveText("Bilder");
  await expect(page.getByRole("tabpanel")).toBeVisible();

  await page.getByRole("button", { name: "Weitere Bereiche: Bilder", exact: true }).click();
  await expect(page.getByRole("menuitemradio", { name: "Bilder" })).toBeChecked();
});

test("a tab row that stays in the row keeps its keyboard: arrows move, Tab reaches the menu entry", async ({ page }) => {
  await open(page, 1280, "settings");
  const tabs = page.getByRole("tablist", { name: TABLIST });
  await tabs.getByRole("tab", { selected: true }).focus();
  await page.keyboard.press("ArrowRight");
  await expect(tabs.getByRole("tab", { selected: true })).not.toHaveText("Einstellungen");
  await page.keyboard.press("Tab");
  await expect(page.getByRole("button", { name: /^Weitere Bereiche/ })).toBeFocused();
});

const STATUS = /^(Gespeichert|Gerade gespeichert|Ungespeichert|Speichert)/;

test("at 1800 px the bar holds undo, redo, the status and Speichern, with no menu", async ({ page }) => {
  await open(page, 1800, "settings");
  const bar = page.locator("header.admin-bar");
  await expect(bar.getByRole("button", { name: "Rückgängig" })).toBeVisible();
  await expect(bar.getByRole("button", { name: "Wiederholen" })).toBeVisible();
  await expect(bar.getByRole("button", { name: STATUS })).toBeVisible();
  await expect(bar.getByRole("button", { name: "Speichern" })).toBeVisible();
  await expect(bar.getByRole("button", { name: "Mehr Aktionen" })).toHaveCount(0);
  await expect(bar.getByRole("button", { name: "Weitere Bereiche", exact: true })).toHaveCount(0);
});

for (const width of [1440, 1100]) {
  test(`at ${width} px undo and redo wait in the More menu while the status and Speichern stay in view`, async ({ page }) => {
    await open(page, width, "settings");
    const bar = page.locator("header.admin-bar");
    await expect(bar.getByRole("button", { name: STATUS })).toBeVisible();
    await expect(bar.getByRole("button", { name: "Speichern" })).toBeVisible();
    await expect(bar.getByRole("button", { name: "Rückgängig" })).toHaveCount(0);
    await expect(bar.getByRole("button", { name: "Wiederholen" })).toHaveCount(0);
    await expect(bar.getByRole("button", { name: "Weitere Bereiche", exact: true })).toBeVisible();

    const more = bar.getByRole("button", { name: "Mehr Aktionen" });
    await expect(more).toBeDisabled();
    await page.getByRole("textbox", { name: "Website-Beschreibung", exact: true }).fill("Beschreibung für das Menü");
    await expect(more).toBeEnabled();
    await more.click();
    await expect(page.getByRole("menuitem")).toHaveText(["Rückgängig", "Wiederholen"]);
    await expect(page.getByRole("menuitem", { name: "Rückgängig" })).toBeEnabled();
    await expect(page.getByRole("menuitem", { name: "Wiederholen" })).toBeDisabled();
  });
}

test("Speichern in the bar saves, and the status and undo in the More menu follow the edit", async ({ page }) => {
  await open(page, 1440, "settings");
  const bar = page.locator("header.admin-bar");
  const save = bar.getByRole("button", { name: "Speichern" });
  await expect(save).toBeDisabled();
  const description = page.getByRole("textbox", { name: "Website-Beschreibung", exact: true });
  await description.fill("Beschreibung aus der Leiste");
  await expect(bar.getByRole("button", { name: /^Ungespeichert/ })).toBeVisible();
  await expect(save).toBeEnabled();
  await bar.getByRole("button", { name: "Mehr Aktionen" }).click();
  await expect(page.getByRole("menuitem", { name: "Rückgängig" })).toBeEnabled();
  await page.keyboard.press("Escape");

  await save.click();
  await expect(bar.getByRole("button", { name: /^Gespeichert/ })).toBeVisible();
  await expect(save).toBeDisabled();
  await description.fill("");
  await save.click();
  await expect(bar.getByRole("button", { name: /^Gespeichert/ })).toBeVisible();
  await expect(description).toHaveValue("");
});

for (const width of [1800, 1440, 1100, 760]) {
  test(`Neuer Benutzer stays in the bar at ${width} px, without a More menu`, async ({ page }) => {
    await open(page, width, "users");
    const bar = page.locator("header.admin-bar");
    await expect(bar.getByRole("button", { name: "Neuer Benutzer" })).toBeVisible();
    await expect(bar.getByRole("button", { name: "Mehr Aktionen" })).toHaveCount(0);
    await bar.getByRole("button", { name: "Neuer Benutzer" }).click();
    await expect(page.getByRole("dialog", { name: "Neuer Benutzer" })).toBeVisible();
  });
}

async function rightEdge(page: Page, selector: string): Promise<number> {
  const found = page.locator(selector);
  const box = await found.count() === 0 ? null : await found.boundingBox();
  return box === null ? 0 : box.x + box.width;
}

async function expectLabelComplete(page: Page): Promise<void> {
  await expect.poll(() => page.locator(".ui-tabs__more-label").evaluate((label) => label.scrollWidth - label.clientWidth)).toBeLessThanOrEqual(0);
  await expect.poll(() => page.locator(".ui-tabs__more-label").evaluate((label) => label.clientWidth)).toBeGreaterThan(0);
}

async function expectActionsClearOfTheTabs(page: Page): Promise<void> {
  const last = await page.locator("header.admin-bar [role=tab]:not([data-overflow])").last().boundingBox();
  const end = Math.max((last?.x ?? 0) + (last?.width ?? 0), await rightEdge(page, "header.admin-bar .ui-tabs__more:not([data-idle])"));
  for (const selector of [".admin-bar__actions:not([data-collapsed]) .admin-bar__secondary", ".admin-bar__more", ".admin-bar__primary"]) {
    for (const action of await page.locator(`header.admin-bar ${selector}`).all()) {
      expect((await action.boundingBox())?.x, selector).toBeGreaterThanOrEqual(end);
    }
  }
}

for (const locale of ["de-DE", "en-US"] as const) {
  test.describe(locale, () => {
    test.use({ locale });

    for (const width of [1440, 1280, 1100]) {
      test(`the actions never cover the tab menu and its label is complete at ${width} px`, async ({ page }) => {
        await page.setViewportSize({ width, height: 900 });
        await page.goto("/admin/system?tab=settings");
        const bar = page.locator("header.admin-bar");
        await expect(bar.locator(".admin-bar__primary button[type=submit]")).toBeVisible();
        const trigger = bar.locator(".ui-tabs__more:not([data-idle])");
        const overflowing = await trigger.count() > 0;
        await expectActionsClearOfTheTabs(page);
        if (overflowing) await expectLabelComplete(page);
        const shown = page.locator("header.admin-bar [role=tab]:not([data-overflow])");
        const clean = await shown.allTextContents();
        const primary = bar.locator(".admin-bar__primary");
        const inline = bar.locator(".admin-bar__secondary:not([inert])");
        const cleanWidth = (await primary.boundingBox())?.width;
        const cleanInline = await inline.count();

        await page.getByRole("tabpanel").getByRole("textbox").nth(1).fill("edited");
        await expect(bar.locator('.editor-status[data-state="unsaved"]')).toBeVisible();
        await expectActionsClearOfTheTabs(page);
        if (overflowing) await expectLabelComplete(page);
        expect(await shown.allTextContents()).toEqual(clean);
        expect((await primary.boundingBox())?.width).toBe(cleanWidth);
        expect(await inline.count()).toBe(cleanInline);
      });

      test(`a selected tab that moved into the menu shows its whole name at ${width} px`, async ({ page }) => {
        await page.setViewportSize({ width, height: 900 });
        await page.goto("/admin/system?tab=settings");
        const trigger = page.locator("header.admin-bar .ui-tabs__more:not([data-idle])");
        await expect(page.locator(".admin-bar__primary button[type=submit]")).toBeVisible();
        if (await trigger.count() === 0) return;
        await trigger.click();
        const names = await page.getByRole("menuitemradio").allTextContents();
        await page.keyboard.press("Escape");
        for (const name of names) {
          await trigger.click();
          await page.getByRole("menuitemradio", { name: name.trim(), exact: true }).click();
          await expect(page.locator(".ui-tabs__more-label")).toHaveText(name.trim());
          await expectLabelComplete(page);
        }
      });
    }
  });
}
