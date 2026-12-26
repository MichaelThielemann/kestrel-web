import type { Page } from "@playwright/test";
import { idOf, isRecord, type Api } from "../../support/api.ts";
import { ADMIN_STATE } from "../../support/env.ts";
import { expect, test } from "../../support/fixtures.ts";
import { chooseOption } from "../../support/select.ts";

test.use({ storageState: ADMIN_STATE });

const STATEMENT = "Die Startseite ist vergeben: / (DE)";
const DESCRIBED = /Die Startseite ist vergeben: \/ \(DE\)/;

async function pageWithoutAddress(adminApi: Api, slug: string, parent?: string): Promise<string> {
  const id = idOf(await adminApi.call("POST", "/pages", { locale: "de", slug, title: slug, status: "draft", ...(parent === undefined ? {} : { parent }) }));
  await adminApi.write("PATCH", `/pages/${id}`, { locale: "de", slug: null });
  return id;
}

function writtenAddresses(page: Page, id: string): unknown[] {
  const written: unknown[] = [];
  page.on("request", (request) => {
    if (request.method() !== "PATCH" || new URL(request.url()).pathname !== `/api/pages/${id}`) return;
    const body: unknown = request.postDataJSON();
    written.push(isRecord(body) ? body.slug : body);
  });
  return written;
}

async function publish(page: Page): Promise<void> {
  await chooseOption(page, page.getByRole("combobox", { name: "Status" }), "Veröffentlicht");
  await page.getByRole("button", { name: "Speichern", exact: true }).first().click();
}

test("an empty page address says that it names the start page and, before saving, that the start page is taken", async ({ page }) => {
  await page.goto("/admin/pages/new?locale=de");
  await page.getByRole("textbox", { name: "Titel", exact: true }).fill("Zweite Startseite");
  const address = page.getByRole("textbox", { name: "Adresse" });
  await address.fill("");
  await expect(address).toHaveAccessibleDescription(/Leer lassen für die Startseite\./);
  await expect(address).toHaveAccessibleDescription(/Die Startseite ist vergeben: \/ \(DE\)/);
});

test("an empty address of a collection without a start page is a missing required field, and nothing is saved", async ({ page, adminApi }) => {
  const writes: string[] = [];
  page.on("request", (request) => {
    if (request.method() === "POST" && new URL(request.url()).pathname === "/api/blog") writes.push(request.url());
  });
  await page.goto("/admin/blog/new?locale=de");
  await page.getByRole("textbox", { name: "Titel", exact: true }).fill("Ohne Adresse");
  const address = page.getByRole("textbox", { name: "Adresse" });
  await address.fill("");
  await expect(address).not.toHaveAccessibleDescription(/Startseite/);
  await page.getByRole("button", { name: "Speichern", exact: true }).first().click();
  await expect(address).toHaveAttribute("aria-invalid", "true");
  await expect(address).toHaveAccessibleDescription(/Dieses Feld ist erforderlich\./);
  expect(writes).toEqual([]);

  const schema = await adminApi.call("GET", "/admin/schema");
  const collections = Array.isArray(schema.collections) ? schema.collections.filter(isRecord) : [];
  expect(collections.filter((entry) => entry.startPage !== undefined).map((entry) => entry.name)).toEqual(["pages"]);
  const refused = await adminApi.raw("POST", "/blog?locale=de", { slug: "", title: "Ohne Adresse", status: "draft" });
  expect(refused.status).toBe(400);
});

test("an address of spaces only is removed where the editor sees it", async ({ page }) => {
  await page.goto("/admin/blog/new?locale=de");
  const address = page.getByRole("textbox", { name: "Adresse" });
  await address.fill("   ");
  await address.blur();
  await expect(address).toHaveValue("");
  await expect(address).toHaveAccessibleDescription(/Leerzeichen entfernt\./);
});

test("opening an entry without an address asks nothing on leaving, and publishing it sends the address it shows", async ({ page, adminApi }) => {
  const id = await pageWithoutAddress(adminApi, "ohne-adresse");
  try {
    await page.goto(`/admin/pages/${id}?locale=de`);
    await expect(page.getByRole("textbox", { name: "Adresse" })).toHaveAccessibleDescription(DESCRIBED);
    await page.getByRole("link", { name: "Seiten" }).first().click();
    await expect(page).toHaveURL(/\/admin\/pages(\?|$)/);

    const written = writtenAddresses(page, id);
    await page.goto(`/admin/pages/${id}?locale=de`);
    await publish(page);
    const notice = page.locator(".editor__error");
    await expect(notice).toContainText("Nicht gespeichert. Fehlerhaftes Feld:");
    await expect(notice.getByRole("listitem")).toContainText(`Adresse: ${STATEMENT}`);
    await expect(notice).toContainText("Lösung: Adresse eintragen.");
    expect(written).toEqual(["home"]);
    await notice.getByRole("link", { name: "Adresse" }).click();
    await expect(page.getByRole("textbox", { name: "Adresse" })).toBeFocused();
  } finally {
    await adminApi.raw("DELETE", `/pages/${id}`);
  }
});

test("a subpage without an address shows no address of its own, and after its parent is removed the one it shows is sent", async ({ page, adminApi }) => {
  const parent = idOf(await adminApi.call("POST", "/pages", { locale: "de", slug: "ober", title: "Ober", status: "draft" }));
  const id = await pageWithoutAddress(adminApi, "unter", parent);
  try {
    const written = writtenAddresses(page, id);
    await page.goto(`/admin/pages/${id}?locale=de`);
    await expect(page.locator(".seo-preview__title")).toBeVisible();
    await expect(page.locator(".seo-preview__url")).toHaveCount(0);
    await page.getByRole("button", { name: "Auswahl aufheben" }).click();
    await expect(page.getByRole("textbox", { name: "Adresse" })).toHaveAccessibleDescription(DESCRIBED);
    await publish(page);
    await expect(page.locator(".editor__error")).toContainText(STATEMENT);
    expect(written).toEqual(["home"]);
  } finally {
    await adminApi.raw("DELETE", `/pages/${id}`);
    await adminApi.raw("DELETE", `/pages/${parent}`);
  }
});
