import type { Locator, Page, Route } from "@playwright/test";
import { isRecord } from "../../support/api.ts";
import { ADMIN_STATE, VISUAL_IMAGE } from "../../support/env.ts";
import { expect, test } from "../../support/fixtures.ts";
import type { Seed } from "../../support/seed.ts";

const SETUPS = [
  { name: "desktop-light", width: 1440, height: 900, scheme: "light" as const },
  { name: "desktop-dark", width: 1440, height: 900, scheme: "dark" as const },
  { name: "phone-light", width: 390, height: 844, scheme: "light" as const },
  { name: "phone-dark", width: 390, height: 844, scheme: "dark" as const },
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
    const body: unknown = await response.json();
    if (!isRecord(body)) throw new Error("the admin schema is not an object");
    const schema = body;
    delete schema.mediaTrash;
    await route.fulfill({ response, json: schema });
  });
}

async function openDelete(page: Page, names: string[]): Promise<Locator> {
  await withoutTrash(page);
  await page.goto("/admin/media");
  for (const name of names) await page.getByRole("checkbox", { name: `${name} auswählen` }).check();
  const oneFile = names.length === 1 && /\.\w+$/.test(names[0] ?? "") && (page.viewportSize()?.width ?? 0) >= 1024;
  const scope = oneFile ? page.getByRole("complementary", { name: "Dateidetails" }) : page.getByRole("toolbar");
  await scope.getByRole("button", { name: "Löschen", exact: true }).click();
  return page.getByRole("dialog");
}

async function settled(dialog: Locator): Promise<void> {
  await expect(dialog.locator("[data-test=remove-confirm]")).toBeVisible();
  await expect(dialog.locator(".ui-reference-list__label", { hasText: /^pages\// })).toHaveCount(0);
  await expect(dialog.locator(".media-removal-list__row").first()).toBeVisible();
}

async function refused(page: Page, dialog: Locator): Promise<void> {
  await expect(page.getByRole("dialog", { name: "Nicht gelöscht" })).toBeVisible();
  await expect(dialog.locator(".ui-reference-list__label", { hasText: /^pages\// })).toHaveCount(0);
  await expect(dialog.locator(".media-removal-list__row").first()).toBeVisible();
  await expect(dialog.locator("[data-test=remove-confirm]")).toHaveCount(0);
  await expect(dialog.locator("[data-test=remove-cancel]")).toHaveText("Schließen");
}

async function fixedRequestIds(page: Page): Promise<void> {
  await page.addInitScript(() => {
    const random = crypto.getRandomValues.bind(crypto);
    crypto.getRandomValues = <T extends ArrayBufferView>(array: T): T => {
      if (array instanceof Uint8Array && array.length === 6) array.set([0x01, 0x23, 0x45, 0x67, 0x89, 0xab]);
      else random(array);
      return array;
    };
  });
}

const referrersLookup = "**/api/admin/references/to/media?*";

async function checkPassed(page: Page): Promise<void> {
  await page.route(referrersLookup, (route) => route.fulfill({ json: { referrers: {} } }));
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

    const shot = async (dialog: Locator, state: string, mask: Locator[] = []): Promise<void> => {
      await expect(dialog).toHaveScreenshot(`${state}-${setup.name}.png`, { mask });
    };

    test("every selected file in use", async ({ page }) => {
      const dialog = await openDelete(page, [FILE_USED, FILE_MANY, FILE_LONG]);
      await refused(page, dialog);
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
      await expect(dialog.getByText("Das kann nicht rückgängig gemacht werden")).toBeVisible();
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
      await fixedRequestIds(page);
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

    test("one file, in use", async ({ page }) => {
      const dialog = await openDelete(page, [FILE_USED]);
      await refused(page, dialog);
      await shot(dialog, "single-in-use");
    });

    test("one of two files in use", async ({ page }) => {
      const dialog = await openDelete(page, [FILE_USED, FILE_FREE]);
      await settled(dialog);
      await expect(dialog.getByRole("button", { name: "Eine ungenutzte Datei endgültig löschen" })).toBeEnabled();
      await shot(dialog, "single-unused");
    });

    test("a folder holding a file in use", async ({ page }) => {
      const dialog = await openDelete(page, ["Archiv"]);
      await refused(page, dialog);
      await shot(dialog, "folder-in-use");
    });

    test("a folder and a file, with the option to delete the content", async ({ page }) => {
      const dialog = await openDelete(page, ["Entwuerfe", FILE_FREE]);
      await expect(dialog.getByRole("checkbox", { name: /^Auch den Inhalt des Ordners löschen \(\d+ Datei(en)?\)$/ })).toBeVisible();
      await expect(dialog.locator(".media-removal-list__row")).toHaveCount(2);
      await shot(dialog, "folder-recursive");
    });

    test("a usage refusal and a real error in one result", async ({ page, seed }) => {
      await fixedRequestIds(page);
      await checkPassed(page);
      await answerDeletes(page, (route) => (route.request().url().endsWith(seed.fileFree) ? route.fulfill({ status: 500, json: { error: "Der Speicher antwortet nicht", code: "INTERNAL", retryable: false } }) : route.fallback()));
      const dialog = await openDelete(page, [FILE_FREE, FILE_MANY]);
      await confirm(dialog);
      await expect(page.getByRole("dialog", { name: "Keine Datei gelöscht" })).toBeVisible();
      await expect(dialog.locator(".ui-alert")).toHaveCount(2);
      await shot(dialog, "result-both", [dialog.locator(".ui-progress-row__message"), dialog.locator(".ui-progress-row__actions")]);
    });

    test("the trash dialog for a file in use", async ({ page }) => {
      await page.goto("/admin/media");
      await page.getByRole("checkbox", { name: `${FILE_MANY} auswählen` }).check();
      await page.getByRole("checkbox", { name: `${FILE_FREE} auswählen` }).check();
      await page.getByRole("toolbar").getByRole("button", { name: "Löschen", exact: true }).click();
      const dialog = page.getByRole("dialog");
      await settled(dialog);
      await shot(dialog, "trash-in-use");
    });

    test("a move to the trash that left a file in use behind, with the undo", async ({ page, seed }) => {
      await page.route("**/api/media/trash", (route) => (route.request().method() === "POST"
        ? route.fulfill({ json: { ids: [seed.fileFree], unchanged: [], skipped: [{ id: seed.fileUsedMany, reason: "referenced" }], trashVersions: {} } })
        : route.fallback()));
      await page.goto("/admin/media");
      await page.getByRole("checkbox", { name: `${FILE_MANY} auswählen` }).check();
      await page.getByRole("checkbox", { name: `${FILE_FREE} auswählen` }).check();
      await page.getByRole("toolbar").getByRole("button", { name: "Löschen", exact: true }).click();
      const dialog = page.getByRole("dialog");
      await settled(dialog);
      await confirm(dialog);
      await expect(page.getByRole("dialog", { name: "Nicht alles in den Papierkorb verschoben" })).toBeVisible();
      await expect(dialog.getByRole("button", { name: "Rückgängig" })).toBeVisible();
      await shot(dialog, "trash-result");
    });

    test("a run under way and a run that was stopped", async ({ page }) => {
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

for (const setup of SETUPS) {
  test.describe(`collection delete dialog, ${setup.name}`, () => {
    test.use({ storageState: ADMIN_STATE, colorScheme: setup.scheme, viewport: { width: setup.width, height: setup.height } });

    async function referrers(page: Page, seed: Seed): Promise<void> {
      const refs = [seed.home, seed.about, seed.team, seed.news, seed.draft].map((id) => ({ type: "pages", id, fields: ["body"] }));
      refs.push({ type: "blog", id: seed.post, fields: ["body"] });
      const refusals = refs.map((ref) => ({ reason: "reference", step: "references.guard:pages", type: ref.type, id: ref.id }));
      await page.route("**/api/admin/references/to/pages?*", (route) => route.fulfill({ json: { referrers: { [seed.projects]: refs }, refusals: { [seed.projects]: refusals } } }));
    }

    test("records that other records refer to", async ({ page, seed }) => {
      await referrers(page, seed);
      await page.goto("/admin/pages");
      if (setup.width < 600) {
        await page.getByRole("button", { name: "Mehr Aktionen für Projekte" }).click();
        await page.getByRole("menuitem", { name: "Löschen" }).click();
      } else {
        await page.getByRole("button", { name: "Projekte löschen" }).click();
      }
      const dialog = page.getByRole("dialog");
      await expect(dialog.locator(".delete-reasons a").first()).toBeVisible();
      await expect(dialog.locator(".ui-reference-list__label", { hasText: /^(pages|blog)\// })).toHaveCount(0);
      await expect(dialog).toHaveScreenshot(`collection-references-${setup.name}.png`);
    });

    test("a refusal after the check", async ({ page, seed }) => {
      const refuse = (id: string, referrers: string[]) => page.route(`**/api/pages/${id}`, (route) => (route.request().method() === "DELETE"
        ? route.fulfill({ status: 409, json: { error: "pages is referenced", code: "CONFLICT", retryable: false, details: { referrers: referrers.map((ref) => ({ type: "pages", id: ref, fields: ["body"] })) } } })
        : route.fallback()));
      await page.route("**/api/admin/references/to/pages?*", (route) => route.fulfill({ json: { referrers: {} } }));
      await refuse(seed.projects, [seed.home, seed.news, seed.about, seed.team]);
      await refuse(seed.news, [seed.home]);
      await page.goto("/admin/pages");
      await page.getByRole("button", { name: "Liste", exact: true }).click();
      await page.getByRole("checkbox", { name: "Projekte auswählen" }).check();
      await page.getByRole("checkbox", { name: "Aktuelles auswählen" }).check();
      await page.getByRole("toolbar").getByRole("button", { name: "Löschen", exact: true }).click();
      const dialog = page.getByRole("dialog");
      await dialog.getByRole("button", { name: "Löschen", exact: true }).click();
      await expect(page.getByRole("dialog", { name: "Nicht gelöscht" })).toBeVisible();
      await expect(dialog.locator(".collection-refused__row")).toHaveCount(2);
      await expect(dialog.locator(".ui-reference-list__label", { hasText: /^pages\// })).toHaveCount(0);
      await expect(dialog.locator(".ui-dialog__footer").getByRole("button", { name: "Schließen" })).toBeVisible();
      await expect(dialog).toHaveScreenshot(`collection-refused-${setup.name}.png`);
    });
  });
}

const TRASHED = [
  { id: "t1", filename: "Altes-Foto.png" },
  { id: "t2", filename: "Banner-Archiv.png" },
  { id: "t3", filename: "Skizze-2024.png" },
];

async function trashPage(page: Page): Promise<void> {
  const items = TRASHED.map((item) => ({
    ...item, folder: "", contentType: "image/png", size: 1000, path: null, available: true, createdAt: 1, updatedAt: 1, provenance: { origin: "human" },
    width: null, height: null, alt: null, title: null, description: null, variants: [], variantCounts: { done: 0, pending: 0, error: 0, failed: 0 },
    focus: null, framing: { focus: null, crops: {}, width: null, height: null, ratios: [] }, trashedAt: 1_700_000_000_000, expiresAt: 1_900_000_000_000,
  }));
  await page.route("**/api/media/trash?*", (route) => route.fulfill({ json: { items, total: items.length } }));
  await page.goto("/admin/media?trash=1");
  await expect(page.getByRole("checkbox", { name: "Altes-Foto.png auswählen" })).toBeVisible();
}

for (const setup of SETUPS) {
  test.describe(`trash dialogs, ${setup.name}`, () => {
    test.use({ storageState: ADMIN_STATE, colorScheme: setup.scheme, viewport: { width: setup.width, height: setup.height } });

    test("delete for good, and what was kept", async ({ page }) => {
      await trashPage(page);
      await page.route("**/api/media/trash/purge", (route) => route.fulfill({ json: { ids: ["t1"], unchanged: [], skipped: [{ id: "t2", reason: "referenced" }, { id: "t3", reason: "not_found" }], trashVersions: {} } }));
      await page.getByRole("checkbox", { name: "Altes-Foto.png auswählen" }).check();
      await page.getByRole("checkbox", { name: "Banner-Archiv.png auswählen" }).check();
      await page.getByRole("checkbox", { name: "Skizze-2024.png auswählen" }).check();
      await page.getByRole("toolbar").getByRole("button", { name: "Endgültig löschen" }).click();
      const dialog = page.getByRole("dialog");
      await expect(dialog.locator(".media-removal-list__row")).toHaveCount(3);
      await expect(dialog.locator("[data-test=remove-confirm]")).toBeEnabled();
      await expect(dialog).toHaveScreenshot(`purge-confirm-${setup.name}.png`);
      await dialog.locator("[data-test=remove-confirm]").click();
      await expect(page.getByRole("dialog", { name: "Nicht alles wurde entfernt" })).toBeVisible();
      await expect(dialog).toHaveScreenshot(`purge-result-${setup.name}.png`);
    });

    test("empty the trash, and a failure", async ({ page }) => {
      await fixedRequestIds(page);
      await trashPage(page);
      await page.route("**/api/media/trash/empty", (route) => route.fulfill({ status: 500, json: { error: "Der Speicher antwortet nicht", code: "INTERNAL", retryable: false } }));
      await page.getByRole("button", { name: "Papierkorb leeren" }).click();
      const dialog = page.getByRole("dialog");
      await expect(dialog.locator("[data-test=remove-confirm]")).toBeVisible();
      await expect(dialog).toHaveScreenshot(`empty-confirm-${setup.name}.png`);
      await dialog.locator("[data-test=remove-confirm]").click();
      await expect(page.getByRole("dialog", { name: "Keine Datei gelöscht" })).toBeVisible();
      await expect(dialog).toHaveScreenshot(`empty-result-${setup.name}.png`, { mask: [dialog.locator(".ui-progress-row__message"), dialog.locator(".ui-progress-row__actions")] });
    });
  });
}
