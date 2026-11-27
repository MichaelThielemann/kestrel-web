import type { Locator, Page, Route } from "@playwright/test";
import { ADMIN_STATE, VISUAL_IMAGE } from "../../support/env.ts";
import { expect, test } from "../../support/fixtures.ts";
import type { Seed } from "../../support/seed.ts";

const SETUPS = [
  { name: "desktop-light", width: 1440, height: 900, scheme: "light" as const, all: true },
  { name: "desktop-dark", width: 1440, height: 900, scheme: "dark" as const, all: true },
  { name: "phone-light", width: 390, height: 844, scheme: "light" as const, all: false },
  { name: "phone-dark", width: 390, height: 844, scheme: "dark" as const, all: false },
];

test.skip(process.env.KESTREL_E2E_VISUAL !== "1", `screenshots are compared only inside ${VISUAL_IMAGE}; run pnpm test:e2e:visual`);

const FILE_USED = "Titelbild-Startseite.png";
const FILE_MANY = "Gruppenfoto.png";
const FILE_LONG = "Sehr-langer-Dateiname-fuer-die-Pruefung-des-Loeschdialogs-mit-vielen-Woertern-2026.png";
const FILE_FREE = "Frei-eins.png";
const FILE_FREE_TOO = "Frei-zwei.png";

async function withoutTrash(page: Page): Promise<void> {
  await page.route("**/api/admin/schema", async (route) => {
    const response = await route.fetch();
    const schema: Record<string, unknown> = await response.json();
    delete schema.mediaTrash;
    await route.fulfill({ response, json: schema });
  });
}

async function openDelete(page: Page, names: string[]): Promise<Locator> {
  await withoutTrash(page);
  await page.goto("/admin/media");
  for (const name of names) await page.getByRole("checkbox", { name: `${name} auswählen` }).check();
  await page.getByRole("toolbar").getByRole("button", { name: "Löschen", exact: true }).click();
  return page.getByRole("dialog");
}

async function settled(dialog: Locator): Promise<void> {
  await expect(dialog.locator("[data-test=remove-confirm]")).toBeVisible();
  await expect(dialog.locator(".ui-reference-list__label", { hasText: /^pages\// })).toHaveCount(0);
  await expect(dialog.locator(".media-removal-list__row").first()).toBeVisible();
}

const referrersLookup = "**/api/admin/references/to/media?*";

async function stableReferrers(page: Page, seed: Seed): Promise<void> {
  const order = [seed.home, seed.about, seed.team, seed.projects, seed.news];
  await page.route(/\/api\/media\/[0-9a-f-]+$/, async (route) => {
    if (route.request().method() !== "DELETE") return route.fallback();
    const response = await route.fetch();
    const body: { details?: { referrers?: { id: string }[] } } = await response.json().catch(() => ({}));
    body.details?.referrers?.sort((a, b) => order.indexOf(a.id) - order.indexOf(b.id));
    return route.fulfill({ response, json: body });
  });
  await page.route(referrersLookup, async (route) => {
    const response = await route.fetch();
    const found: Record<string, { id: string }[]> = await response.json();
    for (const refs of Object.values(found)) refs.sort((a, b) => order.indexOf(a.id) - order.indexOf(b.id));
    await route.fulfill({ response, json: found });
  });
}

async function checkPassed(page: Page): Promise<void> {
  await page.route(referrersLookup, (route) => route.fulfill({ json: {} }));
}

async function confirm(dialog: Locator): Promise<void> {
  await dialog.locator("[data-test=remove-confirm]").click();
}

async function answerDeletes(page: Page, answer: (route: Route, n: number) => Promise<void>): Promise<void> {
  let n = 0;
  await page.route(/\/api\/media\/[0-9a-f-]+$/, async (route) => {
    if (route.request().method() !== "DELETE") return route.fallback();
    n += 1;
    return answer(route, n);
  });
}

for (const setup of SETUPS) {
  test.describe(`delete dialogs, ${setup.name}`, () => {
    test.use({ storageState: ADMIN_STATE, colorScheme: setup.scheme, viewport: { width: setup.width, height: setup.height } });

    test.beforeEach(({ page, seed }) => stableReferrers(page, seed));

    const shot = async (dialog: Locator, state: string, mask: Locator[] = []): Promise<void> => {
      await expect(dialog).toHaveScreenshot(`${state}-${setup.name}.png`, { mask });
    };

    test("every selected file in use", async ({ page }) => {
      const dialog = await openDelete(page, [FILE_USED, FILE_MANY, FILE_LONG]);
      await settled(dialog);
      await expect(dialog.locator("[data-test=remove-confirm]")).toBeDisabled();
      await shot(dialog, "all-in-use");
    });

    test("some selected files in use", async ({ page }) => {
      const dialog = await openDelete(page, [FILE_USED, FILE_MANY, FILE_LONG, FILE_FREE, FILE_FREE_TOO]);
      await settled(dialog);
      await expect(dialog.locator("[data-test=remove-confirm]")).toBeEnabled();
      await shot(dialog, "mixed");
    });

    test("no selected file in use", async ({ page }) => {
      const dialog = await openDelete(page, [FILE_FREE, FILE_FREE_TOO]);
      await expect(dialog.getByText("Dateien, auf die eine Seite verweist")).toBeVisible();
      await shot(dialog, "none-in-use");
    });

    test("a refusal after a passed check", async ({ page }) => {
      await checkPassed(page);
      const dialog = await openDelete(page, [FILE_USED, FILE_MANY, FILE_LONG]);
      await expect(dialog.locator("[data-test=remove-confirm]")).toBeEnabled();
      await confirm(dialog);
      await expect(page.getByRole("dialog", { name: "Keine Datei gelöscht" })).toBeVisible();
      await expect(dialog.locator(".ui-reference-list__label", { hasText: /^pages\// })).toHaveCount(0);
      await shot(dialog, "result-in-use");
    });

    test("one file deleted, the others still in use", async ({ page, seed }) => {
      await checkPassed(page);
      await answerDeletes(page, (route) => (route.request().url().endsWith(seed.fileFree) ? route.fulfill({ json: {} }) : route.fallback()));
      const dialog = await openDelete(page, [FILE_FREE, FILE_MANY, FILE_USED]);
      await confirm(dialog);
      await expect(page.getByRole("dialog", { name: "1 von 3 gelöscht" })).toBeVisible();
      await shot(dialog, "result-partial");
    });

    test("a real error", async ({ page }) => {
      await answerDeletes(page, (route) => route.fulfill({ status: 500, json: { error: "Der Speicher antwortet nicht", code: "INTERNAL", retryable: false } }));
      const dialog = await openDelete(page, [FILE_FREE, FILE_FREE_TOO]);
      await confirm(dialog);
      await expect(page.getByRole("dialog", { name: "Keine Datei gelöscht" })).toBeVisible();
      await shot(dialog, "result-error", [dialog.locator(".ui-progress-row__message"), dialog.locator(".ui-progress-row__actions")]);
    });

    test("the check could not be completed", async ({ page }) => {
      await page.route(referrersLookup, (route) => route.fulfill({ status: 502, json: { error: "bad gateway", code: "UNAVAILABLE", retryable: true } }));
      const dialog = await openDelete(page, [FILE_FREE, FILE_FREE_TOO]);
      await expect(dialog.locator(".ui-alert--warning")).toBeVisible();
      await shot(dialog, "unverified", [dialog.locator(".ui-alert")]);
    });

    test("a run under way and a run that was stopped", async ({ page }) => {
      test.skip(!setup.all, "shot on the wide screens only");
      await checkPassed(page);
      let release = (): void => undefined;
      const gate = new Promise<void>((resolve) => { release = resolve; });
      await answerDeletes(page, async (route, n) => {
        if (n === 2) await gate;
        await route.fulfill({ json: {} });
      });
      const dialog = await openDelete(page, [FILE_FREE, FILE_FREE_TOO, FILE_USED]);
      await confirm(dialog);
      await expect(dialog.getByRole("button", { name: "Anhalten" })).toBeEnabled();
      await shot(dialog, "busy");
      await dialog.getByRole("button", { name: "Anhalten" }).click();
      release();
      await expect(page.getByRole("dialog", { name: /^\d+ von 3 gelöscht$/ })).toBeVisible();
      await shot(dialog, "stopped");
    });
  });
}

for (const setup of SETUPS.filter((s) => s.all)) {
  test.describe(`collection delete dialog, ${setup.name}`, () => {
    test.use({ storageState: ADMIN_STATE, colorScheme: setup.scheme, viewport: { width: setup.width, height: setup.height } });

    async function referrers(page: Page, seed: Seed): Promise<void> {
      const refs = [seed.home, seed.about, seed.team, seed.news, seed.draft].map((id) => ({ type: "pages", id, field: "body" }));
      refs.push({ type: "blog", id: seed.post, field: "body" });
      await page.route(`**/api/admin/references/to/pages/${seed.projects}`, (route) => route.fulfill({ json: refs }));
    }

    test("records that other records refer to", async ({ page, seed }) => {
      await referrers(page, seed);
      await page.goto("/admin/pages");
      await page.getByRole("button", { name: "Projekte löschen" }).click();
      const dialog = page.getByRole("dialog");
      await expect(dialog.locator(".collection-delete__warn a").first()).toBeVisible();
      await expect(dialog.locator(".ui-reference-list__label", { hasText: /^(pages|blog)\// })).toHaveCount(0);
      await expect(dialog).toHaveScreenshot(`collection-references-${setup.name}.png`);
    });
  });
}
