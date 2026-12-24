import { expect, type Locator, type Page, type Response } from "@playwright/test";

const WRITE_METHODS = new Set(["POST", "PUT", "PATCH"]);
const WRITE_PATH = /^\/api\/(pages|blog|settings|redirects)(\/(?!presence$)[^/]+)?$/;

/** Matches the save button of a record or System editor whatever state it names, and not its inert copy that only reserves room. */
export const SAVE_BUTTON = ".ui-save-button__button:not([inert] *)";

export function saveButton(page: Page): Locator {
  return page.locator(SAVE_BUTTON);
}

/** Clicks the editor's save button and returns the answer to the write request that click started. */
export async function submitSave(page: Page): Promise<Response> {
  const answer = page.waitForResponse((response) => WRITE_METHODS.has(response.request().method()) && WRITE_PATH.test(new URL(response.url()).pathname));
  await saveButton(page).click();
  return answer;
}

/** Saves, asserts the write succeeded, and waits until the editor holds no unsaved change. */
export async function save(page: Page): Promise<Response> {
  const response = await submitSave(page);
  expect(response.status(), `${response.request().method()} ${response.url()}`).toBeLessThan(300);
  await expect(saveButton(page)).toHaveText("Gespeichert");
  await expect(saveButton(page)).toBeDisabled();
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
