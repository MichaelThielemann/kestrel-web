import { expect, type Locator, type Page, type Response } from "@playwright/test";

const WRITE_METHODS = new Set(["POST", "PUT", "PATCH"]);
const WRITE_PATH = /^\/api\/(pages|blog|settings|redirects)(\/[^/]+)?$/;

/**
 * Clicks the editor's save button and returns the answer to the write request that click started.
 * A System bar with no room for its actions offers saving in its "Mehr" menu instead; this takes whichever the page shows.
 */
export async function submitSave(page: Page): Promise<Response> {
  const direct = page.getByRole("button", { name: "Speichern" });
  const more = page.getByRole("button", { name: "Mehr Aktionen" });
  await expect(direct.or(more)).toBeVisible();
  const answer = page.waitForResponse((response) => WRITE_METHODS.has(response.request().method()) && WRITE_PATH.test(new URL(response.url()).pathname));
  if (await direct.isVisible()) {
    await direct.click();
  } else {
    await more.click();
    await page.getByRole("menuitem", { name: "Speichern" }).click();
  }
  return answer;
}

/** Saves, asserts the write succeeded, and waits until the editor holds no unsaved change. */
export async function save(page: Page): Promise<Response> {
  const response = await submitSave(page);
  expect(response.status(), `${response.request().method()} ${response.url()}`).toBeLessThan(300);
  const direct = page.getByRole("button", { name: "Speichern" });
  if (await direct.isVisible()) await expect(direct).toBeDisabled();
  else await expect(page.locator('header.admin-bar .admin-bar__mark:not([data-mark="none"])')).toHaveCount(0);
  return response;
}

/**
 * The block tree's row button of a block type. Its accessible name starts with the type label and may continue with
 * the block's alias or the start of its text, so match the start; the move and action buttons of the row begin with
 * their own verb and never match.
 */
export function treeBlock(page: Page, label: string, options: { pressed?: boolean } = {}): Locator {
  const escaped = label.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  return page.getByRole("button", { name: new RegExp(`^${escaped}(\\s|$)`), ...options });
}
