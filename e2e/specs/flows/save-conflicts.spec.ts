import type { Browser, Page } from "@playwright/test";
import { idOf, isRecord, type Json } from "../../support/api.ts";
import { save, submitSave, treeBlock } from "../../support/editor.ts";
import { ADMIN_STATE } from "../../support/env.ts";
import { expect, test, type CspWatch } from "../../support/fixtures.ts";

test.use({ storageState: ADMIN_STATE });

const MERGED_TOAST = "Gespeichert. Änderungen, die inzwischen an anderer Stelle gespeichert wurden, sind erhalten geblieben.";

async function secondEditor(browser: Browser, baseURL: string | undefined, csp: CspWatch): Promise<Page> {
  const context = await browser.newContext({ storageState: ADMIN_STATE, ...(baseURL === undefined ? {} : { baseURL }), locale: "de-DE", timezoneId: "Europe/Berlin" });
  csp.context(context);
  return context.newPage();
}

async function openPage(page: Page, id: string): Promise<void> {
  await page.goto(`/admin/pages/${id}?locale=de`);
  await expect(page.getByRole("textbox", { name: "Titel", exact: true })).toBeVisible();
}

function writableFields(record: Json): Json {
  const fields: Json = {};
  for (const [key, value] of Object.entries(record)) {
    if (!key.startsWith("_") && key !== "id" && key !== "createdAt" && key !== "updatedAt") fields[key] = withoutResolvedPaths(value);
  }
  return fields;
}

function withoutResolvedPaths(value: unknown): unknown {
  if (Array.isArray(value)) return value.map(withoutResolvedPaths);
  if (!isRecord(value)) return value;
  const internal = value.type === "internal";
  return Object.fromEntries(Object.entries(value).filter(([key]) => !(internal && (key === "path" || key === "broken"))).map(([key, entry]) => [key, withoutResolvedPaths(entry)]));
}

test("two editors changing different fields of one page both keep their change, without a question", async ({ page, browser, baseURL, csp, adminApi }) => {
  const id = idOf(await adminApi.call("POST", "/pages", { locale: "de", slug: "zwei-fenster", title: "Ausgangstitel", status: "draft" }));
  const other = await secondEditor(browser, baseURL, csp);
  try {
    await openPage(page, id);
    await openPage(other, id);

    await other.getByRole("textbox", { name: "Slug", exact: true }).fill("zwei-fenster-b");
    await save(other);

    await page.getByRole("textbox", { name: "Titel", exact: true }).fill("Titel aus Fenster A");
    const first = await submitSave(page);
    expect(first.status()).toBe(409);
    await expect(page.getByRole("region", { name: "Benachrichtigungen" }).getByText(MERGED_TOAST)).toBeVisible();
    await expect(page.getByRole("button", { name: "Speichern" })).toBeDisabled();
    await expect(page.getByRole("dialog")).toHaveCount(0);

    const stored = await adminApi.call("GET", `/admin/pages/${id}?locale=de`);
    expect(stored.title).toBe("Titel aus Fenster A");
    expect(stored.slug).toBe("zwei-fenster-b");
    await expect(page.getByRole("textbox", { name: "Slug", exact: true })).toHaveValue("zwei-fenster-b");
  } finally {
    await other.context().close();
    await adminApi.raw("DELETE", `/pages/${id}`);
  }
});

test("two editors changing the same field get asked which version to keep, and nothing is overwritten before the choice", async ({ page, browser, baseURL, csp, adminApi }) => {
  const id = idOf(await adminApi.call("POST", "/pages", { locale: "de", slug: "gleiches-feld", title: "Ausgangstitel", status: "draft" }));
  const other = await secondEditor(browser, baseURL, csp);
  try {
    await openPage(page, id);
    await openPage(other, id);

    await other.getByRole("textbox", { name: "Titel", exact: true }).fill("Titel aus Fenster B");
    await save(other);

    await page.getByRole("textbox", { name: "Titel", exact: true }).fill("Titel aus Fenster A");
    expect((await submitSave(page)).status()).toBe(409);
    const dialog = page.getByRole("dialog", { name: "Inzwischen geändert" });
    await expect(dialog).toBeVisible();
    await expect(dialog).toContainText("Titel aus Fenster B");
    await expect(dialog).toContainText("Titel aus Fenster A");
    expect((await adminApi.call("GET", `/admin/pages/${id}?locale=de`)).title).toBe("Titel aus Fenster B");

    const apply = dialog.getByRole("button", { name: "Übernehmen und speichern" });
    await expect(apply).toBeDisabled();
    await dialog.getByRole("group", { name: "Fassung für Titel" }).getByRole("button", { name: "Ihre Fassung" }).click();
    const written = page.waitForResponse((response) => response.request().method() === "PATCH" && new URL(response.url()).pathname === `/api/pages/${id}`);
    await apply.click();
    expect((await written).status()).toBe(200);
    await expect(dialog).toHaveCount(0);
    await expect(page.getByRole("button", { name: "Speichern" })).toBeDisabled();
    expect((await adminApi.call("GET", `/admin/pages/${id}?locale=de`)).title).toBe("Titel aus Fenster A");
  } finally {
    await other.context().close();
    await adminApi.raw("DELETE", `/pages/${id}`);
  }
});

test("a page deleted while it was edited keeps the form, offers no delete or publish, and saving creates it again", async ({ page, adminApi }) => {
  const id = idOf(await adminApi.call("POST", "/pages", { locale: "de", slug: "geloescht-beim-bearbeiten", title: "Ausgangstitel", status: "draft" }));
  let recreated: string | null = null;
  try {
    await openPage(page, id);
    await adminApi.call("DELETE", `/pages/${id}`);

    await page.getByRole("textbox", { name: "Titel", exact: true }).fill("Gerettete Fassung");
    expect((await submitSave(page)).status()).toBe(404);
    const dialog = page.getByRole("dialog", { name: "Eintrag gelöscht" });
    await expect(dialog).toBeVisible();

    await dialog.getByRole("button", { name: "Weiter bearbeiten" }).click();
    await expect(dialog).toHaveCount(0);
    await expect(page.getByRole("textbox", { name: "Titel", exact: true })).toHaveValue("Gerettete Fassung");

    await expect(page.getByRole("button", { name: "Löschen" })).toBeDisabled();
    await expect(page.getByRole("button", { name: "Veröffentlichen" })).toBeDisabled();
    const created = page.waitForResponse((response) => response.request().method() === "POST" && new URL(response.url()).pathname === "/api/pages");
    await page.getByRole("button", { name: "Neu anlegen" }).click();
    const answer = await created;
    expect(answer.status()).toBeLessThan(300);
    const body: unknown = await answer.json();
    if (!isRecord(body)) throw new Error("expected the created page");
    recreated = idOf(body);
    await expect(page).toHaveURL(new RegExp(`/admin/pages/${recreated}`));
    expect((await adminApi.call("GET", `/admin/pages/${recreated}?locale=de`)).title).toBe("Gerettete Fassung");
  } finally {
    if (recreated !== null) await adminApi.raw("DELETE", `/pages/${recreated}`);
  }
});

test("blocks changed by both editors are not merged: nothing is saved until the saved version is loaded into form and preview", async ({ page, adminApi }) => {
  const prose = (html: string): Json => ({ id: "b1", type: "prose", props: { body: html } });
  const id = idOf(await adminApi.call("POST", "/pages", { locale: "de", slug: "bloecke-beidseitig", title: "Ausgangstitel", status: "draft", body: [prose("<p>Erster Absatz.</p>")] }));
  try {
    await openPage(page, id);
    await adminApi.call("PATCH", `/pages/${id}`, { locale: "de", body: [prose("<p>Gespeicherter Absatz.</p>")] });

    await treeBlock(page, "Fließtext").click();
    await page.getByRole("textbox", { name: "Text" }).click();
    await page.keyboard.press("End");
    await page.keyboard.type(" Ergänzt.");
    expect((await submitSave(page)).status()).toBe(409);
    const dialog = page.getByRole("dialog", { name: "Inhaltsblöcke inzwischen geändert" });
    await expect(dialog).toBeVisible();
    expect(JSON.stringify((await adminApi.call("GET", `/admin/pages/${id}?locale=de`)).body)).toContain("Gespeicherter Absatz.");

    await dialog.getByRole("button", { name: "Gespeicherte Fassung laden" }).click();
    await expect(dialog).toHaveCount(0);
    await expect(treeBlock(page, "Fließtext")).toContainText("Gespeicherter Absatz.");
    await expect(page.getByText("Lokale Sicherung gefunden")).toBeVisible();
    const preview = page.getByRole("region", { name: "Live-Vorschau" }).locator("iframe").contentFrame();
    await expect(preview.getByText("Gespeicherter Absatz.")).toBeVisible();
    await expect(page.getByRole("button", { name: "Speichern" })).toBeDisabled();
  } finally {
    await adminApi.raw("DELETE", `/pages/${id}`);
  }
});

test("blocks changed by both editors can be saved in the editor's own version after a confirmation that names what it replaces", async ({ page, adminApi }) => {
  const prose = (html: string): Json => ({ id: "b1", type: "prose", props: { body: html } });
  const id = idOf(await adminApi.call("POST", "/pages", { locale: "de", slug: "bloecke-eigene", title: "Ausgangstitel", status: "draft", body: [prose("<p>Erster Absatz.</p>")] }));
  try {
    await openPage(page, id);
    await adminApi.call("PATCH", `/pages/${id}`, { locale: "de", body: [prose("<p>Gespeicherter Absatz.</p>")] });

    await treeBlock(page, "Fließtext").click();
    await page.getByRole("textbox", { name: "Text" }).click();
    await page.keyboard.press("End");
    await page.keyboard.type(" Meins.");
    expect((await submitSave(page)).status()).toBe(409);
    const dialog = page.getByRole("dialog", { name: "Inhaltsblöcke inzwischen geändert" });
    await dialog.getByRole("button", { name: "Ihre Fassung speichern" }).click();
    await expect(dialog).toContainText("Ihre Fassung ersetzt die gespeicherte Fassung von: Inhaltsblöcke.");
    await expect(dialog).toContainText("bleibt im Versionsverlauf");
    const written = page.waitForResponse((response) => response.request().method() === "PATCH" && new URL(response.url()).pathname === `/api/pages/${id}`);
    await dialog.getByRole("button", { name: "Ihre Fassung speichern" }).click();
    expect((await written).status()).toBe(200);
    await expect(dialog).toHaveCount(0);
    expect(JSON.stringify((await adminApi.call("GET", `/admin/pages/${id}?locale=de`)).body)).toContain("Erster Absatz. Meins.");
  } finally {
    await adminApi.raw("DELETE", `/pages/${id}`);
  }
});

test("two editors of the settings changing different fields both keep their change, though a save replaces the whole language", async ({ page, browser, baseURL, csp, adminApi }) => {
  const before = writableFields(await adminApi.call("GET", "/settings?locale=de"));
  const other = await secondEditor(browser, baseURL, csp);
  try {
    for (const editor of [page, other]) {
      await editor.goto("/admin/system?tab=settings&locale=de");
      await expect(editor.getByRole("textbox", { name: "Website-Titel", exact: true })).toBeVisible();
    }

    await other.getByRole("textbox", { name: "Website-Beschreibung", exact: true }).fill("Beschreibung aus Fenster B");
    await save(other);

    await page.getByRole("textbox", { name: "Website-Titel", exact: true }).fill("Titel aus Fenster A");
    expect((await submitSave(page)).status()).toBe(409);
    await expect(page.getByRole("region", { name: "Benachrichtigungen" }).getByText(MERGED_TOAST)).toBeVisible();
    await expect(page.getByRole("dialog")).toHaveCount(0);

    const stored = await adminApi.call("GET", "/settings?locale=de");
    expect(stored.title).toBe("Titel aus Fenster A");
    expect(stored.description).toBe("Beschreibung aus Fenster B");
  } finally {
    await other.context().close();
    await adminApi.call("PUT", "/settings", { locale: "de", ...before });
  }
});

test("the settings keep their save button in the System bar after switching to another tab and back", async ({ page, adminApi }) => {
  const before = writableFields(await adminApi.call("GET", "/settings?locale=de"));
  try {
    await page.goto("/admin/system?tab=settings&locale=de");
    const description = page.getByRole("textbox", { name: "Website-Beschreibung", exact: true });
    await expect(description).toBeVisible();
    const tabs = page.getByRole("tablist", { name: "System-Bereiche" });
    await tabs.getByRole("tab", { name: "Weiterleitungen" }).click();
    await expect(description).toHaveCount(0);
    await tabs.getByRole("tab", { name: "Einstellungen" }).click();
    await expect(description).toBeVisible();

    await description.fill("Beschreibung nach dem Tabwechsel");
    await expect(page.locator("header.admin-bar").getByRole("button", { name: "Speichern" })).toBeEnabled();
    await save(page);
    expect((await adminApi.call("GET", "/settings?locale=de")).description).toBe("Beschreibung nach dem Tabwechsel");
  } finally {
    await adminApi.call("PUT", "/settings", { locale: "de", ...before });
  }
});
