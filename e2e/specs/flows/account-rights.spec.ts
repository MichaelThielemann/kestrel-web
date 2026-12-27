import { join } from 'node:path'
import type { Page } from '@playwright/test'
import { Api, idOf } from '../../support/api.ts'
import { ADMIN, EXTRA_PORTS, WORK_DIR } from '../../support/env.ts'
import { startExtraServer, type ExtraServer } from '../../support/extra-server.ts'
import { expect, test } from '../../support/fixtures.ts'

const SERVER_URL = `http://127.0.0.1:${EXTRA_PORTS.accountRights}`
const MANAGER = { username: 'manager', password: 'manager-passphrase' }
let server: ExtraServer | undefined
let admin: Api
let authorId = ''

test.use({ baseURL: SERVER_URL, storageState: { cookies: [], origins: [] } })

test.beforeAll(async () => {
  server = await startExtraServer(EXTRA_PORTS.accountRights, join(WORK_DIR, 'account-rights'), {
    KESTREL_PLAYGROUND_USER_MANAGER: '1',
  })
  admin = await new Api(SERVER_URL).login(ADMIN.username, ADMIN.password)
  await admin.call('POST', '/users', { ...MANAGER, roles: ['manager'] })
  authorId = idOf(
    await admin.call('POST', '/users', { username: 'author', password: 'author-passphrase', roles: ['author'] }),
  )
})

test.afterAll(async () => {
  await server?.stop()
  server = undefined
})

async function openUsers(page: Page): Promise<void> {
  await page.goto('/admin/login')
  await page.getByRole('textbox', { name: 'Benutzername' }).fill(MANAGER.username)
  await page.getByLabel('Passwort', { exact: true }).fill(MANAGER.password)
  await page.getByRole('button', { name: 'Anmelden' }).click()
  await expect(page).not.toHaveURL(/\/admin\/login/)
  await page.goto('/admin/system?tab=users')
  await expect(page.getByRole('row', { name: /author/ })).toBeVisible()
}

const rowMenu = (page: Page, username: string) => page.getByRole('button', { name: `Aktionen für ${username}` }).click()

test('an account with more rights can only be viewed', async ({ page }) => {
  await openUsers(page)

  await rowMenu(page, 'admin')
  await expect(page.getByRole('menuitem')).toHaveCount(1)
  await page.getByRole('menuitem', { name: /^Ansehen/ }).click()
  const view = page.getByRole('dialog', { name: 'Benutzer ansehen' })
  await expect(view).toContainText('Dieses Konto hat Rechte, die dem eigenen Konto fehlen')
  await expect(view.getByRole('textbox', { name: 'Benutzername' })).toHaveAttribute('readonly', '')
  await expect(view.getByRole('button', { name: 'Speichern' })).toHaveCount(0)
})

test('only the roles the caller holds are offered for a new account', async ({ page }) => {
  await openUsers(page)

  await page.getByRole('button', { name: 'Benutzer anlegen' }).first().click()
  const dialog = page.getByRole('dialog', { name: 'Benutzer anlegen' })
  await expect(dialog.getByRole('checkbox', { name: 'author' })).toBeVisible()
  await expect(dialog.getByRole('checkbox', { name: 'manager' })).toBeVisible()
  await expect(dialog.getByRole('checkbox', { name: 'admin' })).toHaveCount(0)
  await dialog
    .getByRole('button', { name: /Rollen/ })
    .first()
    .click()
  await expect(
    page
      .getByRole('dialog', { name: 'Hilfe zu Rollen' })
      .getByText(
        /Nicht zur Wahl stehen diese Rollen mit Rechten, die dem eigenen Konto fehlen: admin, editor, viewer\./,
      ),
  ).toBeVisible()
})

test('a change the server refuses because the account gained rights names the cause and the fix', async ({ page }) => {
  await openUsers(page)

  await rowMenu(page, 'author')
  await page.getByRole('menuitem', { name: 'Bearbeiten' }).click()
  const dialog = page.getByRole('dialog', { name: 'Benutzer bearbeiten' })
  await expect(dialog.getByRole('checkbox', { name: 'author' })).toBeChecked()
  await admin.call('PATCH', `/users/${authorId}`, { roles: ['admin'] })
  await dialog.getByRole('textbox', { name: 'Benutzername' }).fill('writer')
  await dialog.getByRole('button', { name: 'Speichern' }).click()

  await expect(dialog.getByRole('alert')).toContainText(
    'Der Benutzer konnte nicht gespeichert werden. Dieses Konto hat Rechte, die dem eigenen Konto fehlen.',
  )
  await expect(dialog.getByRole('alert')).toContainText(
    'Lösung: Die Änderung von einem Konto mit allen Rechten dieses Kontos ausführen lassen.',
  )
  await admin.call('PATCH', `/users/${authorId}`, { roles: ['author'] })
})
