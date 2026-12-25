import type { Page } from "@playwright/test";
import { idOf } from "../../support/api.ts";
import { ADMIN_STATE } from "../../support/env.ts";
import { expect, test } from "../../support/fixtures.ts";

test.use({ storageState: ADMIN_STATE });

async function chosenIsInView(page: Page): Promise<void> {
  const list = page.getByRole("listbox");
  await expect(list).toBeVisible();
  await expect.poll(() => list.evaluate((el) => {
    const option = el.querySelector('[aria-selected="true"]');
    if (option === null) return "no chosen option";
    const frame = el.getBoundingClientRect();
    const box = option.getBoundingClientRect();
    return box.top >= frame.top - 1 && box.bottom <= frame.bottom + 1 ? "in view" : "cut off";
  })).toBe("in view");
}

test("a long list with wrapping titles opens at its chosen entry, single and multi select, at both widths", async ({ page, adminApi }) => {
  const created: string[] = [];
  const add = async (slug: string, title: string, body: unknown[] = []): Promise<string> => {
    const id = idOf(await adminApi.call("POST", "/pages", { locale: "de", slug, title, status: "draft", body }));
    created.push(id);
    return id;
  };
  try {
    const chosen = await add("gewaehlter-eintrag", "Gewählter Eintrag");
    for (let n = 1; n <= 12; n += 1) {
      await add(`langer-titel-${String(n)}`, `Projektdokumentation und Baustellentagebuch für den dritten Bauabschnitt einschließlich aller Nachträge und Genehmigungen ${String(n)}`);
    }
    const editor = await add("liste-oeffnet-am-eintrag", "Liste öffnet am Eintrag", [{ id: "f1", type: "fields", props: { page: chosen, pages: [chosen] } }]);
    for (const width of [1440, 390]) {
      await page.setViewportSize({ width, height: 900 });
      await page.goto(`/admin/pages/${editor}?locale=de`);
      if (width < 700) await page.getByRole("button", { name: "Struktur", exact: true }).click();
      await page.locator(".block-tree__node-label").filter({ hasText: "Alle Feldarten" }).first().click();
      for (const name of [/^Seite(\s|$)/, /^Seiten(\s|$)/]) {
        await page.locator(".ui-field").filter({ has: page.locator(".ui-field__label", { hasText: name }) }).locator(".ui-combobox__trigger").click();
        await chosenIsInView(page);
        await page.keyboard.press("Escape");
        await expect(page.getByRole("listbox")).toHaveCount(0);
      }
    }
  } finally {
    for (const id of created) await adminApi.raw("DELETE", `/pages/${id}`);
  }
});
