import type { Page } from "@playwright/test";
import { idOf } from "../../support/api.ts";
import { treeBlock } from "../../support/editor.ts";
import { ADMIN_STATE } from "../../support/env.ts";
import { expect, test } from "../../support/fixtures.ts";
import { chooseOption } from "../../support/select.ts";

test.use({ storageState: ADMIN_STATE });

async function openMoreFormatting(page: Page) {
  await page.getByRole("button", { name: "Weitere Formatierungen" }).click();
}

test("the internal link picker keeps the chosen record readable next to its status badge at the narrowest reflow width", async ({ page, seed }) => {
  await page.setViewportSize({ width: 320, height: 800 });
  await page.goto(`/admin/pages/${seed.about}?locale=de`);
  await treeBlock(page, "Fließtext").click();
  await openMoreFormatting(page);
  await page.getByRole("menuitemcheckbox", { name: "Interner Link" }).click();
  const collection = page.getByRole("combobox", { name: "Sammlung" });
  await expect(collection).toHaveText("Sammlung wählen …");
  await chooseOption(page, collection, "Seiten");
  const record = page.getByRole("combobox", { name: "Eintrag wählen …" });
  await record.click();
  await page.getByRole("option", { name: /Unveröffentlichter Entwurf/ }).click();

  await expect(record).toContainText("Unveröffentlichter Entwurf");
  await expect(record.locator(".ui-combobox__hint")).toBeVisible();
  const valueWidth = await record.locator(".ui-combobox__value").evaluate((element) => element.getBoundingClientRect().width);
  expect(valueWidth).toBeGreaterThanOrEqual(56);
  const anchor = page.locator(".ui-link-internal .ui-combobox__anchor");
  const fit = await anchor.evaluate((element) => {
    const box = element.getBoundingClientRect();
    const trigger = element.querySelector(".ui-combobox__trigger")?.getBoundingClientRect();
    const clear = element.querySelector(".ui-combobox__icon")?.getBoundingClientRect();
    const hint = element.querySelector(".ui-combobox__hint");
    const inside = (rect: DOMRect | undefined) => rect !== undefined && rect.left >= box.left && rect.right <= box.right;
    return {
      contained: element.scrollWidth <= element.clientWidth,
      triggerInside: inside(trigger),
      clearInside: inside(clear),
      hintComplete: hint !== null && hint.scrollWidth <= hint.clientWidth,
    };
  });
  expect(fit).toEqual({ contained: true, triggerInside: true, clearInside: true, hintComplete: true });
  const clearBox = await page.getByRole("button", { name: "Auswahl aufheben" }).boundingBox();
  const applyBox = await page.getByRole("button", { name: "Übernehmen" }).boundingBox();
  expect(clearBox).not.toBeNull();
  expect(applyBox).not.toBeNull();
  if (clearBox !== null && applyBox !== null) {
    const separate = clearBox.x + clearBox.width <= applyBox.x || applyBox.x + applyBox.width <= clearBox.x || clearBox.y + clearBox.height <= applyBox.y || applyBox.y + applyBox.height <= clearBox.y;
    expect(separate).toBe(true);
  }
  const overflow = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
  expect(overflow).toBeLessThanOrEqual(0);
});

test("the external link panel gives the URL field a line of its own in the inspector and stays overflow-free at the narrowest width", async ({ page, seed }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto(`/admin/pages/${seed.about}?locale=de`);
  await treeBlock(page, "Fließtext").click();
  await page.getByRole("button", { name: "Link", exact: true }).click();

  const field = page.getByRole("textbox", { name: "Link-URL" });
  const apply = page.getByRole("button", { name: "Übernehmen" });
  await expect(field).toBeVisible();
  const fieldBox = await field.boundingBox();
  const applyBox = await apply.boundingBox();
  expect(fieldBox).not.toBeNull();
  expect(applyBox).not.toBeNull();
  const frame = await page.locator(".ui-richtext").boundingBox();
  if (fieldBox !== null && applyBox !== null && frame !== null) {
    expect(fieldBox.x - frame.x).toBe(11);
    expect(frame.x + frame.width - (fieldBox.x + fieldBox.width)).toBe(11);
    expect(applyBox.x + applyBox.width).toBe(fieldBox.x + fieldBox.width);
    expect(applyBox.y - (fieldBox.y + fieldBox.height)).toBe(8);
  }

  await page.setViewportSize({ width: 320, height: 800 });
  await expect(field).toBeVisible();
  const overflow = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
  expect(overflow).toBeLessThanOrEqual(0);
});

let counter = 0;

async function openLinkedBlock(page: Page, adminApi: { call: (method: string, path: string, body?: unknown) => Promise<Record<string, unknown>> }, internalTarget: string): Promise<void> {
  counter += 1;
  const html = `<p>Text mit <a href="https://alt.example/pfad">altem Link</a> im Absatz.</p><p>Ziel <a href="kestrel:pages:${internalTarget}">internes Ziel</a> und freier Text.</p>`;
  const id = idOf(await adminApi.call("POST", "/pages", { locale: "de", slug: `link-bearbeiten-${String(counter)}`, title: `Link bearbeiten ${String(counter)}`, status: "published", body: [{ id: "l1", type: "prose", props: { body: html } }] }));
  await page.goto(`/admin/pages/${id}?locale=de`);
  await treeBlock(page, "Fließtext").click();
  await expect(page.locator(".ProseMirror")).toBeVisible();
}

test("the link button opens the panel on an existing link with its URL, keeps the link and moves the focus into the field", async ({ page, adminApi, seed }) => {
  await openLinkedBlock(page, adminApi, seed.about);
  const editor = page.locator(".ProseMirror");
  await editor.getByText("altem Link").click();
  const linkButton = page.getByRole("button", { name: "Link", exact: true });
  await expect(linkButton).toHaveAttribute("aria-expanded", "false");
  await linkButton.click();
  await expect(linkButton).toHaveAttribute("aria-expanded", "true");
  await expect(linkButton).toHaveAttribute("aria-pressed", "true");

  const field = page.getByRole("textbox", { name: "Link-URL" });
  await expect(field).toHaveValue("https://alt.example/pfad");
  await expect(field).toBeFocused();
  await expect(editor.locator('a[href="https://alt.example/pfad"]')).toHaveCount(1);
  await expect(page.getByRole("button", { name: "Link entfernen" })).toBeVisible();
  await openMoreFormatting(page);
  await expect(page.getByRole("menuitemcheckbox", { name: "Interner Link" })).toHaveAttribute("aria-checked", "false");
  await page.keyboard.press("Escape");

  await field.fill("https://neu.example/pfad");
  await page.getByRole("button", { name: "Übernehmen" }).click();
  await expect(editor.locator('a[href="https://neu.example/pfad"]')).toHaveText("altem Link");
  await expect(editor.locator('a[href="https://alt.example/pfad"]')).toHaveCount(0);
});

test("Link entfernen removes the whole link and keeps its text", async ({ page, adminApi, seed }) => {
  await openLinkedBlock(page, adminApi, seed.about);
  const editor = page.locator(".ProseMirror");
  await editor.getByText("altem Link").click();
  await page.getByRole("button", { name: "Link", exact: true }).click();
  await page.getByRole("button", { name: "Link entfernen" }).click();

  await expect(editor.locator('a[href="https://alt.example/pfad"]')).toHaveCount(0);
  await expect(editor).toContainText("Text mit altem Link im Absatz.");
  await expect(page.getByRole("textbox", { name: "Link-URL" })).toHaveCount(0);
});

test("Escape closes the URL panel and returns to the editor, and a second click on the link button closes it as well", async ({ page, adminApi, seed }) => {
  await openLinkedBlock(page, adminApi, seed.about);
  const editor = page.locator(".ProseMirror");
  await editor.getByText("freier Text").click();
  const button = page.getByRole("button", { name: "Link", exact: true });
  await button.click();

  const field = page.getByRole("textbox", { name: "Link-URL" });
  await expect(field).toBeFocused();
  await expect(page.getByRole("button", { name: "Link entfernen" })).toHaveCount(0);
  await page.keyboard.press("Escape");
  await expect(field).toHaveCount(0);
  await expect(editor).toBeFocused();
  await expect(button).toHaveAttribute("aria-expanded", "false");
  await expect(button).toHaveAttribute("aria-pressed", "false");

  await button.click();
  await expect(field).toBeVisible();
  await button.click();
  await expect(field).toHaveCount(0);
});

test("the link button on an internal link opens the internal panel with its target, without a URL field", async ({ page, adminApi, seed }) => {
  await openLinkedBlock(page, adminApi, seed.about);
  const editor = page.locator(".ProseMirror");
  await editor.getByText("internes Ziel").click();
  await page.getByRole("button", { name: "Link", exact: true }).click();

  await expect(page.getByRole("textbox", { name: "Link-URL" })).toHaveCount(0);
  const panel = page.locator(".ui-rt-toolbar__link--internal");
  await expect(panel).toBeVisible();
  await expect(panel.getByRole("combobox", { name: "Sammlung" })).toBeFocused();
  await expect(panel.getByRole("combobox", { name: "Eintrag wählen …" })).toContainText("Über uns");
  await openMoreFormatting(page);
  await expect(page.getByRole("menuitemcheckbox", { name: "Interner Link" })).toHaveAttribute("aria-checked", "true");
  await page.keyboard.press("Escape");

  await page.getByRole("button", { name: "Link entfernen" }).click();
  await expect(editor.locator('a[href^="kestrel:"]')).toHaveCount(0);
  await expect(editor).toContainText("Ziel internes Ziel und freier Text.");
  await expect(panel).toHaveCount(0);
});

test("Escape in the internal panel closes an open list first and the panel afterwards", async ({ page, adminApi, seed }) => {
  await openLinkedBlock(page, adminApi, seed.about);
  const editor = page.locator(".ProseMirror");
  await editor.getByText("internes Ziel").click();
  await page.getByRole("button", { name: "Link", exact: true }).click();

  const panel = page.locator(".ui-rt-toolbar__link--internal");
  await panel.getByRole("combobox", { name: "Eintrag wählen …" }).click();
  await expect(page.locator(".ui-combobox__content")).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(page.locator(".ui-combobox__content")).toHaveCount(0);
  await expect(panel).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(panel).toHaveCount(0);
  await expect(editor).toBeFocused();
});

test("the buttons of a link panel stand under each other at full width where one line is too short for both", async ({ page, adminApi, seed }) => {
  for (const [width, stacked] of [[320, true], [390, false]] as const) {
    await page.setViewportSize({ width, height: 800 });
    await openLinkedBlock(page, adminApi, seed.about);
    await page.locator(".ProseMirror").getByText("altem Link").click();
    await page.getByRole("button", { name: "Link", exact: true }).click();
    const boxes = await Promise.all([page.getByRole("textbox", { name: "Link-URL" }), page.getByRole("button", { name: "Link entfernen" }), page.getByRole("button", { name: "Übernehmen" })].map(async (part) => {
      await expect(part).toBeVisible();
      return part.boundingBox();
    }));
    const [field, remove, apply] = boxes.map((box) => ({ left: box?.x, right: (box?.x ?? 0) + (box?.width ?? 0), top: box?.y }));
    expect({ left: remove?.left, right: apply?.right }, String(width)).toEqual({ left: field?.left, right: field?.right });
    expect(remove?.top === apply?.top, String(width)).toBe(!stacked);
    if (stacked) expect({ left: apply?.left, right: remove?.right }).toEqual({ left: field?.left, right: field?.right });
  }
});

test("both link panels with Link entfernen stay free of horizontal overflow at the narrowest width", async ({ page, adminApi, seed }) => {
  await page.setViewportSize({ width: 320, height: 800 });
  await openLinkedBlock(page, adminApi, seed.about);
  const editor = page.locator(".ProseMirror");
  const overflow = (): Promise<number> => page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);

  await editor.getByText("altem Link").click();
  await page.getByRole("button", { name: "Link", exact: true }).click();
  await expect(page.getByRole("button", { name: "Link entfernen" })).toBeVisible();
  expect(await overflow()).toBeLessThanOrEqual(0);

  await page.keyboard.press("Escape");
  await editor.getByText("internes Ziel").click();
  await page.getByRole("button", { name: "Link", exact: true }).click();
  await expect(page.getByRole("button", { name: "Link entfernen" })).toBeVisible();
  expect(await overflow()).toBeLessThanOrEqual(0);
});

test("the link panel refuses an address the sanitizer would drop, in words, and keeps the text unlinked", async ({ page, adminApi, seed }) => {
  await openLinkedBlock(page, adminApi, seed.about);
  const editor = page.locator(".ProseMirror");
  await editor.getByText("freier Text").dblclick();
  await page.getByRole("button", { name: "Link", exact: true }).click();
  const field = page.getByRole("textbox", { name: "Link-URL" });
  await field.fill("legacy:page:7");
  await page.getByRole("button", { name: "Übernehmen" }).click();
  await expect(page.getByRole("alert").filter({ hasText: "kann nicht als Link verwendet werden" })).toBeVisible();
  await expect(field).toHaveAttribute("aria-invalid", "true");
  await expect(editor.locator('a[href^="legacy"]')).toHaveCount(0);
  await field.fill("https://ok.example/");
  await expect(page.getByRole("alert").filter({ hasText: "kann nicht als Link" })).toHaveCount(0);
});

test("a stored link with a refused address is announced before the save drops it", async ({ page, adminApi }) => {
  const id = idOf(await adminApi.call("POST", "/pages", { locale: "de", slug: "alter-link", title: "Alter Link", status: "draft", body: [{ id: "l1", type: "prose", props: { body: "<p>Siehe <a>alte Seite</a>.</p>" } }] }));
  await page.route(new RegExp(`/api/admin/pages/${id}\\?`), async (route) => {
    const response = await route.fetch();
    const text = await response.text();
    await route.fulfill({ response, body: text.replace("<a>alte Seite</a>", '<a href=\\"legacy:page:7\\">alte Seite</a>') });
  });
  await page.goto(`/admin/pages/${id}?locale=de`);
  await treeBlock(page, "Fließtext").click();
  await expect(page.locator(".ui-richtext__loss")).toContainText("Dieser Link hat eine Adresse, die nicht gespeichert werden kann: „alte Seite“");
});
