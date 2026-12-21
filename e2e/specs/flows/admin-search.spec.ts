import type { Page } from "@playwright/test";
import { treeBlock } from "../../support/editor.ts";
import { ADMIN_STATE } from "../../support/env.ts";
import { expect, test } from "../../support/fixtures.ts";

test.use({ storageState: ADMIN_STATE });

const searchField = (page: Page) => page.getByRole("combobox", { name: "Einträge, Mediendateien und Bereiche durchsuchen" });

test("the search is used with the keyboard alone: Ctrl+K, type, Enter opens the entry and Escape gives the focus back", async ({ page, seed }) => {
  await page.goto("/admin");
  const trigger = page.getByRole("button", { name: "Suchen Strg/⌘ K" });
  await trigger.focus();
  await page.keyboard.press("Escape");
  await page.keyboard.press("Control+k");
  await expect(searchField(page)).toBeFocused();
  await page.keyboard.press("Escape");
  await expect(searchField(page)).toHaveCount(0);
  await expect(trigger).toBeFocused();

  await page.keyboard.press("Control+k");
  await page.keyboard.type("entwurf");
  await expect(page.getByRole("option", { name: /Unveröffentlichter Entwurf/ })).toBeVisible();
  await expect(searchField(page)).toHaveAttribute("aria-activedescendant", /.+/);
  await page.keyboard.press("Enter");
  await expect(page).toHaveURL(new RegExp(`/admin/pages/${seed.draft}`));
  await expect(searchField(page)).toHaveCount(0);
});

test("the search finds a media file by name and opens it in the library", async ({ page, seed }) => {
  await page.goto("/admin/pages");
  await page.getByRole("button", { name: "Suchen Strg/⌘ K" }).click();
  await searchField(page).fill("gruppenfoto");
  const file = page.getByRole("option", { name: /Gruppenfoto\.png/ });
  await expect(file).toBeVisible();
  await file.click();
  await expect(page).toHaveURL(/\/admin\/media/);
  await expect(page.getByRole("dialog").getByText("Gruppenfoto.png").first()).toBeVisible();
  expect(seed.fileUsedMany).not.toBe("");
});

test("Ctrl+K stays with a rich text editor and the button still reaches the search from there", async ({ page, seed }) => {
  await page.goto(`/admin/pages/${seed.about}?locale=de`);
  await treeBlock(page, "Fließtext").click();
  await page.locator(".ProseMirror").first().click();
  await page.keyboard.press("Control+k");
  await expect(searchField(page)).toHaveCount(0);
  await page.getByRole("button", { name: "Suchen Strg/⌘ K" }).click();
  await expect(searchField(page)).toBeFocused();
});

test("on a phone the search is an icon in the header and its dialog stays inside the viewport", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 800 });
  await page.goto("/admin/pages");
  const trigger = page.getByRole("button", { name: "Suchen Strg/⌘ K" });
  await expect(trigger).toBeVisible();
  await expect(trigger).not.toContainText("Suchen");
  await trigger.click();
  await searchField(page).fill("a");
  const box = await page.getByRole("dialog").boundingBox();
  expect(box).not.toBeNull();
  if (box !== null) {
    expect(box.x).toBeGreaterThanOrEqual(0);
    expect(box.x + box.width).toBeLessThanOrEqual(390);
    expect(box.y + box.height).toBeLessThanOrEqual(800);
  }
  await page.keyboard.press("Escape");
  await expect(trigger).toBeFocused();
});
