import { join } from 'node:path'
import type { Page } from '@playwright/test'
import { Api, idOf, isRecord, until } from '../../support/api.ts'
import { ADMIN, EXTRA_PORTS, WORK_DIR } from '../../support/env.ts'
import { startExtraServer, type ExtraServer } from '../../support/extra-server.ts'
import { expect, test } from '../../support/fixtures.ts'

const URL = `http://127.0.0.1:${EXTRA_PORTS.missedStep}`
const PLANNER = { username: 'step-planner', password: 'step planner passphrase' }
let server: ExtraServer | undefined

test.use({ baseURL: URL, storageState: { cookies: [], origins: [] } })
test.describe.configure({ mode: 'serial' })

test.beforeAll(async () => {
  server = await startExtraServer(EXTRA_PORTS.missedStep, join(WORK_DIR, 'missed-step'), {
    KESTREL_PLAYGROUND_WORKFLOW: '1',
  })
})

test.afterAll(async () => {
  await server?.stop()
  server = undefined
})

async function openBell(page: Page) {
  await page.goto('/admin')
  await page.getByRole('textbox', { name: 'Benutzername' }).fill(PLANNER.username)
  await page.getByLabel('Passwort', { exact: true }).fill(PLANNER.password)
  await page.getByRole('button', { name: 'Anmelden' }).click()
  await expect(page.getByRole('heading', { level: 1, name: 'Übersicht' })).toBeVisible()
  await page.getByRole('button', { name: /^Benachrichtigungen/ }).click()
  return page.getByRole('dialog', { name: 'Benachrichtigungen' })
}

async function inboxOf(api: Api): Promise<Record<string, unknown>[]> {
  const { items } = await api.call('GET', '/admin/inbox')
  return Array.isArray(items) ? items.filter(isRecord) : []
}

test('a planned step that cannot run reaches the bell of the person who planned it, leads to the entry, and loses name and link with the entry', async ({
  page,
}) => {
  test.setTimeout(300_000)
  const admin = await new Api(URL).login(ADMIN.username, ADMIN.password)
  await admin.call('POST', '/users', { ...PLANNER, roles: ['editor'] })
  const planner = await new Api(URL).login(PLANNER.username, PLANNER.password)

  const id = idOf(
    await admin.call('POST', '/blog', {
      locale: 'de',
      slug: 'hafenfest',
      title: 'Hafenfest',
      status: 'draft',
      body: [],
    }),
  )
  const read = `/admin/blog/${id}`
  await planner.call('PUT', `${read}/transitions/publish/schedule?locale=de`, { at: Date.now() + 5_000 })
  await admin.call(
    'POST',
    `${read}/transitions/publish?locale=de&expectedUpdatedAt=${String(await admin.versionOf(`/blog/${id}?locale=de`))}`,
    {},
  )

  await until('the message about the planned step', async () => (await inboxOf(planner)).length > 0, 200_000)
  const messages = await inboxOf(planner)
  expect(messages).toHaveLength(1)
  expect(messages[0]).toMatchObject({
    type: 'workflow.missed',
    read: false,
    params: { collection: 'blog', id, locale: 'de', transition: 'publish', 'blocked.code': 'state' },
  })
  expect(JSON.stringify(messages)).not.toContain('Hafenfest')
  expect(await inboxOf(admin)).toEqual([])

  const panel = await openBell(page)
  const named = panel.getByRole('button', {
    name: /„Hafenfest“ \(DE\): „Veröffentlichen“ nicht ausgeführt, geplant für .*\. Online hat sich nichts geändert\./,
  })
  await expect(named).toContainText('Der Status des Eintrags ließ diesen Schritt nicht zu.')
  await expect(named).toContainText('Lösung: Bei Bedarf neu planen.')
  await named.click()
  await expect(page).toHaveURL(`${URL}${read}?locale=de`)
  const notice = page.getByRole('alert').filter({ hasText: 'Nicht ausgeführt' })
  await expect(notice).toContainText('Der Status des Eintrags ließ diesen Schritt nicht zu.')
  await expect(notice).toContainText('Lösung: Bei Bedarf neu planen.')

  await admin.call('DELETE', `/blog/${id}`)
  await page.goto('/admin')
  await page.getByRole('button', { name: /^Benachrichtigungen/ }).click()
  const unnamed = panel.getByRole('button', { name: /^Eintrag in Blog \(DE\): „Veröffentlichen“ nicht ausgeführt/ })
  await expect(unnamed).toBeVisible()
  await expect(panel).not.toContainText('Hafenfest')
  await unnamed.click()
  await expect(page).toHaveURL(`${URL}/admin`)
})
