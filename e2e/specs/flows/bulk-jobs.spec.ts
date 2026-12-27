import type { Page } from '@playwright/test'
import { idOf, isRecord, type Api, type Json } from '../../support/api.ts'
import { violations } from '../../support/axe.ts'
import { ADMIN_STATE } from '../../support/env.ts'
import { expect, test } from '../../support/fixtures.ts'

test.use({ storageState: ADMIN_STATE })

const LABEL = { delete: 'Löschen', publish: 'Veröffentlichen' } as const

async function createPages(api: Api, name: string, count: number, status = 'draft'): Promise<string[]> {
  const ids: string[] = []
  for (let n = 0; n < count; n += 1)
    ids.push(
      idOf(
        await api.call('POST', '/pages', {
          locale: 'de',
          slug: `${name.toLowerCase()}-${n}`,
          title: `${name} ${String(n).padStart(2, '0')}`,
          status,
        }),
      ),
    )
  return ids
}

async function removePages(api: Api, ids: readonly string[]): Promise<void> {
  for (const id of [...ids].reverse()) await api.raw('DELETE', `/pages/${id}`)
}

function writes(page: Page): string[] {
  const sent: string[] = []
  page.on('request', (request) => {
    const { pathname } = new URL(request.url())
    if (request.method() !== 'GET' && pathname.startsWith('/api/'))
      sent.push(`${request.method()} ${pathname.slice(4)}`)
  })
  return sent
}

async function openList(page: Page): Promise<void> {
  await page.goto('/admin/pages?locale=de&perPage=100')
  await page.getByRole('button', { name: 'Liste', exact: true }).click()
}

async function choose(page: Page, name: string, count: number): Promise<void> {
  await page.getByRole('searchbox').first().fill(name)
  await expect(page.locator('#admin-main tbody tr')).toHaveCount(count)
  await page.getByRole('checkbox', { name: 'Alle Zeilen auf dieser Seite auswählen' }).check()
  await expect(page.getByText(`${count} ausgewählt`).first()).toBeVisible()
}

const running = (over: Json = {}): Json => ({
  id: 'j1',
  action: 'publish',
  collection: 'pages',
  body: { locale: 'de', status: 'published' },
  query: {},
  total: 40,
  done: 10,
  failed: 0,
  open: 30,
  retryable: 0,
  state: 'running',
  ...over,
})

async function fakeJob(page: Page, first: Json): Promise<{ job: Json; sent: string[] }> {
  const state: { job: Json; sent: string[] } = { job: first, sent: [] }
  await page.route(/\/api\/admin\/bulk-jobs(\?|$)/, (route) =>
    route.fulfill({ json: { items: [state.job], total: 1 } }),
  )
  await page.route(/\/api\/admin\/bulk-jobs\/j1(\?|$)/, (route) =>
    route.fulfill({
      json: { ...state.job, failures: { items: [], total: 0 }, left: { items: ['not-there'], total: 1 } },
    }),
  )
  await page.route(/\/api\/admin\/bulk-jobs\/j1\/\w+$/, (route) => {
    const action = new URL(route.request().url()).pathname.split('/').pop() ?? ''
    state.sent.push(action)
    if (action === 'remove') return route.fulfill({ json: { id: 'j1' } })
    state.job =
      action === 'cancel' ? { ...state.job, state: 'cancelled', expiresAt: 5 } : { ...state.job, state: 'running' }
    return route.fulfill({ json: state.job })
  })
  return state
}

test('publishing more than 20 entries starts one job that goes on without the tab', async ({
  page,
  context,
  adminApi,
  visitor,
}) => {
  const ids = await createPages(adminApi, 'Auftragslauf', 24)
  try {
    const sent = writes(page)
    await openList(page)
    await choose(page, 'Auftragslauf', 24)
    await page.getByRole('button', { name: LABEL.publish }).click()
    const started = page.waitForResponse(
      (response) => new URL(response.url()).pathname === '/api/admin/pages/bulk/publish',
    )
    await page.getByRole('dialog').getByRole('button', { name: '24 Einträge veröffentlichen' }).click()
    expect((await started).ok()).toBe(true)
    await page.close()
    expect(sent).toEqual(['POST /admin/pages/bulk/publish'])

    await expect.poll(async () => (await visitor.get('/auftragslauf-23')).status(), { timeout: 30_000 }).toBe(200)
    const back = await context.newPage()
    await back.goto('/admin/media')
    await expect(back.locator('.ui-toasts').getByText('24 veröffentlicht')).toBeVisible()
    await expect(back.locator('.bulk-notice')).toHaveCount(0)
    expect(await adminApi.call('GET', '/admin/bulk-jobs')).toMatchObject({ total: 0 })
  } finally {
    await removePages(adminApi, ids)
  }
})

test('a job that failed on some entries says which and why until the notice is closed', async ({ page, adminApi }) => {
  const ids = await createPages(adminApi, 'Teilweise', 24)
  const [held = '', saved = ''] = ids
  try {
    await openList(page)
    await choose(page, 'Teilweise', 24)
    await page.getByRole('button', { name: LABEL.delete, exact: true }).first().click()
    const dialog = page.getByRole('dialog', { name: '24 Einträge löschen?' })
    await expect(dialog).toBeVisible()
    await adminApi.write('PATCH', `/pages/${saved}?locale=de`, { locale: 'de', title: 'Teilweise 01 neu' })
    ids.push(
      idOf(
        await adminApi.call('POST', '/pages', {
          locale: 'de',
          slug: 'verweist',
          title: 'Verweist darauf',
          parent: held,
          status: 'draft',
        }),
      ),
    )
    await dialog.getByRole('button', { name: '24 Einträge löschen' }).click()

    const notice = page.locator('.bulk-notice')
    await expect(notice.getByText('22 Einträge aus „Seiten“ in den Papierkorb verschoben, 2 mit Fehlern.')).toBeVisible(
      { timeout: 30_000 },
    )
    await expect(page.locator('#admin-main tbody tr')).toHaveCount(2)

    await notice.getByRole('button', { name: 'Ergebnis ansehen' }).click()
    const result = page.getByRole('dialog', { name: 'Löschen: 2 von 24 mit Fehlern' })
    await expect(result.getByText('Inzwischen an anderer Stelle gespeichert.')).toBeVisible()
    await expect(result.getByText('Ein anderer Eintrag verweist noch darauf.')).toBeVisible()
    await expect(result.getByRole('link', { name: /Verweist darauf/ })).toBeVisible()
    expect(await violations(page)).toEqual([])
    await result.getByRole('button', { name: 'Schließen' }).last().click()
    await notice.getByRole('button', { name: 'Hinweis ausblenden' }).click()
    await expect(notice).toHaveCount(0)
    await expect.poll(async () => (await adminApi.call('GET', '/admin/bulk-jobs')).total).toBe(0)
  } finally {
    await removePages(adminApi, ids)
  }
})

test('a running job shows on every page until it is cancelled, the rest can be run, and what is left can be taken off', async ({
  page,
}) => {
  const server = await fakeJob(page, running())
  await openList(page)
  const notice = page.locator('.bulk-notice')
  await expect(notice.getByText('Veröffentlichen: 10 von 40. Sie können den Tab schließen.')).toBeVisible()
  expect(await violations(page)).toEqual([])
  await page.getByRole('link', { name: 'Mediathek' }).first().click()
  await expect(page).toHaveURL(/\/admin\/media/)
  await expect(notice.getByRole('progressbar', { name: 'Veröffentlichen' })).toBeVisible()

  await notice.getByRole('button', { name: 'Hinweis ausblenden' }).click()
  await expect(notice).toHaveCount(0)
  await page.getByRole('link', { name: 'Seiten' }).first().click()
  await expect(page).toHaveURL(/\/admin\/pages/)
  await expect(notice).toHaveCount(0)
  await page.reload()

  await notice.getByRole('button', { name: 'Abbrechen' }).click()
  await expect(notice.getByText('Veröffentlichen abgebrochen: 10 erledigt, 30 nicht ausgeführt.')).toBeVisible()
  await notice.getByRole('button', { name: 'Rest ausführen' }).click()
  await expect(notice.getByText('Veröffentlichen: 10 von 40. Sie können den Tab schließen.')).toBeVisible()
  await notice.getByRole('button', { name: 'Abbrechen' }).click()
  await notice.getByRole('button', { name: 'Ergebnis ansehen' }).click()
  const result = page.getByRole('dialog', { name: 'Veröffentlichen abgebrochen' })
  await expect(result.getByText('Gelöschter Eintrag')).toBeVisible()
  expect(await violations(page)).toEqual([])
  const remove = result.getByRole('button', { name: 'Auftrag löschen' })
  await page.keyboard.press('Shift')
  await remove.focus()
  const [ring, edge] = await Promise.all([
    remove.evaluate((node) => {
      const style = getComputedStyle(node)
      return (
        node.getBoundingClientRect().left -
        Number.parseFloat(style.outlineWidth) -
        Number.parseFloat(style.outlineOffset)
      )
    }),
    result.evaluate((node) => node.getBoundingClientRect().left),
  ])
  expect(ring).toBeGreaterThanOrEqual(edge)
  await remove.click()
  await page
    .getByRole('dialog', { name: 'Auftrag „Veröffentlichen“ löschen?' })
    .getByRole('button', { name: 'Auftrag löschen' })
    .click()
  await expect(result).toHaveCount(0)
  await expect(notice).toHaveCount(0)
  await expect(page.locator('#admin-main')).toBeFocused()
  expect(server.sent).toEqual(['cancel', 'retry', 'cancel', 'remove'])
})

test('without the start route of the action the browser sends one request per entry, with the same result', async ({
  page,
  adminApi,
}) => {
  const ids = await createPages(adminApi, 'Einzeln', 22)
  try {
    await page.route(/\/api\/admin\/schema(\?|$)/, async (route) => {
      const answer = await route.fetch()
      const schema: unknown = await answer.json()
      if (!isRecord(schema) || !Array.isArray(schema.collections)) throw new Error('no collections in the schema')
      await route.fulfill({
        response: answer,
        json: {
          ...schema,
          collections: schema.collections.map((entry: unknown) =>
            isRecord(entry) ? { ...entry, bulk: undefined } : entry,
          ),
        },
      })
    })
    const sent = writes(page)
    await openList(page)
    await choose(page, 'Einzeln', 22)
    await adminApi.write('PATCH', `/pages/${ids[0]}?locale=de`, { locale: 'de', title: 'Einzeln 00 neu' })
    await page.getByRole('button', { name: LABEL.delete, exact: true }).first().click()
    const dialog = page.getByRole('dialog', { name: '22 Einträge löschen?' })
    await expect(
      dialog.getByText('Die Aktion läuft in diesem Tab; den Tab bis zum Ergebnis offen lassen.'),
    ).toBeVisible()
    await dialog.getByRole('button', { name: '22 Einträge löschen' }).click()

    const result = page.getByRole('dialog', { name: 'Löschen: 1 von 22 mit Fehlern' })
    await expect(result.getByText('Inzwischen an anderer Stelle gespeichert.')).toBeVisible()
    expect(sent).toHaveLength(22)
    expect(sent.every((request) => request.startsWith('DELETE /pages/'))).toBe(true)
    await result.getByRole('button', { name: 'Schließen' }).last().click()
    await expect(page.locator('.ui-toasts').getByText('21 in den Papierkorb verschoben')).toBeVisible()
    await expect(page.locator('.bulk-notice')).toHaveCount(0)
  } finally {
    await removePages(adminApi, ids)
  }
})
