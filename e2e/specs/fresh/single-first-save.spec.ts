import type { Browser, Page } from "@playwright/test";
import { save, submitSave } from "../../support/editor.ts";
import { ADMIN_STATE } from "../../support/env.ts";
import { expect, test, type CspWatch } from "../../support/fixtures.ts";

test.use({ storageState: ADMIN_STATE });

async function secondEditor(browser: Browser, baseURL: string | undefined, csp: CspWatch): Promise<Page> {
  const context = await browser.newContext({ storageState: ADMIN_STATE, ...(baseURL === undefined ? {} : { baseURL }), locale: "de-DE", timezoneId: "Europe/Berlin" });
  csp.context(context);
  return context.newPage();
}

async function addRule(page: Page, from: string): Promise<void> {
  await page.getByRole("button", { name: "Eintrag hinzufügen" }).click();
  await page.getByRole("textbox", { name: "Von" }).last().fill(from);
  await page.getByRole("textbox", { name: "Nach" }).last().fill("/team");
}

test("two editors who opened the redirects before they were ever stored: the later save meets the conflict instead of replacing the first", async ({ page, browser, baseURL, csp, adminApi }) => {
  expect(await adminApi.versionOf("/redirects")).toBe(0);
  const other = await secondEditor(browser, baseURL, csp);
  try {
    for (const editor of [page, other]) {
      await editor.goto("/admin/system?tab=redirects");
      await expect(editor.getByRole("button", { name: "Eintrag hinzufügen" })).toBeVisible();
    }

    await addRule(other, "/alt-b");
    const first = await save(other);
    expect(new URL(first.url()).searchParams.get("expectedUpdatedAt")).toBe("0");

    await addRule(page, "/alt-a");
    const late = await submitSave(page);
    expect(new URL(late.url()).searchParams.get("expectedUpdatedAt")).toBe("0");
    expect(late.status()).toBe(409);
    await expect(page.getByRole("dialog", { name: "Inzwischen geändert" })).toBeVisible();

    const stored = JSON.stringify(await adminApi.call("GET", "/redirects"));
    expect(stored).toContain("/alt-b");
    expect(stored).not.toContain("/alt-a");
  } finally {
    await other.context().close();
    if ((await adminApi.versionOf("/redirects")) !== 0) await adminApi.write("PUT", "/redirects", { rules: [] });
  }
});
