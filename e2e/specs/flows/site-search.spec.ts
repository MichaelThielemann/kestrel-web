import type { Page } from "@playwright/test";
import { idOf, type Api } from "../../support/api.ts";
import { violations } from "../../support/axe.ts";
import { expect, test } from "../../support/fixtures.ts";
import { exportedPage, siteFile } from "../../support/site-export.ts";

const INDEX_DEADLINE_MS = 30_000;
const INDEX_FILE = "_search/de.json";
const TERM = "Quellbrunnen";

const indexed = (): string => siteFile(INDEX_FILE);

async function createPage(api: Api, slug: string, title: string, body: unknown[]): Promise<string> {
  return idOf(await api.call("POST", "/pages", { locale: "de", slug, title, status: "published", body }));
}

async function search(page: Page, term: string): Promise<void> {
  await page.goto("/suche");
  await page.getByRole("searchbox", { name: "Website durchsuchen" }).pressSequentially(term);
}

test("a published page is found by the site search, which sends no term anywhere, and is gone once it is withdrawn", async ({ adminApi, page }) => {
  const sent: string[] = [];
  page.on("request", (request) => sent.push(`${decodeURIComponent(request.url())} ${request.postData() ?? ""}`));
  const finder = await createPage(adminApi, "suche", "Suche", [{ id: "s1", type: "search", props: {} }]);
  const target = await createPage(adminApi, "wasserwerk", "Wasserwerk", [{ id: "w1", type: "prose", props: { body: `<p>Das Wasser kommt aus dem ${TERM}.</p>` } }]);
  try {
    await expect.poll(indexed, { timeout: INDEX_DEADLINE_MS }).toContain(TERM);
    await expect.poll(() => exportedPage("/suche"), { timeout: INDEX_DEADLINE_MS }).toContain("block-search");

    await search(page, TERM);
    await expect(page.locator(".block-search__count")).toHaveText(`1 Treffer für „${TERM}“`);
    expect(await violations(page)).toEqual([]);
    await page.locator(".block-search").getByRole("link", { name: "Wasserwerk" }).click();
    await expect(page).toHaveURL(/\/wasserwerk$/);
    await expect(page.locator("main")).toContainText(TERM);
    expect(sent.filter((request) => request.includes(TERM))).toEqual([]);
    expect(sent.some((request) => request.includes(`/${INDEX_FILE}`))).toBe(true);

    await page.goto(`/search-link#suche=${TERM}`);
    const field = page.getByRole("searchbox", { name: "Suchbegriff" });
    await expect(field).toHaveValue(TERM);
    const hit = page.getByRole("link", { name: "Wasserwerk" });
    await expect(hit).toBeVisible();
    await field.fill("Wasser");
    await expect(page).toHaveURL(/\/search-link#suche=Wasser$/);
    await hit.click();
    await expect(page).toHaveURL(/\/wasserwerk$/);
    await page.goBack();
    await expect(page).toHaveURL(/\/search-link#suche=Wasser$/);
    await expect(field).toHaveValue("Wasser");
    await field.fill("");
    await expect(page).toHaveURL(/\/search-link$/);
    expect(sent.filter((request) => request.includes(TERM))).toEqual([]);

    await adminApi.call("DELETE", `/pages/${target}`);
    await expect.poll(indexed, { timeout: INDEX_DEADLINE_MS }).not.toContain(TERM);
    await search(page, TERM);
    await expect(page.locator(".block-search__count")).toHaveText(`Keine Treffer für „${TERM}“`);
    expect(sent.filter((request) => request.includes(TERM))).toEqual([]);
  } finally {
    await adminApi.raw("DELETE", `/pages/${target}`);
    await adminApi.call("DELETE", `/pages/${finder}`);
  }
});
