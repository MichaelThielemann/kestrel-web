import type { Route } from "@playwright/test";
import { idOf, isRecord } from "../../support/api.ts";
import { save, treeBlock } from "../../support/editor.ts";
import { ADMIN_STATE } from "../../support/env.ts";
import { expect, test } from "../../support/fixtures.ts";
import { gradientPng } from "../../support/png.ts";

test.use({ storageState: ADMIN_STATE });

test("an upload into a block goes on while another block is chosen and is stored in the block it was started in", async ({ page, adminApi }) => {
  const id = idOf(await adminApi.call("POST", "/pages", { locale: "de", slug: "hochladen-nebenbei", title: "Hochladen nebenbei", status: "draft", body: [{ id: "h1", type: "hero", props: { heading: "Kopf" } }, { id: "p1", type: "prose", props: { body: "<p>Darunter</p>" } }] }));
  const held: Route[] = [];
  await page.route("**/api/media", (route) => (route.request().method() === "POST" ? void held.push(route) : route.continue()));
  try {
    await page.goto(`/admin/pages/${id}?locale=de`);
    await treeBlock(page, "Hero").click();
    const field = page.locator('[data-field-key="image"]');
    await field.locator('input[type="file"]').setInputFiles({ name: "nebenbei.png", mimeType: "image/png", buffer: gradientPng(80, 40, [30, 90, 200], [240, 240, 240]) });
    await page.getByRole("dialog").getByRole("button", { name: /hochladen$/i }).click();
    await expect.poll(() => held.length).toBe(1);
    await expect(field.locator(".media-upload-row")).toContainText("nebenbei.png");

    await treeBlock(page, "Fließtext").click();
    await expect(field).toHaveCount(0);
    await treeBlock(page, "Hero").click();
    await expect(field.locator(".media-upload-row")).toContainText("nebenbei.png");
    await treeBlock(page, "Fließtext").click();

    const stored = page.waitForResponse((response) => response.request().method() === "POST" && new URL(response.url()).pathname === "/api/media");
    await held[0]!.continue();
    await stored;
    await treeBlock(page, "Hero").click();
    await expect(field.locator(".field-media__filename")).toHaveText("nebenbei.png");
    await expect(field.locator(".media-upload-row")).toHaveCount(0);

    await save(page);
    const record = await adminApi.call("GET", `/admin/pages/${id}?locale=de`);
    const blocks: unknown[] = Array.isArray(record.body) ? record.body : [];
    const hero = blocks[0];
    expect(isRecord(hero) && isRecord(hero.props) ? typeof hero.props.image : "").toBe("string");
  } finally {
    await adminApi.raw("DELETE", `/pages/${id}`);
  }
});
