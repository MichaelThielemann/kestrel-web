import type { Page } from "@playwright/test";
import { idOf } from "../../support/api.ts";
import { expect, test } from "../../support/fixtures.ts";

const HEADING = "Ankerziel";

declare global {
  interface Element { __vue_app__?: { config: { globalProperties: { $router: { push: (to: string) => Promise<unknown> } } } } }
}

const push = (page: Page, to: string): Promise<void> => page.evaluate(async (target) => {
  await document.querySelector("#__nuxt")?.__vue_app__?.config.globalProperties.$router.push(target);
}, to);

const scrolled = (page: Page): Promise<number> => page.evaluate(() => Math.round(window.scrollY));
const focused = (page: Page): Promise<string> => page.evaluate(() => document.activeElement?.id ?? "");
const settle = (page: Page): Promise<void> => page.waitForTimeout(1000);

async function open(page: Page, switches: readonly string[]): Promise<void> {
  await page.addInitScript((names) => { for (const name of names) window.localStorage.setItem(name, "1"); }, switches);
  await page.goto("/search-link#suche=Nirgendwo");
  await expect(page.getByRole("searchbox", { name: "Suchbegriff" })).toHaveValue("Nirgendwo");
}

let target = "";

test.beforeEach(async ({ adminApi }) => {
  const paragraphs = "<p>Zeile</p>".repeat(80);
  target = idOf(await adminApi.call("POST", "/pages", { locale: "de", slug: "ankerziel", title: HEADING, status: "published", body: [{ id: "a1", type: "prose", props: { body: `<h2>${HEADING}</h2>${paragraphs}` } }] }));
});

test.afterEach(async ({ adminApi }) => {
  await adminApi.call("DELETE", `/pages/${target}`);
});

test("going back to a search link restores the position a project's own scrollBehavior answers with", async ({ page }) => {
  await open(page, ["playground:own-scroll"]);
  await page.evaluate(() => window.scrollTo(0, 900));
  await push(page, "/ankerziel");
  await expect(page.getByRole("heading", { name: HEADING })).toBeVisible();
  await page.goBack();
  await expect(page.locator("#treffer")).toBeAttached();
  await settle(page);
  expect(await scrolled(page)).toBe(900);
});

test("with a page transition the scroll position and the focus are decided on the page that arrives", async ({ page }) => {
  await open(page, ["playground:page-transition"]);
  await page.evaluate(() => {
    window.scrollTo(0, 900);
    window.addEventListener("scroll", () => {
      if (window.scrollY === 0 && document.getElementById("treffer") !== null) document.documentElement.dataset.jumped = "true";
    });
    new MutationObserver(() => {
      if (document.querySelector(".playground-fade-leave-active") !== null) document.documentElement.dataset.faded = "true";
    }).observe(document.body, { subtree: true, attributes: true, attributeFilter: ["class"] });
  });
  await push(page, "/ankerziel#suche=x");
  await expect(page.getByRole("heading", { name: HEADING })).toBeVisible();
  await settle(page);
  await expect(page.locator("html")).toHaveAttribute("data-faded", "true");
  await expect(page.locator("html")).not.toHaveAttribute("data-jumped");
  expect([await scrolled(page), await focused(page)]).toEqual([0, "site-main"]);

  await push(page, "/search-link#treffer");
  await expect(page.locator("#treffer")).toBeAttached();
  await settle(page);
  expect(await scrolled(page)).toBeGreaterThan(500);
  expect(await focused(page)).not.toBe("site-main");

  await push(page, "/ankerziel#treffer");
  await expect(page.getByRole("heading", { name: HEADING })).toBeVisible();
  await settle(page);
  expect([await scrolled(page), await focused(page)]).toEqual([0, "site-main"]);
});
