import type { Locator, Page } from '@playwright/test'
import { idOf } from '../../support/api.ts'
import { ADMIN_STATE } from '../../support/env.ts'
import { expect, test } from '../../support/fixtures.ts'

test.use({ storageState: ADMIN_STATE })

async function expectBeside(page: Page, trigger: Locator): Promise<void> {
  const popover = page.locator('.ui-popover')
  await expect(popover).toBeVisible()
  await expect(async () => {
    const box = await popover.boundingBox()
    const anchor = await trigger.boundingBox()
    const view = page.viewportSize()
    if (box === null || anchor === null || view === null) throw new Error('not laid out')
    expect(box.x).toBeGreaterThanOrEqual(0)
    expect(box.y).toBeGreaterThanOrEqual(0)
    expect(box.x + box.width).toBeLessThanOrEqual(view.width)
    expect(box.y + box.height).toBeLessThanOrEqual(view.height)
    expect(Math.abs(box.y - (anchor.y + anchor.height)), 'directly below the trigger').toBeLessThanOrEqual(8)
    expect(box.x, 'overlaps the trigger').toBeLessThan(anchor.x + anchor.width)
    expect(box.x + box.width, 'overlaps the trigger').toBeGreaterThan(anchor.x)
  }).toPass({ timeout: 5000 })
}

const FAILED = /^Neu-Rendern fehlgeschlagen/

async function failRender(page: Page): Promise<void> {
  await page.route(/\/publish-status\//, async (route) => {
    const entries: unknown = await (await route.fetch()).json()
    await route.fulfill({
      json: Array.isArray(entries)
        ? entries.map((entry: object) => ({ ...entry, state: 'live', stale: true, staleFailed: true }))
        : [],
    })
  })
}

for (const width of [1440, 390]) {
  test(`the open delivery status lies in the viewport beside its button at ${width} px`, async ({ page, adminApi }) => {
    const id = idOf(
      await adminApi.call('POST', '/pages', {
        locale: 'de',
        slug: `lampe-${width}-${Date.now()}`,
        title: 'Lampe',
        status: 'published',
      }),
    )
    await failRender(page)
    await page.setViewportSize({ width, height: 900 })
    await page.goto(`/admin/pages/${id}?locale=de`)
    await expect(page.locator('.editor-status-live')).toHaveText(FAILED)

    const button = page.locator('.editor-status')
    await button.click()
    await expectBeside(page, button)
    await expect(button).toHaveAttribute('aria-expanded', 'true')
    await expect(page.locator('.ui-tooltip')).toHaveCount(0)

    await page.keyboard.press('Escape')
    await expect(page.locator('.ui-popover')).toHaveCount(0)
    await expect(button).toBeFocused()
    await expect(button).toHaveAttribute('aria-expanded', 'false')
  })
}

test('a delivery word folded to its icon is named in a tooltip on the icon and on the status button', async ({
  page,
  adminApi,
}) => {
  const id = idOf(
    await adminApi.call('POST', '/pages', {
      locale: 'de',
      slug: `lampe-gefaltet-${Date.now()}`,
      title: 'Lampe',
      status: 'published',
    }),
  )
  await failRender(page)
  await page.setViewportSize({ width: 1100, height: 900 })
  await page.goto(`/admin/pages/${id}?locale=de`)
  const lamp = page.locator('.editor-status-live')
  await expect(lamp).toHaveText(FAILED)
  await page.addStyleTag({ content: 'main header.admin-bar * { letter-spacing: 40px !important }' })
  await expect(lamp).toHaveClass(/ui-badge--wordless/)

  await lamp.hover()
  await expect(page.locator('.ui-tooltip')).toContainText('Neu-Rendern fehlgeschlagen')
  await page.mouse.move(0, 0)
  await expect(page.locator('.ui-tooltip')).toHaveCount(0)

  const button = page.locator('.editor-status')
  await button.hover()
  await expect(page.locator('.ui-tooltip')).toContainText('Neu-Rendern fehlgeschlagen')
  await expect(button).toHaveAttribute('aria-describedby', /.+/)

  await button.click()
  await expectBeside(page, button)
  await expect(button).toHaveAttribute('aria-expanded', 'true')
  await expect(page.locator('.ui-tooltip')).toHaveCount(0)

  await page.keyboard.press('Escape')
  await expect(page.locator('.ui-popover')).toHaveCount(0)
  await expect(button).toBeFocused()
})
