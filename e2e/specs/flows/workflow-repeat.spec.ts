import { join } from 'node:path'
import { Api, idOf, isRecord } from '../../support/api.ts'
import { ADMIN, EXTRA_PORTS, WORK_DIR } from '../../support/env.ts'
import { startExtraServer, type ExtraServer } from '../../support/extra-server.ts'
import { expect, test } from '../../support/fixtures.ts'

const SERVER_URL = `http://127.0.0.1:${EXTRA_PORTS.workflowRepeat}`
let server: ExtraServer | undefined

test.use({ baseURL: SERVER_URL, storageState: { cookies: [], origins: [] } })

test.beforeAll(async () => {
  server = await startExtraServer(EXTRA_PORTS.workflowRepeat, join(WORK_DIR, 'workflow-repeat'), {
    KESTREL_PLAYGROUND_WORKFLOW: '1',
  })
})

test.afterAll(async () => {
  await server?.stop()
  server = undefined
})

test('repeating a step whose answer was lost keeps what was typed since, and says that it is not saved', async ({
  page,
}) => {
  const admin = await new Api(SERVER_URL).login(ADMIN.username, ADMIN.password)
  const id = idOf(
    await admin.call('POST', '/blog', {
      locale: 'de',
      slug: 'wiederholt',
      title: 'Entwurf',
      status: 'draft',
      body: [],
    }),
  )
  await page.goto('/admin')
  await page.getByRole('textbox', { name: 'Benutzername' }).fill(ADMIN.username)
  await page.getByLabel('Passwort', { exact: true }).fill(ADMIN.password)
  await page.getByRole('button', { name: 'Anmelden' }).click()
  await expect(page.getByRole('heading', { level: 1, name: 'Übersicht' })).toBeVisible()
  await page.goto(`/admin/blog/${id}?locale=de`)
  const title = page.getByRole('textbox', { name: 'Titel', exact: true })
  await expect(title).toHaveValue('Entwurf')

  let lost = false
  await page.route(/\/transitions\/publish\?/, async (route) => {
    if (lost) return route.continue()
    lost = true
    await route.fetch()
    await route.fulfill({ status: 502, contentType: 'text/plain', body: 'Bad gateway' })
  })
  const publish = async (): Promise<void> => {
    await page.getByRole('button', { name: 'Veröffentlichen', exact: true }).click()
    const dialog = page.getByRole('dialog')
    await dialog.getByRole('button', { name: 'Veröffentlichen', exact: true }).click()
    await expect(dialog)
      .toBeHidden({ timeout: 15_000 })
      .catch(() => {})
  }
  await publish()
  await expect(page.getByText('Ob „Veröffentlichen“ ausgeführt wurde, ist unbekannt.').first()).toBeVisible()
  const open = page.getByRole('dialog')
  if (await open.isVisible()) await open.getByRole('button', { name: 'Abbrechen' }).click()
  await title.fill('Danach getippt')
  await publish()

  await expect(
    page.getByText('Der Schritt ist bereits ausgeführt. Ihre neuen Änderungen sind noch nicht gespeichert.').first(),
  ).toBeVisible()
  await expect(title).toHaveValue('Danach getippt')
  const stored = await admin.call('GET', `/admin/blog/${id}?locale=de`)
  expect(isRecord(stored) ? [stored.status, stored.title] : null).toEqual(['published', 'Entwurf'])

  await page.getByRole('button', { name: 'Speichern', exact: true }).click()
  const choice = page.getByRole('dialog', { name: 'Inzwischen geändert' })
  await choice.getByRole('button', { name: 'Veröffentlicht', exact: true }).click()
  await choice.getByRole('button', { name: 'Übernehmen und speichern' }).click()
  await expect
    .poll(async () => {
      const after = await admin.call('GET', `/admin/blog/${id}?locale=de`)
      return isRecord(after) ? [after.status, after.title] : null
    })
    .toEqual(['published', 'Danach getippt'])
})

test('what is typed while the entry is read back after a step stays as unsaved', async ({ page }) => {
  const admin = await new Api(SERVER_URL).login(ADMIN.username, ADMIN.password)
  const id = idOf(
    await admin.call('POST', '/blog', {
      locale: 'de',
      slug: 'zurueckgelesen',
      title: 'Entwurf',
      status: 'draft',
      body: [],
    }),
  )
  await page.route('**/api/admin/schema*', async (route) => {
    const response = await route.fetch()
    await route.fulfill({
      response,
      body: (await response.text()).replaceAll('"comment":"optional"', '"comment":"none"'),
    })
  })
  await page.goto('/admin')
  await page.getByRole('textbox', { name: 'Benutzername' }).fill(ADMIN.username)
  await page.getByLabel('Passwort', { exact: true }).fill(ADMIN.password)
  await page.getByRole('button', { name: 'Anmelden' }).click()
  await expect(page.getByRole('heading', { level: 1, name: 'Übersicht' })).toBeVisible()
  await page.goto(`/admin/blog/${id}?locale=de`)
  const title = page.getByRole('textbox', { name: 'Titel', exact: true })
  await expect(title).toHaveValue('Entwurf')

  let release = (): void => {}
  const released = new Promise<void>((resolve) => {
    release = resolve
  })
  let stepped = false
  let readBack = false
  await page.route(new RegExp(`/api/admin/blog/${id}\\?`), async (route) => {
    if (stepped) {
      readBack = true
      await released
    }
    await route.continue()
  })
  page.on('response', (response) => {
    if (/\/transitions\/publish\?/.test(response.url())) stepped = true
  })
  await page.getByRole('button', { name: 'Veröffentlichen', exact: true }).click()
  await expect.poll(() => readBack).toBe(true)
  await title.fill('Währenddessen getippt')
  release()

  await expect(page.locator('.record-actions').getByRole('button', { name: 'Zurückziehen', exact: true })).toBeVisible()
  await expect(title).toHaveValue('Währenddessen getippt')
  await expect(page.locator('.record-actions').getByRole('button', { name: 'Speichern', exact: true })).toBeEnabled()
})
