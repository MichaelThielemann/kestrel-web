import type { Locator } from '@playwright/test'
import { idOf } from '../../support/api.ts'
import { ADMIN_STATE } from '../../support/env.ts'
import { expect, test } from '../../support/fixtures.ts'
import { gradientPng } from '../../support/png.ts'

test.use({ storageState: ADMIN_STATE })

const inColumns = (level: number, block: unknown): unknown => ({
  id: `c${level}`,
  type: 'columns',
  props: {},
  slots: { left: [level === 6 ? block : inColumns(level + 1, block)], right: [] },
})

const BODY = [
  inColumns(1, { id: 'p1', type: 'prose', props: { body: '<p>Tief verschachtelter Text</p>' } }),
  { id: 'p2', type: 'prose', props: { body: '<p>Ein zweiter Absatz</p>' } },
  { id: 'p3', type: 'prose', props: { body: '<p>Ausgeblendet</p>' }, hidden: true },
]

const box = (row: Locator) =>
  row.evaluate((element) => {
    const style = getComputedStyle(element)
    return {
      left: style.borderLeftWidth,
      height: element.getBoundingClientRect().height,
      bar: style.backgroundSize,
      corners: [
        style.borderTopLeftRadius,
        style.borderBottomLeftRadius,
        style.borderTopRightRadius,
        style.borderBottomRightRadius,
      ].join(' '),
    }
  })

const forced = (row: Locator) =>
  row.evaluate((element) => ({
    bar: getComputedStyle(element, '::before').borderInlineStartWidth,
    left: element.getBoundingClientRect().left - (element.parentElement?.getBoundingClientRect().left ?? 0),
    frame: getComputedStyle(element).borderLeftWidth,
  }))

test('marks a selected row of the block tree from its outer edge over its whole height, also in forced colours', async ({
  page,
  adminApi,
}) => {
  const id = idOf(
    await adminApi.call('POST', '/pages', {
      locale: 'de',
      slug: 'auswahl',
      title: 'Auswahl',
      status: 'draft',
      body: BODY,
    }),
  )
  try {
    await page.goto(`/admin/pages/${id}?locale=de`)
    const root = page.locator('.block-tree__root')
    await expect(root).toHaveClass(/block-tree__row--selected/)
    expect(await box(root)).toMatchObject({ left: '0px', height: 28, bar: '4px 100%', corners: '0px 0px 6px 6px' })
    const block = page.locator("[data-block-id='p2'] > .block-tree__row")
    await block.locator('.block-tree__node-label').click()
    await expect(block).toHaveClass(/block-tree__row--selected/)
    expect(await box(block)).toMatchObject({ left: '0px', height: 28, bar: '4px 100%', corners: '0px 0px 6px 6px' })
    await block.evaluate((element) => element.parentElement?.classList.add('is-dragging'))
    await expect(block).not.toHaveCSS('box-shadow', 'none')
    expect(await box(block)).toMatchObject({ bar: '4px 100%' })
    await block.evaluate((element) => element.parentElement?.classList.remove('is-dragging'))

    await block.locator('.block-tree__node-label').focus()
    await page.keyboard.press('Shift+Tab')
    await page.keyboard.press('Tab')
    expect(await block.evaluate((element) => getComputedStyle(element).outlineStyle)).toBe('solid')

    const off = page.locator("[data-block-id='p3'] > .block-tree__row")
    expect(
      await off.evaluate((row) =>
        Math.round(
          row.getBoundingClientRect().right -
            (row.querySelector('.block-tree__hidden')?.getBoundingClientRect().right ?? 0),
        ),
      ),
    ).toBe(6)
    const deep = page.locator("[data-block-id='p1'] > .block-tree__row")
    await deep.locator('.block-tree__node-label').click()
    await expect(deep).toHaveClass(/block-tree__row--selected/)
    expect(
      await deep.evaluate((row) => {
        const name = row.querySelector('.block-tree__node-name')
        const text = row.querySelector('.block-tree__node-excerpt-text')
        return {
          name: (name?.scrollWidth ?? 1) - (name?.clientWidth ?? 0),
          excerpt: text?.getBoundingClientRect().width,
        }
      }),
    ).toEqual({ name: 0, excerpt: 1 })
    await block.locator('.block-tree__node-label').click()

    await page.emulateMedia({ forcedColors: 'active' })
    expect(await forced(block)).toMatchObject({ bar: '4px', frame: '0px' })
    expect(await forced(page.locator("[data-block-id='c1'] > .block-tree__row"))).toMatchObject({ frame: '0px' })
  } finally {
    await adminApi.raw('DELETE', `/pages/${id}`)
  }
})

test('marks a selected folder and a selected file row from their outer edge', async ({ page, adminApi }) => {
  await adminApi.call('POST', '/media/folders', { path: 'auswahl' })
  const file = idOf(
    await adminApi.upload('auswahl.png', gradientPng(120, 80, [40, 100, 60], [200, 220, 90]), 'auswahl'),
  )
  await page.goto('/admin/media?folder=auswahl')
  await page.getByRole('button', { name: 'Tabelle' }).click()
  const folder = page.locator(".media-folders__row[aria-selected='true']")
  await expect(folder).toBeVisible()
  expect(await box(folder)).toMatchObject({ left: '0px', height: 28, bar: '4px 100%', corners: '0px 0px 6px 6px' })
  await page.locator('.media-table__row').filter({ hasText: 'auswahl.png' }).getByRole('checkbox').check()
  const row = page.locator('.media-table__row.is-selected')
  const cell = row.locator('> td').first()
  expect(
    await cell.evaluate((element) => ({
      left: getComputedStyle(element).borderLeftWidth,
      offset: element.getBoundingClientRect().left - (element.parentElement?.getBoundingClientRect().left ?? 0),
      bar: getComputedStyle(element).backgroundSize,
    })),
  ).toMatchObject({ left: '0px', offset: 0, bar: '4px 100%' })
  await page.emulateMedia({ forcedColors: 'active' })
  expect(await forced(folder)).toMatchObject({ bar: '4px' })
  await adminApi.raw('DELETE', `/media/${file}`)
})
