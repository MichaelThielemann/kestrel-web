import type { Page, Route } from "@playwright/test";
import { idOf } from "../../support/api.ts";
import { violations } from "../../support/axe.ts";
import { ADMIN_STATE } from "../../support/env.ts";
import { expect, test } from "../../support/fixtures.ts";
import { blankPng } from "../../support/png.ts";

test.use({ storageState: ADMIN_STATE });

const NEEDS_INDEX = /\/api\/admin\/references\/(to|broken)\b/;
const CAUSE = "Die Verwendungen werden neu erfasst (48 %). Bis dahin kann nichts gelöscht werden, was noch verwendet sein könnte.";
const FILES_CAUSE = "Die Verwendungen werden neu erfasst (48 %). Bis dahin lässt sich nichts endgültig löschen.";

async function building(route: Route): Promise<void> {
  await route.fulfill({
    status: 503,
    headers: { "retry-after": "1" },
    json: { error: "the reference index cannot be read", code: "TRANSIENT", retryable: true, step: "references.report", details: { reason: "reference-index-building", done: 48, total: 100, retryAfterSeconds: 1 } },
  });
}

async function rebuild(page: Page): Promise<() => Promise<void>> {
  await page.route(NEEDS_INDEX, building);
  return () => page.unroute(NEEDS_INDEX, building);
}

test("while the reference index is rebuilt a file still moves to the trash, deleting it for good is locked with its reason, and the lock lifts without a reload", async ({ page, adminApi }) => {
  const id = idOf(await adminApi.upload("gesperrt.png", blankPng(20, 20)));
  const done = await rebuild(page);
  await page.goto("/admin/media");
  await page.getByRole("checkbox", { name: "gesperrt.png auswählen", exact: true }).check();
  await expect(page.getByText(FILES_CAUSE).first()).toBeVisible();
  await expect(page.getByText("Nicht verwendet", { exact: true })).toHaveCount(0);
  await page.getByRole("button", { name: "Löschen", exact: true }).click();

  const dialog = page.getByRole("dialog");
  await expect(dialog.getByText(`Ob diese Datei verwendet wird, ließ sich nicht prüfen. ${FILES_CAUSE}`)).toBeVisible();
  const move = dialog.locator("[data-test=remove-confirm]");
  await expect(move).not.toHaveAttribute("aria-disabled", "true");
  await move.click();
  await expect(dialog).toHaveCount(0);

  await page.goto("/admin/media?trash=1");
  await expect(page.locator("[data-test=trash-paused]")).toContainText(FILES_CAUSE);
  const purge = page.getByRole("button", { name: "gesperrt.png endgültig löschen" });
  await expect(purge).toHaveAttribute("aria-disabled", "true");
  await expect(purge).toHaveAccessibleDescription(new RegExp("Die Verwendungen werden neu erfasst"));
  await purge.focus();
  await page.keyboard.press("Enter");
  await expect(page.getByRole("dialog")).toHaveCount(0);
  await page.getByRole("checkbox", { name: "gesperrt.png auswählen", exact: true }).check();
  const bar = page.getByRole("toolbar");
  await expect(bar.getByRole("button", { name: "Endgültig löschen" })).toBeDisabled();
  await expect(bar).toHaveAccessibleDescription(new RegExp("gesperrt", "i"));
  expect(await violations(page)).toEqual([]);
  expect((await adminApi.raw("GET", "/media/trash")).text).toContain(id);

  await done();
  await expect(page.locator("[data-test=trash-paused]")).toHaveCount(0);
  await expect(purge).not.toHaveAttribute("aria-disabled", "true");
  await expect(bar.getByRole("button", { name: "Endgültig löschen" })).toBeEnabled();
});

test("the broken references show the progress of the rebuild instead of an empty report", async ({ page }) => {
  const done = await rebuild(page);
  await page.goto("/admin/system?tab=references");

  await expect(page.getByText(CAUSE)).toBeVisible();
  await expect(page.getByText("48 von 100 Einträgen")).toBeVisible();
  await expect(page.getByRole("progressbar")).toHaveAttribute("aria-valuenow", "48");
  await expect(page.getByText("Keine defekten Verweise")).toHaveCount(0);
  expect(await violations(page)).toEqual([]);

  await done();
  await expect(page.getByText(CAUSE)).toHaveCount(0);
  await expect(page.getByText("Keine defekten Verweise").first()).toBeVisible();
});
