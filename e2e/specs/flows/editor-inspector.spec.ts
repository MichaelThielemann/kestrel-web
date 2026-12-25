import type { Locator, Page } from "@playwright/test";
import type { Api } from "../../support/api.ts";
import { idOf } from "../../support/api.ts";
import { saveButton, treeBlock } from "../../support/editor.ts";
import { ADMIN_STATE } from "../../support/env.ts";
import { expect, test } from "../../support/fixtures.ts";

test.use({ storageState: ADMIN_STATE });

let counter = 0;

async function openPage(page: Page, adminApi: Api, body: readonly Record<string, unknown>[]): Promise<void> {
  counter += 1;
  const slug = `inspector-${String(counter)}-${String(Date.now())}`;
  const id = idOf(await adminApi.write("POST", "/pages", { locale: "de", slug, title: slug, status: "draft", body }));
  await page.goto(`/admin/pages/${id}?locale=de`);
}

async function boxOf(target: Locator) {
  await expect(target).toBeVisible();
  const box = await target.boundingBox();
  if (box === null) throw new Error("the element has no box");
  return { ...box, bottom: box.y + box.height };
}

const rows = Array.from({ length: 14 }, (_, n) => ({ title: `Zeile ${String(n + 1)}` }));

for (const size of [{ width: 1440, height: 600 }, { width: 1100, height: 600 }, { width: 390, height: 700 }]) {
  test(`the head and the actions of the selected block stay while its fields scroll at ${String(size.width)} px`, async ({ page, adminApi }) => {
    await page.setViewportSize(size);
    await openPage(page, adminApi, [{ id: "l1", type: "lists", props: { first: rows, second: [] } }]);
    await treeBlock(page, "Zwei Listen").click();

    const title = page.locator(".block-fields__title");
    const toolbar = page.locator(".block-fields-toolbar");
    const last = page.locator(".block-fields .ui-repeater__add").last();
    await expect(toolbar).toBeVisible();
    const before = { title: await boxOf(title), toolbar: await boxOf(toolbar) };

    await last.scrollIntoViewIfNeeded();
    await expect(last).toBeInViewport();
    if (size.width > 640) expect({ title: await boxOf(title), toolbar: await boxOf(toolbar) }).toEqual(before);
    else await expect(title).toBeInViewport();

    const actions = await boxOf(toolbar);
    await last.focus();
    for (let steps = 0; steps < 80; steps += 1) {
      await page.keyboard.press("Shift+Tab");
      const focused = page.locator(".block-fields__body :focus");
      if (await focused.count() === 0) break;
      expect((await boxOf(focused)).y, `focus step ${String(steps)}`).toBeGreaterThanOrEqual(actions.bottom);
    }
  });
}

async function positions(page: Page): Promise<string[]> {
  return page.locator(".editor3__fields").locator(".ui-field, .ui-fieldset, .locale-bar__item, .field-media-zone").evaluateAll((all) => all.map((element) => {
    const box = element.getBoundingClientRect();
    return `${String(Math.round(box.x))} ${String(Math.round(box.y))} ${String(Math.round(box.width))}x${String(Math.round(box.height))}`;
  }));
}

test("nothing in the right column moves while the entry saves", async ({ page, adminApi }) => {
  await openPage(page, adminApi, []);
  const title = page.getByRole("textbox", { name: "Titel", exact: true });
  await title.fill(`${await title.inputValue()} neu`);
  await expect(page.locator(".field-media-zone").first()).toBeVisible();
  const before = await positions(page);

  let release = () => {};
  const held = new Promise<void>((resolve) => { release = resolve; });
  await page.route(/\/api\/pages\/[^/]+$/, async (route) => {
    if (route.request().method() === "GET") return route.continue();
    await held;
    await route.continue();
  });
  await saveButton(page).click();
  await expect(saveButton(page)).toHaveAttribute("aria-busy", "true");
  expect(await positions(page)).toEqual(before);
  release();
  await expect(saveButton(page)).toHaveText("Gespeichert");
  expect(await positions(page)).toEqual(before);
});
