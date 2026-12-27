import { join } from 'node:path'
import type { Page } from '@playwright/test'
import { Api, idOf, isRecord, until } from '../../support/api.ts'
import { ADMIN, EXTRA_PORTS, WORK_DIR } from '../../support/env.ts'
import { startExtraServer, type ExtraServer } from '../../support/extra-server.ts'
import { expect, test } from '../../support/fixtures.ts'

const URL = `http://127.0.0.1:${EXTRA_PORTS.inbox}`
const DIR = join(WORK_DIR, 'inbox')
const READER = { username: 'bell-reader', password: 'bell reader passphrase' }
let server: ExtraServer | undefined

test.use({ baseURL: URL, storageState: { cookies: [], origins: [] } })
test.describe.configure({ mode: 'serial' })

test.beforeAll(async () => {
  server = await startExtraServer(EXTRA_PORTS.inbox, DIR, { KESTREL_PLAYGROUND_TRANSFER: '1' })
})

test.afterAll(async () => {
  await server?.stop()
  server = undefined
})

async function signIn(page: Page, account: { username: string; password: string }): Promise<void> {
  await page.goto('/admin')
  await page.getByRole('textbox', { name: 'Benutzername' }).fill(account.username)
  await page.getByLabel('Passwort', { exact: true }).fill(account.password)
  await page.getByRole('button', { name: 'Anmelden' }).click()
  await expect(page.getByRole('heading', { level: 1, name: 'Übersicht' })).toBeVisible()
}

async function countCovers(page: Page): Promise<{ neighbours: string[]; iconCut: boolean; beyondWindow: boolean }> {
  return page
    .locator('main header.admin-bar')
    .first()
    .evaluate((bar) => {
      const count = bar.querySelector('.admin-bell__count')?.getBoundingClientRect()
      const bell = bar.querySelector('.admin-bell')
      const icon = bell?.querySelector('svg')?.getBoundingClientRect()
      const mark = bar.querySelector('.admin-bell__count')
      if (!count || !mark || !bell || !icon) throw new Error('the bell is not laid out')
      const ring = Number.parseFloat(getComputedStyle(mark).boxShadow.split(' ').at(-1) ?? '') || 0
      const drawn = Math.min(
        ...Array.from(
          bell.querySelectorAll('svg :is(path, circle, line, rect)'),
          (shape) => shape.getBoundingClientRect().top,
        ),
      )
      const shared = (box: DOMRect): number =>
        Math.max(0, Math.min(box.right, count.right) - Math.max(box.left, count.left)) *
        Math.max(0, Math.min(box.bottom, count.bottom) - Math.max(box.top, count.top))
      const others = Array.from(
        bar.querySelectorAll<HTMLElement>('a[href], button, h1, .ui-badge, .ui-separator'),
      ).filter((element) => !bell.contains(element) && !element.contains(bell) && !element.closest('[inert]'))
      return {
        neighbours: others
          .filter((element) => element.getBoundingClientRect().width > 0 && shared(element.getBoundingClientRect()) > 0)
          .map((element) => element.getAttribute('aria-label') ?? element.textContent?.trim() ?? element.className),
        iconCut: shared(icon) > 0 && count.bottom + ring - drawn > 1,
        beyondWindow: count.top < 0 || count.right > document.documentElement.clientWidth,
      }
    })
}

interface Message {
  id: string
  type: string
  read: boolean
  params: Record<string, unknown>
}

function messagesOf(answer: Record<string, unknown>): Message[] {
  const items: unknown[] = Array.isArray(answer.items) ? answer.items : []
  return items.flatMap((item) =>
    isRecord(item) && typeof item.id === 'string' && typeof item.type === 'string'
      ? [{ id: item.id, type: item.type, read: item.read === true, params: isRecord(item.params) ? item.params : {} }]
      : [],
  )
}

async function admin(): Promise<Api> {
  return new Api(URL).login(ADMIN.username, ADMIN.password)
}

async function reader(api: Api): Promise<{ id: string; api: Api }> {
  const existing = await api.call('GET', '/users')
  const items: unknown[] = Array.isArray(existing.items) ? existing.items : []
  const found = items.find((item) => isRecord(item) && item.username === READER.username)
  const id =
    isRecord(found) && typeof found.id === 'string'
      ? found.id
      : idOf(await api.call('POST', '/users', { ...READER, roles: ['editor'] }))
  return { id, api: await new Api(URL).login(READER.username, READER.password) }
}

test("a change an administrator makes to an account reaches that account's bell, and the person reads and deletes it", async ({
  page,
}) => {
  const api = await admin()
  const { id, api: own } = await reader(api)
  await api.call('PATCH', `/users/${id}`, { roles: ['editor'] })
  await until(
    'the message of the change',
    async () => (await own.call('GET', '/admin/inbox/unread')).unread === 1,
    20_000,
  )

  await signIn(page, READER)
  const bell = page.locator('[data-test="inbox-bell"]')
  await expect(bell).toHaveAccessibleName('Benachrichtigungen, 1 ungelesen')

  const pageId = idOf(
    await api.call('POST', '/pages', { locale: 'de', slug: 'glocke', title: 'Glocke', status: 'draft' }),
  )
  for (const unread of [1, 120]) {
    await page.route('**/api/admin/inbox/unread', (route) => route.fulfill({ json: { unread } }))
    for (const path of [`/admin/pages/${pageId}?locale=de`, '/admin/pages']) {
      await page.goto(path)
      await expect(page.locator('.admin-bell__count')).toHaveText(unread > 99 ? '99+' : String(unread))
      for (const width of [1440, 1100, 1024, 390, 320]) {
        await page.setViewportSize({ width, height: 800 })
        await expect(async () => {
          expect(await countCovers(page), `${path} with ${unread} unread at ${width} px`).toEqual({
            neighbours: [],
            iconCut: false,
            beyondWindow: false,
          })
        }).toPass({ timeout: 5_000 })
      }
    }
    await page.unroute('**/api/admin/inbox/unread')
  }
  await page.setViewportSize({ width: 1280, height: 720 })
  await page.goto('/admin')
  await api.call('DELETE', `/pages/${pageId}`)
  await bell.click()

  const panel = page.getByRole('dialog', { name: 'Benachrichtigungen' })
  const message = panel.getByRole('button', { name: /Ihr Konto wurde von jemand anderem geändert/ })
  await expect(message).toBeVisible()
  await expect(bell).toHaveAccessibleName('Benachrichtigungen, 1 ungelesen')

  await message.click()
  await expect(bell).toHaveAccessibleName('Benachrichtigungen')
  await expect(panel.getByRole('button', { name: 'Alle als gelesen markieren' })).toBeDisabled()

  await panel.getByRole('button', { name: 'Aktionen für diese Benachrichtigung' }).click()
  await page.getByRole('menuitem', { name: 'Löschen' }).click()
  await expect(panel.getByText('Keine Benachrichtigungen')).toBeVisible()

  await page.keyboard.press('Escape')
  await expect(panel).toBeHidden()
  await expect(bell).toBeFocused()
})

test('the keyboard reaches the messages while the list is still loading, and a second Enter removes nothing', async ({
  page,
}) => {
  const { api: own } = await reader(await admin())
  await own.call('POST', '/admin/inbox/remove', { all: true })
  await signIn(page, READER)
  await page.route('**/api/admin/inbox?*', async (route) => {
    await new Promise((resolve) => setTimeout(resolve, 1_500))
    await route.fulfill({
      json: {
        items: [{ id: 'm1', type: 'account.updated', params: {}, createdAt: Date.now(), read: false }],
        total: 1,
        unread: 1,
      },
    })
  })
  const bell = page.locator('[data-test="inbox-bell"]')
  const panel = page.getByRole('dialog', { name: 'Benachrichtigungen' })
  const title = panel.getByText('Benachrichtigungen', { exact: true })
  const message = panel.getByRole('button', { name: /Ihr Konto wurde von jemand anderem geändert/ })

  await bell.focus()
  await page.keyboard.press('Enter')
  await expect(panel.getByText('Benachrichtigungen werden geladen …')).toBeVisible()
  await expect(title).toBeFocused()
  await page.keyboard.press('Tab')
  await page.keyboard.press('Shift+Tab')
  await expect(title).toBeFocused()

  await expect(message).toBeVisible()
  await expect(title).toBeFocused()
  for (const next of [
    panel.getByRole('button', { name: 'Alle als gelesen markieren' }),
    panel.getByRole('button', { name: 'Alle löschen' }),
    message,
  ]) {
    await page.keyboard.press('Tab')
    await expect(next).toBeFocused()
  }
  await page.keyboard.press('Escape')
  await expect(bell).toBeFocused()

  const answered = page.waitForResponse('**/api/admin/inbox?*')
  await page.keyboard.press('Enter')
  await expect(title).toBeFocused()
  await page.keyboard.press('Enter')
  await page.keyboard.press('Tab')
  await expect(message).toBeFocused()
  await expect(panel.getByRole('button', { name: 'Alle löschen' })).toBeDisabled()
  await answered
  await expect(panel.getByRole('button', { name: 'Alle löschen' })).toBeEnabled()
  await expect(message).toBeFocused()
  await expect(page.getByRole('dialog', { name: 'Alle Benachrichtigungen löschen?' })).toHaveCount(0)
})

test('a password an administrator sets reaches the account, and a change a person makes to their own account makes no message', async () => {
  const api = await admin()
  const { id, api: own } = await reader(api)
  await own.call('POST', '/admin/inbox/remove', { all: true })

  await api.call('PUT', `/users/${id}/password`, { password: READER.password })
  const signedBackIn = await new Api(URL).login(READER.username, READER.password)
  const messages = async () => messagesOf(await signedBackIn.call('GET', '/admin/inbox'))
  await until('the password message', async () => (await messages()).length > 0, 20_000)
  const items = await messages()
  expect(items.map((item) => item.type)).toEqual(['account.passwordSet'])
  expect(items[0]?.read).toBe(false)

  const me = idOf(await api.call('GET', '/me'))
  await api.call('PATCH', `/users/${me}`, { roles: ['admin'] })
  await new Promise((resolve) => setTimeout(resolve, 1500))
  expect((await api.call('GET', '/admin/inbox')).items).toEqual([])
  expect((await api.call('GET', '/admin/inbox/unread')).unread).toBe(0)
})

test('a finished export reaches the person who started it, and an account reads and removes only its own messages', async () => {
  test.setTimeout(240_000)
  const api = await admin()
  const { api: own } = await reader(api)
  const id = idOf(await api.call('POST', '/admin/transfer/exports', { users: true }))
  await until(
    'the export finishing',
    async () => (await api.call('GET', `/admin/transfer/exports/${id}`)).phase === 'finished',
    200_000,
  )
  await until(
    'the message of the export',
    async () => messagesOf(await api.call('GET', '/admin/inbox')).some((item) => item.type === 'transfer.finished'),
    30_000,
  )

  const mine = messagesOf(await api.call('GET', '/admin/inbox'))
  const finished = mine.find((item) => item.type === 'transfer.finished')
  expect(finished?.params).toMatchObject({ kind: 'export', jobId: id, failed: 0 })
  expect(JSON.stringify(mine)).not.toContain('userId')

  const others = messagesOf(await own.call('GET', '/admin/inbox'))
  expect(others.some((item) => item.type === 'transfer.finished')).toBe(false)

  const ids = mine.map((item) => item.id)
  expect((await own.call('POST', '/admin/inbox/remove', { ids })).removed).toBe(0)
  expect(messagesOf(await api.call('GET', '/admin/inbox'))).toHaveLength(ids.length)
  expect((await api.call('POST', '/admin/inbox/remove', { all: true })).removed).toBe(ids.length)
})
