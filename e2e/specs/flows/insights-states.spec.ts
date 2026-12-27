import type { Page, Route } from '@playwright/test'
import { isRecord } from '../../support/api.ts'
import { ADMIN_STATE } from '../../support/env.ts'
import { expect, test } from '../../support/fixtures.ts'
import { quiet } from '../../support/quiet.ts'

test.use({ storageState: ADMIN_STATE })

const MANIFEST = '**/api/admin/insights/manifest'

async function withoutInsights(route: Route): Promise<void> {
  const answer = await route.fetch()
  const body: unknown = await answer.json()
  const schema = isRecord(body) ? body : {}
  const capabilities = isRecord(schema.capabilities) ? schema.capabilities : {}
  await route.fulfill({
    response: answer,
    json: {
      ...schema,
      capabilities: Object.fromEntries(Object.entries(capabilities).filter(([name]) => name !== 'insightsManifest')),
    },
  })
}

const refuse = (status: number, code: string) => (page: Page) =>
  page.route(MANIFEST, (route) => route.fulfill({ status, json: { error: { code, message: code } } }))

const states: { name: string; shown: string; prepare: (page: Page) => Promise<unknown> }[] = [
  { name: 'failed', shown: '.insights__body .ui-alert--error', prepare: refuse(500, 'INTERNAL') },
  {
    name: 'forbidden',
    shown: '.insights__body .blocked-view:not(.insights__missing)',
    prepare: refuse(403, 'FORBIDDEN'),
  },
  { name: 'not available', shown: '.insights__body .ui-alert--info', prepare: refuse(404, 'NOT_FOUND') },
  {
    name: 'without the capability',
    shown: '.insights__missing',
    prepare: (page) => page.route('**/api/admin/schema', withoutInsights),
  },
]

async function gapAtTheEnd(page: Page): Promise<number> {
  return page.locator('main .admin-bar').evaluate((bar) => {
    const account = bar.querySelector('.admin-account__trigger')?.getBoundingClientRect()
    if (!account || !bar.querySelector('.admin-bell')) return Number.NaN
    return Math.round(bar.getBoundingClientRect().right - account.right)
  })
}

for (const width of [1440, 1100, 390]) {
  test(`the bell and the account stand at the end of the insights bar in every state at ${width} px`, async ({
    page,
  }) => {
    await page.setViewportSize({ width, height: 900 })
    await page.goto('/admin/insights?tab=config')
    await expect(page.locator('.insights-config-table')).toBeVisible()
    await quiet(page)
    const ready = await gapAtTheEnd(page)
    expect(ready).toBeLessThanOrEqual(12)

    for (const state of states) {
      await state.prepare(page)
      await page.goto('/admin/insights?tab=config')
      await expect(page.locator(state.shown)).toBeVisible()
      await quiet(page)
      expect.soft(await gapAtTheEnd(page), state.name).toBe(ready)
      await page.unrouteAll({ behavior: 'wait' })
    }
  })
}

test('the body of Insights cannot be scrolled out of place by focus', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 })
  await page.goto('/admin/insights?tab=live')
  await expect(page.locator('.insights__panel:visible')).toBeVisible()
  const offset = await page.locator('.insights__body').evaluate((body) => {
    body.scrollTop = 100
    return body.scrollTop
  })
  expect(offset).toBe(0)
})
