import { join } from "node:path";
import type { Locator, Page } from "@playwright/test";
import { Api, idOf } from "../../support/api.ts";
import { ADMIN, EXTRA_PORTS, WORK_DIR } from "../../support/env.ts";
import { startExtraServer, type ExtraServer } from "../../support/extra-server.ts";
import { expect, test } from "../../support/fixtures.ts";
import { headerAction } from "../../support/header.ts";

const SERVER_URL = `http://127.0.0.1:${EXTRA_PORTS.schedulePicker}`;
const DIR = join(WORK_DIR, "schedule-picker");
let server: ExtraServer | undefined;

test.use({ baseURL: SERVER_URL, storageState: { cookies: [], origins: [] } });
test.describe.configure({ mode: "serial" });

test.beforeAll(async () => {
  server = await startExtraServer(EXTRA_PORTS.schedulePicker, DIR, { KESTREL_PLAYGROUND_WORKFLOW: "1" });
});

test.afterAll(async () => {
  await server?.stop();
  server = undefined;
});

async function openScheduleDialog(page: Page, slug: string): Promise<Locator> {
  const admin = await new Api(SERVER_URL).login(ADMIN.username, ADMIN.password);
  const id = idOf(await admin.call("POST", "/blog", { locale: "de", slug, title: "Termin", status: "draft", body: [] }));
  await page.goto("/admin");
  await page.getByRole("textbox", { name: "Benutzername" }).fill(ADMIN.username);
  await page.getByLabel("Passwort", { exact: true }).fill(ADMIN.password);
  await page.getByRole("button", { name: "Anmelden" }).click();
  await expect(page.getByRole("heading", { level: 1, name: "Übersicht" })).toBeVisible();
  await page.goto(`/admin/blog/${id}?locale=de`);
  const step = "Planen: Veröffentlichen …";
  if ((page.viewportSize()?.width ?? 0) >= 640) await headerAction(page, step);
  else {
    await page.getByRole("button", { name: "Mehr Aktionen" }).click();
    await page.getByRole("menuitem", { name: step, exact: true }).click();
  }
  return page.getByRole("dialog", { name: "Planen: Veröffentlichen" });
}

const onTop = (target: Locator): Promise<boolean> =>
  target.evaluate((element) => {
    const box = element.getBoundingClientRect();
    return element.contains(document.elementFromPoint(box.x + box.width / 2, box.y + box.height / 2));
  });

for (const [width, height] of [[1440, 900], [390, 844]] as const) {
  test(`opens the calendar of a planned publication above its dialog at ${width} px`, async ({ page }) => {
    await page.setViewportSize({ width, height });
    const dialog = await openScheduleDialog(page, `termin-${width}`);
    await dialog.getByRole("button", { name: "Kalender öffnen" }).click();
    const calendar = page.locator(".ui-datepicker__content");
    await expect(calendar).toBeVisible();

    const next = calendar.getByRole("button", { name: "Nächster Monat" });
    await expect.poll(() => onTop(next)).toBe(true);
    await next.click();
    await calendar.locator(".ui-datepicker__cell:not([data-outside-view])").getByText("15", { exact: true }).click();
    await expect(dialog.getByRole("spinbutton", { name: "Tag" })).toHaveText("15");
  });
}
