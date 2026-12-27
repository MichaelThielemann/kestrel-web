import type { Page, Route } from '@playwright/test'
import { violations } from '../../support/axe.ts'
import { isRecord } from '../../support/api.ts'
import { ADMIN_STATE } from '../../support/env.ts'
import { expect, test } from '../../support/fixtures.ts'

test.use({ storageState: ADMIN_STATE })

const blocked = {
  id: 'row-1',
  event: 'page.saved',
  pipeline: 'rebuildIndexes',
  startedAt: Date.UTC(2026, 8, 19, 9, 30, 0),
}
const status = {
  pending: 1,
  running: 2,
  dead: 0,
  done24h: 4,
  oldestPendingAt: null,
  worker: { running: true, lastTickAt: Date.UTC(2026, 8, 19, 10, 0, 0), blocked },
  lanes: {
    media: {
      pending: 0,
      running: 1,
      oldestPendingAt: null,
      blocked: { id: 'row-2', event: 'media.uploaded', pipeline: '', startedAt: Date.UTC(2026, 8, 19, 9, 45, 0) },
    },
  },
}

interface Abandon {
  requests: string[]
}

async function serveQueue(
  page: Page,
  options: { capability: boolean; answer?: (route: Route) => Promise<void> },
): Promise<Abandon> {
  const abandon: Abandon = { requests: [] }
  await page.route('**/api/admin/schema', async (route) => {
    const answer = await route.fetch()
    const body: unknown = await answer.json()
    const schema = isRecord(body) ? body : {}
    const capabilities = isRecord(schema.capabilities) ? schema.capabilities : {}
    const queue = {
      eventsQueueStatus: { method: 'GET', path: '/admin/events/status' },
      eventsDead: { method: 'GET', path: '/admin/events/dead' },
      eventsRetryDead: { method: 'POST', path: '/admin/events/retry' },
      eventsRetryOne: { method: 'POST', path: '/admin/events/dead/:id/retry' },
      ...(options.capability ? { eventsAbandon: { method: 'POST', path: '/admin/events/:id/abandon' } } : {}),
    }
    await route.fulfill({ response: answer, json: { ...schema, capabilities: { ...capabilities, ...queue } } })
  })
  await page.route('**/api/admin/events/status**', (route) => route.fulfill({ json: status }))
  await page.route('**/api/admin/events/dead**', (route) => route.fulfill({ json: { items: [] } }))
  await page.route('**/api/admin/events/*/abandon', async (route) => {
    abandon.requests.push(route.request().url().split('/').at(-2) ?? '')
    await (options.answer ?? ((target) => target.fulfill({ json: { abandoned: 1 } })))(route)
  })
  return abandon
}

test('gives a blocked run up after a confirmation and moves focus to the note that replaces the button', async ({
  page,
}) => {
  const abandon = await serveQueue(page, { capability: true })
  await page.goto('/admin/system?tab=events')
  const trigger = page.getByRole('button', { name: 'Lauf aufgeben: page.saved' })
  await expect(trigger).toBeVisible()
  await expect(page.getByRole('button', { name: 'Lauf aufgeben: media.uploaded' })).toBeVisible()

  await trigger.click()
  const dialog = page.getByRole('dialog', { name: 'Diesen Lauf aufgeben?' })
  await expect(dialog).toContainText('page.saved')
  await expect(dialog).toContainText('rebuildIndexes')
  await expect(dialog).toContainText('Fehlgeschlagene Zustellungen')
  expect(await violations(page)).toEqual([])

  await page.keyboard.press('Escape')
  await expect(page.getByRole('dialog')).toHaveCount(0)
  await expect(trigger).toBeFocused()
  expect(abandon.requests).toEqual([])

  await trigger.click()
  await dialog.getByRole('button', { name: 'Lauf aufgeben' }).click()
  await expect(page.getByRole('dialog')).toHaveCount(0)
  expect(abandon.requests).toEqual(['row-1'])
  const note = page.locator('.events-blocked__note')
  await expect(note).toHaveText('Aufgegeben. Das Event steht unter „Fehlgeschlagene Zustellungen“.')
  await expect(note).toBeFocused()
  await expect(page.getByRole('button', { name: 'Lauf aufgeben: page.saved' })).toHaveCount(0)
  await expect(page.getByRole('button', { name: 'Lauf aufgeben: media.uploaded' })).toBeVisible()
  expect(await violations(page)).toEqual([])
})

test('shows a run that has ended meanwhile as a warning with its own text and offers only to close', async ({
  page,
}) => {
  await serveQueue(page, {
    capability: true,
    answer: (route) =>
      route.fulfill({
        status: 404,
        json: { error: 'events-queue: no pending or running event with that id', code: 'NOT_FOUND', retryable: false },
      }),
  })
  await page.goto('/admin/system?tab=events')
  await page.getByRole('button', { name: 'Lauf aufgeben: page.saved' }).click()
  const dialog = page.getByRole('dialog', { name: 'Diesen Lauf aufgeben?' })
  await dialog.getByRole('button', { name: 'Lauf aufgeben' }).click()

  const warning = dialog.locator('.ui-alert--warning')
  await expect(warning).toContainText('Dieses Event wartet oder läuft nicht mehr.')
  await expect(dialog.locator('.ui-alert--error')).toHaveCount(0)
  await expect(dialog.locator('.ui-dialog__footer').getByRole('button')).toHaveText(['Schließen'])
  expect(await violations(page)).toEqual([])

  await dialog.locator('.ui-dialog__footer').getByRole('button', { name: 'Schließen' }).click()
  await expect(page.getByRole('dialog')).toHaveCount(0)
  await expect(page.locator('.events-blocked__note')).toHaveText('Das Event wartet oder läuft nicht mehr.')
})

test('shows a server failure inside the dialog with its error id and keeps the run listed', async ({ page }) => {
  const abandon = await serveQueue(page, {
    capability: true,
    answer: (route) =>
      route.fulfill({
        status: 500,
        json: { error: 'boom', code: 'INTERNAL', retryable: false, runId: '0123456789ab' },
      }),
  })
  await page.goto('/admin/system?tab=events')
  await page.getByRole('button', { name: 'Lauf aufgeben: page.saved' }).click()
  const dialog = page.getByRole('dialog', { name: 'Diesen Lauf aufgeben?' })
  await dialog.getByRole('button', { name: 'Lauf aufgeben' }).click()

  await expect(dialog.locator('.ui-alert--error')).toContainText('Der Lauf konnte nicht aufgegeben werden.')
  await expect(dialog.locator('.ui-alert--error .ui-message-lines__part--id')).toBeVisible()
  await expect(dialog.getByRole('button', { name: 'Abbrechen' })).toBeEnabled()
  expect(abandon.requests).toEqual(['row-1'])
  expect(await violations(page)).toEqual([])
  await dialog.getByRole('button', { name: 'Abbrechen' }).click()
  await expect(page.locator('.events-blocked__note')).toHaveCount(0)
  await expect(page.getByRole('button', { name: 'Lauf aufgeben: page.saved' })).toBeFocused()
})

test('lists the blocked runs without an action for a caller who lacks the capability', async ({ page }) => {
  await serveQueue(page, { capability: false })
  await page.goto('/admin/system?tab=events')
  await expect(page.getByRole('heading', { name: 'Blockierte Läufe' })).toBeVisible()
  await expect(page.locator('.events-blocked__run')).toHaveCount(2)
  await expect(page.getByRole('button', { name: /Lauf aufgeben/ })).toHaveCount(0)
  expect(await violations(page)).toEqual([])
})

test('fits a phone screen: the action and the dialog stay inside the viewport', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 })
  await serveQueue(page, { capability: true })
  await page.goto('/admin/system?tab=events')
  await page.getByRole('button', { name: 'Lauf aufgeben: page.saved' }).click()
  const dialog = page.getByRole('dialog', { name: 'Diesen Lauf aufgeben?' })
  const box = await dialog.boundingBox()
  expect(box).not.toBeNull()
  expect((box?.x ?? -1) >= 0 && (box?.x ?? 0) + (box?.width ?? 0) <= 390).toBe(true)
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true)
})
