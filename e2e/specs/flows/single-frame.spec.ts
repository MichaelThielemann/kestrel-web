import type { Locator, Page } from '@playwright/test'
import { ADMIN_STATE } from '../../support/env.ts'
import { expect, test } from '../../support/fixtures.ts'
import { quiet } from '../../support/quiet.ts'
import { declareSingles, SINGLES } from '../../support/singles.ts'

test.use({ storageState: ADMIN_STATE })

async function box(locator: Locator): Promise<{ x: number; y: number; width: number; height: number }> {
  const found = await locator.first().boundingBox()
  if (found === null) throw new Error(`${String(locator)} is not shown`)
  return found
}

async function frame(page: Page): Promise<{ head: number[]; editor: number[] }> {
  await quiet(page)
  const main = await box(page.locator('#admin-main'))
  const head = await box(page.locator('#admin-main .admin-bar'))
  const editor = await box(page.locator('#admin-main .editor3'))
  return {
    head: [head.x - main.x, head.y - main.y, main.width - head.width],
    editor: [editor.x - main.x, editor.y - head.y - head.height, main.width - editor.width],
  }
}

for (const width of [1440, 390]) {
  test(`a single with the block editor stands like the editor of a page at ${width} px`, async ({ page, seed }) => {
    await page.setViewportSize({ width, height: 900 })
    await declareSingles(page)
    await page.goto(`/admin/pages/${seed.about}?locale=de`)
    await expect(page.locator('.editor3')).toBeVisible()
    const record = await frame(page)
    await page.goto(`/admin/${SINGLES.blocks}`)
    await expect(page.locator('.editor3')).toBeVisible()
    const single = await frame(page)
    expect(single.head).toEqual(record.head)
    expect([single.editor[0], single.editor[2]]).toEqual([record.editor[0], record.editor[2]])
    expect(single.editor[1]).toBe(0)
  })
}

test('a notice of a single stands under its head with the room of the editor of a page, and nothing between it and the editor', async ({
  page,
}) => {
  await declareSingles(page)
  await page.goto(`/admin/${SINGLES.blocks}`)
  await page.locator('.block-tree__node-label').filter({ hasText: 'Hero' }).click()
  await page.getByRole('textbox', { name: 'Überschrift' }).fill('Ahoi')
  await page.getByRole('button', { name: 'Speichern', exact: true }).first().click()
  const notice = page.locator('.editor__error')
  await expect(notice).toBeVisible()
  await quiet(page)
  const [main, head, alert, notices, editor] = await Promise.all(
    ['#admin-main', '#admin-main .admin-bar', '.editor__error', '.editor__notices', '.editor3'].map((selector) =>
      box(page.locator(selector)),
    ),
  )
  expect([alert!.x - main!.x, alert!.y - head!.y - head!.height]).toEqual([12, 8])
  expect(editor!.y - notices!.y - notices!.height).toBe(0)
})

for (const width of [1440, 390]) {
  test(`a System tab with the block editor reaches the edges of its panel at ${width} px`, async ({ page }) => {
    await page.setViewportSize({ width, height: 900 })
    await declareSingles(page, { system: true })
    await page.goto(`/admin/system?tab=${SINGLES.system}`)
    await expect(page.locator('.editor3')).toBeVisible()
    await quiet(page)
    const panel = await box(page.locator(`#system-panel-${SINGLES.system}`))
    const editor = await box(page.locator('.editor3'))
    expect([editor.x - panel.x, editor.y - panel.y, panel.width - editor.width]).toEqual([0, 0, 0])
  })
}

for (const width of [1440, 390]) {
  test(`the settings with the block editor and the presence list reach the edges of their panel at ${width} px`, async ({
    page,
  }) => {
    await page.setViewportSize({ width, height: 900 })
    await declareSingles(page, { settingsBlocks: true })
    await page.goto('/admin/system?tab=settings')
    await expect(page.locator('.editor3')).toBeVisible()
    await expect(page.locator('.system__presence-lists')).toBeAttached()
    await quiet(page)
    const panel = await box(page.locator('#system-panel-settings'))
    const editor = await box(page.locator('.editor3'))
    expect([editor.x - panel.x, editor.y - panel.y, panel.width - editor.width]).toEqual([0, 0, 0])
  })
}

const NOTICES: { name: string; url: string; dirty: (page: Page) => Promise<void> }[] = [
  {
    name: 'a single without blocks',
    url: `/admin/${SINGLES.flat}`,
    dirty: async (page) => page.getByRole('textbox', { name: 'Titel' }).first().fill('Ahoi'),
  },
  {
    name: 'the settings',
    url: '/admin/system?tab=settings',
    dirty: async (page) => page.getByRole('textbox', { name: 'Website-Titel' }).fill('Ahoi'),
  },
  {
    name: 'the redirects',
    url: '/admin/system?tab=redirects',
    dirty: async (page) =>
      page
        .locator('#admin-main')
        .getByRole('button', { name: /Zeile hinzuf/ })
        .first()
        .click(),
  },
]

for (const view of NOTICES) {
  test(`a notice of ${view.name} stands 8 px under the head over a line of the full width`, async ({ page }) => {
    await declareSingles(page)
    await page.route(
      (url) => url.pathname === '/api/settings' || url.pathname === '/api/redirects',
      (route) =>
        route.request().method() === 'GET'
          ? route.fallback()
          : route.fulfill({ status: 400, json: { error: 'refused', code: 'VALIDATION', retryable: false } }),
    )
    await page.goto(view.url)
    await expect(page.locator('.singleton form.editor')).toBeVisible()
    await quiet(page)
    await view.dirty(page)
    await page.getByRole('button', { name: 'Speichern', exact: true }).first().click()
    const notice = page.locator('.editor__error')
    await expect(notice).toBeVisible()
    await quiet(page)
    const main = await box(page.locator('#admin-main'))
    const head = await box(page.locator('#admin-main .admin-bar'))
    const alert = await box(notice)
    const notices = await box(page.locator('.editor__notices'))
    expect([alert.x - main.x, alert.y - head.y - head.height, main.width - notices.width]).toEqual([12, 8, 0])
  })
}

const ENDS = [
  { name: 'a single without blocks', url: `/admin/${SINGLES.flat}` },
  { name: 'the settings', url: '/admin/system?tab=settings' },
]

for (const view of ENDS) {
  for (const { width, height } of [
    { width: 1280, height: 320 },
    { width: 1280, height: 256 },
    { width: 360, height: 200 },
  ]) {
    test(`the wheel reaches the last field of ${view.name} in a window of ${width} by ${height} px`, async ({
      page,
    }) => {
      await page.setViewportSize({ width, height })
      await declareSingles(page)
      await page.goto(view.url)
      await expect(page.locator('.singleton form.editor')).toBeVisible()
      await quiet(page)
      const last = page
        .locator('.singleton form.editor')
        .locator('input:not([type="hidden"]):visible, [role="combobox"]:visible')
        .last()
      await page.mouse.move(width / 2 + 60, height - 30)
      await expect(async () => {
        await page.mouse.wheel(0, 40)
        await expect(last).toBeInViewport({ ratio: 1, timeout: 100 })
      }).toPass({ intervals: [50], timeout: 30_000 })
    })
  }
}

test('the presence line of the settings stands under a line of the full width', async ({ page }) => {
  await declareSingles(page, { settingsBlocks: true })
  await page.goto('/admin/system?tab=settings')
  await expect(page.locator('.editor3')).toBeVisible()
  const line = page.locator('.system__presence-lists')
  await expect(line).toBeAttached()
  await quiet(page)
  const panel = await box(page.locator('#system-panel-settings'))
  const own = await box(line)
  expect([own.x - panel.x, panel.width - own.width]).toEqual([0, 0])
  await expect(line).toHaveCSS('border-top-width', '1px')
})

test('the block editor of a single is not cut off in a window of 320 px', async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 320 })
  await declareSingles(page)
  await page.goto(`/admin/${SINGLES.blocks}`)
  await expect(page.locator('.editor3')).toBeVisible()
  await quiet(page)
  const editor = await box(page.locator('.singleton > .editor'))
  expect(editor.y + editor.height).toBeLessThanOrEqual(320)
})
