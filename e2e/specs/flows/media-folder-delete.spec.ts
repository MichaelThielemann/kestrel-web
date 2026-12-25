import type { Locator, Page } from "@playwright/test";
import { idOf, isRecord } from "../../support/api.ts";
import { violations } from "../../support/axe.ts";
import { ADMIN_STATE } from "../../support/env.ts";
import { expect, test } from "../../support/fixtures.ts";
import { blankPng } from "../../support/png.ts";

test.use({ storageState: ADMIN_STATE });

const NARROW = { width: 390, height: 844 };

async function withoutTrash(page: Page): Promise<void> {
  await page.route(/\/api\/admin\/schema(\?|$)/, async (route) => {
    const answer = await route.fetch();
    const schema: unknown = await answer.json();
    if (!isRecord(schema)) throw new Error("the admin schema is not an object");
    const { mediaTrash: _trash, ...rest } = schema;
    await route.fulfill({ response: answer, json: rest });
  });
}

async function askDelete(page: Page, names: string[]): Promise<Locator> {
  await page.goto("/admin/media");
  for (const name of names) await page.getByRole("checkbox", { name: `${name} auswählen`, exact: true }).check();
  await page.getByRole("toolbar").getByRole("button", { name: "Löschen", exact: true }).click();
  return page.getByRole("dialog");
}

test("a final delete of a folder names its files next to the choice, keeps them without the tick and takes them with it", async ({ page, adminApi }) => {
  const kept: string[] = [];
  for (const [name, folder] of [["mappe-1.png", "mappe"], ["mappe-2.png", "mappe"], ["mappe-3.png", "mappe/alt"]] as const) kept.push(idOf(await adminApi.upload(name, blankPng(20, 20), folder)));
  const status = async (): Promise<number[]> => Promise.all(kept.map(async (id) => (await adminApi.raw("GET", `/media/${id}`)).status));
  await withoutTrash(page);
  await page.setViewportSize(NARROW);

  const dialog = await askDelete(page, ["mappe"]);
  const tick = dialog.getByRole("checkbox", { name: "Auch den Inhalt des Ordners löschen (3 Dateien)" });
  await expect(tick).toBeInViewport({ ratio: 1 });
  await expect(tick).toHaveAccessibleDescription("Ohne Häkchen bleibt der Ordner mit seinem Inhalt erhalten.");
  const confirm = dialog.getByRole("button", { name: "1 Ordner endgültig löschen", exact: true });
  await expect(confirm).toBeEnabled();
  expect(await violations(page)).toEqual([]);
  await confirm.click();
  await expect(dialog.getByText("Der Ordner enthält noch Dateien oder Ordner.")).toBeVisible();
  expect(await status()).toEqual([200, 200, 200]);
  await dialog.getByRole("button", { name: "Schließen" }).last().click();

  await askDelete(page, ["mappe"]);
  await tick.check();
  await confirm.click();
  await expect(dialog).toBeHidden();
  expect(await status()).toEqual([404, 404, 404]);
});

test("moving a folder to the trash says that its files go along, and they can be brought back", async ({ page, adminApi }) => {
  const inside = [idOf(await adminApi.upload("ordner-1.png", blankPng(20, 20), "ordner")), idOf(await adminApi.upload("ordner-2.png", blankPng(20, 20), "ordner/tief"))];
  await adminApi.call("POST", "/pages", { locale: "de", slug: "ordner-bild", title: "Bild aus dem Ordner", status: "draft", body: [{ id: "b1", type: "image", props: { image: inside[1], alt: "Ein Bild" } }] });

  const dialog = await askDelete(page, ["ordner"]);
  await expect(dialog.getByText("Der Inhalt des Ordners kommt mit in den Papierkorb (2 Dateien).")).toBeVisible();
  await expect(dialog.getByRole("link", { name: "Bild aus dem Ordner" })).toBeVisible();
  expect(await violations(page)).toEqual([]);
  await dialog.getByRole("button", { name: "Löschen", exact: true }).click();
  const toast = page.locator(".ui-toasts").getByText("1 Element in den Papierkorb verschoben, dazu 2 Dateien aus Ordnern");
  await expect(toast).toBeVisible();
  expect((await adminApi.raw("GET", `/media/${inside[0]}`)).status).toBe(404);

  await page.locator(".ui-toasts").getByRole("button", { name: "Rückgängig" }).click();
  await expect(page.getByRole("checkbox", { name: "ordner auswählen", exact: true })).toBeVisible();
  for (const [n, folder] of ["ordner", "ordner/tief"].entries()) expect((await adminApi.call("GET", `/media/${inside[n]}`)).folder).toBe(folder);
});
