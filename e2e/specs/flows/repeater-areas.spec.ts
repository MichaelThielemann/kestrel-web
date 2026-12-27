import type { Locator, Page } from '@playwright/test'
import type { Api } from '../../support/api.ts'
import { idOf } from '../../support/api.ts'
import { ADMIN_STATE } from '../../support/env.ts'
import { expect, test } from '../../support/fixtures.ts'

test.use({ storageState: ADMIN_STATE })

const titles = (prefix: string) => [1, 2, 3].map((n) => ({ title: `${prefix}${n}` }))

test.beforeEach(async ({ adminApi }) => {
  await adminApi.write('PUT', '/redirects', { rules: [] })
})

async function twoLists(page: Page, adminApi: Api, width: number) {
  const slug = `two-lists-${width}-${Date.now()}`
  const id = idOf(
    await adminApi.write('POST', '/pages', {
      locale: 'de',
      slug,
      title: slug,
      status: 'draft',
      body: [{ id: 'l1', type: 'lists', props: { first: titles('B'), second: titles('A') } }],
    }),
  )
  await page.setViewportSize({ width, height: 900 })
  await page.goto(`/admin/pages/${id}`)
  await expect(page.locator('.editor3')).toBeVisible()
  const structure = page.locator('.editor3__switch button').first()
  if (await structure.isVisible()) await structure.click()
  await page.locator('.block-tree__node-label').filter({ hasText: 'Zwei Listen' }).click()
  await expect(page.locator('.block-fields .ui-repeater')).toHaveCount(2)
  const list = (at: number) => page.locator('.block-fields .ui-repeater').nth(at)
  return { first: list(0), second: list(1) }
}

const gapOf = (list: Locator, at: number) => list.locator('.ui-insert-divider').nth(at)
const top = async (target: Locator) => (await target.boundingBox())!.y

async function rest(page: Page, gap: Locator) {
  await gap.scrollIntoViewIfNeeded()
  const box = (await gap.boundingBox())!
  await page.mouse.move(box.x + box.width / 4, box.y + box.height / 2, { steps: 4 })
  await expect(gap).toHaveCSS('height', '40px')
}

async function moveOnto(page: Page, target: Locator) {
  const box = (await target.boundingBox())!
  await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2, { steps: 8 })
  await page.waitForTimeout(400)
}

for (const width of [1440, 900, 800, 600]) {
  test(`at ${width} px an open gap of one list stays while the pointer goes to a row of the list below`, async ({
    page,
    adminApi,
  }) => {
    const { first, second } = await twoLists(page, adminApi, width)
    await rest(page, gapOf(first, 1))
    const row = second.locator('.ui-repeater__row').nth(1)
    const bin = row.locator('.ui-repeater__remove')
    const control = (await bin.isVisible()) ? bin : row.locator('.ui-sort-row__narrow button')
    const before = await top(control)
    await moveOnto(page, control)
    expect(await top(control)).toBe(before)
    await expect(gapOf(first, 1)).toHaveCSS('height', '40px')
    await control.click()
    if (!(await bin.isVisible())) await page.getByRole('menuitem', { name: 'Löschen' }).click()
    await expect(second.locator('.ui-repeater__title')).toHaveText(['A1', 'A3'])
  })
}

test('a gap opened in the list below takes over from the one above', async ({ page, adminApi }) => {
  const { first, second } = await twoLists(page, adminApi, 1440)
  await rest(page, gapOf(first, 1))
  await rest(page, gapOf(second, 1))
  await expect(gapOf(first, 1)).toHaveCSS('height', '4px')
})

test('an open gap closes when the pointer leaves the area that scrolls, also with a dialog opened and closed over it', async ({
  page,
  adminApi,
}) => {
  const { first } = await twoLists(page, adminApi, 1440)
  const gap = gapOf(first, 1)
  await rest(page, gap)
  await page.evaluate(() => {
    const dialog = document.createElement('div')
    dialog.id = 'over'
    dialog.setAttribute('role', 'dialog')
    dialog.style.cssText = 'position:fixed;inset:0;z-index:100'
    document.body.append(dialog)
  })
  await page.mouse.move(300, 300, { steps: 4 })
  await page.waitForTimeout(300)
  await expect(gap).toHaveCSS('height', '40px')
  await page.evaluate(() => document.querySelector('#over')!.remove())
  await page.mouse.move(600, 400, { steps: 4 })
  await expect(gap).toHaveCSS('height', '4px')

  await rest(page, gap)
  await page.evaluate(() =>
    document.dispatchEvent(new PointerEvent('pointerout', { pointerType: 'mouse', clientX: -1, clientY: 300 })),
  )
  await expect(gap).toHaveCSS('height', '4px')
})

test('on the redirects page the gap stays while the pointer goes to the button below the list', async ({
  page,
  adminApi,
}) => {
  await adminApi.write('PUT', '/redirects', {
    rules: titles('/regel-').map(({ title }) => ({ from: title, to: '/ziel', status: '301' })),
  })
  await page.goto('/admin/system?tab=redirects')
  await expect(page.locator('.ui-repeater__row')).toHaveCount(3)
  const gap = gapOf(page.locator('.ui-repeater'), 1)
  await rest(page, gap)
  const reload = page.getByRole('button', { name: 'Neu laden' })
  const before = await top(reload)
  await moveOnto(page, reload)
  expect(await top(reload)).toBe(before)
  await expect(gap).toHaveCSS('height', '40px')
  await page.mouse.move(700, 20, { steps: 8 })
  await expect(gap).toHaveCSS('height', '4px')
})

for (const width of [1440, 800]) {
  for (const direction of ['down', 'up'] as const) {
    test(`at ${width} px undoing "move ${direction}" keeps the focus on the moved row's control`, async ({
      page,
      adminApi,
    }) => {
      const { first } = await twoLists(page, adminApi, width)
      const from = direction === 'down' ? 0 : 1
      await first.locator('.ui-repeater__row').nth(from).locator(`[data-sort="${direction}"]`).click()
      await expect(first.locator('.ui-repeater__title')).toHaveText(['B2', 'B1', 'B3'])
      await page.keyboard.press('Control+z')
      await expect(first.locator('.ui-repeater__title')).toHaveText(['B1', 'B2', 'B3'])
      await expect(first.locator('.ui-repeater__row').nth(from).locator(`[data-sort="${direction}"]`)).toBeFocused()
    })
  }
}

for (const how of ['added', 'inserted'] as const) {
  test(`Ctrl+Z in the empty field of a freshly ${how} row takes the row back and keeps the focus in the list`, async ({
    page,
    adminApi,
  }) => {
    const { first } = await twoLists(page, adminApi, 1440)
    if (how === 'added') await first.locator('.ui-repeater__add').click()
    else {
      await rest(page, gapOf(first, 1))
      await gapOf(first, 1).locator('.ui-insert-divider__button').click()
    }
    await expect(first.locator('.ui-repeater__row')).toHaveCount(4)
    await expect(first.locator('input:focus')).toHaveValue('')
    await page.keyboard.press('Control+z')
    await expect(first.locator('.ui-repeater__row')).toHaveCount(3)
    expect(await first.evaluate((el) => el.contains(document.activeElement))).toBe(true)
  })
}

test('Ctrl+Z in an untouched field takes back a change of the open panel only', async ({ page, adminApi }) => {
  const { first } = await twoLists(page, adminApi, 1440)
  const node = page.locator('.block-tree__node-label').filter({ hasText: 'Zwei Listen' })
  const root = page.locator('.block-tree__root')
  const description = page.getByRole('textbox', { name: 'Meta-Beschreibung' })
  const field = (at: number) => first.locator('.ui-repeater__row').nth(at).locator('input').first()
  const open = async (at: number) => {
    if (!(await field(at).isVisible())) await first.locator('.ui-repeater__toggle').nth(at).click()
    return field(at)
  }

  await root.click()
  await description.fill('Getippt')
  await node.click()
  await (await open(0)).click()
  await page.keyboard.press('Control+z')
  await root.click()
  await expect(description).toHaveValue('Getippt')

  await node.click()
  await (await open(0)).fill('neu')
  await (await open(1)).click()
  await page.keyboard.press('Control+z')
  await expect(field(0)).toHaveValue('B1')
})

test("an open row keeps its title on one line, and a closed one wraps it at one edge and cuts the summary in the summary's weight", async ({
  page,
  adminApi,
}) => {
  await adminApi.write('PUT', '/redirects', {
    rules: [
      { from: '/kontakt-und-anfahrt', to: '/neu/kontakt', status: '301' },
      { from: '/a', to: '/neu/eine-sehr-lange-zieladresse-die-nicht-passt', status: '301' },
    ],
  })
  await page.setViewportSize({ width: 320, height: 900 })
  await page.goto('/admin/system?tab=redirects')
  const toggles = page.locator('.ui-repeater__toggle')
  await expect(toggles).toHaveCount(2)
  for (const toggle of await toggles.all()) {
    await expect(toggle).toHaveAttribute('aria-expanded', 'true')
    await expect(toggle).toHaveCSS('font-weight', '600')
    await expect(toggle.locator('.ui-repeater__line')).toHaveCSS('white-space', 'nowrap')
    await toggle.click()
  }
  const lines = await page.locator('.ui-repeater__line').evaluateAll((all) =>
    all.map((line) => {
      const title = line.querySelector('.ui-repeater__title')!
      const summary = line.querySelector('.ui-repeater__summary')!
      const [start, next] = [title.getClientRects()[0]!, summary.getClientRects()[0]!]
      return {
        wraps: next.top > start.top + 4,
        offset: Math.round(next.left - start.left),
        weight: getComputedStyle(line).fontWeight,
        title: getComputedStyle(title).fontWeight,
      }
    }),
  )
  expect(lines.filter((line) => line.wraps).length).toBeGreaterThan(0)
  for (const line of lines) {
    if (line.wraps) expect(line.offset).toBe(0)
    expect([line.weight, line.title]).toEqual(['400', '500'])
  }
})
