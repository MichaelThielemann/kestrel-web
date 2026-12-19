import { ADMIN_STATE } from "../../support/env.ts";
import { treeBlock } from "../../support/editor.ts";
import { expect, test } from "../../support/fixtures.ts";

test.use({ storageState: ADMIN_STATE });

test("the toolbar is one row in the narrow inspector, keeps the common formats in view and offers the rest behind Mehr", async ({ page, seed }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto(`/admin/pages/${seed.about}?locale=de`);
  await treeBlock(page, "Fließtext").click();
  const toolbar = page.locator(".ui-rt-toolbar");
  await expect(toolbar).toBeVisible();

  const inline = toolbar.locator(".ui-rt-toolbar__strip > button:not([data-overflow])");
  await expect(inline).toHaveCount(5);
  const tops = await toolbar.locator(".ui-rt-toolbar__row > *:not([hidden])").evaluateAll((nodes) => nodes.map((node) => { const box = node.getBoundingClientRect(); return Math.round(box.top + box.height / 2); }));
  expect(new Set(tops).size).toBe(1);
  const row = await toolbar.locator(".ui-rt-toolbar__row").evaluate((node) => ({ scroll: node.scrollWidth, client: node.clientWidth }));
  expect(row.scroll).toBeLessThanOrEqual(row.client);

  await page.getByRole("button", { name: "Weitere Formatierungen" }).click();
  for (const name of ["Unterstrichen", "Durchgestrichen", "Blockzitat", "Horizontale Linie", "Formatierung löschen", "Interner Link"]) {
    await expect(page.getByRole("menuitemcheckbox", { name }).or(page.getByRole("menuitem", { name }))).toBeVisible();
  }
});

test("a format from the Mehr menu applies to the selection and shows as checked afterwards", async ({ page, seed }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto(`/admin/pages/${seed.about}?locale=de`);
  await treeBlock(page, "Fließtext").click();
  const editor = page.locator(".ProseMirror");
  await editor.click();
  await page.keyboard.press("ControlOrMeta+a");
  await page.getByRole("button", { name: "Weitere Formatierungen" }).click();
  await page.getByRole("menuitemcheckbox", { name: "Durchgestrichen" }).click();
  await expect(editor.locator("s")).toHaveCount(1);
  await page.getByRole("button", { name: "Weitere Formatierungen" }).click();
  await expect(page.getByRole("menuitemcheckbox", { name: "Durchgestrichen" })).toHaveAttribute("aria-checked", "true");
});

test("the shortcut of a format that sits behind Mehr still works and the word count follows the text", async ({ page, seed }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto(`/admin/pages/${seed.about}?locale=de`);
  await treeBlock(page, "Fließtext").click();
  const editor = page.locator(".ProseMirror");
  const count = page.locator(".ui-richtext__count");
  await expect(count).toHaveText("3 Wörter");
  await editor.click();
  await page.keyboard.press("ControlOrMeta+a");
  await page.keyboard.press("ControlOrMeta+u");
  await expect(editor.locator("u")).toHaveCount(1);
  await editor.click();
  await page.keyboard.press("ControlOrMeta+End");
  await page.keyboard.type(" und mehr");
  await expect(count).toHaveText("5 Wörter");
});

test("with room for it the internal link button stays in the row and reports its panel", async ({ page, seed }) => {
  await page.setViewportSize({ width: 2400, height: 900 });
  await page.goto(`/admin/pages/${seed.about}?locale=de`);
  await treeBlock(page, "Fließtext").click();
  const wide = page.locator(".ui-richtext").first();
  await wide.evaluate((node) => { node.style.width = "640px"; node.style.maxWidth = "none"; });
  await expect.poll(async () => (await wide.boundingBox())?.width ?? 0).toBeGreaterThan(600);

  await expect(page.getByRole("button", { name: "Weitere Formatierungen" })).toHaveCount(0);
  const internal = page.getByRole("button", { name: "Interner Link" });
  await expect(internal).toHaveAttribute("aria-expanded", "false");
  await expect(internal).toHaveAttribute("aria-pressed", "false");
  await internal.click();
  const panel = page.getByRole("group", { name: "Interner Link" });
  await expect(panel).toBeVisible();
  await expect(internal).toHaveAttribute("aria-expanded", "true");
  await expect(internal).toHaveAttribute("aria-controls", (await panel.getAttribute("id")) ?? "");
});

test("while the internal link panel is open behind Mehr, the menu button shows as pressed and the panel carries a title", async ({ page, seed }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto(`/admin/pages/${seed.about}?locale=de`);
  await treeBlock(page, "Fließtext").click();
  const more = page.getByRole("button", { name: "Weitere Formatierungen" });
  await more.click();
  await page.getByRole("menuitemcheckbox", { name: "Interner Link" }).click();
  await expect(page.locator(".ui-rt-toolbar__link-title")).toHaveText("Interner Link");
  await expect(more).toHaveClass(/rt-on/);
});
