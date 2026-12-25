import type { Page } from "@playwright/test";
import { idOf } from "../../support/api.ts";
import { ADMIN_STATE } from "../../support/env.ts";
import { expect, test } from "../../support/fixtures.ts";
import { headerAction } from "../../support/header.ts";
import { purgeTrashed } from "../../support/trash.ts";

test.use({ storageState: ADMIN_STATE });

const body = [{ id: "t1", type: "prose", props: { body: "<p>Text im Papierkorb.</p>" } }];

async function openTrash(page: Page): Promise<void> {
  await page.goto("/admin/pages?locale=de&trash=1");
  await expect(page.getByRole("heading", { name: "Papierkorb" })).toBeVisible();
}

test("deleting a page moves it to the trash, takes it from visitors, and restoring it brings it back under the same id and address", async ({ page, adminApi, visitor }) => {
  const id = idOf(await adminApi.call("POST", "/pages", { locale: "de", slug: "papierkorb-seite", title: "Papierkorb Seite", status: "published", body }));
  try {
    await page.goto(`/admin/pages/${id}?locale=de`);
    await headerAction(page, "Löschen");
    const dialog = page.getByRole("dialog", { name: /löschen/i });
    await expect(dialog).toContainText("Papierkorb");
    await expect(dialog).not.toContainText("nicht rückgängig");
    await dialog.getByRole("button", { name: "Löschen", exact: true }).click();
    await expect(page).toHaveURL(/\/admin\/pages(\?|$)/);

    expect((await visitor.get("/papierkorb-seite")).status()).toBe(404);
    expect((await adminApi.raw("GET", `/admin/pages/${id}?locale=de`)).status).toBe(404);

    await openTrash(page);
    const row = page.getByRole("row", { name: /Papierkorb Seite/ });
    await expect(row).toBeVisible();
    await page.getByRole("checkbox", { name: "Papierkorb Seite auswählen" }).check();
    await page.getByRole("button", { name: "Wiederherstellen", exact: true }).click();
    const confirm = page.getByRole("dialog", { name: "„Papierkorb Seite“ wiederherstellen?" });
    await expect(confirm).toContainText("wieder öffentlich");
    expect((await adminApi.raw("GET", `/admin/pages/${id}?locale=de`)).status).toBe(404);
    await confirm.getByRole("button", { name: "Wiederherstellen", exact: true }).click();
    await expect(page.getByRole("row", { name: /Papierkorb Seite/ })).toHaveCount(0);

    const restored = await adminApi.call("GET", `/admin/pages/${id}?locale=de`);
    expect(restored.id).toBe(id);
    expect(restored.slug).toBe("papierkorb-seite");
    await expect.poll(async () => (await visitor.get("/papierkorb-seite")).status()).toBe(200);
  } finally {
    await adminApi.raw("DELETE", `/pages/${id}`);
  }
});

test("restoring a page whose address is taken again names the reason, keeps the page in the trash, and deleting it for good asks first", async ({ page, adminApi }) => {
  const first = idOf(await adminApi.call("POST", "/pages", { locale: "de", slug: "vergebene-adresse", title: "Erste Seite", status: "published", body }));
  let second = "";
  try {
    expect((await adminApi.raw("DELETE", `/pages/${first}`)).status).toBeLessThan(300);
    second = idOf(await adminApi.call("POST", "/pages", { locale: "de", slug: "vergebene-adresse", title: "Zweite Seite", status: "published", body }));

    await openTrash(page);
    await page.getByRole("checkbox", { name: "Erste Seite auswählen" }).check();
    await page.getByRole("button", { name: "Wiederherstellen", exact: true }).click();
    const refusal = page.getByRole("dialog", { name: "Es wurde nichts wiederhergestellt" });
    await expect(refusal).toContainText("Erste Seite");
    await expect(refusal).toContainText("Adresse");
    await expect(refusal.getByRole("link", { name: /Zweite Seite/ })).toHaveAttribute("href", new RegExp(`/admin/pages/${second}`));
    await refusal.getByRole("button", { name: "Schließen" }).last().click();
    await expect(page.getByRole("row", { name: /Erste Seite/ })).toBeVisible();
    expect((await adminApi.raw("GET", `/admin/pages/${first}?locale=de`)).status).toBe(404);

    await page.getByRole("checkbox", { name: "Erste Seite auswählen" }).check();
    await page.getByRole("button", { name: "Endgültig löschen", exact: true }).first().click();
    const confirm = page.getByRole("dialog", { name: /endgültig löschen/ });
    await expect(confirm).toContainText("Das lässt sich nicht rückgängig machen.");
    await confirm.getByRole("button", { name: "Abbrechen" }).click();
    await expect(page.getByRole("row", { name: /Erste Seite/ })).toBeVisible();
    await page.getByRole("button", { name: "Endgültig löschen", exact: true }).first().click();
    await page.getByRole("dialog", { name: /endgültig löschen/ }).getByRole("button", { name: "Endgültig löschen", exact: true }).click();
    await expect(page.getByRole("row", { name: /Erste Seite/ })).toHaveCount(0);
  } finally {
    if (second !== "") await adminApi.raw("DELETE", `/pages/${second}`);
  }
});

test("a trash with more entries than fit keeps the way back, the actions, the column head and the pager in view", async ({ page, adminApi }) => {
  const ids: string[] = [];
  try {
    for (let n = 1; n <= 30; n += 1) {
      const id = idOf(await adminApi.call("POST", "/pages", { locale: "de", slug: `papierkorb-viele-${n}`, title: `Eintrag ${n}`, status: "draft", body }));
      ids.push(id);
      expect((await adminApi.raw("DELETE", `/pages/${id}`)).status).toBeLessThan(300);
    }

    for (const viewport of [{ width: 1440, height: 900 }, { width: 390, height: 844 }]) {
      await page.setViewportSize(viewport);
      await openTrash(page);
      const last = page.getByRole("checkbox", { name: /^Eintrag \d+ auswählen$/ }).last();
      await last.check();
      await expect(last).toBeInViewport();
      await expect(page.getByRole("heading", { name: "Papierkorb" })).toBeInViewport({ ratio: 1 });
      await expect(page.getByRole("button", { name: "Wiederherstellen", exact: true })).toBeInViewport({ ratio: 1 });
      await expect(page.getByRole("checkbox", { name: "Alle auf dieser Seite auswählen" })).toBeInViewport({ ratio: 1 });
      await expect(page.locator(".list__pager")).toBeInViewport({ ratio: 1 });
    }
  } finally {
    await purgeTrashed(adminApi, ids);
  }
});
