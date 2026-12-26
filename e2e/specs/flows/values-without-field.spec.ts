import type { Locator, Page } from "@playwright/test";
import { idOf, type Api } from "../../support/api.ts";
import { save, saveButton } from "../../support/editor.ts";
import { ADMIN_STATE } from "../../support/env.ts";
import { expect, test } from "../../support/fixtures.ts";
import { headerAction } from "../../support/header.ts";
import { storeBlocks } from "../../support/stored-values.ts";

test.use({ storageState: ADMIN_STATE });

const TEXTS = { id: "t1", type: "texts", props: { short: "<p>Kurz</p>", first: "<p>Erster</p>", rows: [{ text: "<p>Zeile</p>" }] } };
const OLD = { ...TEXTS, props: { ...TEXTS.props, kicker: "Neu im Hafen", rows: [{ text: "<p>Zeile</p>", place: "Kai 3" }] } };
const GONE = { id: "g1", type: "banner", props: { text: "Heute geschlossen" } };

const field = (page: Page, name: string): Locator => page.locator(`[data-field-key="${name}"]`);
const question = (page: Page): Locator => page.getByRole("dialog", { name: "Gespeicherte Inhalte entfernen?" });
const treeRow = (page: Page, label: string): Locator => page.locator(".block-tree__row").getByRole("button", { name: new RegExp(`^${label}`) });
const above = (page: Page, lead: string): Locator => page.locator(".editor__limits", { hasText: lead });

async function createPage(api: Api, slug: string, body: readonly Record<string, unknown>[]): Promise<string> {
  const id = idOf(await api.call("POST", "/pages", { locale: "de", slug, title: "Hafen", status: "draft", body: [TEXTS] }));
  storeBlocks(id, body);
  return id;
}

const bodyOf = async (api: Api, id: string): Promise<unknown> => (await api.call("GET", `/admin/pages/${id}?locale=de`)).body;

async function typeInto(page: Page, name: string): Promise<void> {
  await field(page, name).locator(".ProseMirror").first().click();
  await page.keyboard.press("Control+End");
  await page.keyboard.type(" neu");
}

test("values whose field is gone are named, stay stored while other fields are saved and go only after a question", async ({ page, adminApi }) => {
  const id = await createPage(adminApi, "alte-angaben", [OLD]);
  await page.goto(`/admin/pages/${id}?locale=de`);
  const notice = above(page, "Nach einer Änderung an den Blöcken entfallen beim Speichern 2 Angaben");
  await expect(notice).toContainText("Mehrere Texte (Position 1): Kicker „Neu im Hafen“");
  await expect(notice).toContainText("Mehrere Texte (Position 1) › Zeilen › Zeile 1: Place „Kai 3“");
  await expect(saveButton(page)).toBeDisabled();

  await page.getByRole("textbox", { name: "Titel", exact: true }).fill("Hafen am Morgen");
  await save(page);
  expect(await bodyOf(adminApi, id)).toEqual([OLD]);

  await notice.getByRole("link", { name: /Zeile 1/ }).click();
  await expect(field(page, "rows").locator(".stray-values")).toContainText("Kai 3");
  await typeInto(page, "first");
  await saveButton(page).click();
  await expect(question(page)).toContainText("Für 2 Angaben gibt es kein Feld mehr.");
  await expect(question(page)).toContainText("Mehrere Texte (Position 1): Kicker „Neu im Hafen“.");
  await expect(question(page)).toContainText("Die bisherige Fassung steht unter „Versionen“ und lässt sich von dort wiederherstellen.");
  await question(page).getByRole("button", { name: "Weiter bearbeiten" }).click();
  await expect(question(page)).toBeHidden();
  expect(await bodyOf(adminApi, id)).toEqual([OLD]);

  await saveButton(page).click();
  await question(page).getByRole("button", { name: "Entfernen und speichern" }).click();
  await expect(saveButton(page)).toHaveText("Gespeichert");
  await expect(page.locator(".stray-values")).toHaveCount(0);
  expect(await bodyOf(adminApi, id)).toEqual([{ ...TEXTS, props: { ...TEXTS.props, first: "<p>Erster neu</p>" } }]);
});

const STORED_SINCE = { ...OLD, props: { ...OLD.props, badge: "Spät" } };
const SAVED = [{ ...TEXTS, props: { ...TEXTS.props, first: "<p>Erster neu</p>" } }];

test("what is stored between the question and the save is asked about before it goes", async ({ page, adminApi }) => {
  const id = await createPage(adminApi, "alte-angaben-waehrend-der-frage", [OLD]);
  await page.goto(`/admin/pages/${id}?locale=de`);
  await treeRow(page, "Mehrere Texte").click();
  await typeInto(page, "first");
  const askedAgain = async (): Promise<void> => {
    await expect(question(page)).toContainText("Gespeichert ist etwas anderes, als die vorige Frage genannt hat. Für 3 Angaben gibt es kein Feld mehr.");
    await expect(question(page)).toContainText("Kicker „Neu im Hafen“");
    await expect(question(page)).toContainText("Badge (Wert hier nicht bekannt)");
    expect(await bodyOf(adminApi, id)).toEqual([STORED_SINCE]);
  };

  await saveButton(page).click();
  await expect(question(page)).toContainText("Für 2 Angaben gibt es kein Feld mehr.");
  storeBlocks(id, [STORED_SINCE]);
  await question(page).getByRole("button", { name: "Entfernen und speichern" }).click();
  await askedAgain();
  await question(page).getByRole("button", { name: "Weiter bearbeiten" }).click();
  await expect(question(page)).toBeHidden();
  expect(await bodyOf(adminApi, id)).toEqual([STORED_SINCE]);

  await saveButton(page).click();
  await question(page).getByRole("button", { name: "Entfernen und speichern" }).click();
  await askedAgain();
  await question(page).getByRole("button", { name: "Entfernen und speichern" }).click();
  await expect(saveButton(page)).toHaveText("Gespeichert");
  expect(await bodyOf(adminApi, id)).toEqual(SAVED);
});

test("what another person saves between the question and the save is shown in the conflict and asked about before it goes", async ({ page, adminApi }) => {
  const id = await createPage(adminApi, "alte-angaben-im-konflikt", [OLD]);
  await page.goto(`/admin/pages/${id}?locale=de`);
  await treeRow(page, "Mehrere Texte").click();
  await typeInto(page, "first");
  await saveButton(page).click();
  await expect(question(page)).toContainText("Für 2 Angaben gibt es kein Feld mehr.");
  storeBlocks(id, [STORED_SINCE]);
  await adminApi.write("PATCH", `/pages/${id}`, { locale: "de", title: "Hafen am Abend" });
  await question(page).getByRole("button", { name: "Entfernen und speichern" }).click();

  const conflict = page.getByRole("dialog", { name: "Inzwischen geändert" });
  await expect(conflict).toContainText("Nur gespeichert, ohne Feld");
  await expect(conflict).toContainText("Badge „Spät“");
  await conflict.getByRole("button", { name: "Ihre Fassung" }).click();
  await conflict.getByRole("button", { name: "Übernehmen und speichern" }).click();
  await expect(question(page)).toContainText("Für 3 Angaben gibt es kein Feld mehr.");
  await expect(question(page)).toContainText("Badge „Spät“");
  expect(await bodyOf(adminApi, id)).toEqual([STORED_SINCE]);
  await question(page).getByRole("button", { name: "Entfernen und speichern" }).click();
  await expect(saveButton(page)).toHaveText("Gespeichert");
  expect(await bodyOf(adminApi, id)).toEqual(SAVED);
});

test("a value whose field is gone can be copied and removed at its block, and an undo brings it back", async ({ page, context, adminApi }) => {
  await context.grantPermissions(["clipboard-read", "clipboard-write"]);
  const id = await createPage(adminApi, "alte-angabe-kopieren", [OLD]);
  await page.goto(`/admin/pages/${id}?locale=de`);
  await treeRow(page, "Mehrere Texte").click();
  const notice = page.locator(".block-fields .stray-values").first();
  await notice.getByRole("button", { name: "Kicker kopieren" }).click();
  expect(await page.evaluate(() => navigator.clipboard.readText())).toBe("Neu im Hafen");
  await notice.getByRole("button", { name: "Kicker entfernen" }).click();
  await expect(notice).not.toContainText("Neu im Hafen");
  await page.keyboard.press("Control+z");
  await expect(notice).toContainText("Neu im Hafen");
  await expect(saveButton(page)).toBeDisabled();
});

test("a block whose type is gone keeps the blocks from being saved until it is removed", async ({ page, adminApi }) => {
  const id = await createPage(adminApi, "alter-block", [TEXTS, GONE]);
  await page.goto(`/admin/pages/${id}?locale=de`);
  await expect(above(page, "weil die Website den Typ dieses Blocks nicht mehr kennt")).toContainText("Banner (Position 2)");
  await treeRow(page, "Mehrere Texte").click();
  await typeInto(page, "first");
  await saveButton(page).click();
  await expect(above(page, "weil die Website den Typ dieses Blocks nicht mehr kennt").getByRole("link", { name: "Banner (Position 2)" })).toBeFocused();
  await expect(field(page, "first")).toBeVisible();
  expect(await bodyOf(adminApi, id)).toEqual([TEXTS, GONE]);

  await treeRow(page, "Banner").click();
  await expect(page.locator(".block-fields .stray-values")).toContainText("Heute geschlossen");
  await page.locator(".block-fields").getByRole("button", { name: "Entfernen", exact: true }).click();
  await saveButton(page).click();
  await expect(question(page)).toContainText("Für 1 Angabe gibt es kein Feld mehr.");
  await question(page).getByRole("button", { name: "Entfernen und speichern" }).click();
  await expect(saveButton(page)).toHaveText("Gespeichert");
  expect(await bodyOf(adminApi, id)).toEqual([{ ...TEXTS, props: { ...TEXTS.props, first: "<p>Erster neu</p>" } }]);
});

test("what a link and the block itself hold beside what they know is named, survives an edit of the link and goes after a question", async ({ page, adminApi }) => {
  const hero = { id: "h1", type: "hero", props: { heading: "Hafen", cta: { type: "external", url: "https://example.test/fahrplan" } } };
  const old = { ...hero, width: "Breit", props: { ...hero.props, cta: { ...hero.props.cta, icon: "Pfeil" } } };
  const id = await createPage(adminApi, "alte-angaben-im-link", [old]);
  await page.goto(`/admin/pages/${id}?locale=de`);
  const notice = above(page, "Nach einer Änderung an den Blöcken entfallen beim Speichern 2 Angaben");
  await expect(notice).toContainText("Hero (Position 1): Width „Breit“");
  await notice.getByRole("link", { name: /Call to action/ }).click();
  await expect(field(page, "cta").locator(".stray-values")).toContainText("Pfeil");
  await field(page, "cta").locator("input[inputmode=url]").fill("https://example.test/anreise");
  await expect(field(page, "cta").locator(".stray-values")).toContainText("Pfeil");
  await saveButton(page).click();
  await expect(question(page)).toContainText("Hero (Position 1): Width „Breit“.");
  await expect(question(page)).toContainText("Hero (Position 1) › Call to action: Icon „Pfeil“.");
  await question(page).getByRole("button", { name: "Entfernen und speichern" }).click();
  await expect(saveButton(page)).toHaveText("Gespeichert");
  expect(await bodyOf(adminApi, id)).toEqual([{ ...hero, props: { ...hero.props, cta: { ...hero.props.cta, url: "https://example.test/anreise" } } }]);
});

test("a version brings the values back that a save removed, and one without them asks before it removes them", async ({ page, adminApi }) => {
  const id = await createPage(adminApi, "alte-angaben-versionen", [OLD]);
  await adminApi.write("PATCH", `/pages/${id}`, { locale: "de", title: "Hafen am Mittag" });
  await page.goto(`/admin/pages/${id}?locale=de`);
  await treeRow(page, "Mehrere Texte").click();
  await typeInto(page, "first");
  await saveButton(page).click();
  await question(page).getByRole("button", { name: "Entfernen und speichern" }).click();
  await expect(saveButton(page)).toHaveText("Gespeichert");

  await headerAction(page, "Versionen");
  const history = page.getByRole("dialog", { name: "Versionen" });
  const versions = history.getByRole("listbox", { name: "Versionen, neueste zuerst" }).getByRole("option");
  const confirm = page.getByRole("dialog", { name: "Diese Version wiederherstellen?" });
  const restore = async (at: number): Promise<void> => {
    await versions.nth(at).click();
    await history.getByRole("button", { name: "Wiederherstellen", exact: true }).click();
    await confirm.getByRole("button", { name: "Wiederherstellen", exact: true }).click();
  };
  await expect(versions).toHaveCount(3);
  await restore(1);
  await expect(versions).toHaveCount(4);
  expect(await bodyOf(adminApi, id)).toEqual([OLD]);

  await restore(3);
  await expect(question(page)).toContainText("Für 2 Angaben gibt es kein Feld mehr.");
  await question(page).getByRole("button", { name: "Abbrechen" }).click();
  await expect(question(page)).toBeHidden();
  await expect(confirm).not.toContainText("Fehler");
  expect(await bodyOf(adminApi, id)).toEqual([OLD]);

  await confirm.getByRole("button", { name: "Wiederherstellen", exact: true }).click();
  await question(page).getByRole("button", { name: "Entfernen und wiederherstellen" }).click();
  await expect(versions).toHaveCount(5);
  expect(await bodyOf(adminApi, id)).toEqual([TEXTS]);
});
