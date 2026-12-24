import type { Page } from "@playwright/test";
import { idOf } from "../../support/api.ts";
import { saveButton } from "../../support/editor.ts";
import { ADMIN_STATE } from "../../support/env.ts";
import { expect, test } from "../../support/fixtures.ts";
import { chooseOption } from "../../support/select.ts";

test.use({ storageState: ADMIN_STATE });

const SENTENCE = "the server's own words";

function refusal(reason: string | undefined, field: string, extra: Record<string, unknown> = {}) {
  return { error: SENTENCE, code: "VALIDATION", retryable: false, step: "site.indexPath:pages", details: { fields: [{ field: "slug", message: SENTENCE, reason: field, locale: "en" }], ...(reason === undefined ? {} : { reason }), ...extra } };
}

const UNTITLED = refusal("incomplete", "translationIncomplete", { locale: "en", gaps: [{ locale: "en", paths: ["/title"], total: 1 }], total: 1 });

const SINGLE = [
  { name: "a translation left without its texts", body: refusal("translationIncomplete", "translationIncomplete"), says: "EN ist unter der gemeinsamen Adresse online und braucht seine übersetzten Texte.", fix: "Die Texte behalten oder ausfüllen." },
  { name: "empty optional translated fields", body: refusal("translationFieldsEmpty", "translationIncomplete"), says: "In EN sind übersetzte Felder leer.", fix: "Die leeren Felder in EN ausfüllen." },
  { name: "a language without a slug", body: refusal(undefined, "ownSlugMissing"), says: "In EN hat der Eintrag keine Adresse.", fix: "Die Adresse in EN eintragen." },
  { name: "an empty required field of another language", body: UNTITLED, says: "Pflichtfeld ist leer: Titel (EN)", fix: "EN in einem neuen Tab öffnen" },
];

async function answer(page: Page, id: string, body: unknown): Promise<void> {
  await page.route((url) => url.pathname === `/api/pages/${id}`, (route) => (route.request().method() === "PATCH" ? route.fulfill({ status: 400, json: body }) : route.fallback()));
}

for (const state of SINGLE) {
  test(`a refused publish says in the admin's words that it is ${state.name}`, async ({ page, adminApi }) => {
    const id = idOf(await adminApi.call("POST", "/pages", { locale: "de", slug: "sprache-abgelehnt", title: "Sprache abgelehnt", status: "draft", body: [] }));
    try {
      await answer(page, id, state.body);
      await page.goto(`/admin/pages/${id}?locale=de`);
      await chooseOption(page, page.getByRole("combobox", { name: "Status" }), "Veröffentlicht");
      await saveButton(page).click();
      const notice = page.locator(".editor__error");
      await expect(notice).toContainText(state.says);
      await expect(notice).toContainText(state.fix);
    } finally {
      await adminApi.raw("DELETE", `/pages/${id}`);
    }
  });
}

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
    await expect(result).not.toContainText(SENTENCE);
  } finally {
    for (const id of ids) await adminApi.raw("DELETE", `/pages/${id}`);
  }
});
