import type { Page } from "@playwright/test";
import { Api, idOf } from "../../support/api.ts";
import { ADMIN, BASE_URL, EDITOR } from "../../support/env.ts";
import { expect, test } from "../../support/fixtures.ts";

test.use({ storageState: { cookies: [], origins: [] } });

async function signIn(page: Page, account: { username: string; password: string }): Promise<void> {
  await page.goto("/admin/login");
  await page.getByRole("textbox", { name: "Benutzername" }).fill(account.username);
  await page.getByLabel("Passwort", { exact: true }).fill(account.password);
  await page.getByRole("button", { name: "Anmelden" }).click();
  await expect(page).not.toHaveURL(/\/admin\/login/);
}

async function switchAccount(tab: Page, account: { username: string; password: string }): Promise<void> {
  await tab.goto("/admin");
  await tab.getByRole("button", { name: "Konto" }).click();
  await tab.getByRole("menuitem", { name: "Abmelden" }).click();
  await expect(tab).toHaveURL(/\/admin\/login/);
  await signIn(tab, account);
}

test("a save after another account signed in in a second tab writes nothing, keeps the draft and offers it to its author again", async ({ page, context, baseURL }) => {
  const api = await new Api(baseURL ?? BASE_URL).login(ADMIN.username, ADMIN.password);
  const id = idOf(await api.call("POST", "/pages", { locale: "de", slug: "kontowechsel", title: "Kontowechsel", status: "draft" }));
  const address = `/admin/pages/${id}?locale=de`;

  await signIn(page, ADMIN);
  await page.goto(address);
  const title = page.getByRole("textbox", { name: "Titel", exact: true });
  await title.fill("Kontowechsel, von admin");

  const second = await context.newPage();
  await switchAccount(second, EDITOR);

  const writes: string[] = [];
  page.on("request", (request) => {
    if (request.method() !== "GET" && new URL(request.url()).pathname.startsWith(`/api/pages/${id}`)) writes.push(request.method());
  });
  await page.getByRole("button", { name: "Speichern" }).click();

  const dialog = page.getByRole("dialog", { name: "Anderes Konto angemeldet" });
  await expect(dialog).toContainText("In diesem Browser ist jetzt „editor“ angemeldet.");
  await expect(dialog).toContainText("Lokale Sicherung für „admin“ behalten: Kontowechsel, von admin.");
  expect(writes).toEqual([]);
  expect((await api.call("GET", `/admin/pages/${id}?locale=de`)).title).toBe("Kontowechsel");

  await page.waitForTimeout(700);
  await dialog.getByRole("button", { name: "Noch nicht" }).click();
  await expect(page.getByRole("button", { name: "Speichern" })).toBeFocused();
  await page.getByRole("button", { name: "Speichern" }).click();

  await page.waitForTimeout(700);
  await dialog.getByRole("button", { name: "Neu laden" }).click();
  await expect(title).toHaveValue("Kontowechsel");
  await expect(page.getByRole("button", { name: "Wiederherstellen" })).toHaveCount(0);

  await switchAccount(second, ADMIN);
  await page.goto(address);
  await page.getByRole("button", { name: "Wiederherstellen" }).click();
  await expect(title).toHaveValue("Kontowechsel, von admin");

  await api.call("DELETE", `/pages/${id}`);
});
