import type { Locator } from '@playwright/test'
import { idOf } from '../../support/api.ts'
import { ADMIN_STATE } from '../../support/env.ts'
import { expect, test } from '../../support/fixtures.ts'

test.use({ storageState: ADMIN_STATE })

const middle = async (target: Locator) => {
  const box = await target.boundingBox()
  if (!box) throw new Error('not on screen')
  return { x: box.x + box.width / 2, y: box.y + box.height / 2 }
}

test('keeps the mark of a block under the pointer that points at it', async ({ page, adminApi }) => {
  const id = idOf(
    await adminApi.call('POST', '/pages', {
      locale: 'de',
      slug: 'baummarke',
      title: 'Baummarke',
      status: 'draft',
      body: [{ id: 'i1', type: 'image', props: {} }],
    }),
  )
  try {
    await page.setViewportSize({ width: 1440, height: 900 })
    await page.goto(`/admin/pages/${id}?locale=de`)
    await page.getByRole('button', { name: 'Veröffentlichen', exact: true }).click()
    const mark = page.locator('.block-tree__row .block-tree__error-icon')
    await expect(mark).toBeVisible()
    await page.mouse.move(700, 600)
    const at = await middle(mark)
    await page.mouse.move(at.x, at.y)
    await expect(page.getByRole('tooltip')).toContainText('Pflichtfeld')
    expect(await middle(mark)).toEqual(at)
    expect(await mark.evaluate((icon, point) => icon.contains(document.elementFromPoint(point.x, point.y)), at)).toBe(
      true,
    )
  } finally {
    await adminApi.raw('DELETE', `/pages/${id}`)
  }
})

for (const width of [1440, 390]) {
  test(`stands every mark of the block tree in one column beside the add and the menu buttons at ${width} px, and leaves it there under the pointer`, async ({
    page,
    adminApi,
  }) => {
    const image = (id: string) => ({ id, type: 'image', props: {} })
    const body = [
      { id: 'h1', type: 'hero', props: {} },
      image('i1'),
      { id: 'c1', type: 'columns', props: {}, slots: { left: [image('i2')], right: [] } },
    ]
    const id = idOf(
      await adminApi.call('POST', '/pages', {
        locale: 'de',
        slug: 'markenspalte',
        title: 'Markenspalte',
        status: 'draft',
        body,
      }),
    )
    try {
      await page.setViewportSize({ width: 1440, height: 900 })
      await page.goto(`/admin/pages/${id}?locale=de`)
      await page.getByRole('button', { name: 'Veröffentlichen', exact: true }).click()
      await expect(page.locator('.block-tree__error-icon')).toHaveCount(3)
      await page.setViewportSize({ width, height: 900 })
      const switcher = page.locator('.editor3__switch button').first()
      if (width < 1100) await switcher.click()
      const row = (block: string) => page.locator(`[data-block-id='${block}'] > .block-tree__row`)
      const mark = (block: string) => row(block).locator('.block-tree__error-icon, .block-tree__error-dot')
      await page.mouse.move(0, 0)
      const add = (await middle(row('h1').locator('.block-tree__row-add button'))).x
      const more = (await middle(row('h1').locator('.block-tree__row-more button'))).x
      const column = (await middle(mark('h1'))).x
      expect(add - column).toBeGreaterThanOrEqual(20)
      expect(more - add).toBe(24)
      for (const block of ['i1', 'c1', 'i2']) expect((await middle(mark(block))).x, block).toBe(column)
      for (const block of ['h1', 'i1', 'c1', 'i2']) {
        const at = await middle(mark(block))
        await page.mouse.move(at.x, at.y)
        await expect(row(block).locator('.block-tree__row-more')).toHaveCSS('opacity', '1')
        expect(await middle(mark(block)), `${block} under the pointer`).toEqual(at)
      }
    } finally {
      await adminApi.raw('DELETE', `/pages/${id}`)
    }
  })
}

for (const [width, step] of [
  [1440, 8],
  [390, 32],
] as const) {
  test(`steps a deep block tree by ${step} px a level at ${width} px, with room for the name beside a mark and the buttons, and a drop line at the level`, async ({
    page,
    adminApi,
  }) => {
    const block = (id: string, type: string) => ({ id, type, props: {} })
    const columns = (id: string, left: unknown[]) => ({ ...block(id, 'columns'), slots: { left, right: [] } })
    const body = [
      columns('c1', [
        columns('c2', [
          columns('c3', [block('i4', 'image'), columns('c4', [block('h5', 'hero'), block('i5', 'image')])]),
        ]),
      ]),
    ]
    const id = idOf(
      await adminApi.call('POST', '/pages', {
        locale: 'de',
        slug: 'tiefer-baum',
        title: 'Tiefer Baum',
        status: 'draft',
        body,
      }),
    )
    try {
      await page.setViewportSize({ width: 1440, height: 900 })
      await page.goto(`/admin/pages/${id}?locale=de`)
      await page.getByRole('button', { name: 'Veröffentlichen', exact: true }).click()
      await expect(page.locator('.block-tree__error-icon')).toHaveCount(3)
      await page.setViewportSize({ width, height: 1100 })
      if (width < 1100) await page.locator('.editor3__switch button').first().click()
      const row = (key: string) => page.locator(`[data-block-id='${key}'] > .block-tree__row`)
      const parts = (key: string) =>
        row(key).evaluate((element) => {
          const found = [
            '.block-tree__handle',
            '.block-tree__toggle, .block-tree__toggle-gap',
            '.block-tree__type-icon',
            '.block-tree__node-name',
            '.block-tree__error-icon, .block-tree__error-dot',
            '.block-tree__row-add',
            '.block-tree__row-more',
          ]
          return found
            .flatMap((selector) =>
              Array.from(element.querySelectorAll(selector), (part) => part.getBoundingClientRect()),
            )
            .filter((box) => box.width > 0)
            .map(({ left, right }) => ({ left, right }))
        })
      for (const key of ['c1', 'c2', 'c3', 'i4', 'c4', 'h5', 'i5']) {
        await page.mouse.move(0, 0)
        const still = await parts(key)
        await row(key).locator('.block-tree__node-name').hover()
        await expect(row(key).locator('.block-tree__row-more')).toHaveCSS('opacity', '1')
        const boxes = await parts(key)
        expect(boxes, `${key} under the pointer`).toEqual(still)
        for (const [index, box] of boxes.slice(1).entries())
          expect(box.left, `${key}, part ${index + 1}`).toBeGreaterThanOrEqual(boxes[index]!.right)
        const name = await row(key).locator('.block-tree__node-name').boundingBox()
        const mark = await row(key).locator('.block-tree__error-icon, .block-tree__error-dot').boundingBox()
        expect((mark?.x ?? 0) - (name?.x ?? 0), `room for the name of ${key}`).toBeGreaterThanOrEqual(46)
      }
      for (const key of ['i4', 'h5', 'i5'])
        expect((await row(key).locator('.block-tree__error-icon').boundingBox())?.width, key).toBe(16)

      const handle = async (key: string) => (await row(key).locator('.block-tree__handle').boundingBox())?.x ?? 0
      expect([
        (await handle('c3')) - (await handle('c2')),
        (await handle('c4')) - (await handle('c3')),
        (await handle('h5')) - (await handle('c4')),
      ]).toEqual([step, step, step])
      expect((await handle('c2')) - (await handle('c1'))).toBe(32)

      const grip = await middle(row('i5').locator('.block-tree__handle'))
      await page.mouse.move(grip.x, grip.y)
      await page.mouse.down()
      await page.mouse.move(grip.x, (await middle(row('h5'))).y - 10, { steps: 4 })
      const line = await page.locator('.block-tree__indicator').boundingBox()
      const target = await row('h5').boundingBox()
      expect(line?.x).toBe((await handle('h5')) - 5)
      expect(Math.abs((line?.y ?? 0) - (target?.y ?? 0))).toBeLessThanOrEqual(1)
      await page.mouse.up()
      await expect(page.locator("[data-block-id='c4'] [data-block-id]").first()).toHaveAttribute('data-block-id', 'i5')
    } finally {
      await adminApi.raw('DELETE', `/pages/${id}`)
    }
  })
}

test('centres the mark of a row on a column of the row buttons beside it', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 })
  await page.goto('/admin/system?tab=redirects')
  const add = page.getByRole('button', { name: 'Zeile hinzufügen' })
  await add.click()
  await page.getByRole('textbox', { name: 'Von' }).last().fill('/marke-a')
  await page.getByRole('textbox', { name: 'Nach' }).last().fill('/team')
  await add.click()
  await page.getByRole('textbox', { name: 'Von' }).last().fill('/marke-b')
  await page.locator('.record-actions button[type=submit], button[type=submit]').locator('visible=true').first().click()
  const rows = page.locator('.ui-repeater__row')
  const mark = rows.last().locator('.ui-repeater__marker svg')
  await expect(mark).toBeVisible()
  const column = (await middle(mark)).x
  const buttons = rows.first().locator('.ui-sort-row__head button:not(.ui-repeater__toggle):visible')
  const columns = await buttons.evaluateAll((found) =>
    found.map((button) => button.getBoundingClientRect().x + button.getBoundingClientRect().width / 2),
  )
  expect(
    Math.min(...columns.map((x) => Math.abs(x - column))),
    `mark at ${column}, buttons at ${columns.join(', ')}`,
  ).toBeLessThanOrEqual(1)
})
