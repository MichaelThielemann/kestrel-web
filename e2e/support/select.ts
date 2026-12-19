import type { Locator, Page } from "@playwright/test";

/** Opens the select field and chooses the option with this exact label. */
export async function chooseOption(page: Page, field: Locator, label: string): Promise<void> {
  await field.click();
  await page.getByRole("option", { name: label, exact: true }).click();
}
