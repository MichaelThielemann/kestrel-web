import { ADMIN_STATE } from '../../support/env.ts'
import { expect, test } from '../../support/fixtures.ts'

test.use({ storageState: ADMIN_STATE, viewport: { width: 390, height: 844 } })

for (const tab of ['config', 'modules', 'pipelines']) {
  test(`on a phone the search over the ${tab} takes the row, and the count starts below it`, async ({ page }) => {
    await page.goto(`/admin/insights?tab=${tab}`)
    const bar = page.locator('.insights-bar')
    await expect(bar).toBeVisible()
    const placed = await bar.evaluate((element) => {
      const style = getComputedStyle(element)
      const box = element.getBoundingClientRect()
      const edges = (selector: string) => element.querySelector(selector)?.getBoundingClientRect() ?? new DOMRect()
      const [start, end] = [
        box.left + Number.parseFloat(style.paddingLeft),
        box.right - Number.parseFloat(style.paddingRight),
      ]
      const [search, count] = [edges('.insights-bar__search'), edges('.insights-bar__count')]
      return {
        search: [Math.round(search.left - start), Math.round(end - search.right)],
        count: Math.round(count.left - start),
        below: count.top >= search.bottom,
      }
    })
    expect(placed).toEqual({ search: [0, 0], count: 0, below: true })
  })
}

for (const tab of ['modules', 'pipelines', 'config']) {
  test(`the empty box of the ${tab} filter stands as far from both sides as under the bar`, async ({ page }) => {
    await page.setViewportSize({ width: 1440, height: 900 })
    await page.goto(`/admin/insights?tab=${tab}`)
    await page.locator('.insights-bar input').fill('zzzz')
    const empty = page.locator('.ui-empty:visible')
    await expect(empty).toBeVisible()
    const inset = await empty.evaluate((element) => {
      const box = element.getBoundingClientRect()
      const section = element.parentElement!.getBoundingClientRect()
      return [box.left - section.left, section.right - box.right]
    })
    expect(inset).toEqual([8, 8])
  })
}

for (const path of ['/admin/insights?tab=triggers', '/admin/insights/modules/delivery/static']) {
  test(`an identifier breaks only between its words on ${path}`, async ({ page }) => {
    await page.goto(path)
    await expect(page.locator('.ui-table tbody tr').first()).toBeVisible()
    const broken = await page.locator('.admin').evaluate((root) => {
      const found: string[] = []
      const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT)
      for (let node = walker.nextNode(); node; node = walker.nextNode()) {
        if (!node.parentElement?.closest('.ui-table tbody, .ui-badge')) continue
        const text = node.textContent ?? ''
        let line: number | undefined
        for (let index = 0; index < text.length; index += 1) {
          const range = document.createRange()
          range.setStart(node, index)
          range.setEnd(node, index + 1)
          const box = range.getClientRects()[0]
          if (!box) continue
          if (line !== undefined && box.top > line + 4 && /\p{Ll}\p{Ll}/u.test(text.slice(index - 1, index + 1)))
            found.push(`${text.slice(0, index)}|${text.slice(index)}`)
          line = box.top
        }
      }
      return found
    })
    expect(broken).toEqual([])
  })
}
