import type { Page } from "@playwright/test";
import { Api, idOf } from "../../support/api.ts";
import { save, submitSave } from "../../support/editor.ts";
import { ADMIN, BASE_URL } from "../../support/env.ts";
import { expect, test } from "../../support/fixtures.ts";
import { endSession } from "../../support/sessions.ts";

test.use({ storageState: { cookies: [], origins: [] } });

async function signIn(page: Page): Promise<string> {
  await page.goto("/admin/login");
  await page.getByRole("textbox", { name: "Benutzername" }).fill(ADMIN.username);
  await page.getByLabel("Passwort", { exact: true }).fill(ADMIN.password);
  await page.getByRole("button", { name: "Anmelden" }).click();
  await expect(page).not.toHaveURL(/\/admin\/login/);
  return (await page.context().cookies()).find((cookie) => cookie.name === "__Host-kestrel_token")?.value ?? "";
}

test("a save after the session expired keeps the editor's input and goes through after signing in again in another tab", async ({ page, baseURL }) => {
  const token = await signIn(page);
  const api = new Api(baseURL ?? BASE_URL);
  api.token = token;
  const id = idOf(await api.call("POST", "/pages", { locale: "de", slug: "sitzungsprobe", title: "Sitzungsprobe", status: "draft" }));

  await page.goto(`/admin/pages/${id}?locale=de`);
  const title = page.getByRole("textbox", { name: "Titel", exact: true });
  await title.fill("Sitzungsprobe, überarbeitet");
  endSession(token);

  const discardQuestions: string[] = [];
  page.on("dialog", (dialog) => {
    discardQuestions.push(dialog.message());
    void dialog.dismiss();
  });
  const refused = await submitSave(page);
  expect(refused.status()).toBe(401);

  const signInLink = page.getByRole("link", { name: "In neuem Tab anmelden" });
  const notice = page.getByRole("alert").filter({ has: signInLink });
  await expect(notice).toBeVisible();
  await expect(notice).toContainText("Die Anmeldung ist abgelaufen.");
  await expect(notice).toContainText("In einem anderen Tab neu anmelden, dann erneut versuchen.");
  await expect(page).toHaveURL(new RegExp(`/admin/pages/${id}`));
  await expect(title).toHaveValue("Sitzungsprobe, überarbeitet");
  await expect(page.getByRole("button", { name: "Rückgängig" })).toBeEnabled();
  expect(discardQuestions).toEqual([]);

  const sessionToast = page.locator(".ui-toast--warning").filter({ hasText: "Anmeldung abgelaufen" });
  await expect(sessionToast).toHaveCount(1);
  expect((await submitSave(page)).status()).toBe(401);
  await expect(sessionToast).toHaveCount(1);
  await expect(notice).toBeVisible();

  const opened = page.waitForEvent("popup");
  await signInLink.click();
  const signInTab = await opened;
  await signInTab.getByRole("textbox", { name: "Benutzername" }).fill(ADMIN.username);
  await signInTab.getByLabel("Passwort", { exact: true }).fill(ADMIN.password);
  await signInTab.getByRole("button", { name: "Anmelden" }).click();
  await expect(signInTab).not.toHaveURL(/\/admin\/login/);
  await signInTab.close();

  await save(page);
  await expect(notice).toBeHidden();
  await expect(sessionToast).toHaveCount(0);
  await page.reload();
  await expect(title).toHaveValue("Sitzungsprobe, überarbeitet");

  api.token = (await page.context().cookies()).find((cookie) => cookie.name === "__Host-kestrel_token")?.value ?? "";
  await api.call("DELETE", `/pages/${id}`);
});
