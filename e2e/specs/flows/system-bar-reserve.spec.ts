import type { Page, Route } from "@playwright/test";
import { ADMIN_STATE } from "../../support/env.ts";
import { expect, test } from "../../support/fixtures.ts";

test.use({ storageState: ADMIN_STATE });

const WIDTHS = [1100, 1280, 1440, 1680, 1800, 1920];
const SETTINGS = /\/api\/settings(\?.*)?$/;
const COLLEAGUES = ["Alexandra Beispiel", "Maximilian Muster"];

interface Variant {
  name: string;
  locale: string;
  sections?: boolean;
  presence?: boolean;
  saveLabel?: string;
}

const VARIANTS: Variant[] = [
  { name: "German", locale: "de-DE" },
  { name: "English", locale: "en-US" },
  { name: "French", locale: "fr-FR" },
  { name: "German with every section", locale: "de-DE", sections: true },
  { name: "English with every section", locale: "en-US", sections: true },
  { name: "French with every section", locale: "fr-FR", sections: true },
  { name: "German without presence", locale: "de-DE", presence: false },
  { name: "German with a long save label", locale: "de-DE", sections: true, saveLabel: "Änderungen speichern" },
];

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null;
}

async function reshapeSchema(route: Route, variant: Variant): Promise<void> {
  const response = await route.fetch();
  const schema: unknown = await response.json();
  if (isRecord(schema) && isRecord(schema.capabilities) && Array.isArray(schema.collections)) {
    if (variant.sections === true) {
      schema.capabilities.startTransferExport ??= { method: "POST", path: "/admin/transfer/exports" };
      schema.capabilities.listMigrations ??= { method: "GET", path: "/admin/migrations" };
    }
    if (variant.presence === false) {
      for (const collection of schema.collections) if (isRecord(collection) && isRecord(collection.capabilities)) delete collection.capabilities.presence;
    }
  }
  await route.fulfill({ response, json: schema });
}

async function relabelSave(route: Route, label: string): Promise<void> {
  const response = await route.fetch();
  const body = (await response.text()).replace(/(["'`]common\.save["'`]:)(["'`])(?:Speichern|Save)\2/g, (_, key: string) => `${key}${JSON.stringify(label)}`);
  await route.fulfill({ response, body });
}

async function prepare(page: Page, variant: Variant): Promise<void> {
  await page.route("**/api/admin/schema*", (route) => reshapeSchema(route, variant));
  await page.route("**/api/settings/presence*", (route) => route.fulfill({ json: { present: COLLEAGUES } }));
  const label = variant.saveLabel;
  if (label !== undefined) await page.route("**/_nuxt/*.js", (route) => relabelSave(route, label));
}

async function checkedRow(page: Page, state: string): Promise<string[]> {
  await page.evaluate(() => new Promise((done) => requestAnimationFrame(() => requestAnimationFrame(done))));
  const found = await page.locator("header.admin-bar").first().evaluate((bar) => {
    const box = (element: Element) => element.getBoundingClientRect();
    const tabs = Array.from(bar.querySelectorAll<HTMLElement>("[role=tab]:not([data-overflow])"));
    const menu = bar.querySelector<HTMLElement>(".ui-tabs__more:not([data-idle])");
    const end = Math.max(...[...tabs, ...(menu ? [menu] : [])].map((element) => box(element).right));
    const actions = Array.from(bar.querySelectorAll(".admin-bar__actions:not([data-collapsed]) .admin-bar__secondary, .admin-bar__more, .admin-bar__primary > *, .admin-bar__tools"))
      .filter((element) => box(element).width > 0);
    const labels = Array.from(bar.querySelectorAll<HTMLElement>(".ui-tabs__label"));
    if (menu) labels.push(...menu.querySelectorAll<HTMLElement>(".ui-tabs__more-label"));
    return {
      shown: tabs.map((tab) => tab.textContent?.trim() ?? ""),
      gap: Math.min(...actions.map((element) => box(element).left)) - end,
      cut: labels.filter((label) => label.scrollWidth > label.clientWidth && getComputedStyle(label).overflow === "hidden").map((label) => label.textContent ?? ""),
    };
  });
  expect(found.gap, `${state}: room between the sections and the first action`).toBeGreaterThanOrEqual(0);
  expect(found.cut, `${state}: labels cut off`).toEqual([]);
  return found.shown;
}

for (const variant of VARIANTS) {
  test.describe(variant.name, () => {
    test.use({ locale: variant.locale });

    test("keeps the same sections in the row, clear of the actions, in every state and section at every width", async ({ page }) => {
      test.setTimeout(180_000);
      await prepare(page, variant);
      const primary = page.locator("header.admin-bar .admin-bar__primary");
      const save = primary.locator("button[type=submit]");
      const status = primary.locator(".editor-status");
      const field = page.getByRole("tabpanel").getByRole("textbox").nth(2);
      for (const width of WIDTHS) {
        await page.setViewportSize({ width, height: 900 });
        await page.goto("/admin/system?tab=settings");
        await expect(save).toBeVisible();
        await expect(field).toBeVisible();
        if (variant.presence !== false) await expect(primary.locator(".presence-status")).toBeVisible();
        if (variant.saveLabel !== undefined) await expect(save).toHaveText(variant.saveLabel);
        const before = await checkedRow(page, `${width} saved`);
        expect(before.length, `${width}`).toBeGreaterThan(width === 1100 ? 0 : 1);
        const same = async (state: string) => expect(await checkedRow(page, `${width} ${state}`), `${width} ${state}`).toEqual(before);

        await field.fill(`${variant.name} ${width} ${Date.now()}`);
        await expect(status).toHaveAttribute("data-state", "unsaved");
        await same("unsaved");

        let release = (): void => {};
        const held = new Promise<void>((resolve) => { release = resolve; });
        await page.route(SETTINGS, async (route) => {
          if (route.request().method() === "PUT") await held;
          await route.continue();
        });
        await save.click();
        await expect(status).toHaveAttribute("data-state", "saving");
        await same("saving");
        release();
        await expect(status).toHaveAttribute("data-state", "saved-now");
        await same("just saved");
        await page.unroute(SETTINGS);

        const gone = async (route: Route) => {
          if (route.request().method() === "PUT") await route.fulfill({ status: 409, json: { error: "stale", code: "CONFLICT", details: { reason: "stale" } } });
          else await route.fulfill({ status: 404, json: { error: "gone", code: "NOT_FOUND" } });
        };
        await field.fill(`gone ${width} ${Date.now()}`);
        await page.route(SETTINGS, gone);
        const stored = await save.textContent();
        await save.click();
        await expect(save).not.toHaveText(stored ?? "");
        await same("record gone");
        await page.unroute(SETTINGS, gone);

        for (const section of ["users", "references"]) {
          await page.goto(`/admin/system?tab=${section}`);
          await expect(page.getByRole("tabpanel")).toBeVisible();
          await same(section);
        }
      }

      await page.goto("/admin/system?tab=settings");
      await field.fill("");
      await save.click();
      await expect(status).toHaveAttribute("data-state", "saved-now");
    });

    test("shows its sections once, without moving any between first paint and the loaded page", async ({ page }) => {
      await prepare(page, variant);
      await page.addInitScript(() => {
        const seen = new Set<string>();
        Object.assign(window, { seenRows: seen });
        const sample = () => {
          const shown = Array.from(document.querySelectorAll("header.admin-bar [role=tab]:not([data-overflow])"), (tab) => tab.textContent?.trim() ?? "");
          if (shown.length > 0 && document.fonts.status === "loaded") seen.add(shown.join("|"));
          requestAnimationFrame(() => setTimeout(sample));
        };
        requestAnimationFrame(() => setTimeout(sample));
      });
      for (const width of [1280, 1800]) {
        await page.setViewportSize({ width, height: 900 });
        for (const section of ["settings", "users"]) {
          await page.goto(`/admin/system?tab=${section}`);
          await page.waitForLoadState("networkidle");
          const rows = await page.evaluate(() => {
            const seen: unknown = Reflect.get(window, "seenRows");
            return seen instanceof Set ? Array.from(seen, String) : [];
          });
          expect(rows, `${width} ${section}`).toHaveLength(1);
        }
      }
    });
  });
}
