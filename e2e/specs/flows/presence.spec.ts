import type { Browser, Page } from "@playwright/test";
import { idOf } from "../../support/api.ts";
import { ADMIN_STATE, EDITOR_STATE } from "../../support/env.ts";
import { expect, test, type CspWatch } from "../../support/fixtures.ts";

test.use({ storageState: EDITOR_STATE });

async function adminSession(browser: Browser, baseURL: string | undefined, csp: CspWatch): Promise<Page> {
  const context = await browser.newContext({ storageState: ADMIN_STATE, ...(baseURL === undefined ? {} : { baseURL }), locale: "de-DE", timezoneId: "Europe/Berlin", viewport: { width: 1440, height: 900 } });
  csp.context(context);
  return context.newPage();
}

async function openRecord(page: Page, collection: string, id: string): Promise<void> {
  const answered = page.waitForResponse((response) => response.request().method() === "POST" && response.url().endsWith(`/api/${collection}/${id}/presence`));
  await page.goto(`/admin/${collection}/${id}?locale=de`);
  await expect(page.getByRole("textbox", { name: "Titel", exact: true })).toBeVisible();
  const touch = await answered;
  expect(touch.status()).toBe(200);
  expect(touch.request().headers()["x-kestrel-background"]).toBe("1");
}

test("an editor sees who else has the page open, until that person leaves the editor", async ({ page, browser, baseURL, csp, adminApi }) => {
  test.setTimeout(120_000);
  const id = idOf(await adminApi.call("POST", "/pages", { locale: "de", slug: "anwesend", title: "Anwesend", status: "draft" }));
  const other = await adminSession(browser, baseURL, csp);
  try {
    await openRecord(page, "pages", id);
    await other.setViewportSize({ width: 1680, height: 1000 });
    await openRecord(other, "pages", id);
    const line = other.locator(".presence-status");
    await expect(line.locator(".presence-status__line")).toHaveText("editor");
    await expect(line).toHaveAccessibleName("editor – Wird gerade auch von editor bearbeitet");
    await line.focus();
    await expect(other.getByRole("tooltip")).toContainText("Wird gerade auch von editor bearbeitet");
    await expect(line).toHaveAccessibleDescription("");
    await line.blur();
    const deleteButton = other.getByRole("button", { name: "Löschen", exact: true });
    const before = await deleteButton.boundingBox();
    await expect(other.getByRole("status").filter({ hasText: "Wird gerade auch von editor bearbeitet" })).toHaveCount(1);
    await expect(other.getByRole("textbox", { name: "Titel", exact: true })).toBeEditable();

    const left = page.waitForResponse((response) => response.request().method() === "DELETE" && response.url().endsWith(`/api/pages/${id}/presence`));
    await page.locator(".record-title__back").click();
    expect((await left).status()).toBe(200);
    await expect(line).toHaveCount(0, { timeout: 45_000 });
    await expect(other.locator(".presence-slot")).toHaveCount(1);
    expect((await deleteButton.boundingBox())?.x).toBe(before?.x);
    await other.setViewportSize({ width: 1440, height: 900 });
    await expect(other.locator(".presence-slot")).toBeHidden();
  } finally {
    await other.context().close();
    await adminApi.raw("DELETE", `/pages/${id}`);
  }
});

test("the delete confirmation of a collection entry names the person who has it open", async ({ page, browser, baseURL, csp, adminApi }) => {
  const id = idOf(await adminApi.call("POST", "/blog", { locale: "de", slug: "offen", title: "Offen", status: "draft" }));
  const other = await adminSession(browser, baseURL, csp);
  try {
    await openRecord(page, "blog", id);
    await openRecord(other, "blog", id);
    await expect(other.locator(".presence-status__line")).toHaveText("editor");

    await other.getByRole("button", { name: "Löschen", exact: true }).click();
    const dialog = other.getByRole("dialog");
    await expect(dialog).toContainText("Wird gerade auch von editor bearbeitet.");
    await dialog.getByRole("button", { name: "Abbrechen" }).click();
  } finally {
    await other.context().close();
    await adminApi.raw("DELETE", `/blog/${id}`);
  }
});

test("the System bar names the person who has the redirects open", async ({ page, browser, baseURL, csp }) => {
  const other = await adminSession(browser, baseURL, csp);
  try {
    const touched = (target: Page) => target.waitForResponse((response) => response.request().method() === "POST" && response.url().endsWith("/api/redirects/presence"));
    const first = touched(page);
    await page.goto("/admin/system?tab=redirects");
    expect((await first).status()).toBe(200);
    const second = touched(other);
    await other.goto("/admin/system?tab=redirects");
    expect((await second).status()).toBe(200);
    await expect(other.locator(".admin-bar .singleton-actions .presence-status__line")).toHaveText("editor");
  } finally {
    await other.context().close();
  }
});
