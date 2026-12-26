import { idOf, isRecord, type Api } from "../../support/api.ts";
import { paste } from "../../support/clipboard.ts";
import { save, treeBlock } from "../../support/editor.ts";
import { ADMIN_STATE } from "../../support/env.ts";
import { expect, test } from "../../support/fixtures.ts";
import type { Page } from "@playwright/test";

test.use({ storageState: ADMIN_STATE });

async function storedProps(api: Api, id: string): Promise<Record<string, unknown>> {
  const { body } = await api.call("GET", `/admin/pages/${id}?locale=de`);
  const block: unknown = Array.isArray(body) ? body[0] : undefined;
  return isRecord(block) && isRecord(block.props) ? block.props : {};
}

const editorOf = (page: Page, name: string) => page.locator(`[data-field-key="${name}"] .ProseMirror`);

test("a numbered list keeps the number it starts at and its kind of numbering through a save and a reload", async ({ page, adminApi }) => {
  const id = idOf(await adminApi.call("POST", "/pages", { locale: "de", slug: "liste-ab-drei", title: "Liste", status: "draft", body: [{ id: "t1", type: "texts", props: { short: "<p>Kurz</p>" } }] }));
  await page.goto(`/admin/pages/${id}?locale=de`);
  await treeBlock(page, "Mehrere Texte").click();
  const [typed, pasted] = [editorOf(page, "first"), editorOf(page, "second")];
  await typed.click();
  await page.keyboard.type("3. Halle");
  await pasted.click();
  await paste(page, { html: "<ol start=\"2\" type=\"a\"><li><p>Tor</p></li></ol>", text: "b) Tor" });
  await save(page);
  await expect(page.locator("[data-test=\"editor-corrected\"]")).toHaveCount(0);
  const stored = await storedProps(adminApi, id);
  expect(stored.first).toBe("<ol start=\"3\"><li><p>Halle</p></li></ol>");
  expect(stored.second).toBe("<ol start=\"2\" type=\"a\"><li><p>Tor</p></li></ol>");
  await page.reload();
  await treeBlock(page, "Mehrere Texte").click();
  await expect(typed.locator("ol")).toHaveAttribute("start", "3");
  await expect(pasted.locator("ol")).toHaveAttribute("type", "a");
  await expect(pasted.locator("ol")).toHaveAttribute("start", "2");
  await expect(page.locator(".ui-richtext__loss")).toHaveCount(0);
  await pasted.locator("li").click();
  await page.keyboard.press("End");
  await page.keyboard.type(" neu");
  await save(page);
  expect((await storedProps(adminApi, id)).second).toBe("<ol start=\"2\" type=\"a\"><li><p>Tor neu</p></li></ol>");
});
