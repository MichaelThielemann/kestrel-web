import { idOf, isRecord } from "../../support/api.ts";
import { save } from "../../support/editor.ts";
import { ADMIN_STATE } from "../../support/env.ts";
import { expect, test } from "../../support/fixtures.ts";

test.use({ storageState: ADMIN_STATE });

test("a select field takes the keyboard like a native one and stores the value it ends on", async ({ page, adminApi }) => {
  const id = idOf(await adminApi.call("POST", "/pages", { locale: "de", slug: "auswahl-tastatur", title: "Auswahl Tastatur", status: "draft" }));
  try {
    await page.goto(`/admin/pages/${id}?locale=de`);
    const status = page.getByRole("combobox", { name: "Status" });
    const option = (name: string) => page.getByRole("option", { name, exact: true });
    await expect(status).toHaveText("Entwurf");

    await status.focus();
    await page.keyboard.press("ArrowDown");
    await expect(page.getByRole("listbox")).toBeVisible();
    await expect(option("Entwurf")).toBeFocused();
    await page.keyboard.press("End");
    await expect(option("Veröffentlicht")).toBeFocused();
    await page.keyboard.press("Home");
    await expect(option("Entwurf")).toBeFocused();
    await page.keyboard.type("fe");
    await expect(option("Fertig")).toBeFocused();

    await page.keyboard.press("Escape");
    await expect(page.getByRole("listbox")).toHaveCount(0);
    await expect(status).toBeFocused();
    await expect(status).toHaveText("Entwurf");
    await expect(page.getByRole("button", { name: "Speichern" })).toBeDisabled();

    await page.keyboard.press("Space");
    await page.keyboard.press("ArrowDown");
    await expect(option("Fertig")).toBeFocused();
    await page.keyboard.press("Space");
    await expect(page.getByRole("listbox")).toHaveCount(0);
    await expect(status).toHaveText("Fertig");

    await page.keyboard.press("Enter");
    await page.keyboard.press("ArrowDown");
    await expect(option("Veröffentlicht")).toBeFocused();
    await page.keyboard.press("Tab");
    await expect(page.getByRole("listbox")).toHaveCount(0);
    await expect(status).toHaveText("Veröffentlicht");
    await expect(status).not.toBeFocused();

    const sent: unknown = (await save(page)).request().postDataJSON();
    expect(isRecord(sent) ? sent.status : null).toBe("published");
  } finally {
    await adminApi.raw("DELETE", `/pages/${id}`);
  }
});

test("on a phone the select list spans the viewport width and stays inside it", async ({ page, seed }) => {
  await page.setViewportSize({ width: 390, height: 800 });
  await page.goto(`/admin/pages/${seed.about}?locale=de`);
  await page.getByRole("button", { name: "Bearbeiten" }).click();
  await page.getByRole("combobox", { name: "Status" }).click();
  const listbox = page.getByRole("listbox");
  await expect(listbox).toBeVisible();
  const box = await listbox.boundingBox();
  expect(box).not.toBeNull();
  if (box !== null) {
    expect(box.x).toBeGreaterThanOrEqual(0);
    expect(box.x + box.width).toBeLessThanOrEqual(390);
    expect(box.width).toBeGreaterThanOrEqual(300);
  }
  await expect(page.getByRole("option", { name: "Entwurf", exact: true })).toBeInViewport();
});
