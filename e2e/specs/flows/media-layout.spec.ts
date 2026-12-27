import type { Locator, Page } from '@playwright/test'
import { idOf, type Api } from '../../support/api.ts'
import { ADMIN_STATE } from '../../support/env.ts'
import { expect, test } from '../../support/fixtures.ts'
import { blankPng } from '../../support/png.ts'

test.use({ storageState: ADMIN_STATE })

const LONG = [
  'Layoutdateinameohnebindestricheabersehrlangundohnejedenumbruchundnochlaenger2026.png',
  'Layout-langer-Dateiname-fuer-die-Mediathek-mit-vielen-Bindestrichen-und-einem-Satz.png',
]
const FOLDER = 'Layoutordnernameohnejedentrennstrichundsehrlang'
const ARCHIVE = 'Layoutveranstaltungsdokumentationsarchivsommer'

async function withFiles(
  adminApi: Api,
  names: readonly string[],
  folder: string | undefined,
  run: (ids: string[]) => Promise<void>,
): Promise<void> {
  const ids: string[] = []
  try {
    for (const name of names) ids.push(idOf(await adminApi.upload(name, blankPng(20, 20), folder)))
    await run(ids)
  } finally {
    await adminApi.raw('POST', '/media/trash', { ids })
    await adminApi.raw('POST', '/media/trash/purge', { ids })
  }
}

const box = async (locator: Locator) => {
  const found = await locator.boundingBox()
  if (!found) throw new Error(`no box for ${String(locator)}`)
  return found
}

async function overflow(scope: Locator): Promise<number> {
  return scope.evaluate((el) => el.scrollWidth - el.clientWidth)
}

async function brokenWords(cell: Locator): Promise<string[]> {
  return cell.evaluate((el) => {
    const found: string[] = []
    const walker = document.createTreeWalker(el, NodeFilter.SHOW_TEXT)
    for (let node = walker.nextNode(); node; node = walker.nextNode()) {
      for (const match of (node.textContent ?? '').matchAll(/[^\s-]+/g)) {
        const range = document.createRange()
        range.setStart(node, match.index)
        range.setEnd(node, match.index + match[0].length)
        if (range.getClientRects().length > 1) found.push(match[0])
      }
    }
    return found
  })
}

async function cutBy(label: Locator): Promise<number> {
  return label.evaluate((el) => {
    const range = document.createRange()
    range.selectNodeContents(el)
    return range.getBoundingClientRect().width - el.getBoundingClientRect().width
  })
}

const table = async (page: Page, width: number, height: number) => {
  await page.setViewportSize({ width, height })
  await page.goto('/admin/media')
  await page.getByRole('button', { name: 'Tabelle', exact: true }).click()
  await page.getByRole('searchbox').fill('Layout')
  await expect(page.locator('.media-table__name')).toHaveCount(2)
}

test('the media table fits its column without breaking folder names, and lines its marks up with the name', async ({
  page,
  adminApi,
}) => {
  await withFiles(adminApi, LONG, undefined, async () => {
    for (const [width, height] of [
      [1440, 900],
      [1100, 900],
      [390, 844],
      [320, 640],
    ] as const) {
      const where = `${width}px`
      await table(page, width, height)
      const items = page.locator('.media-library__items')
      await expect.poll(() => overflow(items), { message: where }).toBeLessThanOrEqual(0)
      const row = page.locator('.media-table__row').filter({ hasText: 'Layout-langer' })
      if (width > 640) expect(await brokenWords(row.locator('.media-table__col-folder')), where).toEqual([])
      const size = row.getByText('69 B', { exact: true }).locator('visible=true')
      await expect(size, where).toBeVisible()
      const [name, badge] = [await box(row.locator('.media-table__name')), await box(row.locator('.media-alt-missing'))]
      expect(Math.round(badge.x - name.x), where).toBe(0)
    }
  })
})

test('the unfiltered media table lists a folder with an unbroken name without leaving its column', async ({
  page,
  adminApi,
}) => {
  await withFiles(adminApi, ['Layout-im-Archiv.png'], ARCHIVE, async () => {
    for (const [width, height] of [
      [1440, 900],
      [1100, 900],
      [390, 844],
      [320, 640],
    ] as const) {
      const where = `${width}px`
      await page.setViewportSize({ width, height })
      await page.goto('/admin/media')
      await page.getByRole('button', { name: 'Tabelle', exact: true }).click()
      const row = page.locator(`[data-test="row-folder-${ARCHIVE}"]`)
      await expect(row).toBeVisible()
      await expect
        .poll(() => overflow(page.locator('.media-library__items')), { message: where })
        .toBeLessThanOrEqual(0)
      const name = row.locator('.ui-clipped')
      await expect(name, where).toHaveCSS('text-overflow', 'ellipsis')
      const cut = await name.evaluate((el) => el.scrollWidth > el.clientWidth)
      if (width < 640) expect(cut, where).toBe(true)
      if (cut) {
        await name.hover()
        await expect(page.getByRole('tooltip'), where).toContainText(ARCHIVE)
      }
    }
  })
})

test('the preview of the file viewer keeps replace and crop apart on a phone', async ({ page, adminApi }) => {
  await withFiles(adminApi, ['Layout-Ausschnitt.png'], undefined, async () => {
    await page.setViewportSize({ width: 320, height: 640 })
    await page.goto('/admin/media')
    await page.getByRole('button', { name: /^Layout-Ausschnitt\.png/ }).dblclick()
    const viewer = page.getByRole('dialog')
    const [replace, crop] = [viewer.locator('[data-test="viewer-replace"]'), viewer.locator('.media-viewer__crop')]
    const [one, two] = [await box(replace), await box(crop)]
    const apart =
      one.x + one.width <= two.x ||
      two.x + two.width <= one.x ||
      one.y + one.height <= two.y ||
      two.y + two.height <= one.y
    expect(apart, JSON.stringify({ one, two })).toBe(true)
    for (const button of [one, two]) expect(button.x + button.width).toBeLessThanOrEqual(320)
  })
})

test('the narrow selection bar cuts no label, shows moving and deleting, and keeps choosing the page in its menu', async ({
  page,
  adminApi,
}) => {
  await withFiles(adminApi, ['Layout-eins.png', 'Layout-zwei.png'], undefined, async () => {
    await page.setViewportSize({ width: 320, height: 640 })
    await page.goto('/admin/media')
    for (const name of ['Layout-eins.png', 'Layout-zwei.png'])
      await page.getByRole('checkbox', { name: `${name} auswählen` }).check({ force: true })
    const bar = page.getByRole('toolbar', { name: '2 ausgewählt' })
    for (const name of ['Verschieben', 'Löschen'])
      await expect(bar.getByRole('button', { name, exact: true })).toBeVisible()
    for (const button of await bar
      .locator('.ui-button:visible')
      .filter({ has: page.locator('.ui-button__label') })
      .all()) {
      expect(await cutBy(button.locator('.ui-button__label')), await button.innerText()).toBeLessThanOrEqual(0.01)
    }
    await bar.getByRole('button', { name: 'Mehr Aktionen' }).click()
    await expect(page.getByRole('menuitem')).toHaveText([/^Alle \d+ auf dieser Seite auswählen$/])
  })
})

const holdEnter = async (page: Page) => {
  for (let n = 0; n < 5; n += 1) await page.keyboard.down('Enter')
  await page.keyboard.up('Enter')
}

test('select all from the selection bar by keyboard never passes focus to the trash, held or pressed twice', async ({
  page,
  adminApi,
}) => {
  await withFiles(adminApi, ['Layout-eins.png', 'Layout-zwei.png'], undefined, async (ids) => {
    const stored = async () => {
      for (const id of ids) expect((await adminApi.raw('GET', `/media/${id}`)).status).toBe(200)
    }
    await page.goto('/admin/media')
    for (const name of ['Layout-eins.png', 'Layout-zwei.png'])
      await page.getByRole('checkbox', { name: `${name} auswählen` }).check({ force: true })
    const bar = page.getByRole('toolbar', { name: /ausgewählt/ })
    const clear = bar.getByRole('button', { name: 'Auswahl aufheben' })
    await bar.getByRole('button', { name: /auswählen/ }).focus()
    await holdEnter(page)
    const move = bar.getByRole('button', { name: 'Verschieben', exact: true })
    const question = page.getByRole('dialog', { name: /verschieben$/ })
    await expect(move).toBeFocused()
    await expect(question).toBeHidden()
    await page.keyboard.press('Enter')
    await expect(question.getByRole('button', { name: /verschieben$/ })).toBeDisabled()
    await page.keyboard.press('Escape')
    await expect(question).toBeHidden()
    await expect(move).toBeFocused()
    await clear.focus()
    await page.keyboard.press('Enter')
    await expect(bar).toBeHidden()
    await stored()

    await page.setViewportSize({ width: 390, height: 844 })
    await page.goto('/admin/media')
    await page.getByRole('checkbox', { name: 'Layout-eins.png auswählen' }).check({ force: true })
    await bar.getByRole('button', { name: 'Mehr Aktionen' }).focus()
    await page.keyboard.press('Enter')
    await page.getByRole('menuitem', { name: /auswählen/ }).focus()
    await page.keyboard.press('Enter')
    await expect(page.getByRole('menu')).toBeHidden()
    await expect(bar.getByRole('button', { name: /^(Verschieben|Mehr Aktionen)$/ })).toBeFocused()
    await stored()
  })
})

test('a long folder name stays whole in its tile or ends in an ellipsis, and the message of an empty type filter stands above the folders', async ({
  page,
  adminApi,
}) => {
  await withFiles(adminApi, ['Layout-im-Ordner.png'], FOLDER, async () => {
    await page.goto('/admin/media')
    const name = page.locator(`[data-test="folder-${FOLDER}"] .media-grid__name .ui-clipped`)
    const [shown, line] = [await box(name), await name.evaluate((el) => parseFloat(getComputedStyle(el).lineHeight))]
    expect(Math.round(shown.height)).toBe(Math.round(line))
    await expect(name).toHaveCSS('text-overflow', 'ellipsis')
    await name.hover()
    await expect(page.getByRole('tooltip')).toContainText(FOLDER)

    await page.locator('[data-test="media-filters"]').click()
    await page.getByRole('button', { name: 'Videos', exact: true }).click()
    await page.keyboard.press('Escape')
    const reset = page.getByRole('button', { name: 'Filter zurücksetzen' })
    await expect(reset).toBeVisible()
    expect((await box(reset)).y).toBeLessThan((await box(page.locator(`[data-test="folder-${FOLDER}"]`))).y)
  })
})

test('the tooltip of a two-line bar stands below it and parts label from key', async ({ page, adminApi }) => {
  await withFiles(adminApi, ['Layout-eins.png', 'Layout-zwei.png'], undefined, async () => {
    await page.setViewportSize({ width: 390, height: 844 })
    await page.goto('/admin/media')
    for (const name of ['Layout-eins.png', 'Layout-zwei.png'])
      await page.getByRole('checkbox', { name: `${name} auswählen` }).check({ force: true })
    const bar = page.getByRole('toolbar', { name: '2 ausgewählt' })
    const tip = page.locator('.ui-key-tip:visible').first()
    const parted = async () => {
      const [label, key] = [await box(tip.locator(':scope > span')), await box(tip.locator('kbd'))]
      return key.x - (label.x + label.width) >= 6 || key.y >= label.y + label.height
    }
    await bar.getByRole('button', { name: 'Löschen', exact: true }).hover()
    await expect(tip).toBeVisible()
    expect((await box(tip)).y).toBeGreaterThan(
      (await box(bar.locator('.ui-bulkbar__count'))).y + (await box(bar.locator('.ui-bulkbar__count'))).height,
    )
    await bar.getByRole('button', { name: 'Auswahl aufheben' }).hover()
    await expect(tip).toContainText('Auswahl aufheben')
    expect(await parted()).toBe(true)
  })
})

test('a set filter keeps the phone toolbar where it was', async ({ page, adminApi }) => {
  await withFiles(adminApi, ['Layout-Filter.png'], undefined, async () => {
    await page.setViewportSize({ width: 390, height: 844 })
    await page.goto('/admin/media')
    const items = page.locator('.media-library__items')
    await expect(page.locator('.media-grid__cell').first()).toBeVisible()
    const before = await box(items)
    await page.locator('[data-test="media-filters"]').click()
    await page.getByRole('button', { name: 'Bilder', exact: true }).click()
    await page.keyboard.press('Escape')
    await expect(page.locator('[data-test="media-filters"]').locator('.ui-badge')).toBeVisible()
    expect(Math.round((await box(items)).y)).toBe(Math.round(before.y))
  })
})

test('the message of an empty type filter shares its edge with the folders', async ({ page, adminApi }) => {
  await withFiles(adminApi, ['Layout-im-Ordner.png'], FOLDER, async () => {
    await page.goto('/admin/media')
    await page.locator('[data-test="media-filters"]').click()
    await page.getByRole('button', { name: 'Videos', exact: true }).click()
    await page.keyboard.press('Escape')
    const [message, tile] = [
      await box(page.locator('.media-library__empty')),
      await box(page.locator('.media-grid__cell').first()),
    ]
    expect(Math.round(message.x)).toBe(Math.round(tile.x))
  })
})

test('the desktop toolbar and file details take the measures of the design', async ({ page, adminApi }) => {
  await withFiles(adminApi, ['Layout-Details.png'], undefined, async () => {
    await page.goto('/admin/media')
    expect(Math.round((await box(page.locator('.media-toolbar__search'))).width)).toBe(170)
    expect(Math.round((await box(page.locator('[data-test="media-filters"]'))).height)).toBe(30)
    expect(Math.round((await box(page.locator('[data-test="media-sort"]'))).height)).toBe(30)
    const search = page.getByRole('searchbox', { name: 'Dateien suchen in allen Ordnern' })
    await expect(search).toHaveAttribute('placeholder', 'Dateien suchen')
    await page.getByRole('button', { name: /^Layout-Details\.png/ }).click()
    const details = page.locator('.media-detail')
    const remove = details.locator('[data-test="media-detail-delete"]')
    await expect(remove.getByText('Löschen', { exact: true })).toBeInViewport({ ratio: 1 })
    const [download, button] = [await box(details.locator('[data-test="media-detail-download"]')), await box(remove)]
    expect(Math.round(button.y + button.height / 2)).toBe(Math.round(download.y + download.height / 2))
    const actions = await details.locator('.media-detail__actions').evaluate((bar) => {
      const [frame, buttons, style] = [
        bar.getBoundingClientRect(),
        Array.from(bar.querySelectorAll('a, button'), (item) => item.getBoundingClientRect()),
        getComputedStyle(bar),
      ]
      return {
        start: Math.round((buttons[0]?.left ?? 0) - frame.left),
        end: Math.round(frame.right - (buttons.at(-1)?.right ?? 0)),
        gap: Math.round((buttons[1]?.left ?? 0) - (buttons[0]?.right ?? 0)),
        below: style.paddingBottom,
      }
    })
    expect(actions).toEqual({ start: 8, end: 8, gap: 2, below: '6px' })
  })
})

test('the media bar keeps its height and line in a folder with a long name', async ({ page, adminApi }) => {
  await page.setViewportSize({ width: 1440, height: 900 })
  await withFiles(adminApi, ['bar-height.png'], `${FOLDER}/${ARCHIVE}`, async () => {
    const measure = async (query: string) => {
      await page.goto(`/admin/media${query}`)
      await expect(page.locator('.media-toolbar__search')).toBeVisible()
      await page.waitForLoadState('networkidle')
      return {
        bar: (await box(page.locator('.media-library__tools'))).height,
        search: (await box(page.locator('.media-toolbar__search'))).y,
      }
    }
    const root = await measure('')
    expect(await measure(`?folder=${FOLDER}/${ARCHIVE}`)).toEqual(root)
    await page.goto('/admin/media?folder=Archiv')
    const short = page.locator('.media-pathbar__seg[aria-current] .media-path-segment__label')
    await expect(short).toHaveText('Archiv')
    expect(await short.evaluate((el) => el.scrollWidth - el.clientWidth)).toBeLessThanOrEqual(0)
    expect(
      await page.locator('.media-pathbar__root-label').evaluate((el) => el.getBoundingClientRect().width),
    ).toBeLessThanOrEqual(1)
    await page.goto(`/admin/media?folder=${FOLDER}/${ARCHIVE}`)
    const icon = await page
      .locator('.media-pathbar__seg--root .ui-button__icon')
      .evaluate((el) => el.getBoundingClientRect())
    expect(icon.width).toBe(icon.height)
    await page.getByRole('button', { name: 'Pfad bearbeiten' }).focus()
    await page.keyboard.press('Shift+Tab')
    await expect(page.locator('.media-pathbar__seg[aria-current]')).toBeFocused()
    await expect(page.getByRole('tooltip')).toContainText(ARCHIVE)
  })
})

test('the head of the library on a phone is as high as a head with tabs', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 })
  const height = async (url: string, ready: string) => {
    await page.goto(url)
    await expect(page.locator(ready)).toBeVisible()
    return (await box(page.locator('.admin-bar').first())).height
  }
  const tabbed = await height('/admin/system?tab=events', '.admin-bar__tabs')
  await expect.poll(async () => height('/admin/media', '.admin-bar[data-wrapped]')).toBe(tabbed)
})
