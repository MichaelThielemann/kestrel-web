import type { Locator } from "@playwright/test";
import { ADMIN_STATE } from "../../support/env.ts";
import { expect, test } from "../../support/fixtures.ts";
import { gradientPng } from "../../support/png.ts";

test.use({ storageState: ADMIN_STATE });

const LONG_FILE_NAME = "Sehr-langer-Dateiname-fuer-die-Pruefung-einer-schmalen-Fortschrittszeile-mit-vielen-Woertern-2026.png";

async function styles(locator: Locator, properties: string[]): Promise<Record<string, string>> {
  return locator.evaluate((element, names) => {
    const computed = getComputedStyle(element);
    return Object.fromEntries(names.map((name) => [name, computed.getPropertyValue(name)]));
  }, properties);
}

test("a badge keeps its text on one line", async ({ page }) => {
  await page.addInitScript(() => localStorage.setItem("kestrel-media-view", "table"));
  await page.goto("/admin/media");
  const badges = page.locator(".ui-badge");
  await expect(badges.first()).toBeVisible();
  const whiteSpace = await badges.evaluateAll((elements) => elements.map((element) => getComputedStyle(element).whiteSpace));
  expect(whiteSpace.length).toBeGreaterThan(0);
  expect(new Set(whiteSpace)).toEqual(new Set(["nowrap"]));
});

test("the spinner turns, and stops turning once the user prefers reduced motion", async ({ page, seed }) => {
  await page.goto(`/admin/pages/${seed.about}?locale=de`);
  let release = (): void => undefined;
  const held = new Promise<void>((resolve) => {
    release = resolve;
  });
  await page.route(/\/api\/pages\/[^/]+$/, async (route) => {
    if (route.request().method() !== "PATCH") return route.fallback();
    await held;
    return route.abort();
  });
  try {
    await page.getByRole("textbox", { name: "Titel" }).first().fill("Über uns, geändert");
    await page.getByRole("button", { name: "Speichern" }).click();
    const spinner = page.locator(".ui-spinner:visible").first();
    await expect(spinner).toBeVisible();

    await page.emulateMedia({ reducedMotion: "no-preference" });
    expect((await styles(spinner, ["animation-name"]))["animation-name"]).not.toBe("none");
    await page.emulateMedia({ reducedMotion: "reduce" });
    expect((await styles(spinner, ["animation-name"]))["animation-name"]).toBe("none");
  } finally {
    release();
  }
});

test("with reduced motion an element without a transition of its own gets none", async ({ page }) => {
  await page.emulateMedia({ reducedMotion: "reduce" });
  await page.addInitScript(() => localStorage.setItem("kestrel-media-view", "table"));
  await page.goto("/admin/media");
  const cell = page.locator(".media-table__row td").nth(1);
  await expect(cell).toBeVisible();

  expect((await styles(cell, ["transition-property"]))["transition-property"]).toBe("none");
  const button = await styles(page.locator(".media-toolbar__filters"), ["transition-property", "transition-duration"]);
  expect(button["transition-property"]).toContain("background");
  expect(new Set(button["transition-duration"]?.split(", "))).toEqual(new Set(["1e-05s"]));
});

test("a progress row in a narrow dialog keeps the title on one line and gives the meta its own line", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto("/admin/media");
  const chooser = page.waitForEvent("filechooser");
  await page.getByRole("button", { name: "Hochladen" }).click();
  await (await chooser).setFiles({ name: LONG_FILE_NAME, mimeType: "image/png", buffer: gradientPng(64, 64) });
  const row = page.getByRole("dialog", { name: "Dateien hochladen" }).locator(".ui-progress-row").first();
  const title = row.locator(".ui-progress-row__title");
  const meta = row.locator(".ui-progress-row__meta");
  const line = row.locator(".ui-progress-row__line");
  await expect(row).toBeVisible();

  const narrowLimit = await page.evaluate(() => 28 * parseFloat(getComputedStyle(document.documentElement).fontSize));
  expect((await row.boundingBox())?.width ?? Infinity).toBeLessThan(narrowLimit);
  expect(await styles(title, ["white-space", "overflow", "text-overflow"])).toEqual({ "white-space": "nowrap", overflow: "hidden", "text-overflow": "ellipsis" });
  expect(await title.evaluate((element) => element.scrollWidth > element.clientWidth)).toBe(true);
  expect((await styles(line, ["flex-wrap"]))["flex-wrap"]).toBe("wrap");
  expect(await styles(meta, ["flex-grow", "flex-basis", "overflow-wrap"])).toEqual({ "flex-grow": "0", "flex-basis": "auto", "overflow-wrap": "anywhere" });
  const [titleBox, metaBox] = [await title.boundingBox(), await meta.boundingBox()];
  expect(metaBox?.y ?? 0).toBeGreaterThanOrEqual((titleBox?.y ?? 0) + (titleBox?.height ?? 0) - 1);

  await page.setViewportSize({ width: 1440, height: 900 });
  expect((await row.boundingBox())?.width ?? 0).toBeGreaterThan(narrowLimit);
  expect((await styles(line, ["flex-wrap"]))["flex-wrap"]).toBe("nowrap");
  const [wideTitle, wideMeta] = [await title.boundingBox(), await meta.boundingBox()];
  expect(wideMeta?.y ?? Infinity).toBeLessThan((wideTitle?.y ?? 0) + (wideTitle?.height ?? 0));
});

test("the large block picker grid keeps a single favourite at the width of one column", async ({ page, seed }) => {
  await page.addInitScript(() => {
    localStorage.setItem("kestrel.blockPicker.view", "large");
    localStorage.setItem("kestrel.blockPicker.favorites", JSON.stringify(["image"]));
  });
  await page.goto(`/admin/pages/${seed.about}?locale=de`);
  await page.getByRole("button", { name: "Block hinzufügen" }).click();
  const dialog = page.getByRole("dialog", { name: "Block wählen" });
  const grid = dialog.locator(".block-picker__grid--large").first();
  await expect(grid.locator(".block-picker-item")).toHaveCount(1);

  const columns = (await styles(grid, ["grid-template-columns"]))["grid-template-columns"] ?? "";
  expect(columns.split(" ").length).toBeGreaterThan(1);
  const gridWidth = (await grid.boundingBox())?.width ?? 0;
  const itemWidth = (await grid.locator(".block-picker-item").boundingBox())?.width ?? Infinity;
  expect(itemWidth).toBeLessThan(gridWidth * 0.6);
});

test("the media viewer scrolls only its details panel while the preview and the footer stay fixed", async ({ page }) => {
  await page.setViewportSize({ width: 1000, height: 480 });
  await page.goto("/admin/media");
  await page.getByRole("button", { name: /^Frei-eins\.png/ }).dblclick();
  const details = page.locator(".media-viewer__details");
  await expect(details).toBeVisible();

  expect((await styles(details, ["overflow-y"]))["overflow-y"]).toBe("auto");
  expect((await styles(page.locator(".media-viewer__preview"), ["overflow-x", "overflow-y"]))).toEqual({ "overflow-x": "hidden", "overflow-y": "hidden" });
  const body = page.locator(".ui-dialog__body").first();
  expect(await styles(body, ["overflow-y", "flex"])).toEqual({ "overflow-y": "auto", flex: "1 1 auto" });
  const footer = page.locator(".ui-dialog__footer").first();
  expect((await styles(footer, ["flex"])).flex).toBe("0 0 auto");
  await expect(footer).toBeInViewport({ ratio: 1 });
});

test("the insights variable table sizes its columns to the content, keeps short cells on one line and bounds wrapping values", async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto("/admin/insights/modules/authn/multi");
  const table = page.locator(".insights-table").first();
  await expect(table).toBeVisible();

  expect((await styles(table, ["table-layout"]))["table-layout"]).toBe("auto");
  for (const selector of [".insights-config__path", ".insights-config__nowrap", ".insights-config__status"]) {
    const whiteSpace = await page.locator(selector).evaluateAll((elements) => elements.map((element) => getComputedStyle(element).whiteSpace));
    expect(whiteSpace.length, selector).toBeGreaterThan(0);
    expect(new Set(whiteSpace), selector).toEqual(new Set(["nowrap"]));
  }

  const text = page.locator(".insights-config__value--wrap .insights-value__text").first();
  await expect(text).toBeAttached();
  const wrapping = await text.evaluate((element) => {
    const computed = getComputedStyle(element);
    const probe = document.createElement("span");
    probe.style.cssText = "position:absolute;visibility:hidden;width:40ch;font:inherit";
    element.append(probe);
    const forty = probe.getBoundingClientRect().width;
    probe.remove();
    return { whiteSpace: computed.whiteSpace, overflowWrap: computed.overflowWrap, wordBreak: computed.wordBreak, maxWidth: parseFloat(computed.maxWidth), forty, width: element.getBoundingClientRect().width };
  });
  expect(wrapping.whiteSpace).toBe("normal");
  expect(wrapping.overflowWrap).toBe("break-word");
  expect(wrapping.wordBreak).toBe("normal");
  expect(wrapping.maxWidth).toBeCloseTo(wrapping.forty, 0);
  expect(wrapping.width).toBeLessThanOrEqual(wrapping.forty + 1);
});

test("the insights variable table stacks its rows into labelled cards at 390 px, without sideways page scrolling", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto("/admin/insights/modules/authn/multi");
  const table = page.locator(".insights-table").first();
  await expect(table).toBeVisible();

  expect((await styles(table, ["display"])).display).toBe("block");
  const cell = table.locator("tbody td").first();
  expect(await cell.getAttribute("data-label")).toBe("Pfad");
  expect(await cell.evaluate((element) => getComputedStyle(element, "::before").content)).toBe('"Pfad"');
  const width = await page.evaluate(() => ({ scroll: document.documentElement.scrollWidth, client: document.documentElement.clientWidth }));
  expect(width.scroll).toBeLessThanOrEqual(width.client);
  const box = await table.boundingBox();
  expect((box?.x ?? 0) + (box?.width ?? 0)).toBeLessThanOrEqual(390);
});

test("the insights pipeline cards fit their container at 390 px, keep atomic groups inside them without splitting a word, and claim no sideways scrolling", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto("/admin/insights?tab=pipelines");
  const region = page.locator(".ui-table-scroll__region").first();
  await expect(region.locator("tbody tr").first()).toBeVisible();

  const fit = await region.evaluate((element) => ({
    region: element.clientWidth,
    scroll: element.scrollWidth,
    widest: Math.max(...Array.from(element.querySelectorAll("tbody tr"), (row) => row.getBoundingClientRect().width)),
  }));
  expect(fit.scroll).toBeLessThanOrEqual(fit.region + 1);
  expect(fit.widest).toBeLessThanOrEqual(fit.region + 1);
  await expect(page.locator(".ui-table-scroll__hint")).toHaveCount(0);

  const group = region.locator(".insights-chip-group").first();
  await expect(group).toBeVisible();
  const grouped = await group.evaluate((element) => {
    const cell = element.closest("td")?.getBoundingClientRect();
    const box = element.getBoundingClientRect();
    const walker = document.createTreeWalker(element, NodeFilter.SHOW_TEXT);
    let split = 0;
    for (let node = walker.nextNode(); node; node = walker.nextNode()) {
      if (!node.textContent?.trim()) continue;
      const range = document.createRange();
      range.selectNodeContents(node);
      if (new Set(Array.from(range.getClientRects(), (rect) => Math.round(rect.top))).size > 1) split++;
    }
    return { right: box.right, cellRight: cell?.right ?? 0, split };
  });
  expect(grouped.right).toBeLessThanOrEqual(grouped.cellRight + 1);
  expect(grouped.split).toBe(0);
});

test("the block preview stage leaves no strip beside the page", async ({ page, seed }) => {
  await page.goto(`/admin/pages/${seed.about}?locale=de`);
  const stage = page.locator(".block-preview__stage");
  await expect(stage).toBeVisible();
  expect((await styles(stage, ["scrollbar-gutter"]))["scrollbar-gutter"]).toBe("auto");
  expect(await stage.evaluate((element) => element.getBoundingClientRect().width - element.clientWidth)).toBe(0);
});
