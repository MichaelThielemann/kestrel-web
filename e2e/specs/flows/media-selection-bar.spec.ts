import type { Locator, Page } from '@playwright/test'
import { idOf } from '../../support/api.ts'
import { ADMIN_STATE } from '../../support/env.ts'
import { expect, test } from '../../support/fixtures.ts'
import { blankPng } from '../../support/png.ts'
import { purgeTrashed } from '../../support/trash.ts'

test.use({ storageState: ADMIN_STATE })

const SIZES = [
  [1440, 900],
  [1100, 900],
  [390, 844],
  [320, 640],
] as const
const COUNT = 30
const ITEMS = '.media-grid__cell, .media-library__items tbody tr'
const FLOW = 'flow:'

async function places(scope: Locator, parts: readonly string[]): Promise<number[]> {
  return scope.evaluate(
    (root, { selectors, flow }) =>
      selectors.map((selector) => {
        const inFlow = selector.startsWith(flow)
        const element = root.querySelector<HTMLElement>(inFlow ? selector.slice(flow.length) : selector)
        if (element === null) return -1
        return inFlow ? element.offsetTop : Math.round(element.getBoundingClientRect().top)
      }),
    { selectors: [...parts], flow: FLOW },
  )
}

async function settled(scope: Locator, parts: readonly string[]): Promise<number[]> {
  let last: number[] = []
  await expect
    .poll(
      async () => {
        const before = JSON.stringify(last)
        last = await places(scope, parts)
        return JSON.stringify(last) === before
      },
      { intervals: [300] },
    )
    .toBe(true)
  return last
}

async function covered(item: Locator, bar: Locator): Promise<number> {
  await item.evaluate((el) => el.scrollIntoView({ block: 'end' }))
  const [itemBox, barBox] = [await item.boundingBox(), await bar.boundingBox()]
  return Math.round((itemBox?.y ?? 0) + (itemBox?.height ?? 0) - (barBox?.y ?? 0))
}

async function tickTwo(scope: Locator, parts: readonly string[], boxes: Locator, where: string): Promise<Locator> {
  await expect(boxes.nth(1), where).toBeAttached()
  const before = await settled(scope, parts)
  expect(before, where).not.toContain(-1)
  const bar = scope.getByRole('toolbar', { name: /ausgewählt/ })
  for (const n of [0, 1]) {
    await boxes.nth(n).check({ force: true })
    expect(await places(scope, parts), `${where}, ${n + 1} ticked`).toEqual(before)
  }
  await expect(bar, where).toBeInViewport({ ratio: 1 })
  const [barBox, pagerBox] = [await bar.boundingBox(), await scope.locator('.list__pager').boundingBox()]
  expect(Math.round((barBox?.y ?? 0) + (barBox?.height ?? 0)), `${where}, bar above pager`).toBeLessThanOrEqual(
    Math.round(pagerBox?.y ?? 0),
  )
  return bar
}

async function expectLabelShown(bar: Locator, name: string, where: string): Promise<void> {
  const box = await bar.getByRole('button', { name, exact: true }).getByText(name, { exact: true }).boundingBox()
  expect(box?.width ?? 0, `${where}, label ${name}`).toBeGreaterThan(20)
}

async function expectInMenu(page: Page, bar: Locator, names: readonly RegExp[], where: string): Promise<void> {
  await bar.getByRole('button', { name: 'Mehr Aktionen' }).click()
  await expect(page.getByRole('menuitem'), where).toHaveText([...names])
  await page.keyboard.press('Escape')
  await expect(page.getByRole('menu'), where).toBeHidden()
  await expect(bar, where).toBeVisible()
}

test('ticking files moves nothing in the library, its trash and the picker, and the bar floats above the pager', async ({
  page,
  adminApi,
}) => {
  test.setTimeout(300_000)
  page.setDefaultTimeout(30_000)
  const kept: string[] = []
  const trashed: string[] = []
  const gallery = idOf(
    await adminApi.call('POST', '/pages', {
      locale: 'de',
      slug: 'leiste-galerie',
      title: 'Leiste',
      status: 'draft',
      body: [{ id: 'leiste-1', type: 'gallery', props: { images: [], share: [] } }],
    }),
  )
  try {
    for (let n = 1; n <= COUNT; n++) {
      kept.push(idOf(await adminApi.upload(`leiste-${n}.png`, blankPng(20, 20))))
      trashed.push(idOf(await adminApi.upload(`leiste-weg-${n}.png`, blankPng(20, 20))))
    }
    await adminApi.call('POST', '/media/trash', { ids: trashed })

    for (const [width, height] of SIZES) {
      await page.setViewportSize({ width, height })
      const main = page.locator('main')
      const boxes = page.getByRole('checkbox', { name: /^leiste-\d+\.png auswählen$/ })

      for (const view of ['Raster', 'Tabelle']) {
        const where = `library ${view} at ${width}`
        await page.goto('/admin/media')
        await page
          .locator('.media-toolbar__actions')
          .getByRole('radio', { name: view })
          .or(page.locator('.media-toolbar__actions').getByRole('button', { name: view }))
          .first()
          .click()
        const bar = await tickTwo(
          main,
          ['.admin-bar', '.media-toolbar', '.media-library__items', `${FLOW}${ITEMS}`, '.list__pager'],
          boxes,
          where,
        )
        for (const name of ['Verschieben', 'Löschen']) await expectLabelShown(bar, name, where)
        if (width < 640) await expectInMenu(page, bar, [/^Alle \d+ auf dieser Seite auswählen$/], where)
        expect(await covered(page.locator(ITEMS).last(), bar), where).toBeLessThanOrEqual(1)
        const tip = page.locator('.ui-tooltip')
        for (const button of await bar.locator('[aria-keyshortcuts]:visible').all()) {
          await button.hover()
          await expect(tip, where).toHaveCount(1)
          const tipBox = await tip.boundingBox()
          expect(tipBox?.x ?? -1, `${where}, tooltip`).toBeGreaterThanOrEqual(0)
          expect((tipBox?.x ?? 0) + (tipBox?.width ?? width + 1), `${where}, tooltip`).toBeLessThanOrEqual(width)
          await page.mouse.move(0, 0)
          await expect(tip, where).toHaveCount(0)
        }
        await bar.getByRole('button', { name: 'Auswahl aufheben' }).click()
        await expect(bar, where).toBeHidden()
      }

      const trash = `trash at ${width}`
      await page.goto('/admin/media?trash=1')
      const trashBar = await tickTwo(
        main,
        ['.admin-bar', '.media-trash__bar', '.media-trash__table', `${FLOW}tbody tr`, '.list__pager'],
        page.getByRole('checkbox', { name: /^leiste-weg-\d+\.png auswählen$/ }),
        trash,
      )
      await expect(page.getByRole('button', { name: 'Papierkorb leeren' }), trash).toBeInViewport({ ratio: 1 })
      await expectLabelShown(trashBar, 'Wiederherstellen', trash)
      expect(await covered(page.locator('main tbody tr').last(), trashBar), trash).toBeLessThanOrEqual(1)

      const picker = `picker at ${width}`
      await page.goto(`/admin/pages/${gallery}?locale=de`)
      await page.locator('.block-tree').getByText('Galerie', { exact: true }).click()
      await page.getByRole('button', { name: 'Mediathek, Bilder' }).click()
      const dialog = page.getByRole('dialog', { name: /Datei|Medien/ })
      const pickerBar = await tickTwo(
        dialog,
        ['.media-toolbar', '.media-library__items', `${FLOW}${ITEMS}`, '.list__pager', '.media-pick-bar'],
        dialog.getByRole('checkbox', { name: /^leiste-\d+\.png auswählen$/ }),
        picker,
      )
      await expect(dialog.getByRole('button', { name: 'Verwenden', exact: true }), picker).toBeInViewport({ ratio: 1 })
      expect(await covered(dialog.locator(ITEMS).last(), pickerBar), picker).toBeLessThanOrEqual(1)
    }
  } finally {
    await adminApi.raw('DELETE', `/pages/${gallery}`)
    await purgeTrashed(adminApi, [gallery])
    await adminApi.raw('POST', '/media/trash', { ids: kept })
    await adminApi.raw('POST', '/media/trash/purge', { ids: [...kept, ...trashed] })
  }
})

async function missed(buttons: Locator): Promise<string[]> {
  return buttons.evaluateAll((elements) =>
    elements
      .filter((element) => element.getClientRects().length > 0)
      .filter((element) => {
        const box = element.getBoundingClientRect()
        return !element.contains(document.elementFromPoint(box.x + box.width / 2, box.y + box.height / 2))
      })
      .map((element) => element.getAttribute('aria-label') ?? element.textContent?.trim() ?? ''),
  )
}

test('every action of the selection bar in the media trash is hit at its centre on a phone', async ({
  page,
  adminApi,
}) => {
  test.setTimeout(120_000)
  page.setDefaultTimeout(30_000)
  const trashed: string[] = []
  try {
    for (let n = 1; n <= 12; n++) trashed.push(idOf(await adminApi.upload(`treffer-${n}.png`, blankPng(20, 20))))
    await adminApi.call('POST', '/media/trash', { ids: trashed })

    for (const [width, height] of [
      [390, 844],
      [320, 640],
    ] as const) {
      await page.setViewportSize({ width, height })
      await page.goto('/admin/media?trash=1')
      const boxes = page.getByRole('checkbox', { name: /^treffer-\d+\.png auswählen$/ })
      await boxes.nth(0).check({ force: true })
      await boxes.nth(1).check({ force: true })
      const bar = page.getByRole('toolbar', { name: /ausgewählt/ })
      await expect(bar).toBeInViewport({ ratio: 1 })

      for (const scrolled of ['top', 'end']) {
        const where = `trash at ${width}, list at the ${scrolled}`
        await boxes.nth(scrolled === 'top' ? 0 : 11).evaluate((el) => el.scrollIntoView({ block: 'center' }))
        await expect.poll(() => missed(bar.getByRole('button')), { message: where }).toEqual([])

        const more = bar.getByRole('button', { name: 'Mehr Aktionen' })
        const direct = await bar.getByRole('button', { name: /^(Wiederherstellen|Endgültig löschen)/ }).count()
        if (await more.isVisible()) {
          await more.click()
          await expect(page.getByRole('menuitem'), where).toHaveCount(2 - direct)
          await expect.poll(() => missed(page.getByRole('menuitem')), { message: where }).toEqual([])
          await page.keyboard.press('Escape')
          await expect(page.getByRole('menu'), where).toBeHidden()
        } else {
          expect(direct, where).toBe(2)
        }
        await expect(bar, where).toBeVisible()
      }
    }
  } finally {
    await adminApi.raw('POST', '/media/trash/purge', { ids: trashed })
  }
})

test('the media library keeps its selection while the bell closes on Escape, and Escape on a ticked file clears it', async ({
  page,
  adminApi,
}) => {
  const names = ['glocke-eins.png', 'glocke-zwei.png']
  const ids: string[] = []
  try {
    for (const name of names) ids.push(idOf(await adminApi.upload(name, blankPng(20, 20))))
    await page.goto('/admin/media')
    const boxes = names.map((name) => page.getByRole('checkbox', { name: `${name} auswählen` }))
    const bar = page.getByRole('toolbar', { name: '2 ausgewählt' })
    for (const box of boxes) await box.check({ force: true })
    await page.locator('[data-test="inbox-bell"]').click()
    await expect(page.locator('.ui-popover')).toBeVisible()
    await page.keyboard.press('Escape')
    await expect(page.locator('.ui-popover')).toHaveCount(0)
    await expect(bar).toBeVisible()
    await boxes[0]!.focus()
    await page.keyboard.press('Escape')
    await expect(bar).toBeHidden()
    for (const box of boxes) await expect(box).not.toBeChecked()
  } finally {
    await adminApi.raw('POST', '/media/trash', { ids })
    await adminApi.raw('POST', '/media/trash/purge', { ids })
  }
})
