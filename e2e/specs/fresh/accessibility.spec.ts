import { idOf } from "../../support/api.ts";
import { violations } from "../../support/axe.ts";
import { treeBlock } from "../../support/editor.ts";
import { ADMIN_STATE } from "../../support/env.ts";
import { expect, test } from "../../support/fixtures.ts";
import { chooseOption } from "../../support/select.ts";

test.use({ storageState: ADMIN_STATE });

test("the page list has no WCAG 2.2 AA violation", async ({ page }) => {
  await page.goto("/admin/pages");
  await expect(page.getByRole("treegrid")).toBeVisible();
  expect(await violations(page)).toEqual([]);
});

test("the confirmation before a bulk publish has no WCAG 2.2 AA violation", async ({ page, adminApi }) => {
  const draft = idOf(await adminApi.call("POST", "/blog", { locale: "de", slug: "entwurf", title: "Entwurf zwei", status: "draft" }));
  try {
    await page.goto("/admin/blog?locale=de");
    await page.getByRole("checkbox", { name: "Hallo auswählen" }).check();
    await page.getByRole("checkbox", { name: "Entwurf zwei auswählen" }).check();
    await page.getByRole("toolbar").getByRole("button", { name: "Veröffentlichen" }).click();
    const dialog = page.getByRole("dialog", { name: "„Entwurf zwei“ veröffentlichen?" });
    await expect(dialog.getByRole("link", { name: /Entwurf zwei/ })).toBeVisible();
    expect(await violations(page)).toEqual([]);
    await dialog.getByRole("button", { name: "Abbrechen" }).click();
    await expect(dialog).toBeHidden();
  } finally {
    await adminApi.call("DELETE", `/blog/${draft}`);
  }
});

test("the page editor has no WCAG 2.2 AA violation", async ({ page, seed }) => {
  await page.goto(`/admin/pages/${seed.about}?locale=de`);
  await expect(page.getByRole("textbox", { name: "Titel", exact: true })).toHaveValue("Über uns");
  expect(await violations(page)).toEqual([]);
});

test("the media library has no WCAG 2.2 AA violation", async ({ page }) => {
  await page.goto("/admin/media");
  await expect(page.getByRole("button", { name: /landscape\.png/ })).toBeVisible();
  expect(await violations(page)).toEqual([]);
});

test("the media library with one file in the detail column has no WCAG 2.2 AA violation", async ({ page }) => {
  await page.goto("/admin/media");
  await page.getByRole("checkbox", { name: /^landscape\.png auswählen$/ }).check();
  await expect(page.getByRole("complementary", { name: "Dateidetails" })).toBeVisible();
  expect(await violations(page)).toEqual([]);
});

test("the media library with a selection has no WCAG 2.2 AA violation", async ({ page }) => {
  await page.goto("/admin/media");
  await page.getByRole("checkbox", { name: /^landscape\.png auswählen$/ }).check();
  await page.getByRole("checkbox", { name: /^spare\.png auswählen$/ }).check();
  await expect(page.getByRole("toolbar", { name: "2 ausgewählt" })).toBeVisible();
  expect(await violations(page)).toEqual([]);
});

test("the media trash has no WCAG 2.2 AA violation, empty, with an item and with a selection", async ({ page, seed, adminApi }) => {
  await page.goto("/admin/media?trash=1");
  await expect(page.getByRole("heading", { name: "Papierkorb" })).toBeVisible();
  expect(await violations(page)).toEqual([]);

  await adminApi.call("POST", "/media/trash", { ids: [seed.spare] });
  try {
    await page.reload();
    await expect(page.getByRole("button", { name: "Papierkorb leeren" })).toBeVisible();
    await expect(page.getByRole("button", { name: "spare.png wiederherstellen" })).toBeVisible();
    expect(await violations(page)).toEqual([]);

    await page.getByRole("checkbox", { name: /^spare\.png auswählen$/ }).check();
    await expect(page.getByRole("toolbar", { name: "1 ausgewählt" })).toBeVisible();
    expect(await violations(page)).toEqual([]);
  } finally {
    await adminApi.call("POST", "/media/trash/restore", { ids: [seed.spare] });
  }
});

test("the settings have no WCAG 2.2 AA violation", async ({ page }) => {
  await page.goto("/admin/system?tab=settings");
  await expect(page.getByRole("textbox", { name: "Website-Titel" })).toHaveValue("Kestrel Beispiel");
  expect(await violations(page)).toEqual([]);
});

test("the media picker dialog has no WCAG 2.2 AA violation", async ({ page, seed }) => {
  await page.goto(`/admin/pages/${seed.news}?locale=de`);
  await page.getByRole("button", { name: "Mediathek, Share-Bild" }).click();
  const picker = page.getByRole("dialog", { name: "Datei auswählen" });
  await expect(picker.getByRole("button", { name: /^landscape\.png/ })).toBeVisible();
  expect(await violations(page)).toEqual([]);
});

test("the admin search has no WCAG 2.2 AA violation, empty, with results and with no match", async ({ page }) => {
  await page.goto("/admin/pages");
  await expect(page.getByRole("treegrid")).toBeVisible();
  await page.keyboard.press("Control+k");
  const search = page.getByRole("combobox", { name: "Einträge, Mediendateien und Bereiche durchsuchen" });
  await expect(search).toBeFocused();
  expect(await violations(page)).toEqual([]);
  await search.fill("e");
  await expect(page.getByRole("option", { name: /Unveröffentlichter Entwurf/ })).toBeVisible();
  expect(await violations(page)).toEqual([]);
  await search.fill("qqqq");
  await expect(page.getByText("Keine Treffer für „qqqq“")).toBeVisible();
  expect(await violations(page)).toEqual([]);
});

test("the record list of the internal link picker has no WCAG 2.2 AA violation while loading and with no match", async ({ page, seed }) => {
  await page.goto(`/admin/pages/${seed.about}?locale=de`);
  await treeBlock(page, "Fließtext").click();
  await page.getByRole("button", { name: "Weitere Formatierungen" }).click();
  await page.getByRole("menuitemcheckbox", { name: "Interner Link" }).click();
  await page.route(/\/api\/admin\/pages\?/, async (route) => {
    await new Promise<void>((resolve) => { setTimeout(resolve, 2500); });
    await route.continue().catch(() => undefined);
  });
  await chooseOption(page, page.getByRole("combobox", { name: "Sammlung" }), "Seiten");
  await page.getByRole("combobox", { name: "Eintrag wählen …" }).click();
  await expect(page.locator(".ui-combobox__note")).toHaveText("Wird geladen …");
  expect(await violations(page)).toEqual([]);
  await expect(page.getByRole("option", { name: /Unveröffentlichter Entwurf/ })).toBeVisible();
  await page.getByRole("combobox", { name: "Suchen" }).fill("qqqq");
  await expect(page.locator(".ui-combobox__note")).toHaveText("Keine Ergebnisse");
  expect(await violations(page)).toEqual([]);
});
