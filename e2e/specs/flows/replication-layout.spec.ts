import { isRecord } from '../../support/api.ts'
import { ADMIN_STATE } from '../../support/env.ts'
import { expect, test } from '../../support/fixtures.ts'

test.use({ storageState: ADMIN_STATE })

const MIN_TABLE_HEIGHT = 150
const VIEWPORTS = [
  { width: 320, height: 640 },
  { width: 375, height: 667 },
  { width: 390, height: 844 },
]

for (const viewport of VIEWPORTS) {
  test(`the replication tab stays usable at ${viewport.width} px, also with the restore notices shown`, async ({
    page,
    adminApi,
  }) => {
    await page.setViewportSize(viewport)
    for (let index = 0; index < 4; index += 1) await adminApi.call('POST', '/admin/replication/snapshot', {})

    await page.route('**/api/admin/replication/status', async (route) => {
      const answer = await route.fetch()
      const body: unknown = await answer.json()
      await route.fulfill({ response: answer, json: { ...(isRecord(body) ? body : {}), pendingRestore: 'db.snap' } })
    })
    await page.route('**/api/admin/replication/restore', (route) =>
      route.fulfill({ json: { generation: '3', at: Date.now(), file: 'db.snap', restartRequired: true } }),
    )

    await page.goto('/admin/system?tab=replication')
    const section = page.locator('.replication')
    const table = page.locator('.replication .replication__points')
    await expect(page.getByRole('button', { name: 'Zu diesem Punkt wiederherstellen' }).first()).toBeVisible()
    expect((await table.boundingBox())?.height ?? 0).toBeGreaterThanOrEqual(MIN_TABLE_HEIGHT)

    const sideways = await table
      .locator('.ui-table-scroll__region')
      .evaluate((region) => region.scrollWidth - region.clientWidth)
    expect(sideways).toBeLessThanOrEqual(0)

    const horizontal = () =>
      section.evaluate((el) => ({
        overflowX: getComputedStyle(el).overflowX,
        scrollWidth: el.scrollWidth,
        clientWidth: el.clientWidth,
      }))
    const before = await horizontal()
    expect(before.scrollWidth).toBeLessThanOrEqual(before.clientWidth)
    expect(before.overflowX).toBe('hidden')

    await page.getByRole('button', { name: 'Zu diesem Punkt wiederherstellen' }).first().click()
    await page.getByRole('dialog').getByRole('button', { name: 'Wiederherstellen' }).click()
    const success = page.locator('.replication .ui-alert--success')
    await expect(success).toBeVisible()
    await expect(success).toBeInViewport({ ratio: 1 })
    await expect(success).toBeFocused()

    const vertical = await section.evaluate((el) => ({
      scrollable: getComputedStyle(el).overflowY === 'auto' || getComputedStyle(el).overflowY === 'scroll',
      clipped: el.scrollHeight > el.clientHeight,
    }))
    expect(vertical.clipped ? vertical.scrollable : true).toBe(true)
    const after = await horizontal()
    expect(after.scrollWidth).toBeLessThanOrEqual(after.clientWidth)

    await table.scrollIntoViewIfNeeded()
    expect((await table.boundingBox())?.height ?? 0).toBeGreaterThanOrEqual(MIN_TABLE_HEIGHT)
  })
}

test('the text that names a missing date leaves the date and time fields as wide as before', async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 })
  await page.goto('/admin/system?tab=replication')
  const row = page.locator('.replication__restore-row')
  const widths = () =>
    row.evaluate((element) =>
      [...element.querySelectorAll('.ui-datepicker__field, .ui-datepicker__clock, .ui-datepicker__now')].map(
        (part) => part.getBoundingClientRect().width,
      ),
    )
  await expect(row.locator('.ui-datepicker__now')).toBeVisible()
  const before = await widths()
  await row.locator('.ui-time__input').fill('10:00')
  await row.locator('.ui-time__input').blur()
  await page.locator('.replication__restore-time-label').click()
  await expect(row.locator('.ui-datepicker__missing')).toBeVisible()
  expect(await widths()).toEqual(before)
})
