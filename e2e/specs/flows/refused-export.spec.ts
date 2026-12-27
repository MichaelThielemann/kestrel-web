import { join } from 'node:path'
import { DatabaseSync } from 'node:sqlite'
import type { Page } from '@playwright/test'
import { Api, idOf } from '../../support/api.ts'
import { ADMIN, EXTRA_PORTS, WORK_DIR } from '../../support/env.ts'
import { startExtraServer, type ExtraServer } from '../../support/extra-server.ts'
import { expect, test } from '../../support/fixtures.ts'

const URL = `http://127.0.0.1:${EXTRA_PORTS.refusedExport}`
const DIR = join(WORK_DIR, 'refused-export')
const TOO_LONG = 205
let server: ExtraServer | undefined

test.use({ baseURL: URL, storageState: { cookies: [], origins: [] } })

test.beforeAll(async () => {
  server = await startExtraServer(EXTRA_PORTS.refusedExport, DIR, { KESTREL_PLAYGROUND_TRANSFER: '1' })
})

test.afterAll(async () => {
  await server?.stop()
  server = undefined
})

function storeLongNames(ids: readonly string[]): void {
  const db = new DatabaseSync(join(DIR, 'data', 'kestrel.db'))
  try {
    for (const [at, id] of ids.entries()) {
      const name = `konto-${at}-`.padEnd(TOO_LONG, 'n')
      expect(
        db.prepare('UPDATE "authn_users" SET "username" = ?, "usernameKey" = ? WHERE "id" = ?').run(name, name, id)
          .changes,
      ).toBe(1)
    }
  } finally {
    db.close()
  }
}

async function signIn(page: Page): Promise<void> {
  await page.goto('/admin')
  await page.getByRole('textbox', { name: 'Benutzername' }).fill(ADMIN.username)
  await page.getByLabel('Passwort', { exact: true }).fill(ADMIN.password)
  await page.getByRole('button', { name: 'Anmelden' }).click()
  await expect(page.getByRole('heading', { level: 1, name: 'Übersicht' })).toBeVisible()
}

test('an export refused for names that are too long names each account and leads to it, and runs once they are shorter', async ({
  page,
  context,
}) => {
  test.setTimeout(420_000)
  const api = await new Api(URL).login(ADMIN.username, ADMIN.password)
  const ids: string[] = []
  for (const at of [0, 1])
    ids.push(
      idOf(
        await api.call('POST', '/users', {
          username: `konto-${at}`,
          password: 'long-enough-phrase',
          roles: ['editor'],
        }),
      ),
    )
  storeLongNames(ids)

  await signIn(page)
  await page.goto('/admin/system?tab=transfer')
  await page.getByRole('button', { name: 'Export starten' }).click()
  await expect(page.getByText('Betroffene Einträge: 2')).toBeVisible({ timeout: 200_000 })
  const entries = page.locator('.transfer-entries__item')
  await expect(entries).toHaveCount(2)
  for (const at of [0, 1]) {
    await expect(entries.nth(at)).toContainText('Der Benutzername ist länger als 200 Zeichen.')
    await expect(entries.nth(at)).toContainText('Benutzernamen kürzen.')
  }

  for (const at of [0, 1]) {
    const opened = context.waitForEvent('page')
    await entries.nth(at).getByRole('link').click()
    const account = await opened
    const field = account.getByRole('dialog').getByLabel('Benutzername')
    await expect(field).toHaveValue(/^konto-\d-n+$/)
    await expect(account.getByRole('dialog').locator('.ui-field__error')).toHaveCount(0)
    await field.fill(`kurz-${at}`)
    await account.getByRole('dialog').getByRole('button', { name: 'Speichern' }).click()
    await expect(account.getByRole('dialog')).toBeHidden()
    await account.close()
  }

  await page.getByRole('button', { name: 'Neuer Export' }).click()
  await page.getByRole('button', { name: 'Export starten' }).click()
  await expect(page.getByText('Der Export ist fertig')).toBeVisible({ timeout: 200_000 })
})
