import type { Page } from "@playwright/test";
import { idOf, type Api } from "../../support/api.ts";
import { saveButton } from "../../support/editor.ts";
import { ADMIN_STATE } from "../../support/env.ts";
import { expect, test } from "../../support/fixtures.ts";
import { chooseOption } from "../../support/select.ts";

test.use({ storageState: ADMIN_STATE });

const SENTENCE = "the server's own words";
const NEW_TAB = "(öffnet in neuem Tab)";

function refusal(reason: string | undefined, field: string, extra: Record<string, unknown> = {}) {
  return { error: SENTENCE, code: "VALIDATION", retryable: false, step: "site.indexPath:pages", details: { fields: [{ field: "slug", message: SENTENCE, reason: field, locale: "en" }], ...(reason === undefined ? {} : { reason }), ...extra } };
}

const UNTITLED = refusal("incomplete", "translationIncomplete", { locale: "en", gaps: [{ locale: "en", paths: ["/title"], total: 1 }], total: 1 });

function taken(locale: string) {
  return { error: SENTENCE, code: "CONFLICT", retryable: false, step: "site.indexPath:pages", details: { fields: [{ field: "slug", message: SENTENCE, reason: "taken", path: "/vergeben", locale }] } };
}

const SINGLE = [
  { name: "a translation left without its texts", status: 400, body: refusal("translationIncomplete", "translationIncomplete"), says: "EN ist unter der gemeinsamen Adresse online und braucht seine übersetzten Texte.", fix: "Die Texte behalten oder ausfüllen." },
  { name: "empty optional translated fields", status: 400, body: refusal("translationFieldsEmpty", "translationIncomplete"), says: "In EN sind übersetzte Felder leer.", fix: "Die leeren Felder in EN ausfüllen." },
  { name: "a language without a slug", status: 400, body: refusal(undefined, "ownSlugMissing"), says: "In EN hat der Eintrag keine Adresse.", fix: "Die Adresse in EN eintragen." },
  { name: "a taken address in another language", status: 409, body: taken("en"), says: "Diese Adresse ist vergeben: /vergeben (EN).", fix: null },
];

async function answer(page: Page, id: string, body: unknown, status = 400): Promise<void> {
  await page.route((url) => url.pathname === `/api/pages/${id}`, (route) => (route.request().method() === "PATCH" ? route.fulfill({ status, json: body }) : route.fallback()));
}

async function refusedSave(page: Page, id: string): Promise<void> {
  await page.goto(`/admin/pages/${id}?locale=de`);
  await chooseOption(page, page.getByRole("combobox", { name: "Status" }), "Veröffentlicht");
  await saveButton(page).click();
}

async function draft(adminApi: Api): Promise<string> {
  return idOf(await adminApi.call("POST", "/pages", { locale: "de", slug: "sprache-abgelehnt", title: "Sprache abgelehnt", status: "draft", body: [] }));
}

for (const state of SINGLE) {
  test(`a refused save names ${state.name} in the admin's words and leaves the shown language's address unmarked`, async ({ page, adminApi }) => {
    const id = await draft(adminApi);
    try {
      await answer(page, id, state.body, state.status);
      await refusedSave(page, id);
      const notice = page.locator(".editor__error");
      await expect(notice).toContainText(`Nicht gespeichert. ${state.says.replace("EN", `EN${NEW_TAB}`)}`);
      if (state.fix !== null) await expect(notice).toContainText(`Lösung: ${state.fix}`);
      await expect(notice).not.toContainText("Nichts wurde");
      const link = notice.getByRole("link", { name: /^EN/ });
      await expect(link).toHaveAttribute("href", `/admin/pages/${id}?locale=en`);
      await expect(link).toHaveAttribute("target", "_blank");
      await expect(page.getByRole("textbox", { name: "Slug" })).not.toHaveAttribute("aria-invalid", "true");
    } finally {
      await adminApi.raw("DELETE", `/pages/${id}`);
    }
  });
}

test("a taken address in the shown language marks its field and links no other language", async ({ page, adminApi }) => {
  const id = await draft(adminApi);
  try {
    await answer(page, id, taken("de"), 409);
    await refusedSave(page, id);
    const notice = page.locator(".editor__error");
    await expect(notice).toContainText("Nicht gespeichert. Diese Adresse ist vergeben: /vergeben (DE).");
    await expect(notice.getByRole("link")).toHaveCount(0);
    await expect(page.getByRole("textbox", { name: "Slug" })).toHaveAttribute("aria-invalid", "true");
  } finally {
    await adminApi.raw("DELETE", `/pages/${id}`);
  }
});

test("an empty required field of another language keeps the notice that links to it", async ({ page, adminApi }) => {
  const id = await draft(adminApi);
  try {
    await answer(page, id, UNTITLED);
    await refusedSave(page, id);
    const notice = page.locator(".editor__error");
    await expect(notice).toContainText("Nicht gespeichert. Pflichtfeld ist leer: Titel (EN)");
    await expect(notice).toContainText("EN in einem neuen Tab öffnen");
  } finally {
    await adminApi.raw("DELETE", `/pages/${id}`);
  }
});

test("a refused publish of several entries names the empty places and the language without a slug in each row", async ({ page, adminApi }) => {
  const make = async (slug: string, title: string) => idOf(await adminApi.call("POST", "/pages", { locale: "de", slug, title, status: "draft", body: [] }));
  const ids = [await make("reihe-felder", "Reihe Felder"), await make("reihe-slug", "Reihe Slug")];
  try {
    await answer(page, ids[0] ?? "", { error: SENTENCE, code: "VALIDATION", retryable: false, step: "content.complete:pages", details: { reason: "incomplete", locale: "de", gaps: [{ locale: "de", paths: ["/title"], total: 1 }, { locale: "en", paths: ["/title"], total: 1 }], total: 2 } });
    await answer(page, ids[1] ?? "", refusal(undefined, "ownSlugMissing"));
    await page.goto("/admin/pages?locale=de");
    await page.getByRole("button", { name: "Liste", exact: true }).click();
    for (const title of ["Reihe Felder", "Reihe Slug"]) await page.getByRole("checkbox", { name: `${title} auswählen` }).check();
    await page.getByRole("button", { name: "Veröffentlichen" }).click();
    const dialog = page.getByRole("dialog", { name: "2 Einträge veröffentlichen?" });
    await dialog.getByRole("button", { name: "Veröffentlichen (2)" }).click();
    const result = page.getByRole("dialog", { name: "2 von 2 nicht veröffentlicht" });
    await expect(result).toContainText("Pflichtfelder sind leer: Titel, Titel (EN).");
    await expect(result).toContainText("In EN hat der Eintrag keine Adresse.");
    await expect(result).not.toContainText("Nichts wurde");
    await expect(result).not.toContainText(SENTENCE);
  } finally {
    for (const id of ids) await adminApi.raw("DELETE", `/pages/${id}`);
  }
});
