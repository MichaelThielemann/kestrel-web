import type { Locator, Page } from "@playwright/test";
import { idOf, isRecord, type Api } from "../../support/api.ts";
import { save, saveButton, treeBlock } from "../../support/editor.ts";
import { ADMIN_STATE, BASE_URL } from "../../support/env.ts";
import { expect, test } from "../../support/fixtures.ts";

test.use({ storageState: ADMIN_STATE, permissions: ["clipboard-read", "clipboard-write"] });

const berlin = (iso: string): number => Date.parse(`${iso}+01:00`);
const BLOCK = { id: "b1", type: "fields", props: { rows: [{}] } };

async function createPage(adminApi: Api, slug: string): Promise<string> {
  return idOf(await adminApi.call("POST", "/pages", { locale: "de", slug, title: slug, status: "published", body: [BLOCK] }));
}

async function storedProps(adminApi: Api, id: string): Promise<Record<string, unknown>> {
  const record = await adminApi.call("GET", `/pages/${id}?locale=de`);
  const block: unknown = isRecord(record) && Array.isArray(record.body) ? record.body[0] : undefined;
  return isRecord(block) && isRecord(block.props) ? block.props : {};
}

async function typeDate(page: Page, field: Locator, digits: string, time?: string): Promise<void> {
  await field.getByRole("spinbutton").first().click();
  await page.keyboard.type(digits);
  if (time !== undefined) {
    await page.keyboard.press("Tab");
    await field.page().keyboard.press("Tab");
    await page.keyboard.type(time);
  }
  await page.keyboard.press("Tab");
}

test("29 February of a leap year is stored in a block, a row and an entry", async ({ page, adminApi }) => {
  const id = await createPage(adminApi, "schaltjahr");
  await page.goto(`/admin/pages/${id}?locale=de`);
  await treeBlock(page, "Alle Feldarten").click();
  const panel = page.locator(".block-fields");
  await typeDate(page, panel.locator('[data-field-key="day"]').first(), "29022028");
  await typeDate(page, panel.locator('[data-field-key="starts"]').first(), "29022028", "09:30");
  const days = panel.locator('[data-field-key="days"]').first();
  await typeDate(page, days.getByRole("group", { name: "Von", exact: true }), "29022028");
  await typeDate(page, days.getByRole("group", { name: "Bis", exact: true }), "29022032");
  await typeDate(page, panel.locator('.ui-repeater__row [data-field-key="when"]').first(), "29022028", "18:00");
  await save(page);
  expect(await storedProps(adminApi, id)).toMatchObject({
    day: berlin("2028-02-29T00:00:00"),
    starts: berlin("2028-02-29T09:30:00"),
    days: { from: berlin("2028-02-29T00:00:00"), to: berlin("2032-02-29T23:59:59.999") },
    rows: [{ when: berlin("2028-02-29T18:00:00") }],
  });

  const post = idOf(await adminApi.call("POST", "/blog", { locale: "de", slug: "schaltjahr", title: "Schaltjahr", status: "published" }));
  await page.goto(`/admin/blog/${post}?locale=de`);
  await typeDate(page, page.locator('[data-field-key="starts"]'), "29022028", "09:30");
  await save(page);
  expect(await adminApi.call("GET", `/blog/${post}?locale=de`)).toMatchObject({ starts: berlin("2028-02-29T09:30:00") });
});

test("a date that does not exist stays as typed, is named with its fix and is not saved", async ({ page, adminApi }) => {
  const id = await createPage(adminApi, "kein-tag");
  await page.goto(`/admin/pages/${id}?locale=de`);
  await treeBlock(page, "Alle Feldarten").click();
  const field = page.locator('.block-fields [data-field-key="day"]').first();
  const parts = field.getByRole("spinbutton");
  await typeDate(page, field, "29022028");
  await save(page);

  await parts.last().click();
  await page.keyboard.type("2027");
  await page.keyboard.press("Tab");
  await page.keyboard.press("Tab");
  await expect(parts).toHaveText(["29", "02", "2027"]);
  await expect(field).toContainText("Den 29.02.2027 gibt es nicht. Der Monat hat 28 Tage.");
  await expect(field).toContainText("Lösung: Einen Tag bis 28 eingeben oder Monat oder Jahr ändern.");
  await expect(field.getByRole("group", { name: "Tag", exact: true })).toHaveAccessibleDescription(/29\.02\.2027 gibt es nicht.*Lösung: Einen Tag bis 28/);

  await saveButton(page).click();
  await expect(page.locator(".editor__error")).toContainText("Den 29.02.2027 gibt es nicht.");
  await page.locator(".editor__error").getByRole("link", { name: /Tag$/ }).click();
  await expect(parts.first()).toBeFocused();
  expect((await storedProps(adminApi, id)).day).toBe(berlin("2028-02-29T00:00:00"));

  await parts.first().click();
  await page.keyboard.type("28");
  await save(page);
  expect((await storedProps(adminApi, id)).day).toBe(berlin("2027-02-28T00:00:00"));
});

test("a day and a month no date has stay as typed, and the refused save leads to them", async ({ page, adminApi }) => {
  const id = await createPage(adminApi, "kein-monat");
  await page.goto(`/admin/pages/${id}?locale=de`);
  await treeBlock(page, "Alle Feldarten").click();
  const field = page.locator('.block-fields [data-field-key="day"]').first();
  const parts = field.getByRole("spinbutton");
  await typeDate(page, field, "15.13.2028");
  await page.keyboard.press("Tab");
  await expect(parts).toHaveText(["15", "13", "2028"]);
  await expect(field).toContainText("Den 15.13.2028 gibt es nicht. Das Jahr hat 12 Monate.");
  await expect(field).toContainText("Lösung: Einen Monat von 1 bis 12 eingeben.");

  await typeDate(page, field, "32.01.2028");
  await expect(parts).toHaveText(["32", "01", "2028"]);
  await expect(field).toContainText("Lösung: Einen Tag von 1 bis 31 eingeben.");
  await saveButton(page).click();
  await expect(page.locator(".editor__error")).toContainText("Den 32.01.2028 gibt es nicht.");
  await expect(parts.first()).toBeFocused();
  await expect(field).toContainText("Den 32.01.2028 gibt es nicht.");
  await expect(field.getByRole("group", { name: "Tag", exact: true })).toHaveAttribute("aria-invalid", "true");

  await page.keyboard.press("ArrowUp");
  await expect(parts).toHaveText(["31", "01", "2028"]);
  await expect(field).not.toContainText("gibt es nicht");
  await save(page);
  expect((await storedProps(adminApi, id)).day).toBe(berlin("2028-01-31T00:00:00"));
});

test("a copied date is pasted into any part", async ({ page, adminApi }) => {
  const id = await createPage(adminApi, "datum-einfuegen");
  await page.goto(`/admin/pages/${id}?locale=de`);
  await treeBlock(page, "Alle Feldarten").click();
  const field = page.locator('.block-fields [data-field-key="day"]').first();
  const parts = field.getByRole("spinbutton");
  for (const [text, shown] of [["29.02.2028", ["29", "02", "2028"]], ["2032-02-29", ["29", "02", "2032"]], ["32.01.2028", ["32", "01", "2028"]], ["1.3.2027", ["01", "03", "2027"]], ["2028-02-29T10:00", ["01", "03", "2027"]]] as const) {
    await page.evaluate((copied) => navigator.clipboard.writeText(copied), text);
    await parts.nth(1).click();
    await page.keyboard.press("Control+v");
    await expect(parts).toHaveText([...shown]);
  }
  await expect(field).toContainText("Nicht eingefügt. „2028-02-29T10:00“ lässt sich nicht als Datum lesen.");
  await expect(field).toContainText("Lösung: Ein Datum wie 31.12.2028 oder 2028-12-31 einfügen, ohne Uhrzeit.");
  await save(page);
  expect((await storedProps(adminApi, id)).day).toBe(berlin("2027-03-01T00:00:00"));
});

test("a time typed or pasted behind the date goes into the time field, and a refused save leads to a missing one", async ({ page, adminApi }) => {
  const id = await createPage(adminApi, "datum-mit-zeit");
  await page.goto(`/admin/pages/${id}?locale=de`);
  await treeBlock(page, "Alle Feldarten").click();
  const field = page.locator('.block-fields [data-field-key="starts"]').first();
  const parts = field.getByRole("spinbutton");
  const time = field.locator(".ui-time__input");
  await parts.first().click();
  await page.keyboard.type("01.02.2028 10:30");
  await page.keyboard.press("Tab");
  await expect(parts).toHaveText(["01", "02", "2028"]);
  await expect(time).toHaveValue("10:30");
  await save(page);
  expect((await storedProps(adminApi, id)).starts).toBe(berlin("2028-02-01T10:30:00"));

  await page.evaluate(() => navigator.clipboard.writeText("2028-02-29T09:15"));
  await parts.first().click();
  await page.keyboard.press("Control+v");
  await expect(parts).toHaveText(["29", "02", "2028"]);
  await expect(time).toHaveValue("09:15");
  await save(page);
  expect((await storedProps(adminApi, id)).starts).toBe(berlin("2028-02-29T09:15:00"));

  await time.fill("");
  await page.keyboard.press("Tab");
  await saveButton(page).click();
  await expect(page.locator(".editor__error")).toContainText("Uhrzeit fehlt.");
  await expect(time).toBeFocused();
  await expect(time).toHaveAttribute("aria-invalid", "true");
  await expect(field.getByRole("group", { name: "Datum und Zeit", exact: true })).not.toHaveAttribute("aria-invalid", "true");
});

test("the parts follow the English order in an English admin", async ({ page, adminApi, context }) => {
  await context.addCookies([{ name: "kestrel-admin-lang", value: "en", url: BASE_URL }]);
  const id = await createPage(adminApi, "leap-day");
  await page.goto(`/admin/pages/${id}?locale=de`);
  await treeBlock(page, "Every field").click();
  const field = page.locator('.block-fields [data-field-key="day"]').first();
  await typeDate(page, field, "02292028");
  await expect(field.getByRole("spinbutton")).toHaveText(["02", "29", "2028"]);
  await field.getByRole("spinbutton").nth(1).click();
  await page.keyboard.press("ArrowUp");
  await expect(field.getByRole("spinbutton")).toHaveText(["02", "01", "2028"]);
  await typeDate(page, field, "13/01/2028");
  await page.keyboard.press("Tab");
  await expect(field.getByRole("spinbutton")).toHaveText(["13", "01", "2028"]);
  await expect(field).toContainText("13/01/2028 does not exist. A year has 12 months.");
});

test("digits a phone keyboard composes are stored as they stand there", async ({ page, adminApi }) => {
  const id = await createPage(adminApi, "eingabemethode");
  await page.goto(`/admin/pages/${id}?locale=de`);
  await treeBlock(page, "Alle Feldarten").click();
  const field = page.locator('.block-fields [data-field-key="starts"]').first();
  const keyboard = await page.context().newCDPSession(page);
  const compose = async (text: string) => {
    for (let length = 1; length <= text.length; length += 1) await keyboard.send("Input.imeSetComposition", { text: text.slice(0, length), selectionStart: length, selectionEnd: length });
    await keyboard.send("Input.insertText", { text });
  };
  const parts = field.getByRole("spinbutton");
  await parts.first().click();
  await compose("15012028");
  await expect(parts).toHaveText(["15", "01", "2028"]);
  await parts.nth(1).click();
  await compose("02");
  await expect(parts).toHaveText(["15", "02", "2028"]);
  await field.getByRole("textbox").click();
  await compose("0930");
  await page.keyboard.press("Tab");
  await save(page);
  expect(await storedProps(adminApi, id)).toMatchObject({ starts: berlin("2028-02-15T09:30:00") });
});
