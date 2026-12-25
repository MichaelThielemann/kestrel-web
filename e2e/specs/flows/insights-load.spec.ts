import type { Page } from "@playwright/test";
import { isRecord } from "../../support/api.ts";
import { ADMIN_STATE } from "../../support/env.ts";
import { expect, test } from "../../support/fixtures.ts";
import { quiet } from "../../support/quiet.ts";
import { loadAnswer, statsAnswer, type LoadState } from "../../support/server-load.ts";

test.use({ storageState: ADMIN_STATE });

const LOAD = "**/api/admin/insights/load";
const STATS = "**/api/admin/insights/stats";
const PIPELINES = [{ name: "updatePage", steps: ["authn.requireUser", "content.update:pages"] }, { name: "listPages", steps: ["content.list:pages"] }, { name: "publishPage", steps: ["delivery.publish:pages"] }];

async function open(page: Page, state: LoadState, width = 1440): Promise<void> {
  const now = Date.now();
  await page.route(LOAD, (route) => route.fulfill({ json: loadAnswer(state, now) }));
  await page.route(STATS, (route) => route.fulfill({ json: statsAnswer(state, now, PIPELINES) }));
  await page.setViewportSize({ width, height: 900 });
  await page.goto("/admin/insights?tab=live");
  await expect(page.getByRole("heading", { name: "Serverlast" })).toBeVisible();
}

test("the live tab reads the load of this server", async ({ page }) => {
  const answered = page.waitForResponse((response) => response.url().endsWith("/api/admin/insights/load"));
  await page.goto("/admin/insights?tab=live");
  const answer = await answered;
  expect(answer.status()).toBe(200);
  const body: unknown = await answer.json();
  expect(Object.keys(isRecord(body) ? body : {}).sort()).toEqual(["groupShareOver50", "limitBytes", "peakRssBytes", "recent", "sinceStart", "waits"]);
  await expect(page.getByRole("heading", { name: "Serverlast" })).toBeVisible();
});

test("a calm server is said to be calm, with its curves in one image each and the same values as a table", async ({ page }) => {
  await open(page, "normal");
  await expect(page.getByText("Kein Messwert liegt über seiner Grenze.")).toBeVisible();
  await expect(page.getByRole("img", { name: /^Speicher: / })).toHaveAccessibleName(/zuletzt \d+ MB, höchstens \d+ MB, Grenze 435 MB$/);

  await page.locator(".ui-btngroup__item", { hasText: "Tabelle" }).click();
  const rows = page.locator(".insights-load-table tbody tr");
  await expect(rows).toHaveCount(60);
  await expect(page.locator(".insights-load-table thead th")).toHaveCount(9);
});

test("a gap stays a gap in the curves and in the table", async ({ page }) => {
  await open(page, "gap");
  await expect(page.locator(".ui-trend").first().locator(".ui-trend__gap")).toHaveCount(2);
  await expect(page.getByText(/^Keine Messung \(zusammen 12 Min\.\)/)).toBeVisible();
  await page.locator(".ui-btngroup__item", { hasText: "Tabelle" }).click();
  await expect(page.getByRole("cell", { name: /^Keine Messung für / })).toHaveCount(2);
});

test("high load is reported above the figures, the memory first and with what to do", async ({ page }) => {
  await open(page, "high");
  const notice = page.locator(".insights-live > .ui-alert--warning");
  await expect(notice).toContainText("5 Messwerte liegen über ihrer Grenze");
  await expect(notice.locator("li").first()).toContainText("Der Speicher ist fast voll");
  await expect(notice.locator("li").first()).toContainText("Lösung: Speichergrenze des Servers erhöhen");
  const [above, below] = await Promise.all([notice.boundingBox(), page.getByRole("heading", { name: "Serverlast" }).boundingBox()]);
  expect(above?.y ?? Number.NaN).toBeLessThan(below?.y ?? Number.NaN);
});

test("a marked figure ends where the other figures of its column end", async ({ page }) => {
  await open(page, "high");
  const column = page.locator(".ui-panel", { has: page.getByRole("heading", { name: "Atomare Gruppen" }) }).locator("tbody tr td:nth-child(9)");
  const badge = column.locator(".ui-badge").first();
  await badge.scrollIntoViewIfNeeded();
  const [cell, mark, inset] = await Promise.all([column.first().boundingBox(), badge.boundingBox(), column.first().evaluate((td) => Number.parseFloat(getComputedStyle(td).paddingRight))]);
  expect((mark?.x ?? 0) + (mark?.width ?? 0)).toBeCloseTo((cell?.x ?? 0) + (cell?.width ?? 0) - inset, 0);
});

test("pointing at one curve names the value of that minute in all of them", async ({ page }) => {
  await open(page, "normal");
  await quiet(page);
  const plots = page.locator(".ui-trend__plot");
  await plots.nth(1).scrollIntoViewIfNeeded();
  await plots.nth(1).hover();
  await expect(page.locator(".ui-trend__cursor")).toHaveCount(4);
  await expect(page.locator(".insights-load-curves__readout").first()).toHaveText(/^\d\d:\d\d · \d+ MB$/);
});

test("an answer the server cannot give is said above the figures, and the rest stays", async ({ page }) => {
  await page.route(LOAD, (route) => route.fulfill({ status: 500, json: { error: "insightsLoad/insights.readLoad: unexpected TypeError", code: "INTERNAL", retryable: false, runId: "7f3c2a10-5b1e-4f7e-9d15-0c6f1a2b3c4d", step: "insights.readLoad" } }));
  await page.goto("/admin/insights?tab=live");
  await expect(page.locator(".insights-live > .ui-alert--error")).toContainText("Die Serverlast konnte nicht geladen werden.");
  await expect(page.getByRole("heading", { name: "Serverlast" })).toHaveCount(0);
  await expect(page.locator(".insights-live .ui-stat")).toHaveCount(6);
});

for (const width of [1440, 1100, 390]) {
  test(`the choices of the load stand in one line and nothing is wider than the page at ${width} px`, async ({ page }) => {
    await open(page, "high", width);
    await quiet(page);
    const groups = page.locator(".ui-panel__aside .ui-btngroup");
    await expect(groups).toHaveCount(2);
    const [range, view] = await Promise.all([groups.nth(0).boundingBox(), groups.nth(1).boundingBox()]);
    expect(range?.y).toBe(view?.y);
    expect(range?.height).toBe(view?.height);
    expect(await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)).toBeLessThanOrEqual(0);
    expect(await page.locator(".insights-live").evaluate((tab) => tab.scrollWidth - tab.clientWidth)).toBeLessThanOrEqual(0);
  });
}
