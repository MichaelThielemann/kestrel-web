import { idOf } from "../../support/api.ts";
import { save } from "../../support/editor.ts";
import { ADMIN_STATE } from "../../support/env.ts";
import { expect, test } from "../../support/fixtures.ts";
import { chooseOption } from "../../support/select.ts";
import { headerAction } from "../../support/header.ts";

test.use({ storageState: ADMIN_STATE });

test("a translation created from the copied content is published under its own address and removed alone, leaving the German page", async ({ page, adminApi, visitor }) => {
  const id = idOf(await adminApi.call("POST", "/pages", { locale: "de", slug: "uebersetzung", title: "Deutsche Seite", status: "published", body: [{ id: "u1", type: "prose", props: { body: "<p>Deutscher Absatz zum Übernehmen.</p>" } }] }));
  try {
    expect((await visitor.get("/en/translation")).status()).toBe(404);

    await page.goto(`/admin/pages/${id}?locale=en`);
    await expect(page.getByText("Diese Seite ist auf EN noch nicht übersetzt.", { exact: true })).toBeVisible();
    await expect(page.getByRole("button", { name: "Veröffentlichen" })).toBeDisabled();
    await page.getByRole("button", { name: "Inhalt aus DE übernehmen" }).click();
    await expect(page.getByRole("textbox", { name: "Titel", exact: true })).toHaveValue("Deutsche Seite");
    await page.getByRole("textbox", { name: "Titel", exact: true }).fill("English page");
    await page.getByRole("textbox", { name: "Slug" }).fill("translation");
    await chooseOption(page, page.getByRole("combobox", { name: "Status" }), "Veröffentlicht");
    await save(page);

    const response = await visitor.get("/en/translation");
    expect(response.status()).toBe(200);
    const html = await response.text();
    expect(html).toMatch(/<title>[^<]*English page[^<]*<\/title>/);
    expect(html).toContain("Deutscher Absatz zum Übernehmen.");
    expect((await visitor.get("/uebersetzung")).status()).toBe(200);

    await headerAction(page, "Löschen");
    const dialog = page.getByRole("dialog", { name: /löschen$/i });
    await expect(dialog.getByText(/EN ist eine von 2 Sprachen/)).toBeVisible();
    const removed = page.waitForResponse((response) => response.request().method() === "DELETE" && response.ok());
    await dialog.getByRole("button", { name: "Nur die Übersetzung EN löschen" }).click();
    await removed;

    await expect.poll(async () => (await visitor.get("/en/translation")).status()).toBe(404);
    expect((await visitor.get("/uebersetzung")).status()).toBe(200);
    expect((await adminApi.call("GET", `/admin/pages/${id}?locale=de`)).title).toBe("Deutsche Seite");
  } finally {
    await adminApi.raw("DELETE", `/pages/${id}`);
  }
});
