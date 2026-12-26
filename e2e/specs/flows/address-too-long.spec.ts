import type { Api } from "../../support/api.ts";
import { idOf, isRecord } from "../../support/api.ts";
import { ADMIN_STATE } from "../../support/env.ts";
import { expect, test } from "../../support/fixtures.ts";
import { storeAddress } from "../../support/stored-values.ts";

test.use({ storageState: ADMIN_STATE });

const tooLong = (): string => `alt-${Date.now()}-${"sehr-lange-adresse-".repeat(14)}ende`;

let left: string | undefined;

test.afterEach(async ({ adminApi }) => {
  if (left !== undefined) await adminApi.call("DELETE", `/pages/${left}`);
  left = undefined;
});

async function publishedPage(adminApi: Api, slug: string): Promise<string> {
  left = idOf(await adminApi.call("POST", "/pages", { locale: "de", slug, title: "Alte Adresse", status: "published" }));
  return left;
}

async function change(adminApi: Api, id: string, body: Record<string, unknown>): Promise<void> {
  await adminApi.write("PATCH", `/pages/${id}`, { locale: "de", ...body });
}

async function germanStatus(adminApi: Api, id: string): Promise<Record<string, unknown>> {
  const { items } = await adminApi.call("GET", `/admin/publish-status/pages/${id}`);
  const entry: unknown = Array.isArray(items) ? items.find((candidate: unknown) => isRecord(candidate) && candidate.locale === "de") : undefined;
  if (!isRecord(entry)) throw new Error("no German status");
  return entry;
}

test("a page published again under an address the storage cannot hold is not online", async ({ page, adminApi }) => {
  const id = await publishedPage(adminApi, `kurz-${Date.now()}`);
  await change(adminApi, id, { status: "draft" });
  storeAddress(id, tooLong());
  await change(adminApi, id, { status: "published" });
  await expect.poll(() => germanStatus(adminApi, id)).toMatchObject({ state: "error", path: null, reason: "storage-name-too-long" });
  await page.goto(`/admin/pages/${id}?locale=de`);

  await expect(page.locator(".editor-status-pill")).toHaveAttribute("data-variant", "muted");
  await page.locator(".editor-status").click();
  const details = page.locator(".editor-status-details");
  await expect(details).toContainText("Die Seite ist nicht online.");
  await expect(details).not.toContainText("bisherige Fassung");
  await expect(page.locator(".editor-status-open")).toHaveCount(0);
  await page.getByRole("button", { name: "Zum Adressfeld" }).click();

  await expect(page.locator(".field-slug__input")).toBeFocused();
});

test("an earlier version stays linked at the address it is served at", async ({ page, adminApi }) => {
  const slug = `kurz-${Date.now()}`;
  const id = await publishedPage(adminApi, slug);
  storeAddress(id, tooLong());
  await change(adminApi, id, { title: "Alte Adresse neu" });
  await expect.poll(() => germanStatus(adminApi, id)).toMatchObject({ path: `/${slug}`, staleReason: "storage-name-too-long" });
  await page.goto(`/admin/pages/${id}?locale=de`);

  await expect(page.locator(".editor-status-pill")).toHaveAttribute("data-variant", "success");
  await expect(page.locator(".editor-status-open")).toHaveAttribute("href", new RegExp(`/${slug}$`));
  await page.locator(".editor-status").click();
  await expect(page.locator(".editor-status-details")).toContainText(`In der statischen Auslieferung bleibt die bisherige Fassung unter /${slug}.`);
});

test("no earlier version is named at an address a redirect rule covers", async ({ page, adminApi }) => {
  const slug = `kurz-${Date.now()}`;
  const id = await publishedPage(adminApi, slug);
  storeAddress(id, tooLong());
  await change(adminApi, id, { title: "Alte Adresse neu" });
  await adminApi.write("PUT", "/redirects", { rules: [{ from: `/${slug}`, to: "/ziel", status: "301" }] });
  try {
    await page.goto(`/admin/pages/${id}?locale=de`);
    await page.locator(".editor-status").click();

    const details = page.locator(".editor-status-details");
    await expect(details).toContainText("Zum Adressfeld");
    await expect(details).not.toContainText("bisherige Fassung");
    await expect(page.locator(".editor-status-pill")).toHaveAttribute("data-variant", "muted");
    await expect(page.locator(".editor-status-open")).toHaveCount(0);

    await page.goto("/admin/system?tab=delivery");
    const row = page.locator(".delivery-note li").filter({ has: page.locator(`a[href*="${id}"]`) });
    await expect(row).toContainText("sehr-lange-adresse");
    await expect(row).not.toContainText(`/${slug}`);
  } finally {
    await adminApi.write("PUT", "/redirects", { rules: [] });
  }
});
