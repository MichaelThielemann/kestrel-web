import type { Page } from "@playwright/test";
import { idOf } from "../../support/api.ts";
import { ADMIN_STATE } from "../../support/env.ts";
import { expect, test } from "../../support/fixtures.ts";
import { gradientPng } from "../../support/png.ts";
import { quiet } from "../../support/quiet.ts";

test.use({ storageState: ADMIN_STATE });

const views = [
  { name: "list", url: "/admin/blog?locale=de", table: ".list-table" },
  { name: "trash", url: "/admin/pages?trash=1&locale=de", table: ".collection-trash-table" },
  { name: "media", url: "/admin/media", table: ".media-table" },
  { name: "users", url: "/admin/system?tab=users", table: ".users__table" },
];

async function offCentre(page: Page, table: string): Promise<string[]> {
  return page.evaluate((selector) => {
    const WIDGET = "input, button, a.ui-button, svg, img, .ui-badge";
    const shown = (rect: DOMRect) => rect.width > 2 && rect.height > 2;
    function parts(node: Node, rects: DOMRect[]): DOMRect[] {
      if (node.nodeType === Node.TEXT_NODE) {
        if ((node.textContent ?? "").trim() === "") return rects;
        const range = document.createRange();
        range.selectNodeContents(node);
        rects.push(...Array.from(range.getClientRects()).filter(shown));
        return rects;
      }
      if (!(node instanceof Element) || !node.checkVisibility({ visibilityProperty: true, opacityProperty: true }) || !shown(node.getBoundingClientRect())) return rects;
      if (node.matches(WIDGET)) rects.push(node.getBoundingClientRect());
      else node.childNodes.forEach((child) => parts(child, rects));
      return rects;
    }

    const rows = Array.from(document.querySelectorAll<HTMLTableRowElement>(`${selector} tr, ${selector} table tr`)).slice(0, 4);
    if (rows.length < 2) return [`no rows in ${selector}`];
    return rows.flatMap((row, index) => {
      if (getComputedStyle(row).display !== "table-row") return [];
      const box = row.getBoundingClientRect();
      const first = row.cells[0];
      const border = first ? Number.parseFloat(getComputedStyle(first).borderBottomWidth) : 0;
      const cells = Array.from(row.cells).flatMap((cell, column) => {
        if (!cell.checkVisibility()) return [];
        const rects = Array.from(cell.childNodes).reduce<DOMRect[]>((all, child) => parts(child, all), []);
        const first = rects[0];
        if (!first) return [];
        const top = getComputedStyle(cell).verticalAlign === "top";
        const centre = top ? first.top + first.height / 2 : (Math.min(...rects.map((r) => r.top)) + Math.max(...rects.map((r) => r.bottom))) / 2;
        return [{ column, top, centre, text: cell.textContent?.trim().slice(0, 20) ?? "" }];
      });
      const firstLine = cells.find((cell) => cell.top && cell.text !== "")?.centre;
      return cells.flatMap((cell) => {
        const off = Math.round((cell.centre - (cell.top ? firstLine ?? cell.centre : box.top + (box.height - border) / 2)) * 100) / 100;
        return Math.abs(off) > 0.75 ? [`row ${index} cell ${cell.column} "${cell.text}" ${off}`] : [];
      });
    });
  }, table);
}

test("the cells of a table row share one middle line, and folded rows keep their controls on the first line", async ({ page, adminApi }) => {
  test.setTimeout(120_000);
  await page.addInitScript(() => localStorage.setItem("kestrel-media-view", "table"));
  const posts: string[] = [];
  const trashed: string[] = [];
  try {
    for (let n = 1; n <= 3; n++) {
      posts.push(idOf(await adminApi.call("POST", "/blog", { locale: "de", slug: `mitte-${n}`, title: `Mitte ${n}`, status: "draft", body: [] })));
      const id = idOf(await adminApi.call("POST", "/pages", { locale: "de", slug: `mitte-weg-${n}`, title: `Weg ${n}`, status: "draft", body: [] }));
      await adminApi.call("DELETE", `/pages/${id}`);
      trashed.push(id);
    }
    idOf(await adminApi.upload("mitte.png", gradientPng(60, 40, [10, 120, 200], [200, 10, 90])));

    const found: string[] = [];
    for (const width of [1440, 390]) {
      await page.setViewportSize({ width, height: 900 });
      for (const view of views) {
        await page.goto(view.url);
        await expect(page.locator(`${view.table} tbody tr`).first(), `${view.name} at ${width}`).toBeVisible();
        await quiet(page);
        found.push(...(await offCentre(page, view.table)).map((line) => `${view.name} ${width}: ${line}`));
      }
      if (width < 1440) {
        await page.goto(views[0]?.url ?? "");
        await expect(page.locator(".list-table__status--card").first()).toBeVisible();
        const off = await page.locator(".list-table__sub").first().evaluate((sub) => {
          const middle = (rect: DOMRect | undefined) => (rect ? rect.top + rect.height / 2 : Number.NaN);
          const range = document.createRange();
          range.selectNodeContents(sub.firstElementChild ?? sub);
          return middle(sub.querySelector(".list-table__status--card .ui-badge")?.getBoundingClientRect()) - middle(range.getClientRects()[0]);
        });
        if (Math.abs(off) > 0.75) found.push(`list ${width}: the state chip sits ${Math.round(off * 100) / 100} off the line of the path`);
      }
    }
    expect(found).toEqual([]);
  } finally {
    for (const id of posts) await adminApi.raw("DELETE", `/blog/${id}`);
    await adminApi.raw("POST", "/pages/trash/purge", { ids: trashed });
  }
});

type RowBuild = { head: number; edge: number; gaps: number[]; meta: string[]; name: string; sub: string };

function rowBuild(page: Page): Promise<RowBuild> {
  return page.locator("main .ui-table").first().evaluate((table) => {
    const box = (element: Element) => element.getBoundingClientRect();
    const shown = (element: Element) => element.checkVisibility({ opacityProperty: true }) && box(element).width > 1;
    const style = (element: Element | undefined | null) => (element ? getComputedStyle(element) : undefined);
    const row = Array.from(table.querySelectorAll("tbody tr")).find((candidate) => Array.from(candidate.querySelectorAll(".ui-table__actions :is(a, button)")).filter(shown).length > 1) ?? table;
    const buttons = Array.from(row.querySelectorAll(".ui-table__actions :is(a, button)")).filter(shown).map(box);
    const sub = style(Array.from(row.querySelectorAll(".list-table__sub, .collection-tree__sub")).find(shown));
    return {
      head: box(table.querySelector("thead tr") ?? table).height,
      edge: Math.round(box(table).right - (buttons.at(-1)?.right ?? 0)),
      gaps: buttons.slice(1).map((button, n) => Math.round((button.left - (buttons[n]?.right ?? 0)) * 10) / 10),
      meta: [...new Set(Array.from(row.querySelectorAll("td.ui-table__cell--meta")).filter(shown).map((cell) => style(cell)?.color ?? ""))],
      name: [style(row.querySelector(".record-name"))].map((name) => `${name?.fontWeight} ${name?.fontSize}`).join(""),
      sub: sub === undefined ? "" : `${sub.fontSize} ${sub.lineHeight} ${sub.color} ${sub.columnGap}`,
    };
  });
}

test("the pages as a tree and as a list have rows and heads of the same build", async ({ page }) => {
  for (const width of [1440, 390]) {
    await page.setViewportSize({ width, height: 900 });
    await page.goto("/admin/pages?locale=de");
    await expect(page.locator(".collection-tree tbody tr").first()).toBeVisible();
    await quiet(page);
    const tree = await rowBuild(page);
    await page.getByText("Liste", { exact: true }).click();
    await expect(page.locator(".list-table tbody tr").first()).toBeVisible();
    await quiet(page);
    expect(tree, `at ${width}`).toEqual(await rowBuild(page));
    expect(tree, `at ${width}`).toMatchObject({ head: 33, edge: 10, name: "500 14px" });
    expect(new Set(tree.gaps), `at ${width}`).toEqual(new Set([2]));
    expect(tree.sub === "", `at ${width}`).toBe(width > 768);
  }
});
