import type { BrowserContext, Page } from "@playwright/test";
import { Api, idOf } from "../../support/api.ts";
import { ADMIN, BASE_URL, EDITOR } from "../../support/env.ts";
import { expect, test } from "../../support/fixtures.ts";
import { gradientPng } from "../../support/png.ts";

test.use({ storageState: { cookies: [], origins: [] } });

const STORED = "kestrel-admin-account:/";

async function signIn(page: Page, account: { username: string; password: string }): Promise<void> {
  await page.goto(`${BASE_URL}/admin/login`);
  await page.getByRole("textbox", { name: "Benutzername" }).fill(account.username);
  await page.getByLabel("Passwort", { exact: true }).fill(account.password);
  await page.getByRole("button", { name: "Anmelden" }).click();
  await expect(page).not.toHaveURL(/\/admin\/login/);
}

async function otherTabSignsInUnheard(context: BrowserContext, first: Page): Promise<void> {
  const stored = await first.evaluate((key) => localStorage.getItem(key), STORED);
  const second = await context.newPage();
  await second.goto(`${BASE_URL}/admin`);
  await second.getByRole("button", { name: "Konto" }).click();
  await second.getByRole("menuitem", { name: "Abmelden" }).click();
  await expect(second).toHaveURL(/\/admin\/login/);
  await signIn(second, EDITOR);
  await second.close();
  await first.evaluate(([key, value]) => localStorage.setItem(key ?? "", value ?? ""), [STORED, stored]);
}

interface Sent { method: string; path: string; account: string | undefined; status: number | undefined }

function record(page: Page): Sent[] {
  const sent: Sent[] = [];
  page.on("request", (request) => {
    const { pathname } = new URL(request.url());
    if (!pathname.startsWith("/api/")) return;
    const entry: Sent = { method: request.method(), path: pathname, account: request.headers()["x-kestrel-account"], status: undefined };
    sent.push(entry);
    void request.response().then((response) => { entry.status = response?.status(); });
  });
  return sent;
}

const dialogOfAnotherAccount = (page: Page) => page.getByRole("dialog", { name: "Anderes Konto angemeldet" });

test("a save and the polls of a page whose account another tab replaced unheard are refused by the server", async ({ page, context }) => {
  const api = await new Api(BASE_URL).login(ADMIN.username, ADMIN.password);
  const slug = `header-${Date.now()}`;
  const id = idOf(await api.call("POST", "/pages", { locale: "de", slug, title: "Vorher", status: "draft" }));
  await signIn(page, ADMIN);
  await page.goto(`${BASE_URL}/admin/pages/${id}?locale=de`);
  const title = page.getByRole("textbox", { name: "Titel", exact: true });
  await expect(title).toHaveValue("Vorher");
  await title.fill("Nachher");

  await otherTabSignsInUnheard(context, page);
  const sent = record(page);
  await page.getByRole("button", { name: "Speichern" }).click();

  const changed = dialogOfAnotherAccount(page);
  await expect(changed).toBeVisible();
  await expect(page.getByRole("dialog", { name: "Inzwischen geändert" })).toHaveCount(0);
  await expect(page.locator(".ui-toast--error, .ui-toast--warning")).toHaveCount(0);
  await expect(page.getByLabel(/^Titel/).first()).toHaveValue("Nachher");

  await page.waitForTimeout(1000);
  const settled = sent.length;
  await page.waitForTimeout(12_000);
  const later = sent.slice(settled).filter((request) => request.path !== "/api/me");
  expect(later, "requests after the change was known").toEqual([]);
  const refused = sent.filter((request) => request.path !== "/api/me");
  expect(refused.length).toBeGreaterThan(0);
  for (const request of refused) expect([request.path, request.account !== undefined, request.status]).toEqual([request.path, true, 409]);
  expect((await api.call("GET", `/admin/pages/${id}?locale=de`)).title).toBe("Vorher");
});

test("an upload of a page whose account another tab replaced unheard stores nothing", async ({ page, context }) => {
  const api = await new Api(BASE_URL).login(ADMIN.username, ADMIN.password);
  const name = `header-${Date.now()}.png`;
  await signIn(page, ADMIN);
  await page.goto(`${BASE_URL}/admin/media`);
  const chooser = page.waitForEvent("filechooser");
  await page.getByRole("button", { name: "Hochladen", exact: true }).click();
  await (await chooser).setFiles({ name, mimeType: "image/png", buffer: gradientPng(64, 64) });
  const upload = page.getByRole("dialog", { name: "Dateien hochladen" });
  await expect(upload).toBeVisible();

  await otherTabSignsInUnheard(context, page);
  const sent = record(page);
  await upload.getByRole("button", { name: "1 Datei hochladen" }).click();

  await expect(dialogOfAnotherAccount(page)).toBeVisible();
  await expect(page.locator(".ui-toast--error, .ui-toast--warning")).toHaveCount(0);
  for (const request of sent.filter((entry) => entry.method !== "GET")) expect(request.status).toBe(409);
  expect((await api.raw("GET", "/media?limit=200")).text).not.toContain(name);
});
