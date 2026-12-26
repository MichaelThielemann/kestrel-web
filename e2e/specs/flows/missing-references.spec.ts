import type { Locator } from "@playwright/test";
import { idOf } from "../../support/api.ts";
import { violations } from "../../support/axe.ts";
import { saveButton } from "../../support/editor.ts";
import { ADMIN_STATE } from "../../support/env.ts";
import { expect, test } from "../../support/fixtures.ts";
import { blankPng } from "../../support/png.ts";

test.use({ storageState: ADMIN_STATE });

const GONE = "3f0c1d52-7a64-4b0e-9d1e-5b8a2c6f4e10";

function outline(target: Locator): Promise<string> {
  return target.evaluate((element) => getComputedStyle(element).outlineStyle);
}

test("files a page points at that do not exist any more are listed above it, and each link lands on and marks the file it means", async ({ page, adminApi }) => {
  const picture = idOf(await adminApi.upload("steg.png", blankPng(24, 16)));
  const id = idOf(await adminApi.call("POST", "/pages", {
    locale: "de", slug: "steg", title: "Steg", status: "draft",
    body: [
      { id: "b1", type: "hero", props: { heading: "Am Steg", image: GONE } },
      { id: "b2", type: "gallery", props: { images: [picture, GONE] } },
    ],
  }));
  try {
    await page.goto(`/admin/pages/${id}?locale=de`);
    const notice = page.locator(".editor__limits-alert");
    await expect(notice).toHaveCount(1);
    await expect(notice).toContainText("An 2 Stellen gibt es die gewählte Datei nicht mehr");
    await expect(notice.getByRole("link")).toHaveText(["Hero (Position 1) › Bild", "Galerie (Position 2) › Bilder"]);
    await expect(page.frameLocator(".block-preview iframe").getByRole("button", { name: "Galerie, Position 2", exact: true })).toBeAttached();
    expect(await violations(page)).toEqual([]);

    await notice.getByRole("link").nth(1).click();
    const row = page.locator(".ui-sort-row").filter({ hasText: "Datei nicht gefunden" });
    const cause = row.locator(".ui-sort-row__warning");
    await expect(cause).toBeFocused();
    await expect(cause).toHaveText("Diese Datei gibt es nicht mehr. Lösung: Eine andere Datei wählen oder die fehlende entfernen.");
    await expect.poll(() => outline(row)).toBe("solid");
    expect(await violations(page)).toEqual([]);

    await notice.getByRole("link").nth(0).focus();
    await page.keyboard.press("Enter");
    const field = page.locator('[data-field-key="image"]');
    const replace = field.getByRole("button", { name: "Datei ersetzen" });
    await expect(replace).toBeFocused();
    await expect(replace).toHaveCSS("outline-style", "solid");
    await expect.poll(() => outline(field)).toBe("solid");
    await expect(row).toHaveCount(0);

    await page.keyboard.press("Tab");
    await page.keyboard.press("Tab");
    await expect.poll(() => outline(field)).toBe("none");
  } finally {
    await adminApi.call("DELETE", `/pages/${id}`);
  }
});

test("a save refused for an entry deleted meanwhile lists the field with its cause, and the link lands on it", async ({ page, adminApi }) => {
  const department = idOf(await adminApi.call("POST", "/departments", { locale: "de", name: "Werft am Steg" }));
  const person = idOf(await adminApi.call("POST", "/team", { locale: "de", name: "Jonas Steg", status: "draft" }));
  try {
    await page.goto(`/admin/team/${person}?locale=de`);
    const field = page.locator('[data-field-key="department"]');
    await field.getByRole("combobox").click();
    await page.getByRole("option", { name: "Werft am Steg" }).click();
    await adminApi.call("DELETE", `/departments/${department}`);
    await saveButton(page).click();

    const notice = page.locator(".editor__error");
    await expect(notice).toHaveClass(/ui-alert--warning/);
    await expect(notice.locator(".ui-message-lines__message")).toHaveText("Nicht gespeichert. Fehlerhaftes Feld:");
    await expect(notice.getByRole("listitem")).toHaveText(["Abteilung: Den gewählten Eintrag gibt es nicht mehr."]);
    await expect(notice).toContainText("Einen anderen Eintrag wählen oder den fehlenden entfernen.");
    const error = field.locator(".ui-field__error, .ui-field__warning");
    await expect(error.locator(".ui-message-lines__message")).toHaveText("Den gewählten Eintrag gibt es nicht mehr.");
    await expect(error.locator(".fix-line")).toHaveText("Lösung: Einen anderen Eintrag wählen oder den fehlenden entfernen.");

    await notice.getByRole("link", { name: "Abteilung" }).focus();
    await page.keyboard.press("Enter");
    await expect(field.getByRole("combobox")).toBeFocused();
    await expect(field.locator(".ui-combobox__anchor")).toHaveCSS("outline-style", "solid");
  } finally {
    await adminApi.raw("DELETE", `/team/${person}`);
    await adminApi.raw("DELETE", `/departments/${department}`);
  }
});
