import type { Page } from '@playwright/test'
import { ADMIN_STATE } from '../../support/env.ts'
import { expect, test } from '../../support/fixtures.ts'
import { quiet } from '../../support/quiet.ts'

test.use({ storageState: ADMIN_STATE })

const views = [
  ...['users', 'images', 'delivery', 'events', 'references', 'replication', 'migrations', 'redirects', 'paths'].map(
    (tab) => `/admin/system?tab=${tab}`,
  ),
  ...['config', 'modules', 'pipelines', 'triggers', 'live'].map((tab) => `/admin/insights?tab=${tab}`),
  '/admin/insights/modules/authn/multi',
  '/admin/insights/modules/delivery/static',
]

async function cutCells(page: Page): Promise<string[]> {
  return page.evaluate(() => {
    const clips = (element: Element) => getComputedStyle(element).overflowX !== 'visible'
    return Array.from(document.querySelectorAll<HTMLTableElement>('main table'))
      .flatMap((table) => {
        if (!table.checkVisibility() || table.closest('.ui-table-scroll')?.querySelector('.ui-table-scroll__hint'))
          return []
        let end = table.getBoundingClientRect().right
        for (let box = table.parentElement; box; box = box.parentElement)
          if (clips(box)) end = Math.min(end, box.getBoundingClientRect().right)
        return Array.from(table.querySelectorAll('th, td')).flatMap((cell) => {
          const beyond = Array.from(cell.querySelectorAll('*')).some((part) => {
            for (let box = part.parentElement; box && box !== cell; box = box.parentElement)
              if (clips(box)) return false
            const rect = part.getBoundingClientRect()
            return rect.width > 1 && part.checkVisibility() && rect.right > end + 1
          })
          return beyond || cell.getBoundingClientRect().right > end + 1
            ? [`${cell.closest('tr')?.rowIndex ?? -1}: ${cell.textContent?.trim().slice(0, 40) ?? ''}`]
            : []
        })
      })
      .slice(0, 5)
  })
}

for (const width of [1100, 1000]) {
  test(`no table of the system and insights views is cut off without saying that it scrolls at ${width} px`, async ({
    page,
  }) => {
    test.setTimeout(120_000)
    await page.setViewportSize({ width, height: 900 })
    for (const url of views) {
      await page.goto(url)
      await expect(page.locator('main h1').first()).toBeVisible()
      await quiet(page)
      expect.soft(await cutCells(page), url).toEqual([])
    }
  })
}
