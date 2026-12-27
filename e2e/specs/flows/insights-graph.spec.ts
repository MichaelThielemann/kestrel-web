import { ADMIN_STATE } from '../../support/env.ts'
import { expect, test } from '../../support/fixtures.ts'

test.use({ storageState: ADMIN_STATE })

test('every card of the module graph names its module on one line inside its border', async ({ page }) => {
  await page.goto('/admin/insights?tab=graph')
  await expect(page.locator('.insights-graph-node').first()).toBeVisible()
  const cards = await page.locator('.insights-graph-node').evaluateAll((nodes) =>
    nodes.map((node) => {
      const name = node.querySelector<HTMLElement>('.insights-graph-node__name')
      return {
        name: name?.textContent,
        lines: name ? name.offsetHeight / Number.parseFloat(getComputedStyle(name).lineHeight) : 0,
        cut: name ? name.scrollWidth > name.clientWidth : true,
      }
    }),
  )
  expect(cards.length).toBeGreaterThan(5)
  expect(cards.filter((card) => card.lines !== 1 || card.cut)).toEqual([])
})

test('the panel of a module has a head line, and its links end with their arrow at the right edge', async ({
  page,
}) => {
  await page.goto('/admin/insights?tab=graph')
  await page.getByRole('searchbox', { name: 'Module suchen' }).fill('persistence/sqlite')
  await page.keyboard.press('Enter')
  const panel = page.locator('.insights-graph-panel')
  await expect(panel.getByRole('heading', { name: 'persistence/sqlite', level: 2 })).toBeVisible()
  const placed = await panel.evaluate((root) => {
    const edges = (selector: string) => root.querySelector(selector)?.getBoundingClientRect()
    const heading = edges('.insights-graph-panel__heading')
    const link = root.querySelector('.insights-graph-panel__link')
    const text = link?.querySelector('.ui-button__label > span')?.getBoundingClientRect()
    const arrow = link?.querySelector('.ui-icon')?.getBoundingClientRect()
    const title = edges('.ui-panel__title')
    return {
      titleToHeading: Math.round((title?.left ?? 0) - (heading?.left ?? 1)),
      textToHeading: Math.round((text?.left ?? 0) - (heading?.left ?? 1)),
      arrowToEdge: Math.round((heading?.right ?? 0) - (arrow?.right ?? 1)),
    }
  })
  expect(placed).toEqual({ titleToHeading: 0, textToHeading: 0, arrowToEdge: 0 })
})

test('on a phone the notice of the module graph has its icon beside its text', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 })
  await page.goto('/admin/insights?tab=graph')
  const notice = page.locator('.insights-graph__phone-hint')
  await expect(notice).toBeVisible()
  const [icon, text] = [
    await notice.locator('svg').first().boundingBox(),
    await notice.locator('.ui-alert__body').boundingBox(),
  ]
  expect(icon && text && icon.x + icon.width <= text.x && icon.y >= text.y).toBe(true)
})
