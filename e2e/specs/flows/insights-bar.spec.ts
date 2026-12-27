import { ADMIN_STATE } from '../../support/env.ts'
import { expect, test } from '../../support/fixtures.ts'
import { quiet } from '../../support/quiet.ts'

test.use({ storageState: ADMIN_STATE })

for (const locale of ['de-DE', 'en-US']) {
  test.describe(locale, () => {
    test.use({ locale })

    test('keeps the section menu clear of the title and whole, ahead of the version line', async ({ page }) => {
      for (const width of [641, 700, 768, 860]) {
        await page.setViewportSize({ width, height: 900 })
        await page.goto('/admin/insights?tab=contracts')
        await expect(page.locator('header.admin-bar .admin-bar__context')).toBeAttached()
        await quiet(page)
        await page.evaluate(() => document.fonts.ready)
        const room = await page
          .locator('header.admin-bar')
          .first()
          .evaluate((bar) => {
            const title = bar.querySelector<HTMLElement>('.admin-bar__title')
            const shown = Array.from(
              bar.querySelectorAll<HTMLElement>('[role=tab]:not([data-overflow]), .ui-tabs__more:not([data-idle])'),
            )
            const labels = Array.from(
              bar.querySelectorAll<HTMLElement>(
                '[role=tab]:not([data-overflow]) .ui-tabs__label, .ui-tabs__more:not([data-idle]) .ui-tabs__more-label',
              ),
            )
            return {
              gap:
                Math.min(...shown.map((element) => element.getBoundingClientRect().left)) -
                (title?.getBoundingClientRect().right ?? 0),
              cut: labels
                .filter((label) => label.scrollWidth > label.clientWidth)
                .map((label) => label.textContent ?? ''),
            }
          })
        expect(room.gap, `${width}: room between the title and the sections`).toBeGreaterThanOrEqual(8)
        expect(room.cut, `${width}: section names cut off`).toEqual([])
      }
    })
  })
}
