import { randomUUID } from "node:crypto";
import { join } from "node:path";
import type { Page } from "@playwright/test";
import { Api, idOf, isRecord, until, type Json } from "../../support/api.ts";
import { saveButton } from "../../support/editor.ts";
import { ADMIN, ADMIN_STATE, EXTRA_PORTS, WORK_DIR } from "../../support/env.ts";
import { startExtraServer, type ExtraServer } from "../../support/extra-server.ts";
import { expect, test } from "../../support/fixtures.ts";

type Action = "delete" | "publish" | "unpublish";

const TYPED = "Noch nicht gespeichert";
const title = (page: Page) => page.getByRole("textbox", { name: /^Titel/, includeHidden: true }).first();

async function runJob(api: Api, action: Action, id: string): Promise<void> {
  const updatedAt = await api.versionOf(`/pages/${id}?locale=de`);
  const job = idOf(await api.call("POST", `/admin/pages/bulk/${action}`, { requestKey: randomUUID(), selection: { kind: "entries", entries: [{ id, updatedAt }] }, ...(action === "delete" ? {} : { body: { locale: "de" } }) }));
  await until(`the job to ${action}`, async () => {
    const now = await api.raw("GET", `/admin/bulk-jobs/${job}`);
    return now.status === 404 || now.body.state === "finished";
  });
}

async function edited(page: Page, api: Api, slug: string, status: "draft" | "published", action: Action): Promise<string> {
  const id = idOf(await api.call("POST", "/pages", { locale: "de", slug, title: "Ausgangstitel", status, body: [] }));
  await page.goto(`/admin/pages/${id}?locale=de`);
  await expect(title(page)).toHaveValue("Ausgangstitel");
  await title(page).fill(TYPED);
  await runJob(api, action, id);
  return id;
}

const stored = (api: Api, id: string): Promise<Json> => api.call("GET", `/admin/pages/${id}?locale=de`);

async function removed(api: Api, ...ids: string[]): Promise<void> {
  for (const id of ids) await api.raw("DELETE", `/pages/${id}`);
}

test.describe("saving an entry that a job changed while it was open", () => {
  test.use({ storageState: ADMIN_STATE });

  test("deleted: the form stays, and the entry can be created again from it", async ({ page, adminApi }) => {
    const id = await edited(page, adminApi, "auftrag-geloescht", "draft", "delete");
    await saveButton(page).click();
    const dialog = page.getByRole("dialog", { name: "Eintrag gelöscht" });
    await expect(dialog).toBeVisible();
    await expect(title(page)).toHaveValue(TYPED);
    const created = page.waitForResponse((response) => response.request().method() === "POST" && new URL(response.url()).pathname === "/api/pages");
    await dialog.getByRole("button", { name: "Neu anlegen" }).click();
    const body: unknown = await (await created).json();
    const again = idOf(isRecord(body) ? body : {});
    expect(again).not.toBe(id);
    expect(await stored(adminApi, again)).toMatchObject({ title: TYPED, status: "draft" });
    await removed(adminApi, again);
  });

  test("unpublished: the person chooses the status, and saving keeps the input", async ({ page, adminApi }) => {
    const id = await edited(page, adminApi, "auftrag-zurueckgezogen", "published", "unpublish");
    await saveButton(page).click();
    const dialog = page.getByRole("dialog", { name: "Inzwischen geändert" });
    await expect(dialog.getByText("Dieser Eintrag wurde inzwischen an anderer Stelle zurückgezogen und ist nicht mehr live")).toBeVisible();
    expect(await stored(adminApi, id)).toMatchObject({ title: "Ausgangstitel", status: "draft" });
    await dialog.getByRole("button", { name: "Entwurf", exact: true }).click();
    await dialog.getByRole("button", { name: "Übernehmen und speichern" }).click();
    await expect(dialog).toHaveCount(0);
    await expect(title(page)).toHaveValue(TYPED);
    await expect.poll(async () => (await stored(adminApi, id)).title).toBe(TYPED);
    expect((await stored(adminApi, id)).status).toBe("draft");
    await removed(adminApi, id);
  });

  test("published: the person is told that saving goes live, and the input is kept", async ({ page, adminApi }) => {
    const id = await edited(page, adminApi, "auftrag-veroeffentlicht", "draft", "publish");
    await saveButton(page).click();
    const dialog = page.getByRole("dialog", { name: "Inzwischen geändert" });
    await expect(dialog.getByText("Dieser Eintrag wurde inzwischen an anderer Stelle veröffentlicht")).toBeVisible();
    expect(await stored(adminApi, id)).toMatchObject({ title: "Ausgangstitel", status: "published" });
    await dialog.getByRole("button", { name: "Weiter bearbeiten" }).click();
    await expect(title(page)).toHaveValue(TYPED);
    expect(await stored(adminApi, id)).toMatchObject({ title: "Ausgangstitel" });
    await removed(adminApi, id);
  });
});

test.describe("the same where a live entry is saved into a working copy", () => {
  test.describe.configure({ mode: "serial" });
  test.use({ baseURL: `http://127.0.0.1:${EXTRA_PORTS.openEntry}`, storageState: { cookies: [], origins: [] } });
  let server: ExtraServer | undefined;
  let api: Api;

  test.beforeAll(async () => {
    server = await startExtraServer(EXTRA_PORTS.openEntry, join(WORK_DIR, "open-entry"), { KESTREL_PLAYGROUND_WORKING_COPY: "1" });
    api = await new Api(`http://127.0.0.1:${EXTRA_PORTS.openEntry}`).login(ADMIN.username, ADMIN.password);
  });
  test.afterAll(async () => {
    await server?.stop();
    server = undefined;
  });
  test.beforeEach(async ({ page }) => {
    await page.goto("/admin");
    await page.getByRole("textbox", { name: "Benutzername" }).fill(ADMIN.username);
    await page.getByLabel("Passwort", { exact: true }).fill(ADMIN.password);
    await page.getByRole("button", { name: "Anmelden" }).click();
    await expect(page.getByRole("heading", { level: 1, name: "Übersicht" })).toBeVisible();
  });

  const copy = async (id: string): Promise<unknown> => {
    const { text } = await api.raw("GET", `/admin/pages/${id}/working-copy?locale=de`);
    const answer: unknown = JSON.parse(text);
    return isRecord(answer) ? answer.snapshot : null;
  };

  test("deleted: the form stays, and offers to create the entry again", async ({ page }) => {
    await edited(page, api, "kopie-geloescht", "published", "delete");
    await saveButton(page).click();
    await expect(page.getByRole("dialog", { name: "Eintrag gelöscht" }).getByRole("button", { name: "Neu anlegen" })).toBeVisible();
    await expect(title(page)).toHaveValue(TYPED);
  });

  test("unpublished: the person chooses the status, and the input stays", async ({ page }) => {
    const id = await edited(page, api, "kopie-zurueckgezogen", "published", "unpublish");
    await saveButton(page).click();
    const dialog = page.getByRole("dialog", { name: "Inzwischen geändert" });
    await expect(dialog.getByText("Dieser Eintrag wurde inzwischen an anderer Stelle zurückgezogen und ist nicht mehr live")).toBeVisible();
    await dialog.getByRole("button", { name: "Entwurf", exact: true }).click();
    await dialog.getByRole("button", { name: "Übernehmen und speichern" }).click();
    await expect.poll(async () => (await stored(api, id)).title).toBe(TYPED);
    await expect(title(page)).toHaveValue(TYPED);
  });

  test("published: nothing goes live unasked, and the input can be saved as a working copy", async ({ page }) => {
    const id = await edited(page, api, "kopie-veroeffentlicht", "draft", "publish");
    await saveButton(page).click();
    await expect(page.getByText("Dieser Eintrag ist inzwischen live, deshalb wurde nichts gespeichert.")).toBeVisible();
    await expect(title(page)).toHaveValue(TYPED);
    await saveButton(page).click();
    await expect.poll(() => copy(id)).toMatchObject({ title: TYPED });
    expect(await stored(api, id)).toMatchObject({ title: "Ausgangstitel", status: "published" });
  });
});
