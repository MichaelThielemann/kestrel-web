import type { Locator, Page } from "@playwright/test";
import { ADMIN_STATE } from "../../support/env.ts";
import { expect, test } from "../../support/fixtures.ts";

test.use({ storageState: ADMIN_STATE });

test.beforeEach(async ({ adminApi }) => {
  await adminApi.write("PUT", "/redirects", { rules: [] });
});

async function rules(page: Page, targets: readonly string[]) {
  await page.goto("/admin/system?tab=redirects");
  const add = page.locator(".ui-repeater__add");
  await expect(add).toBeVisible();
  for (const [at, target] of targets.entries()) {
    await add.click();
    const body = page.locator(".ui-repeater__body").nth(at);
    await body.getByRole("textbox", { name: "Von" }).fill(`/regel-${at + 1}`);
    await body.getByRole("textbox", { name: "Nach" }).fill(target);
  }
}

for (const [width, menu] of [[1440, false], [620, false], [390, true], [320, true]] as const) {
  test(`at ${width} px the width of the list decides between icons and the menu`, async ({ page }) => {
    await page.setViewportSize({ width, height: 900 });
    await rules(page, ["/ziel-1", "/ziel-2"]);
    const row = page.locator(".ui-repeater__row").first();
    await expect(row.locator(".ui-sort-row__narrow button")).toBeVisible({ visible: menu });
    await expect(row.locator(".ui-repeater__remove")).toBeVisible({ visible: !menu });
  });
}

for (const width of [1440, 390, 320]) {
  test(`at ${width} px the warning of a closed row has the full width of the row`, async ({ page }) => {
    await page.setViewportSize({ width, height: 900 });
    await rules(page, ["", "/ziel-2"]);
    const row = page.locator(".ui-repeater__row").first();
    await row.locator(".ui-repeater__toggle").click();
    const note = row.locator(".ui-sort-row__note");
    await expect(note).toBeVisible();
    const [rowBox, noteBox] = [(await row.boundingBox())!, (await note.boundingBox())!];
    expect(noteBox.width).toBeGreaterThanOrEqual(rowBox.width - 20);
    await expect(row.locator(".ui-repeater__toggle")).toHaveAccessibleDescription(/„Nach“/);
  });
}

test("the warning of a row has one colour, under its field and under the closed row", async ({ page }) => {
  await rules(page, ["", "/ziel-2"]);
  const row = page.locator(".ui-repeater__row").first();
  const colour = (note: Locator) => note.evaluate((element) => getComputedStyle(element).color);
  const open = await colour(row.locator(".redirect-note__text"));
  await row.locator(".ui-repeater__toggle").click();
  expect(await colour(row.locator(".ui-sort-row__note"))).toBe(open);
});

for (const width of [1440, 390]) {
  test(`at ${width} px every row keeps its box while rows are added above the fold of the list`, async ({ page }) => {
    await page.setViewportSize({ width, height: 900 });
    await rules(page, ["/ziel-1", "/ziel-2", "/ziel-3", "/ziel-4", "/ziel-5"]);
    const heights = await page.locator(".ui-repeater__row").evaluateAll((rows) => rows.map((row) => row.getBoundingClientRect().height));
    expect(heights).toHaveLength(5);
    expect(Math.min(...heights)).toBeGreaterThan(30);
  });
}

test("undoing a duplicate by keyboard goes back to the duplicated row", async ({ page }) => {
  await rules(page, ["/ziel-1", "/ziel-2"]);
  const second = page.locator(".ui-repeater__row").nth(1);
  await second.locator(".ui-repeater__duplicate").click();
  await expect(page.locator(".ui-repeater__row")).toHaveCount(3);
  await page.keyboard.press("Control+z");
  await expect(page.locator(".ui-repeater__row")).toHaveCount(2);
  await expect(second.locator(".ui-repeater__toggle")).toBeFocused();
});

test("the bin names itself in a tooltip like the arrows", async ({ page }) => {
  await rules(page, ["/ziel-1", "/ziel-2"]);
  await page.locator(".ui-repeater__row").first().locator(".ui-repeater__remove").hover();
  await expect(page.locator(".ui-tooltip")).toContainText("löschen");
});

for (const width of [1440, 390]) {
  test(`at ${width} px a link address the server refuses is marked at the link field of its row`, async ({ page }) => {
    await page.setViewportSize({ width, height: 900 });
    await page.goto("/admin/settings");
    const navigation = page.getByRole("group", { name: "Navigation", exact: true });
    await navigation.locator(".ui-repeater__add").last().click();
    const row = navigation.locator(".ui-repeater__rows").first().locator("> .ui-repeater__row-wrap").last();
    await row.getByRole("textbox", { name: "Label" }).first().fill("Fahrplan");
    await row.getByText("URL", { exact: true }).first().click();
    const address = row.locator(".ui-link__text-wrap input").first();
    await address.fill("javascript:void(0)");
    await page.getByRole("button", { name: "Speichern", exact: true }).click();
    await expect(address).toHaveAttribute("aria-invalid", "true");
    await expect(address).toHaveAccessibleDescription(/Diese Adresse ist nicht erlaubt\. *Lösung: Eine http\(s\)-, mailto- oder tel-Adresse/);
  });
}

for (const width of [1440, 390]) {
  test(`at ${width} px a refused link address in a row of a row marks both rows, and the notice above the form names it`, async ({ page }) => {
    await page.setViewportSize({ width, height: 900 });
    await page.goto("/admin/settings");
    const navigation = page.getByRole("group", { name: "Navigation", exact: true });
    await navigation.locator(".ui-repeater__add").last().click();
    const row = navigation.locator(".ui-repeater__rows").first().locator("> .ui-repeater__row-wrap").last();
    await row.getByRole("textbox", { name: "Label" }).first().fill("Fahrplan");
    await row.getByText("URL", { exact: true }).first().click();
    await row.locator(".ui-link__text-wrap input").first().fill("/fahrplan");
    const children = row.getByRole("group", { name: "Untereinträge", exact: true });
    await children.locator(".ui-repeater__add").click();
    await children.getByRole("textbox", { name: "Label" }).fill("Sommer");
    await children.getByText("URL", { exact: true }).click();
    const address = children.locator(".ui-link__text-wrap input");
    await address.fill("javascript:void(0)");
    await page.getByRole("button", { name: "Speichern", exact: true }).click();
    await expect(address).toHaveAttribute("aria-invalid", "true");
    for (const marked of [row, children.locator(".ui-repeater__row-wrap")]) await expect(marked.locator("> .ui-repeater__row")).toHaveAttribute("data-row-invalid", "true");
    const notice = page.locator(".editor__error");
    await expect(notice).toContainText("Untereinträge › Zeile 1 › Link: Diese Adresse ist nicht erlaubt.");
    await expect(notice).toContainText("Lösung: Eine http(s)-, mailto- oder tel-Adresse");
  });
}
