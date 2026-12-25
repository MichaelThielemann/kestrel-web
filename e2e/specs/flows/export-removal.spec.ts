import { existsSync } from "node:fs";
import type { Page } from "@playwright/test";
import { idOf, type Api } from "../../support/api.ts";
import { ADMIN_STATE, SITE_URL } from "../../support/env.ts";
import { expect, test } from "../../support/fixtures.ts";
import { exportedPage, pageFile, siteFile, sitemapLocs } from "../../support/site-export.ts";
import { headerAction } from "../../support/header.ts";

test.use({ storageState: ADMIN_STATE });

const DEADLINE_MS = 30_000;

interface Pair {
  target: string;
  linking: string;
  path: string;
  linkingPath: string;
}

async function publishedPair(api: Api, name: string): Promise<Pair> {
  const path = `/${name}-ziel`;
  const linkingPath = `/${name}-verweis`;
  const target = idOf(await api.call("POST", "/pages", { locale: "de", slug: `${name}-ziel`, title: `Ziel ${name}`, status: "published", body: [{ id: "z1", type: "prose", props: { body: `<p>Inhalt von ${name}.</p>` } }] }));
  const linking = idOf(await api.call("POST", "/pages", {
    locale: "de",
    slug: `${name}-verweis`,
    title: `Verweis ${name}`,
    status: "published",
    body: [{ id: "v1", type: "prose", props: { body: `<p>Mehr dazu unter <a href="kestrel:pages:${target}">dem Ziel</a>.</p>` } }],
  }));
  await expect.poll(() => exportedPage(linkingPath), { timeout: DEADLINE_MS }).toContain(`href="${path}"`);
  await expect.poll(() => exportedPage(path), { timeout: DEADLINE_MS }).toContain(`Inhalt von ${name}.`);
  await expect.poll(sitemapLocs, { timeout: DEADLINE_MS }).toContain(`${SITE_URL}${path}`);
  return { target, linking, path, linkingPath };
}

async function removePair(api: Api, pair: Pair): Promise<void> {
  for (const id of [pair.linking, pair.target]) await api.raw("DELETE", `/pages/${id}`);
  await expect.poll(() => [existsSync(pageFile(pair.path)), existsSync(pageFile(pair.linkingPath))], { timeout: DEADLINE_MS }).toEqual([false, false]);
}

async function expectGone(pair: Pair, visitor: { get: (path: string) => Promise<{ status: () => number }> }): Promise<void> {
  await expect.poll(() => existsSync(pageFile(pair.path)), { timeout: DEADLINE_MS }).toBe(false);
  await expect.poll(sitemapLocs, { timeout: DEADLINE_MS }).not.toContain(`${SITE_URL}${pair.path}`);
  await expect.poll(() => siteFile("llms.txt"), { timeout: DEADLINE_MS }).not.toContain(`${SITE_URL}${pair.path}`);
  await expect.poll(() => exportedPage(pair.linkingPath), { timeout: DEADLINE_MS }).not.toContain(`href="${pair.path}"`);
  expect(exportedPage(pair.linkingPath)).toContain("Mehr dazu unter");
  expect((await visitor.get(pair.path)).status()).toBe(404);
}

function waitForPageWrite(page: Page, method: string): Promise<unknown> {
  return page.waitForResponse((response) => response.request().method() === method && /^\/api\/pages\/[^/]+$/.test(new URL(response.url()).pathname) && response.ok());
}

test("a page withdrawn in the editor leaves the export, the sitemap and the links of other pages, and comes back when it is published again", async ({ page, adminApi, visitor }) => {
  const pair = await publishedPair(adminApi, "zurueckgezogen");
  try {
    await page.goto(`/admin/pages/${pair.target}?locale=de`);
    const written = waitForPageWrite(page, "PATCH");
    await page.getByRole("button", { name: "Zurückziehen" }).click();
    await written;
    await expect(page.getByRole("button", { name: "Veröffentlichen" })).toBeVisible();
    await expectGone(pair, visitor);

    const republished = waitForPageWrite(page, "PATCH");
    await page.getByRole("button", { name: "Veröffentlichen" }).click();
    await republished;
    await expect.poll(() => exportedPage(pair.path), { timeout: DEADLINE_MS }).toContain("Inhalt von zurueckgezogen.");
    await expect.poll(sitemapLocs, { timeout: DEADLINE_MS }).toContain(`${SITE_URL}${pair.path}`);
    await expect.poll(() => exportedPage(pair.linkingPath), { timeout: DEADLINE_MS }).toContain(`href="${pair.path}"`);
    expect((await visitor.get(pair.path)).status()).toBe(200);
  } finally {
    await removePair(adminApi, pair);
  }
});

test("a page that other pages link to is not deleted, and once the link is gone its deletion in the editor takes it out of the export and the sitemap", async ({ page, adminApi, visitor }) => {
  const pair = await publishedPair(adminApi, "geloescht");
  let removed = false;
  try {
    await page.goto(`/admin/pages/${pair.target}?locale=de`);
    await headerAction(page, "Löschen");
    let dialog = page.getByRole("dialog", { name: /kann nicht gelöscht werden$/ });
    await expect(dialog.getByText("Dieser Eintrag kann nicht gelöscht werden.")).toBeVisible();
    await expect(dialog.getByText("Entfernen Sie zuerst die Links in:")).toBeVisible();
    await expect(dialog.getByText("Verweis geloescht")).toBeVisible();
    await expect(dialog.getByRole("button", { name: "Löschen", exact: true })).toHaveCount(0);
    await dialog.getByRole("contentinfo").getByRole("button", { name: "Schließen" }).click();
    await expect(dialog).toBeHidden();
    expect((await adminApi.raw("GET", `/admin/pages/${pair.target}?locale=de`)).status).toBe(200);
    expect(existsSync(pageFile(pair.path))).toBe(true);
    expect((await visitor.get(pair.path)).status()).toBe(200);

    await adminApi.write("PATCH", `/pages/${pair.linking}`, { locale: "de", body: [{ id: "v1", type: "prose", props: { body: "<p>Mehr dazu unter dem Ziel.</p>" } }] });
    await page.goto(`/admin/pages/${pair.target}?locale=de`);
    await headerAction(page, "Löschen");
    dialog = page.getByRole("dialog", { name: /löschen\?$/ });
    await expect(dialog.getByText("Verweis geloescht")).toBeHidden();
    const deleted = waitForPageWrite(page, "DELETE");
    await dialog.getByRole("button", { name: "Löschen", exact: true }).click();
    await deleted;
    removed = true;
    await expect(page).toHaveURL(/\/admin\/pages(\?|$)/);
    await expect.poll(() => existsSync(pageFile(pair.path)), { timeout: DEADLINE_MS }).toBe(false);
    await expect.poll(sitemapLocs, { timeout: DEADLINE_MS }).not.toContain(`${SITE_URL}${pair.path}`);
    await expect.poll(() => siteFile("llms.txt"), { timeout: DEADLINE_MS }).not.toContain(`${SITE_URL}${pair.path}`);
    expect((await visitor.get(pair.path)).status()).toBe(404);
    expect((await adminApi.raw("GET", `/admin/pages/${pair.target}?locale=de`)).status).toBe(404);
    expect(exportedPage(pair.linkingPath)).toContain("Mehr dazu unter");
  } finally {
    if (removed) await adminApi.raw("DELETE", `/pages/${pair.linking}`);
    else await removePair(adminApi, pair);
    await expect.poll(() => existsSync(pageFile(pair.linkingPath)), { timeout: DEADLINE_MS }).toBe(false);
  }
});
