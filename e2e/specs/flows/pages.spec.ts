import type { Page } from "@playwright/test";
import { idOf } from "../../support/api.ts";
import { save, treeBlock } from "../../support/editor.ts";
import { ADMIN_STATE } from "../../support/env.ts";
import { expect, test } from "../../support/fixtures.ts";
import { chooseOption } from "../../support/select.ts";

test.use({ storageState: ADMIN_STATE });

async function createPage(page: Page, fields: { title: string; slug?: string; parent?: string }): Promise<void> {
  await page.goto("/admin/pages/new?locale=de");
  await page.getByRole("textbox", { name: "Titel", exact: true }).fill(fields.title);
  if (fields.parent !== undefined) {
    await page.getByRole("combobox", { name: "Übergeordnete Seite" }).click();
    await page.getByRole("combobox", { name: "Suchen" }).fill(fields.parent);
    await page.getByRole("option", { name: new RegExp(`^${fields.parent}`) }).first().click();
  }
  if (fields.slug !== undefined) await page.getByRole("textbox", { name: "Slug" }).fill(fields.slug);
  await chooseOption(page, page.getByRole("combobox", { name: "Status" }), "Veröffentlicht");
  const response = await save(page);
  expect(response.request().method()).toBe("POST");
  await expect(page.getByRole("heading", { level: 1, name: fields.title })).toBeVisible();
  await expect(page).toHaveURL(/\/admin\/pages\/[0-9a-f-]{36}/);
}

test("a page without a slug entry gets a transliterated slug from its title and is served under it", async ({ page, visitor }) => {
  await createPage(page, { title: "Maßnahmen 2026" });
  await expect(page.getByRole("textbox", { name: "Slug" })).toHaveValue("massnahmen-2026");
  const response = await visitor.get("/massnahmen-2026");
  expect(response.status()).toBe(200);
});

test("a page and a subpage created in the editor are published and server-rendered for a visitor under their full path", async ({ page, browser, baseURL, visitor, csp }) => {
  await createPage(page, { title: "Leistungen", slug: "leistungen" });
  await createPage(page, { title: "Beratung", slug: "beratung", parent: "Leistungen" });

  await page.goto("/admin/pages");
  await expect(page.getByRole("row", { name: /^Leistungen \/leistungen Veröffentlicht/ })).toBeVisible();

  const response = await visitor.get("/leistungen/beratung");
  expect(response.status()).toBe(200);
  const html = await response.text();
  expect(html).toMatch(/<title>[^<]*Beratung[^<]*<\/title>/);
  expect(html).toContain('data-kestrel-build="');

  const anonymous = await browser.newContext({ baseURL });
  csp.context(anonymous);
  const visit = await anonymous.newPage();
  await visit.goto("/leistungen/beratung");
  await expect(visit).toHaveTitle(/Beratung/);
  await anonymous.close();
});

test("a block's alias is findable in the block picker's search and jumps to that block, but never reaches a visitor", async ({ page, seed, visitor }) => {
  await page.goto(`/admin/pages/${seed.about}?locale=de`);
  await treeBlock(page, "Fließtext").click();
  await page.getByRole("button", { name: /^Alias/ }).click();
  await page.getByRole("textbox", { name: "Alias" }).fill("Einleitungstext");
  await treeBlock(page, "Bild").click();
  await save(page);

  await page.getByRole("button", { name: "Block hinzufügen" }).click();
  await page.getByRole("searchbox", { name: "Blöcke durchsuchen" }).fill("Einleitung");
  await expect(page.getByText("Passende Blöcke auf dieser Seite")).toBeVisible();
  await page.getByRole("button", { name: /^Einleitungstext/ }).click();
  await expect(page.getByRole("dialog", { name: "Block-Typ wählen" })).toBeHidden();
  await expect(treeBlock(page, "Fließtext", { pressed: true })).toBeVisible();
  await expect(page.getByRole("button", { name: /^Alias/ })).toContainText("Einleitungstext");
  await page.getByRole("button", { name: /^Alias/ }).click();
  await expect(page.getByRole("textbox", { name: "Alias" })).toHaveValue("Einleitungstext");

  const response = await visitor.get("/ueber-uns");
  expect(response.status()).toBe(200);
  expect(await response.text()).not.toContain("Einleitungstext");
});

test("the title, the meta fields and the text props of a block carry the language of the edited translation, in the German admin as well", async ({ page, seed }) => {
  await page.goto(`/admin/pages/${seed.about}?locale=en`);
  const title = page.getByRole("textbox", { name: "Titel", exact: true });
  await expect(title).toHaveValue("About us");
  await expect(title).toHaveAttribute("lang", "en");
  await expect(page.locator("html")).toHaveAttribute("lang", "de");
  await expect(page.getByRole("textbox", { name: "Meta-Titel" })).toHaveAttribute("lang", "en");
  await expect(page.getByRole("textbox", { name: "Meta-Beschreibung" })).toHaveAttribute("lang", "en");

  await treeBlock(page, "Fließtext").click();
  await expect(page.locator(".ProseMirror")).toHaveAttribute("lang", "en");
  await expect(page.locator(".ui-richtext, .ui-rt-toolbar").first()).not.toHaveAttribute("lang", /.+/);

  await treeBlock(page, "Bild").click();
  await expect(page.getByRole("textbox", { name: "Alternativtext" })).toHaveAttribute("lang", "en");

  await page.goto(`/admin/pages/${seed.about}?locale=de`);
  await expect(page.getByRole("textbox", { name: "Titel", exact: true })).toHaveAttribute("lang", "de");
});

test("a long title gives way in the editor head at 1440 px, so cancel and save stay inside the bar", async ({ page, adminApi }) => {
  const title = "Ein sehr langer Seitentitel, der in der Kopfzeile des Editors keinen Platz mehr hat und gekürzt werden muss";
  const id = idOf(await adminApi.call("POST", "/pages", { locale: "de", slug: `lang-${Date.now()}`, title, status: "draft" }));
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto(`/admin/pages/${id}?locale=de`);
  const bar = page.locator("main header.admin-bar").first();
  await expect(bar.getByRole("heading", { level: 1 })).toBeVisible();
  await expect(bar.locator(".editor-status-live")).toBeVisible();
  const barBox = await bar.boundingBox();
  expect(barBox?.height, "one row").toBeLessThanOrEqual(45);
  for (const name of ["Abbrechen", "Speichern"]) {
    const box = await bar.getByRole("button", { name, exact: true }).boundingBox();
    expect(box, name).not.toBeNull();
    expect(barBox).not.toBeNull();
    if (box === null || barBox === null) continue;
    expect(box.y, name).toBeGreaterThanOrEqual(barBox.y);
    expect(box.y + box.height, name).toBeLessThanOrEqual(barBox.y + barBox.height);
    expect(box.x + box.width, name).toBeLessThanOrEqual(barBox.x + barBox.width);
  }
  await adminApi.call("DELETE", `/pages/${id}`);
});
