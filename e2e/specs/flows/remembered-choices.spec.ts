import { idOf } from "../../support/api.ts";
import { ADMIN_STATE } from "../../support/env.ts";
import { expect, test } from "../../support/fixtures.ts";
import { chooseOption } from "../../support/select.ts";

const PAGE_SIZE = "kestrel-list-per-page";

test.use({ storageState: ADMIN_STATE });

test("a list shows the default page size when its remembered one is deleted or unusable, and remembers only a chosen one", async ({ page, context, adminApi, baseURL }) => {
  const ids: string[] = [];
  for (const slug of ["merken-eins", "merken-zwei"]) ids.push(idOf(await adminApi.call("POST", "/blog", { locale: "de", slug, title: slug, status: "draft", body: [] })));
  const remembered = async () => (await context.cookies()).find((cookie) => cookie.name === PAGE_SIZE)?.value;
  const size = page.getByRole("combobox", { name: "Pro Seite" });
  const rows = page.getByRole("row");
  const openList = async (): Promise<void> => {
    await page.getByRole("link", { name: "Übersicht" }).first().click();
    await expect(page).toHaveURL(/\/admin$/);
    await page.getByRole("navigation").getByRole("link", { name: "Blog" }).click();
    await expect(size).toBeVisible();
  };
  try {
    await page.goto("/admin/blog");
    await chooseOption(page, size, "50");
    await expect.poll(remembered).toBe("50");
    await openList();
    await expect(size).toHaveText("50");
    const all = await rows.count();
    expect(all).toBeGreaterThan(3);

    await context.clearCookies({ name: PAGE_SIZE });
    await expect(size).toHaveText("25");
    await openList();
    await expect(size).toHaveText("25");
    await expect(rows).toHaveCount(all);
    expect(await remembered()).toBeUndefined();

    for (const unusable of ["1", "37", "viele"]) {
      await context.addCookies([{ name: PAGE_SIZE, value: unusable, url: baseURL ?? "" }]);
      await page.goto("/admin/blog");
      await expect(size).toHaveText("25");
      await expect(rows).toHaveCount(all);
      expect(await remembered()).toBe(unusable);
    }
  } finally {
    for (const id of ids) await adminApi.call("DELETE", `/blog/${id}`);
  }
});

test("the editor keeps its language and its preview when the browser's cookies are deleted while it is open", async ({ page, context, seed }) => {
  const errors: string[] = [];
  page.on("pageerror", (error) => errors.push(error.message));
  await page.goto(`/admin/pages/${seed.about}?locale=de`);
  const preview = page.getByRole("button", { name: "Mobil", exact: true });
  await expect(page.getByRole("button", { name: "Gespeichert" }).first()).toBeVisible();
  await expect(preview).toBeVisible();
  await preview.click();
  await expect.poll(async () => (await context.cookies()).some((cookie) => cookie.name === "kestrel-preview-viewport")).toBe(true);

  await context.clearCookies({ name: /^kestrel-/ });
  await expect(preview).toHaveAttribute("aria-pressed", "false");
  await expect(page.getByRole("button", { name: "Gespeichert" }).first()).toBeVisible();
  expect(errors).toEqual([]);
  expect((await context.cookies()).map((cookie) => cookie.name).filter((name) => name.startsWith("kestrel-"))).toEqual([]);
});
