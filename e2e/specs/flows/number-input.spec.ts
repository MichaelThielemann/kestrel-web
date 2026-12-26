import type { Page } from "@playwright/test";
import { idOf, isRecord, type Api } from "../../support/api.ts";
import { saveButton, save, submitSave } from "../../support/editor.ts";
import { ADMIN_STATE, BASE_URL } from "../../support/env.ts";
import { expect, test } from "../../support/fixtures.ts";

test.use({ storageState: ADMIN_STATE });

async function openBlock(page: Page, adminApi: Api, slug: string, label: string): Promise<string> {
  const id = idOf(await adminApi.call("POST", "/pages", { locale: "de", slug, title: slug, status: "published", body: [{ id: "n1", type: "fields", props: { size: 5 } }] }));
  await page.goto(`/admin/pages/${id}?locale=de`);
  await page.locator(".block-tree__node-label").filter({ hasText: label }).click();
  return id;
}

async function storedSize(adminApi: Api, id: string): Promise<unknown> {
  const record = await adminApi.call("GET", `/pages/${id}?locale=de`);
  const body: unknown = isRecord(record) ? record.body : undefined;
  const block: unknown = Array.isArray(body) ? body[0] : undefined;
  const props = isRecord(block) ? block.props : undefined;
  return isRecord(props) ? props.size : undefined;
}

test("reads a German number, says how, and keeps unreadable text out of the saved entry", async ({ page, adminApi }) => {
  const id = await openBlock(page, adminApi, "zahleneingabe", "Alle Feldarten");
  try {
    const size = page.getByRole("spinbutton", { name: "Größe", exact: true });
    await expect(size).toHaveValue("5");
    await size.fill("1.234,0");
    await size.press("Tab");
    await expect(size).toHaveValue("1234");
    await expect(page.getByText("Als 1234 gelesen.", { exact: true }).first()).toBeVisible();
    await save(page);
    expect(await storedSize(adminApi, id)).toBe(1234);

    await size.fill("12e");
    await size.press("Tab");
    await expect(size).toHaveValue("12e");
    await expect(size).toHaveAttribute("aria-invalid", "true");
    await saveButton(page).click();
    await expect(page.locator(".editor__error")).toContainText("Keine lesbare Zahl.");
    await expect(page.locator(".editor__error .ui-place-link, .editor__error button").first()).toBeVisible();
    await expect(size).toHaveValue("12e");
    expect(await storedSize(adminApi, id)).toBe(1234);

    await size.fill("12345678901234567890");
    await size.press("Tab");
    await expect(page.locator(".editor__error")).toContainText("Zahl zu groß.");
    await expect(page.locator(".editor__error")).not.toContainText("Keine lesbare Zahl.");

    await size.fill("7");
    await size.press("ArrowUp");
    await expect(size).toHaveValue("8");
    await save(page);
    expect(await storedSize(adminApi, id)).toBe(8);
  } finally {
    await adminApi.raw("DELETE", `/pages/${id}`);
  }
});

test("keeps the notice of a refused save true to what the fields say", async ({ page, adminApi }) => {
  const id = await openBlock(page, adminApi, "zahlenhinweis", "Alle Feldarten");
  try {
    const count = page.getByRole("spinbutton", { name: "Zahl", exact: true }).first();
    await count.fill("1000");
    await count.press("Tab");
    await saveButton(page).click();
    await expect(page.locator(".editor__error")).toContainText("Darf höchstens 100 sein.");

    await count.fill("abc");
    await count.press("Tab");
    await expect(page.locator(".editor__error")).toContainText("Keine lesbare Zahl.");
    await expect(page.locator(".editor__error")).not.toContainText("Darf höchstens 100 sein.");
  } finally {
    await adminApi.raw("DELETE", `/pages/${id}`);
  }
});

test("reads an English number in an English admin", async ({ page, adminApi, context }) => {
  await context.addCookies([{ name: "kestrel-admin-lang", value: "en", url: BASE_URL }]);
  const id = await openBlock(page, adminApi, "number-input", "Every field");
  try {
    const size = page.getByRole("spinbutton", { name: "Size", exact: true });
    await size.fill("1,234");
    await size.press("Tab");
    await expect(size).toHaveValue("1234");
    await expect(page.getByText("Read as 1234.", { exact: true }).first()).toBeVisible();
    expect((await submitSave(page)).status()).toBeLessThan(300);
    await expect(saveButton(page)).toBeDisabled();
    expect(await storedSize(adminApi, id)).toBe(1234);
  } finally {
    await adminApi.raw("DELETE", `/pages/${id}`);
  }
});

test("keeps unreadable text when the language switch is called off", async ({ page, adminApi }) => {
  const id = idOf(await adminApi.call("POST", "/departments", { locale: "de", name: "Zahlenabteilung", floor: 2 }));
  try {
    await page.goto(`/admin/departments/${id}?locale=de`);
    const floor = page.getByRole("spinbutton", { name: "Stockwerk", exact: true });
    await floor.fill("2 Etage");
    await page.getByRole("group", { name: "Sprache" }).getByText("EN", { exact: true }).click();
    const question = page.getByRole("dialog");
    await expect(question).toBeVisible();
    await question.getByRole("button", { name: "Weiter bearbeiten" }).click();
    await expect(floor).toHaveValue("2 Etage");
    await expect(page).toHaveURL(/locale=de/);
    await floor.press("Tab");
    await expect(page.getByText("Keine lesbare Zahl.")).toBeVisible();
  } finally {
    await adminApi.raw("DELETE", `/departments/${id}`);
  }
});
