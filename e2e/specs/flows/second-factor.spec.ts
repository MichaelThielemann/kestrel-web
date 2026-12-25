import { join } from "node:path";
import type { Page } from "@playwright/test";
import { ADMIN, EXTRA_PORTS, WORK_DIR } from "../../support/env.ts";
import { startExtraServer, type ExtraServer } from "../../support/extra-server.ts";
import { expect, test } from "../../support/fixtures.ts";
import { totpNow } from "../../support/totp.ts";

const MFA_PORT = EXTRA_PORTS.secondFactor;
const MFA_URL = `http://127.0.0.1:${MFA_PORT}`;
const MFA_DIR = join(WORK_DIR, "second-factor");
let server: ExtraServer | undefined;
let adminRecoveryCodes: string[] = [];

test.describe.configure({ mode: "serial" });
test.use({ baseURL: MFA_URL, storageState: { cookies: [], origins: [] } });

test.beforeAll(async () => {
  server = await startExtraServer(MFA_PORT, MFA_DIR, { KESTREL_PLAYGROUND_MFA: "1", KESTREL_MFA_KEY: "3c".repeat(32) });
});

test.afterAll(async () => {
  await server?.stop();
  server = undefined;
});

async function fillCredentials(page: Page, username: string, password: string): Promise<void> {
  await page.goto("/admin/login");
  await page.getByRole("textbox", { name: "Benutzername" }).fill(username);
  await page.getByLabel("Passwort", { exact: true }).fill(password);
  await page.getByRole("button", { name: "Anmelden" }).click();
}

async function setUp(page: Page): Promise<string> {
  await expect(page.getByRole("heading", { level: 1, name: "Zweiten Faktor einrichten" })).toBeVisible();
  await expect(page.getByRole("img", { name: "QR-Code für Ihre Authenticator-App" })).toBeVisible();
  const secret = (await page.locator(".login-factor__secret").textContent())?.replace(/\s/g, "") ?? "";
  await page.getByLabel("Code", { exact: true }).fill(totpNow(secret));
  await page.getByRole("button", { name: "Anmelden", exact: true }).click();
  await expect(page.getByRole("heading", { level: 1, name: "Wiederherstellungscodes aufbewahren" })).toBeVisible();
  await expect(page.getByRole("listitem")).toHaveCount(10);
  adminRecoveryCodes = (await page.getByRole("listitem").allTextContents()).map((code) => code.trim());
  await page.getByLabel("Ich habe die Codes gespeichert").check();
  await page.getByRole("button", { name: "Weiter" }).click();
  await expect(page).not.toHaveURL(/\/admin\/login/);
  return secret;
}

test("the first sign-in sets the factor up, and every later one asks for a code", async ({ page }) => {
  await fillCredentials(page, ADMIN.username, ADMIN.password);
  const secret = await setUp(page);

  await page.getByRole("button", { name: "Konto" }).click();
  await page.getByRole("menuitem", { name: "Abmelden" }).click();
  await fillCredentials(page, ADMIN.username, ADMIN.password);
  await expect(page.getByRole("heading", { level: 1, name: "Code eingeben" })).toBeFocused();
  await page.getByLabel("Code", { exact: true }).fill("000000" === totpNow(secret, 1) ? "111111" : "000000");
  await page.getByRole("button", { name: "Anmelden" }).click();
  await expect(page.getByText("Der Code ist falsch oder wurde schon verwendet.")).toBeVisible();
  await page.getByLabel("Code", { exact: true }).fill(totpNow(secret, 1));
  await page.getByRole("button", { name: "Anmelden" }).click();
  await expect(page).not.toHaveURL(/\/admin\/login/);
});

test("an administrator resets another account's factor, which signs it out, and replaces a lost enrollment code with a new one", async ({ page, browser, csp }) => {
  const recovery = [...adminRecoveryCodes];
  await fillCredentials(page, ADMIN.username, ADMIN.password);
  await expect(page.getByRole("heading", { level: 1, name: "Code eingeben" })).toBeVisible();
  await page.getByLabel("Code", { exact: true }).fill(recovery[0] ?? "");
  await page.getByRole("button", { name: "Anmelden" }).click();
  await expect(page).not.toHaveURL(/\/admin\/login/);

  await page.goto("/admin/system?tab=users");
  await page.getByRole("button", { name: "Benutzer anlegen" }).click();
  const create = page.getByRole("dialog", { name: "Benutzer anlegen" });
  await create.getByLabel("Benutzername").fill("second-factor-probe");
  await create.getByLabel(/^Passwort\*?$/).fill("second factor probe passphrase");
  await create.getByLabel("Passwort bestätigen").fill("second factor probe passphrase");
  await create.getByRole("group", { name: "Rollen" }).getByLabel("editor", { exact: true }).check();
  await create.getByRole("button", { name: "Anlegen", exact: true }).click();
  await expect(page.getByRole("cell", { name: "second-factor-probe", exact: true })).toBeVisible();

  const other = await browser.newContext({ baseURL: MFA_URL, storageState: { cookies: [], origins: [] } });
  csp.context(other);
  try {
    const probe = await other.newPage();
    await fillCredentials(probe, "second-factor-probe", "second factor probe passphrase");
    await setUp(probe);
    const token = (await other.cookies()).find((cookie) => cookie.name === "__Host-kestrel_token")?.value ?? "";
    expect((await probe.request.get("/api/me", { headers: { cookie: `__Host-kestrel_token=${token}` } })).status()).toBe(200);

    await page.reload();
    const row = page.getByRole("row", { name: /second-factor-probe/ });
    await expect(row.getByRole("cell", { name: "Eingerichtet" })).toBeVisible();
    await page.getByRole("button", { name: "Aktionen für second-factor-probe" }).click();
    await page.getByRole("menuitem", { name: "Zweiten Faktor zurücksetzen" }).click();
    await expect(page.getByRole("dialog", { name: "Zweiten Faktor von „second-factor-probe“ zurücksetzen?" })).toBeVisible();
    const confirm = page.getByRole("dialog", { name: /^(Zweiten Faktor (von „second-factor-probe“ zurücksetzen\?|zurücksetzen)|Einrichtungscode für „second-factor-probe“)$/ });
    await confirm.getByRole("button", { name: "Zweiten Faktor zurücksetzen" }).click();
    const enrollmentCode = (await confirm.locator(".user-reset-factor__code").textContent())?.trim() ?? "";
    expect(enrollmentCode).toMatch(/^[A-Z2-7]{5}(-[A-Z2-7]{5}){4}$/);
    await confirm.getByRole("button", { name: "Fertig" }).click();
    const discard = page.getByRole("dialog", { name: "Ohne Code schließen?" });
    await discard.getByRole("button", { name: "Zurück zum Code" }).click();
    await expect(confirm.locator(".user-reset-factor__code")).toHaveText(enrollmentCode);
    await confirm.getByRole("button", { name: "Fertig" }).click();
    await discard.getByRole("button", { name: "Ohne Code schließen" }).click();
    await expect(confirm).toBeHidden();
    await expect(row.getByRole("cell", { name: "Eingerichtet", exact: true })).toHaveCount(0);

    await page.getByRole("button", { name: "Aktionen für second-factor-probe" }).click();
    await expect(page.getByRole("menuitem", { name: "Zweiten Faktor zurücksetzen" })).toHaveCount(0);
    await page.getByRole("menuitem", { name: "Einrichtungscode ausstellen" }).click();
    await expect(page.getByRole("dialog", { name: "Einrichtungscode für „second-factor-probe“ ausstellen?" })).toBeVisible();
    const issue = page.getByRole("dialog", { name: /^Einrichtungscode (für „second-factor-probe“( ausstellen\?)?|ausstellen)$/ });
    await issue.getByRole("button", { name: "Einrichtungscode ausstellen" }).click();
    const issuedCode = (await issue.locator(".user-reset-factor__code").textContent())?.trim() ?? "";
    expect(issuedCode).toMatch(/^[A-Z2-7]{5}(-[A-Z2-7]{5}){4}$/);
    expect(issuedCode).not.toBe(enrollmentCode);
    await issue.getByRole("button", { name: "Fertig" }).click();
    await discard.getByRole("button", { name: "Ohne Code schließen" }).click();
    await expect(issue).toBeHidden();

    expect((await probe.request.get("/api/me", { headers: { cookie: `__Host-kestrel_token=${token}` } })).status()).toBe(401);
    await fillCredentials(probe, "second-factor-probe", "second factor probe passphrase");
    await expect(probe.getByRole("heading", { level: 1, name: "Einrichtungscode eingeben" })).toBeVisible();
    await probe.getByLabel("Einrichtungscode").fill(enrollmentCode);
    await probe.getByRole("button", { name: "Weiter" }).click();
    await expect(probe.getByText("Der Einrichtungscode ist falsch.")).toBeVisible();
    await probe.getByLabel("Einrichtungscode").fill(issuedCode);
    await probe.getByRole("button", { name: "Weiter" }).click();
    await setUp(probe);

    await page.reload();
    await expect(row.getByRole("cell", { name: "Eingerichtet" })).toBeVisible();
  } finally {
    await other.close();
  }
});
