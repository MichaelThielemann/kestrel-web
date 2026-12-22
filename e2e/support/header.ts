import type { Page } from "@playwright/test";
import { expect } from "./fixtures.ts";

/** Activates a secondary action of the record editor's header, wherever the width puts it: in the row or in "More". */
export async function headerAction(page: Page, name: string): Promise<void> {
  const inRow = page.locator(".record-actions").getByRole("button", { name, exact: true });
  const more = page.locator(".record-actions__more");
  await expect(inRow.or(more).first()).toBeVisible();
  if (await inRow.isVisible()) {
    await inRow.click();
    return;
  }
  await more.click();
  await page.getByRole("menuitem", { name, exact: true }).click();
}
