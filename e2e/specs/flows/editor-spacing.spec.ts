import type { Locator, Page } from '@playwright/test'
import type { Api } from '../../support/api.ts'
import { idOf } from '../../support/api.ts'
import { treeBlock } from '../../support/editor.ts'
import { ADMIN_STATE } from '../../support/env.ts'
import { expect, test } from '../../support/fixtures.ts'
import type { Seed } from '../../support/seed.ts'

test.use({ storageState: ADMIN_STATE })

let counter = 0

async function openBlocks(page: Page, adminApi: Api, body: readonly Record<string, unknown>[]): Promise<void> {
  counter += 1
  const slug = `spacing-${String(counter)}-${String(Date.now())}`
  const id = idOf(await adminApi.write('POST', '/pages', { locale: 'de', slug, title: slug, status: 'draft', body }))
  await page.goto(`/admin/pages/${id}?locale=de`)
}

async function boxOf(target: Locator) {
  await expect(target).toBeVisible()
  const box = await target.boundingBox()
  if (box === null) throw new Error('the element has no box')
  return { ...box, right: box.x + box.width, bottom: box.y + box.height }
}

const gallery = (seed: Seed) => ({ id: 'g1', type: 'gallery', props: { images: [seed.photo, seed.spare], share: [] } })

test('the rows of a list, its label and its add button keep one distance, in a repeater and in a gallery', async ({
  page,
  adminApi,
  seed,
}) => {
  await openBlocks(page, adminApi, [
    { id: 'l1', type: 'lists', props: { first: [{ title: 'A1' }, { title: 'A2' }], second: [] } },
    gallery(seed),
  ])
  const measure = async (label: Locator, rows: Locator, add: Locator) => {
    const [head, first, second, button] = [
      await boxOf(label),
      await boxOf(rows.nth(0)),
      await boxOf(rows.nth(1)),
      await boxOf(add),
    ]
    return {
      label: first.y - head.bottom,
      between: second.y - first.bottom,
      add: button.y - second.bottom,
      height: button.height,
    }
  }
  const even = { label: 4, between: 4, add: 4, height: 30 }

  await treeBlock(page, 'Zwei Listen').click()
  const repeater = page.locator('.block-fields .ui-repeater').first()
  await page.mouse.move(0, 0)
  expect(
    await measure(
      repeater.locator('.ui-fieldset__legend').first(),
      repeater.locator('.ui-repeater__row'),
      repeater.locator('.ui-repeater__add'),
    ),
  ).toEqual(even)

  await treeBlock(page, 'Galerie').click()
  const images = page.locator('.block-fields .ui-field-cell').filter({ has: page.locator('.field-media') })
  expect(
    await measure(
      images.locator('.ui-field__head').first(),
      images.locator('.ui-sort-row'),
      images.locator('.field-media__pick'),
    ),
  ).toEqual(even)
})

test('the add buttons of the block tree stand in one column', async ({ page, adminApi }) => {
  await openBlocks(page, adminApi, [
    { id: 'h1', type: 'hero', props: { heading: 'Titel' }, slots: { default: [] } },
    { id: 'c1', type: 'columns', props: { ratio: '2-1' }, slots: { left: [], right: [] } },
  ])
  const buttons = page.locator('.block-tree__add-btn--icon')
  await expect(buttons).toHaveCount(3)
  const edges = await buttons.evaluateAll((all) => all.map((button) => button.getBoundingClientRect().x))
  expect(new Set(edges).size).toBe(1)
})

test('a long option list ends inside a row', async ({ page, adminApi }) => {
  await openBlocks(page, adminApi, [
    { id: 'e1', type: 'event', props: { heading: 'Fest', starts: 1_782_921_600_000, zone: null } },
  ])
  await treeBlock(page, 'Termin').click()
  await page.getByRole('combobox', { name: /^Zeitzone/ }).click()
  const list = page.locator('.ui-combobox__list')
  await expect(list).toBeVisible()
  const cut = await list.evaluate((element) => {
    const end = element.getBoundingClientRect().bottom
    const row = Array.from(element.querySelectorAll('[role=option]'), (option) => option.getBoundingClientRect()).find(
      (box) => box.top < end && box.bottom > end,
    )
    return row === undefined ? null : (end - row.top) / row.height
  })
  expect(cut).not.toBeNull()
  expect(cut).toBeGreaterThan(0.3)
  expect(cut).toBeLessThan(0.7)
})

test('a list of wrapped names ends inside a line too, keeps the next option in sight, and has the offsets of the zones in one column', async ({
  page,
  adminApi,
}) => {
  await openBlocks(page, adminApi, [
    { id: 'e1', type: 'event', props: { heading: 'Fest', starts: 1_782_921_600_000, zone: 'America/Argentina/Salta' } },
  ])
  await treeBlock(page, 'Termin').click()
  await page.getByRole('combobox', { name: /^Zeitzone/ }).click()
  await page.keyboard.type('Argentina')
  const list = page.locator('.ui-combobox__list')
  await expect(list.locator('.ui-combobox__match').first()).toBeVisible()
  const halved = () =>
    list.evaluate((element) => {
      const end = element.getBoundingClientRect().bottom
      const range = document.createRange()
      const lines = Array.from(element.querySelectorAll('.ui-combobox__title'), (title) => {
        range.selectNodeContents(title)
        return Array.from(range.getClientRects())
      }).flat()
      const line = lines.find((box) => box.top < end && box.bottom > end)
      return line === undefined ? null : (end - line.top) / line.height
    })
  await expect.poll(async () => Math.abs(((await halved()) ?? 9) - 0.5)).toBeLessThan(0.2)

  const offsets = await list
    .locator('.ui-combobox__detail')
    .evaluateAll((all) => all.map((offset) => offset.getBoundingClientRect().right))
  expect(offsets.length).toBeGreaterThan(6)
  expect(new Set(offsets).size).toBe(1)
  await expect(list.locator('[aria-selected=true] .ui-combobox__detail')).toHaveCount(1)

  for (let step = 0; step < 6; step++) await page.keyboard.press('ArrowDown')
  const active = await boxOf(list.locator('[data-active]'))
  const frame = await boxOf(list)
  expect(active.y).toBeGreaterThanOrEqual(frame.y)
  expect(active.bottom).toBeLessThanOrEqual(frame.bottom)
})

test('the side panels of the crop dialog have the same room left and right', async ({ page, seed }) => {
  await page.goto(`/admin/pages/${seed.about}?locale=de`)
  await treeBlock(page, 'Bild').click()
  await page.locator('.field-media__crop').first().click()
  const tiles = page.locator('.media-crop-tiles')
  const panel = await boxOf(tiles)
  const tile = await boxOf(tiles.locator('.media-crop-tiles__tile').first())
  expect(panel.right - tile.right).toBe(tile.x - panel.x)
})

test('on a phone the tiles of the crop dialog scroll under an arrow at the edge it leads to', async ({
  page,
  seed,
}) => {
  await page.setViewportSize({ width: 390, height: 844 })
  await page.goto(`/admin/pages/${seed.about}?locale=de`)
  await page.locator('.editor3__switch button').first().click()
  await treeBlock(page, 'Bild').click()
  await page.locator('.field-media__crop').first().click()
  const strip = page.locator('.media-crop-tiles .ui-tabs')
  const [start, end] = [
    page.locator('.media-crop-tiles .ui-tabs-frame__cue--start'),
    page.locator('.media-crop-tiles .ui-tabs-frame__cue--end'),
  ]
  await strip.evaluate((element) => {
    element.scrollTo({ left: 0 })
  })
  await expect(start).toHaveCount(0)
  const room = await boxOf(strip)
  expect((await boxOf(end)).right).toBe(room.right)
  await strip.evaluate((element) => {
    element.scrollTo({ left: element.scrollWidth })
  })
  await expect(end).toHaveCount(0)
  expect((await boxOf(start)).x).toBe(room.x)
})

test('the buttons of the media picker stand under each other at full width on a phone', async ({
  page,
  adminApi,
  seed,
}) => {
  await page.setViewportSize({ width: 390, height: 844 })
  await openBlocks(page, adminApi, [gallery(seed)])
  await page.locator('.editor3__switch button').first().click()
  await treeBlock(page, 'Galerie').click()
  await page.locator('.field-media__pick').click()
  const bar = page.locator('.media-pick-bar')
  const room = await boxOf(bar)
  const cancel = await boxOf(bar.getByRole('button', { name: 'Abbrechen' }))
  const confirm = await boxOf(bar.getByRole('button', { name: 'Verwenden' }))
  expect([cancel.x, cancel.right, confirm.x, confirm.right]).toEqual([room.x, room.right, room.x, room.right])
  expect(confirm.y).toBeGreaterThan(cancel.bottom)
})
