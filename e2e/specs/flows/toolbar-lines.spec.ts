import type { Page } from '@playwright/test'
import { idOf } from '../../support/api.ts'
import { ADMIN_STATE } from '../../support/env.ts'
import { expect, test } from '../../support/fixtures.ts'

test.use({ storageState: ADMIN_STATE })

const WIDTHS = [
  ...Array.from({ length: 59 }, (_, index) => 320 + index * 10),
  ...Array.from({ length: 13 }, (_, index) => 960 + index * 40),
]

async function lines(page: Page, bar: string): Promise<{ shown: number; wrong: string[] }> {
  return page.evaluate((selector) => {
    const root = document.querySelector(selector)
    if (!root) return { shown: 0, wrong: [] }
    const controls = Array.from(root.querySelectorAll('button, a, [role=combobox], input:not([type=file])'))
      .filter((el) => el.checkVisibility({ visibilityProperty: true }))
      .map((el) => el.getBoundingClientRect())
      .filter((rect) => rect.width > 2 && rect.height > 2)
    const between = (x: number, y: number) => {
      const row = controls.filter((rect) => rect.top <= y && rect.bottom >= y)
      return { before: row.some((rect) => rect.right <= x + 0.5), after: row.some((rect) => rect.left >= x - 0.5) }
    }
    let shown = 0
    const wrong: string[] = []
    for (const line of root.querySelectorAll('.ui-separator')) {
      const rect = line.getBoundingClientRect()
      if (rect.height === 0) continue
      shown += 1
      const near = between(rect.left, rect.top + rect.height / 2)
      if (!near.before || !near.after) wrong.push(near.before ? 'a line ends a row' : 'a line starts a row')
    }
    for (const group of root.querySelectorAll('.ui-separator-group')) {
      const rect = group.getBoundingClientRect()
      const x = rect.left + Number.parseFloat(getComputedStyle(group, '::before').insetInlineStart) + 0.5
      const y = rect.top + rect.height / 2
      const visible = document.elementFromPoint(x, y) === group
      const near = between(x, y)
      if (visible) shown += 1
      if (visible !== (near.before && near.after))
        wrong.push(visible ? 'a group line shows at a row start' : 'a group line is missing between two neighbours')
    }
    return { shown, wrong }
  }, bar)
}

async function sweep(page: Page, bar: string, name: string, widths: number[]): Promise<void> {
  const found: string[] = []
  let shown = 0
  for (const width of widths) {
    await page.setViewportSize({ width, height: 900 })
    await page.evaluate(() => new Promise((done) => requestAnimationFrame(() => requestAnimationFrame(done))))
    const state = await lines(page, bar)
    shown += state.shown
    found.push(...state.wrong.map((what) => `${name} at ${width}: ${what}`))
  }
  expect(found).toEqual([])
  expect(shown, `${name} shows its line at some width`).toBeGreaterThan(0)
}

test('a toolbar line shows only between two neighbours on its own row, at every width', async ({ page, adminApi }) => {
  test.setTimeout(240_000)
  const id = idOf(
    await adminApi.call('POST', '/pages', {
      locale: 'de',
      slug: 'trennlinie',
      title: 'Trennlinie',
      status: 'draft',
      body: [{ id: 'h1', type: 'hero', props: { heading: 'Willkommen' } }],
    }),
  )
  try {
    await page.setViewportSize({ width: 1440, height: 900 })
    await page.goto(`/admin/pages/${id}?locale=de`)
    await page.locator('.block-tree__node-label').first().click()
    await expect(page.locator('.block-fields-toolbar')).toBeVisible()
    await sweep(
      page,
      '.block-fields-toolbar',
      'block toolbar',
      WIDTHS.filter((width) => width % 40 === 0),
    )
    await sweep(page, '.record-actions', 'record head', WIDTHS)

    await page.setViewportSize({ width: 1440, height: 900 })
    await page.getByRole('button', { name: 'Mediathek, Bild' }).click()
    await expect(page.getByRole('dialog').locator('.media-toolbar__actions')).toBeVisible()
    await expect(page.getByRole('dialog').getByRole('button', { name: 'Hochladen' })).toBeVisible()
    await sweep(page, '[role=dialog] .media-toolbar__actions', 'picker toolbar', WIDTHS)
  } finally {
    await adminApi.raw('DELETE', `/pages/${id}`)
  }
})
