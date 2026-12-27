import type { Locator, Page } from '@playwright/test'
import type { Api } from '../../support/api.ts'
import { idOf } from '../../support/api.ts'
import { saveButton, treeBlock } from '../../support/editor.ts'
import { ADMIN_STATE } from '../../support/env.ts'
import { expect, test } from '../../support/fixtures.ts'

test.use({ storageState: ADMIN_STATE })

let counter = 0

async function openPage(page: Page, adminApi: Api, body: readonly Record<string, unknown>[]): Promise<void> {
  counter += 1
  const slug = `inspector-${String(counter)}-${String(Date.now())}`
  const id = idOf(await adminApi.write('POST', '/pages', { locale: 'de', slug, title: slug, status: 'draft', body }))
  await page.goto(`/admin/pages/${id}?locale=de`)
}

async function boxOf(target: Locator) {
  await expect(target).toBeVisible()
  const box = await target.boundingBox()
  if (box === null) throw new Error('the element has no box')
  return { ...box, bottom: box.y + box.height }
}

const rows = Array.from({ length: 14 }, (_, n) => ({ title: `Zeile ${String(n + 1)}` }))

for (const size of [
  { width: 1440, height: 600 },
  { width: 1100, height: 600 },
  { width: 800, height: 600 },
  { width: 390, height: 700 },
]) {
  test(`the head and the actions of the selected block stay while its fields scroll at ${String(size.width)} px`, async ({
    page,
    adminApi,
  }) => {
    await page.setViewportSize(size)
    await openPage(page, adminApi, [{ id: 'l1', type: 'lists', props: { first: rows, second: [] } }])
    await treeBlock(page, 'Zwei Listen').click()

    const title = page.locator('.block-fields__title')
    const toolbar = page.locator('.block-fields-toolbar')
    const last = page.locator('.block-fields .ui-repeater__add').last()
    await expect(toolbar).toBeVisible()
    const before = { title: await boxOf(title), toolbar: await boxOf(toolbar) }

    await last.scrollIntoViewIfNeeded()
    await expect(last).toBeInViewport()
    if (size.width > 640) expect({ title: await boxOf(title), toolbar: await boxOf(toolbar) }).toEqual(before)
    else await expect(title).toBeInViewport()

    const actions = await boxOf(toolbar)
    await last.focus()
    for (let steps = 0; steps < 80; steps += 1) {
      await page.keyboard.press('Shift+Tab')
      const focused = page.locator('.block-fields__body :focus')
      if ((await focused.count()) === 0) break
      expect((await boxOf(focused)).y, `focus step ${String(steps)}`).toBeGreaterThanOrEqual(actions.bottom)
    }
  })
}

async function positions(page: Page): Promise<string[]> {
  return page
    .locator(
      '.editor3__fields :is(button, input, textarea, .ui-field, .ui-fieldset, .ui-sort-row, .field-media-zone, .field-source), .blocks-source, .blocks-source button',
    )
    .filter({ visible: true })
    .evaluateAll((all) =>
      all.map((element) => {
        const box = element.getBoundingClientRect()
        return `${String(Math.round(box.x))} ${String(Math.round(box.y))} ${String(Math.round(box.width))}x${String(Math.round(box.height))}`
      }),
    )
}

async function expectStillWhileSaving(page: Page): Promise<void> {
  await expect(saveButton(page)).toBeEnabled()
  await page.waitForLoadState('networkidle')
  const before = await positions(page)
  let release = () => {}
  const held = new Promise<void>((resolve) => {
    release = resolve
  })
  await page.route(/\/api\/pages\/[^/]+$/, async (route) => {
    if (route.request().method() === 'GET') return route.continue()
    await held
    await route.continue()
  })
  await saveButton(page).click()
  await expect(saveButton(page)).toHaveAttribute('aria-busy', 'true')
  expect(await positions(page), 'while saving').toEqual(before)
  release()
  await expect(saveButton(page)).toHaveText('Gespeichert')
  expect(await positions(page), 'after saving').toEqual(before)
}

test('nothing in the right column moves while the entry saves', async ({ page, adminApi }) => {
  await openPage(page, adminApi, [])
  const title = page.getByRole('textbox', { name: 'Titel', exact: true })
  await title.fill(`${await title.inputValue()} neu`)
  await expect(page.locator('.field-media-zone').first()).toBeVisible()
  await expectStillWhileSaving(page)
})

test('filled media and a choice list stay in place while the entry saves', async ({ page, adminApi, seed }) => {
  await openPage(page, adminApi, [
    { id: 'g', type: 'gallery', props: { images: [seed.photo, seed.spare], share: ['link', 'mail'] } },
  ])
  await treeBlock(page, 'Galerie').click()
  await page
    .locator('.block-fields .field-media__list')
    .getByRole('button', { name: /nach unten/ })
    .first()
    .click()
  await expectStillWhileSaving(page)
})

test('a single picture stays in place while the entry saves', async ({ page, adminApi, seed }) => {
  await openPage(page, adminApi, [{ id: 'h', type: 'hero', props: { heading: 'Start', image: seed.photo } }])
  await treeBlock(page, 'Hero').click()
  await page
    .locator('.block-fields')
    .getByRole('textbox', { name: /Überschrift/ })
    .fill('Start neu')
  await expectStillWhileSaving(page)
})

test('the rows of a repeater stay in place while the entry saves', async ({ page, adminApi }) => {
  await openPage(page, adminApi, [{ id: 'l', type: 'lists', props: { first: rows.slice(0, 3), second: [] } }])
  await treeBlock(page, 'Zwei Listen').click()
  await page.locator('.block-fields .ui-repeater__add').first().click()
  await expectStillWhileSaving(page)
})

for (const width of [1440, 390]) {
  test(`a reference list, a reference and a date stay in place while the entry saves at ${String(width)} px`, async ({
    page,
    adminApi,
    seed,
  }) => {
    await page.setViewportSize({ width, height: 900 })
    await openPage(page, adminApi, [
      {
        id: 'f',
        type: 'fields',
        props: { page: seed.about, pages: [seed.about, seed.team], day: Date.UTC(2026, 2, 4) },
      },
    ])
    if (width < 641) await page.locator('.editor3__switch').getByText('Struktur').click()
    await treeBlock(page, 'Alle Feldarten').click()
    await page.locator('.block-fields').getByRole('textbox', { name: 'Text', exact: true }).fill('Start')
    await expect(page.locator('.ui-combobox__chip')).toHaveCount(2)
    await expectStillWhileSaving(page)
  })
}

test.describe('on a touch screen', () => {
  test.use({ hasTouch: true, isMobile: true })

  test('the arrows of the chosen references stay while the entry saves', async ({ page, adminApi, seed }) => {
    await page.setViewportSize({ width: 390, height: 900 })
    await openPage(page, adminApi, [{ id: 'f', type: 'fields', props: { pages: [seed.about, seed.team] } }])
    await page.locator('.editor3__switch').getByText('Struktur').click()
    await treeBlock(page, 'Alle Feldarten').click()
    await page.locator('.block-fields').getByRole('textbox', { name: 'Text', exact: true }).fill('Start')
    await expect(page.locator('.ui-combobox__chip')).toHaveCount(2)
    await expectStillWhileSaving(page)
  })
})

test('an open source and the missing blocks stay in place while a translation saves', async ({ page, adminApi }) => {
  await openPage(page, adminApi, [{ id: 'p', type: 'prose', props: { body: '<p>Quelle</p>' } }])
  await expect(page.locator('.block-tree').first()).toBeVisible()
  await page.goto(page.url().replace('locale=de', 'locale=en'))
  await page.getByRole('textbox', { name: 'Titel', exact: true }).fill(`Translation ${String(Date.now())}`)
  await page.getByRole('textbox', { name: 'Adresse' }).fill(`translation-${String(Date.now())}`)
  await saveButton(page).click()
  await expect(saveButton(page)).toHaveText('Gespeichert')
  await page.reload()
  await page.getByRole('textbox', { name: 'Titel', exact: true }).fill(`Second ${String(Date.now())}`)
  await page.getByText('Quelle (DE)', { exact: true }).first().click()
  await expect(page.locator('.field-source__text').first()).toBeVisible()
  await page.getByText(/^Fehlende Blöcke aus DE/).click()
  await expect(page.locator('.blocks-source__copy')).toBeVisible()
  await expectStillWhileSaving(page)
})

test('the preview band on a phone has the same room above and below its button and one left edge', async ({
  page,
  adminApi,
}) => {
  await page.setViewportSize({ width: 390, height: 844 })
  await openPage(page, adminApi, [])
  await page.locator('.editor3__switch').getByText('Struktur').click()
  const pane = page.locator('.editor3__preview')
  const toggle = pane.locator('.editor3__preview-toggle')
  const closed = { pane: await boxOf(pane), toggle: await boxOf(toggle) }
  expect(closed.toggle.y - closed.pane.y, 'the line and the room above').toBe(
    closed.pane.bottom - closed.toggle.bottom + 1,
  )
  expect(closed.pane.bottom - closed.toggle.bottom).toBe(8)
  expect(closed.toggle.x - closed.pane.x).toBe(12)
  await toggle.click()
  expect((await boxOf(pane.locator('.block-preview-bar .ui-btngroup'))).x, 'the switcher starts at the same edge').toBe(
    closed.toggle.x,
  )
  expect(
    (await boxOf(pane.locator('.block-preview-bar__size > :first-child'))).x,
    'the size starts at the same edge',
  ).toBe(closed.toggle.x)
})

test('the names of one row of large tiles in the block picker stand on one height', async ({ page, adminApi }) => {
  await openPage(page, adminApi, [])
  await page.getByRole('button', { name: 'Block hinzufügen' }).first().click()
  const picker = page.getByRole('dialog')
  await picker.getByText('Groß', { exact: true }).click()
  const rows = await picker
    .locator('.block-picker__grid--large')
    .first()
    .locator('.block-picker-item')
    .evaluateAll((all) =>
      all.map((item) => ({
        row: Math.round(item.getBoundingClientRect().y),
        name: Math.round(item.querySelector('.block-picker-item__label')?.getBoundingClientRect().y ?? 0),
      })),
    )
  expect(rows.length).toBeGreaterThan(1)
  for (const row of new Set(rows.map((item) => item.row))) {
    expect(
      new Set(rows.filter((item) => item.row === row).map((item) => item.name)).size,
      `row at ${String(row)}`,
    ).toBe(1)
  }
})
