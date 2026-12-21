import { idOf, isRecord, until } from "../../support/api.ts";
import { violations } from "../../support/axe.ts";
import { ADMIN_STATE } from "../../support/env.ts";
import { expect, test } from "../../support/fixtures.ts";
import { gradientPng } from "../../support/png.ts";

test.use({ storageState: ADMIN_STATE });

test("the media viewer replaces a file after a warning, keeps its URL, refuses another type and revalidates the original", async ({ page, adminApi, visitor }) => {
  const id = idOf(await adminApi.upload("ersetzen.png", gradientPng(1200, 700, [30, 90, 200], [240, 240, 240])));
  await until("the variants of ersetzen.png", async () => {
    const item = await adminApi.call("GET", `/media/${id}`);
    return Array.isArray(item.variants) && item.variants.length > 0 && item.variants.every((variant) => isRecord(variant) && variant.state === "done");
  });
  await adminApi.call("POST", "/pages", { locale: "de", slug: "bild-ersetzen", title: "Bild ersetzen", status: "published", body: [{ id: "r1", type: "image", props: { image: id, alt: "Ein Verlauf" } }] });
  await expect.poll(async () => (await visitor.get("/bild-ersetzen")).status(), { timeout: 60_000 }).toBe(200);
  const stored = await adminApi.call("GET", `/media/${id}`);
  const path = String(stored.path);

  await page.goto("/admin/media");
  await page.getByRole("button", { name: /^ersetzen\.png/ }).dblclick();
  const viewer = page.getByRole("dialog", { name: "ersetzen.png" });
  await viewer.getByRole("button", { name: "Datei ersetzen" }).click();
  const dialog = page.getByRole("dialog", { name: "Datei ersetzen" }).last();
  await expect(dialog.getByText("endgültig überschrieben")).toBeVisible();
  await expect(dialog.getByText("Die alte Datei wird aus dem Medienspeicher gelöscht.")).toBeVisible();
  await expect(dialog.getByText("Die neue Datei muss denselben Dateityp haben (PNG).")).toBeVisible();
  const confirm = dialog.getByRole("button", { name: "Datei ersetzen" });
  await expect(confirm).toBeDisabled();
  expect(await violations(page)).toEqual([]);

  await dialog.locator('input[type="file"]').setInputFiles({ name: "doc.pdf", mimeType: "application/pdf", buffer: Buffer.from("%PDF-1.4\n%%EOF\n") });
  await expect(dialog.getByText("doc.pdf")).toBeVisible();
  const mismatch = dialog.locator('[data-test="media-replace-error"]');
  await expect(mismatch).toHaveText("Die neue Fassung sollte denselben Dateityp haben (PNG). Ein anderer Typ wird beim Senden abgelehnt.");
  await expect(confirm).toBeEnabled();
  expect(await violations(page)).toEqual([]);

  await dialog.locator('input[type="file"]').setInputFiles({ name: "falsch.png", mimeType: "image/png", buffer: Buffer.from("%PDF-1.4\n%%EOF\n") });
  await expect(mismatch).toHaveCount(0);
  await confirm.click();
  await expect(mismatch).toHaveText("Die neue Fassung muss denselben Dateityp haben (PNG). Der Inhalt von falsch.png ist kein PNG.");
  await expect(confirm).toBeDisabled();
  expect(Number((await adminApi.call("GET", `/media/${id}`)).width)).toBe(1200);

  await dialog.locator('input[type="file"]').setInputFiles({ name: "neu.png", mimeType: "image/png", buffer: gradientPng(800, 400, [200, 60, 60], [250, 250, 250]) });
  await confirm.click();
  await expect(dialog).toBeHidden();
  await expect(page.getByRole("status").filter({ hasText: "Datei ersetzt. Die Bildgrößen werden neu berechnet." })).toHaveCount(1);

  const replaced = await adminApi.call("GET", `/media/${id}`);
  expect(replaced).toMatchObject({ id, path, filename: "ersetzen.png", width: 800, height: 400 });
  expect(Number(replaced.updatedAt)).toBeGreaterThan(Number(stored.updatedAt));

  const first = await visitor.get(path);
  expect(first.status()).toBe(200);
  expect(first.headers()["cache-control"]).toContain("no-cache");
  const etag = first.headers().etag ?? "";
  expect(etag).not.toBe("");
  expect((await visitor.get(path, { headers: { "if-none-match": etag } })).status()).toBe(304);

  await until("the variants to render from the new file", async () => {
    const item = await adminApi.call("GET", `/media/${id}`);
    const variants = Array.isArray(item.variants) ? item.variants : [];
    return variants.length > 0 && variants.every((variant) => isRecord(variant) && variant.state === "done" && String(variant.path).includes("?v="));
  });
  await expect.poll(async () => (await visitor.get("/bild-ersetzen")).text(), { timeout: 60_000 }).toMatch(/variants\/[a-z0-9-]+\.[a-z]+\?v=/);
});
