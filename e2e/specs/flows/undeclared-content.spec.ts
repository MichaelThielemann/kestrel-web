import type { Locator } from "@playwright/test";
import { idOf } from "../../support/api.ts";
import { ADMIN_STATE } from "../../support/env.ts";
import { expect, test } from "../../support/fixtures.ts";
import { exportedPage } from "../../support/site-export.ts";
import { storeBlocks } from "../../support/stored-values.ts";

test.use({ storageState: ADMIN_STATE });

const HERO = { id: "h1", type: "hero", props: { heading: "Willkommen am Hafen" }, slots: { default: [] } };
const STORED = [
  { ...HERO, props: { ...HERO.props, kicker: "Alter Vorspann", hidden: "Alter Schalter" }, slots: { default: [{ id: "g2", type: "banner", props: { text: "Innen geschlossen" } }] } },
  { id: "g1", type: "banner", props: { text: "Heute geschlossen" } },
];
const TRACES = /kicker|Alter Vorspann|Alter Schalter|banner|geschlossen/;

const attributes = (hero: Locator): Promise<string[]> => hero.evaluate((root) => root.getAttributeNames().filter((name) => !name.startsWith("data-v-")));

test("a page holds nothing its blocks no longer declare, served and exported, and the preview shows the same blocks", async ({ page, adminApi }) => {
  const slug = "nicht-mehr-deklariert";
  const id = idOf(await adminApi.call("POST", "/pages", { locale: "de", slug, title: "Hafen", status: "published", body: [HERO] }));
  try {
    storeBlocks(id, STORED);
    await adminApi.write("PATCH", `/pages/${id}`, { locale: "de", title: "Hafen am Morgen" });

    await expect.poll(() => exportedPage(`/${slug}`), { timeout: 30_000 }).toContain("Hafen am Morgen");
    const served = await page.goto(`/${slug}`);
    for (const html of [exportedPage(`/${slug}`), (await served?.text()) ?? ""]) {
      expect(html).toContain("Willkommen am Hafen");
      expect(html).not.toMatch(TRACES);
    }
    const shown = page.locator(".block-hero");
    await expect(shown).toBeVisible();
    const published = await attributes(shown);
    expect((await adminApi.call("GET", `/admin/pages/${id}?locale=de`)).body).toEqual(STORED);

    await page.goto(`/admin/pages/${id}?locale=de`);
    const preview = page.frameLocator(".block-preview iframe").locator(".block-hero");
    await expect(preview).toBeVisible();
    expect(await attributes(preview)).toEqual(published);
  } finally {
    await adminApi.raw("DELETE", `/pages/${id}`);
  }
});
