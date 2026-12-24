import { idOf } from "../../support/api.ts";
import { saveButton, treeBlock } from "../../support/editor.ts";
import { ADMIN_STATE } from "../../support/env.ts";
import { expect, test } from "../../support/fixtures.ts";

test.use({ storageState: ADMIN_STATE });

test("leaving the editor with an unsaved change asks first: declining keeps the change, confirming drops it and stores nothing", async ({ page, adminApi }) => {
  const id = idOf(await adminApi.call("POST", "/pages", { locale: "de", slug: "ungesichert", title: "Gesicherter Titel", status: "draft" }));
  try {
    await page.goto(`/admin/pages/${id}?locale=de`);
    const title = page.getByRole("textbox", { name: "Titel", exact: true });
    await expect(title).toHaveValue("Gesicherter Titel");
    await expect(page.getByRole("button", { name: "Abbrechen" })).toBeEnabled();

    await page.getByRole("button", { name: "Abbrechen" }).click();
    await expect(page).toHaveURL(/\/admin\/pages(\?|$)/);

    await page.goto(`/admin/pages/${id}?locale=de`);
    await title.fill("Ungesicherter Titel");
    await expect(page.getByRole("button", { name: "Speichern" })).toBeEnabled();

    const asked: string[] = [];
    page.once("dialog", (dialog) => {
      asked.push(dialog.message());
      void dialog.dismiss();
    });
    await page.getByRole("button", { name: "Abbrechen" }).click();
    await expect.poll(() => asked).toEqual(["Ungespeicherte Änderungen verwerfen?"]);
    await expect(page).toHaveURL(new RegExp(`/admin/pages/${id}`));
    await expect(title).toHaveValue("Ungesicherter Titel");
    await expect(page.getByRole("button", { name: "Speichern" })).toBeEnabled();

    page.once("dialog", (dialog) => {
      asked.push(dialog.message());
      void dialog.accept();
    });
    await page.getByRole("link", { name: "Seiten", exact: true }).first().click();
    await expect.poll(() => asked).toHaveLength(2);
    await expect(page).toHaveURL(/\/admin\/pages(\?|$)/);

    expect((await adminApi.call("GET", `/admin/pages/${id}?locale=de`)).title).toBe("Gesicherter Titel");
    await page.goto(`/admin/pages/${id}?locale=de`);
    await expect(title).toHaveValue("Gesicherter Titel");
  } finally {
    await adminApi.raw("DELETE", `/pages/${id}`);
  }
});

test("a saved change leaves the editor without a question", async ({ page, adminApi }) => {
  const id = idOf(await adminApi.call("POST", "/pages", { locale: "de", slug: "gesichert", title: "Alter Titel", status: "draft" }));
  try {
    let asked = 0;
    page.on("dialog", (dialog) => {
      asked += 1;
      void dialog.dismiss();
    });
    await page.goto(`/admin/pages/${id}?locale=de`);
    await page.getByRole("textbox", { name: "Titel", exact: true }).fill("Neuer Titel");
    const written = page.waitForResponse((response) => response.request().method() === "PATCH" && response.ok() && new URL(response.url()).pathname === `/api/pages/${id}`);
    await page.getByRole("button", { name: "Speichern" }).click();
    await written;
    await expect(page.getByRole("button", { name: "Gespeichert", exact: true })).toBeDisabled();
    await page.getByRole("button", { name: "Abbrechen" }).click();
    await expect(page).toHaveURL(/\/admin\/pages(\?|$)/);
    expect(asked).toBe(0);
    expect((await adminApi.call("GET", `/admin/pages/${id}?locale=de`)).title).toBe("Neuer Titel");
  } finally {
    await adminApi.raw("DELETE", `/pages/${id}`);
  }
});

test("input that is no value yet outlives the choice of another block: it counts as unsaved, leaving asks, and saving goes back to it", async ({ page, adminApi }) => {
  const day = (id: string, heading: string) => ({ id, type: "event", props: { heading, period: { from: Date.UTC(2026, 6, 1, 17, 0), to: Date.UTC(2026, 6, 1, 22, 0) } } });
  const id = idOf(await adminApi.call("POST", "/pages", { locale: "de", slug: "halbe-eingabe", title: "Halbe Eingabe", status: "draft", body: [day("e1", "Erster Tag"), day("e2", "Zweiter Tag")] }));
  try {
    await page.goto(`/admin/pages/${id}?locale=de`);
    const doors = page.getByRole("textbox", { name: "Einlass" });
    await treeBlock(page, "Termin Zweiter Tag").click();
    await doors.fill("25:99");
    await doors.blur();

    await treeBlock(page, "Termin Erster Tag").click();
    await expect(doors).toHaveValue("");
    await expect(saveButton(page)).toHaveText("Speichern");
    const asked: string[] = [];
    page.once("dialog", (dialog) => {
      asked.push(dialog.message());
      void dialog.dismiss();
    });
    await page.getByRole("button", { name: "Abbrechen" }).click();
    await expect.poll(() => asked).toEqual(["Ungespeicherte Änderungen verwerfen?"]);

    await saveButton(page).click();
    await expect(treeBlock(page, "Termin Zweiter Tag", { pressed: true })).toBeVisible();
    await expect(doors).toHaveValue("25:99");
    await expect(doors).toHaveAttribute("aria-invalid", "true");

    await doors.fill("18:00");
    await doors.blur();
    const written = page.waitForResponse((response) => response.request().method() === "PATCH" && response.ok() && new URL(response.url()).pathname === `/api/pages/${id}`);
    await saveButton(page).click();
    await written;
    await expect(saveButton(page)).toHaveText("Gespeichert");
  } finally {
    await adminApi.raw("DELETE", `/pages/${id}`);
  }
});
