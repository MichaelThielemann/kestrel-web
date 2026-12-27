import type { Page } from '@playwright/test'
import { EXTRA_PORTS } from '../../support/env.ts'
import { expect, test } from '../../support/fixtures.ts'
import { seenOutOfOrder } from '../../support/head-order.ts'
import {
  COLLEAGUES,
  ENTRIES,
  LONG,
  WIDTHS,
  headerSite,
  onPages,
  oneRow,
  open,
  positions,
  settled,
  type Kind,
} from '../../support/record-header.ts'

const site = headerSite(EXTRA_PORTS.recordHeader, 'record-header')

test.use({ baseURL: site.url, storageState: { cookies: [], origins: [] } })

test.beforeAll(async () => {
  await site.start()
})

test.afterAll(async () => {
  await site.stop()
})

const RAIL_OPENS = 1280

for (const locale of ['de-DE', 'en-US', 'fr-FR']) {
  test.describe(locale, () => {
    test.use({ locale })

    test('keeps every kind of entry in one row and folds the same on load and on resize', async ({ page, csp }) => {
      test.setTimeout(300_000)
      await onPages(page, csp, [...ENTRIES.entries()], async (page, [index, entry]) => {
        await site.signIn(page)
        const path = site.paths[index] ?? ''
        await page.setViewportSize({ width: 1100, height: 900 })
        await open(page, path)
        const rising: string[][] = []
        for (const width of WIDTHS) {
          await page.setViewportSize({ width, height: 900 })
          rising.push(await oneRow(page, `${entry.name} at ${width}`, entry.kind !== 'new'))
        }
        for (const [step, width] of [...WIDTHS.entries()].reverse()) {
          await page.setViewportSize({ width, height: 900 })
          expect((await settled(page)).actions, `${entry.name} narrowed to ${width}`).toEqual(rising[step])
        }
        for (const width of [1280, 1920]) {
          await page.setViewportSize({ width, height: 900 })
          await open(page, path)
          expect(
            await oneRow(page, `${entry.name} loaded at ${width}`, entry.kind !== 'new'),
            `${entry.name} loaded at ${width}`,
          ).toEqual(rising[WIDTHS.indexOf(width)])
        }
      })
    })
  })
}

const NARROW = [1099, 1060, 1024, 1000, 999, 820, 700, 641, 490, 480, 440, 400, 390, 360]

const CEILING: Record<string, Partial<Record<Kind, number[]>>> = {
  'de-DE': {
    draft: [71, 71, 71, 71, 99, 99, 99, 99, 105, 105, 105, 105, 105, 137],
    published: [71, 71, 71, 71, 99, 99, 99, 133, 105, 129, 129, 161, 169, 169],
    live: [71, 71, 71, 71, 99, 99, 99, 133, 105, 129, 129, 161, 169, 169],
    review: [44, 71, 71, 71, 99, 99, 99, 99, 105, 105, 105, 105, 137, 137],
    copy: [71, 71, 71, 71, 99, 131, 131, 163, 105, 129, 129, 161, 169, 169],
    offline: [71, 71, 71, 71, 99, 99, 99, 99, 105, 105, 105, 105, 105, 137],
    new: [71, 71, 71, 71, 99, 99, 99, 131, 105, 105, 105, 105, 105, 105],
  },
  'en-US': {
    draft: [44, 44, 44, 44, 99, 99, 99, 99, 105, 105, 105, 105, 105, 105],
    published: [71, 71, 71, 71, 99, 99, 99, 99, 105, 105, 105, 129, 129, 161],
    live: [71, 71, 71, 71, 99, 99, 99, 99, 105, 105, 105, 129, 129, 161],
    review: [44, 44, 44, 44, 99, 99, 99, 99, 105, 105, 105, 105, 105, 105],
    copy: [71, 71, 71, 71, 99, 99, 131, 131, 105, 105, 105, 129, 129, 161],
    offline: [44, 44, 71, 71, 99, 99, 99, 99, 105, 105, 105, 105, 105, 105],
    new: [44, 44, 44, 44, 99, 99, 99, 99, 105, 105, 105, 105, 105, 105],
  },
}

for (const locale of ['de-DE', 'en-US']) {
  test.describe(`${locale}, narrow`, () => {
    test.use({ locale })

    const extra =
      locale === 'de-DE'
        ? ', except at 641 px, where the published badge with its details and page link gives a published page and a live entry one line more'
        : ''
    test(`keeps every control of every kind of entry in the bar and uncovered below 1100 px, without growing it${extra}`, async ({
      page,
      csp,
    }) => {
      test.setTimeout(300_000)
      await onPages(page, csp, [...ENTRIES.entries()], async (page, [index, entry]) => {
        await site.signIn(page)
        await page.setViewportSize({ width: NARROW[0] ?? 1099, height: 900 })
        await open(page, site.paths[index] ?? '')
        for (const [step, width] of NARROW.entries()) {
          await page.setViewportSize({ width, height: 900 })
          const found = await settled(page)
          const state = `${entry.name} at ${width}`
          expect.soft(found.outside, `${state}: controls beyond the bar`).toBeLessThanOrEqual(0)
          expect.soft(found.overlaps, `${state}: covered controls`).toEqual([])
          const dangling = await page
            .locator('.record-actions__sep:visible')
            .evaluateAll(
              (separators) =>
                separators.filter(
                  (separator) =>
                    getComputedStyle(separator).opacity !== '0' &&
                    (separator.nextElementSibling?.getBoundingClientRect().top ?? 0) >=
                      separator.getBoundingClientRect().bottom,
                ).length,
            )
          expect.soft(dangling, `${state}: separators with nothing after them in their row`).toBe(0)
          const order = await seenOutOfOrder(page)
          expect.soft(order.document, `${state}: document order`).toEqual(order.shown)
          expect.soft(found.height, `${state}: height`).toBeLessThanOrEqual(CEILING[locale]?.[entry.kind]?.[step] ?? 0)
        }
      })
    })
  })
}

test('stays one row beside a navigation rail the person opened', async ({ page }) => {
  await site.signIn(page)
  for (const index of [0, 5]) {
    await page.setViewportSize({ width: 1100, height: 900 })
    await open(page, site.paths[index] ?? '')
    await page.locator('.rail__toggle').click()
    await expect(page.locator('.admin--rail-collapsed')).toHaveCount(0)
    for (const width of [1100, 1110, 1150, 1200]) {
      await page.setViewportSize({ width, height: 900 })
      await oneRow(page, `rail open, ${ENTRIES[index]?.kind ?? ''} at ${width}`)
    }
  }
})

test('centres the icon of every button that shows nothing else', async ({ page }) => {
  await site.signIn(page)
  await page.setViewportSize({ width: 1024, height: 900 })
  await open(page, site.paths[5] ?? '')
  await settled(page)
  const off = await page.locator('.record-actions button:visible').evaluateAll((buttons) =>
    buttons.flatMap((button) => {
      const icon = button.querySelector('svg')
      if (icon === null || (button.textContent ?? '').trim() !== '') return []
      const outer = button.getBoundingClientRect()
      const inner = icon.getBoundingClientRect()
      const by = Math.abs(inner.left + inner.width / 2 - (outer.left + outer.width / 2))
      return by > 1 ? [`${button.getAttribute('aria-label') ?? ''}: ${String(by)}`] : []
    }),
  )
  expect(off).toEqual([])
})

for (const locale of ['de-DE', 'en-US']) {
  test.describe(`${locale}, folding`, () => {
    test.use({ locale })

    test('shows each header action in the bar or in the menu at every width, and keeps it in the bar once it is there', async ({
      page,
      csp,
    }) => {
      test.setTimeout(300_000)
      const names =
        locale === 'de-DE'
          ? { cancel: 'Abbrechen', unpublish: 'Zurückziehen' }
          : { cancel: 'Cancel', unpublish: 'Unpublish' }
      await onPages(page, csp, ['published', 'live'] as const, async (page, kind) => {
        await site.signIn(page, [])
        const path = await site.create({ kind, type: kind === 'published' ? 'pages' : 'blog', title: LONG })
        await page.setViewportSize({ width: 1920, height: 900 })
        await open(page, path)
        const all = (await settled(page)).actions.filter(
          (action) => !['save', 'status', 'live', 'more', 'working-copy-apply'].includes(action),
        )
        const first = new Map<string, number>()
        await page.setViewportSize({ width: 1100, height: 900 })
        for (let width = 1100; width <= 1920; width += 20) {
          await page.setViewportSize({ width, height: 900 })
          if (width === RAIL_OPENS) first.clear()
          const found = await settled(page)
          const shown = found.actions
          if (shown.includes(names.cancel))
            expect(found.title, `${kind}: the title beside ${names.cancel} at ${width}`).toBeGreaterThanOrEqual(250)
          const gone = all.filter((action) => !shown.includes(action))
          for (const action of all) {
            if (!shown.includes(action))
              expect(first.get(action), `${kind}: ${action} left the bar again at ${width}`).toBeUndefined()
            else if (!first.has(action)) first.set(action, width)
          }
          if (gone.length === 0) continue
          await page.locator('.record-actions__more').click()
          const items = await page.getByRole('menuitem').allInnerTexts()
          await page.keyboard.press('Escape')
          for (const action of gone)
            expect(
              items.some((item) => item.includes(action)),
              `${kind}: ${action} at ${width} in ${items.join(', ')}`,
            ).toBe(true)
        }
        const found = `${kind}: ${JSON.stringify([...first])}`
        expect(first.get(names.unpublish), found).toBeLessThanOrEqual(1440)
        expect(first.get(names.cancel), found).toBeLessThanOrEqual(1660)
      })
    })

    test('folds versions, duplicate and delete together behind a button without text', async ({ page, csp }) => {
      test.setTimeout(300_000)
      const names = locale === 'de-DE' ? ['Versionen', 'Duplizieren', 'Löschen'] : ['Versions', 'Duplicate', 'Delete']
      await onPages(page, csp, ['published', 'live'] as const, async (page, kind) => {
        await site.signIn(page, [])
        const path = await site.create({ kind, type: kind === 'published' ? 'pages' : 'blog', title: LONG })
        await page.setViewportSize({ width: 1920, height: 900 })
        await open(page, path)
        for (let width = 1100; width <= 1920; width += 20) {
          await page.setViewportSize({ width, height: 900 })
          const shown = (await settled(page)).actions
          const inBar = names.filter((name) => shown.includes(name))
          expect([0, names.length], `${kind} at ${width}: ${inBar.join(', ')}`).toContain(inBar.length)
          if (inBar.length === 0)
            await expect(page.locator('.record-actions__more'), `${kind} at ${width}`).toHaveText('')
        }
      })
    })

    test('moves no action when somebody else arrives on the page', async ({ page, csp }) => {
      test.setTimeout(180_000)
      const path = await site.create({ kind: 'live', type: 'blog', title: LONG })
      await onPages(page, csp, [1100, 1280, 1440, 1560, 1920], async (page, width) => {
        await site.signIn(page, [])
        await page.setViewportSize({ width, height: 900 })
        await open(page, path)
        const alone = await positions(page)
        await page.unrouteAll({ behavior: 'wait' })
        await page.route(/\/presence(\?.*)?$/, (route) => route.fulfill({ json: { present: COLLEAGUES } }))
        await open(page, path)
        await expect(page.locator('.presence-notice .ui-alert')).toBeVisible()
        expect(await positions(page), String(width)).toEqual(alone)
      })
    })
  })
}

test('fills the main area with the editor, so nothing behind it can scroll', async ({ page }) => {
  await site.signIn(page)
  for (const size of [
    { width: 1440, height: 900 },
    { width: 390, height: 844 },
  ]) {
    await page.setViewportSize(size)
    await open(page, site.paths[0] ?? '')
    await settled(page)
    const excess = await page
      .locator('main.admin__main--flush')
      .evaluate((main) => main.scrollHeight - main.clientHeight)
    expect(excess, String(size.width)).toBe(0)
  }
})

test('keeps the phone header clear of the search button and in full rows with a second person at 320 and 330', async ({
  page,
}) => {
  await site.signIn(page)
  await page.setViewportSize({ width: 390, height: 844 })
  const path = await site.create({ kind: 'live', type: 'blog', title: LONG })
  for (const width of [320, 330, 390]) {
    await page.setViewportSize({ width, height: 844 })
    await open(page, path)
    await expect(page.locator('.presence-notice .ui-alert')).toBeVisible()
    const found = await page
      .locator('main header.admin-bar')
      .first()
      .evaluate((bar) => {
        const rect = (selector: string) =>
          Array.from(bar.querySelectorAll(selector), (element) => element.getBoundingClientRect()).filter(
            (box) => box.width > 1,
          )
        const tools = rect('.admin-bar__tools button, .admin-bar__tools a')
        const covered = rect('.record-title__heading').filter((box) =>
          tools.some(
            (tool) =>
              Math.min(box.right, tool.right) - Math.max(box.left, tool.left) > 0.5 &&
              Math.min(box.bottom, tool.bottom) - Math.max(box.top, tool.top) > 0.5,
          ),
        ).length
        const main = rect('.record-actions__main button').map((box) => Math.round(box.top + box.height / 2))
        return { covered, rows: new Set(main).size }
      })
    expect(found.covered, `${width}: covered by the tools`).toBe(0)
    expect(found.rows, `${width}: rows of the buttons`).toBe(1)
    await expect(page.locator('.record-actions__main').getByRole('button', { name: 'Abbrechen' })).toBeVisible()
  }
})

test('leaves room for the focus ring of the last control in each column of the editor', async ({ page }) => {
  await site.signIn(page)
  await page.setViewportSize({ width: 1440, height: 640 })
  await open(page, site.paths[0] ?? '')
  await settled(page)
  for (const column of ['.editor3__tree', '.editor3__fields']) {
    const controls = page.locator(
      `${column} :is(a[href], button:not([disabled]), input:not([disabled]), textarea, select):visible`,
    )
    await controls.last().focus()
    await page.keyboard.press('Shift+Tab')
    await controls.last().evaluate((control, selector) => {
      const scroller = control.closest(selector)
      if (!scroller) return
      const box = control.getBoundingClientRect()
      scroller.scrollTop += box.bottom - scroller.getBoundingClientRect().bottom - box.height / 2
    }, column)
    await page.keyboard.press('Tab')
    await expect(controls.last()).toBeFocused()
    const room = await controls.last().evaluate((control, selector) => {
      const style = getComputedStyle(control)
      const ring = Math.max(0, parseFloat(style.outlineOffset) + parseFloat(style.outlineWidth))
      const scroller = control.closest(selector)
      return (scroller?.getBoundingClientRect().bottom ?? 0) - control.getBoundingClientRect().bottom - ring
    }, column)
    expect(room, column).toBeGreaterThanOrEqual(0)
  }
})

async function headRows(page: Page): Promise<{ title: number; tools: number }> {
  await settled(page)
  return page
    .locator('main header.admin-bar')
    .first()
    .evaluate((bar) => {
      const middle = (selector: string): number => {
        const box = bar.querySelector(selector)?.getBoundingClientRect()
        return box === undefined ? 0 : box.top + box.height / 2
      }
      return { title: middle('.record-title__heading'), tools: middle('.admin-bell') }
    })
}

test('keeps the bell and the account on the line of the title between 999 and 1099 px', async ({ page }) => {
  await site.signIn(page, [])
  for (const index of [2, 5, 7]) {
    await page.setViewportSize({ width: 1099, height: 900 })
    await open(page, site.paths[index] ?? '')
    for (const width of [1099, 1040, 1000, 999]) {
      await page.setViewportSize({ width, height: 900 })
      const found = await headRows(page)
      expect
        .soft(
          Math.abs(found.title - found.tools),
          `${ENTRIES[index]?.kind ?? ''} at ${String(width)}: title against bell`,
        )
        .toBeLessThanOrEqual(2)
    }
  }
})

test('takes no room for notices where there is none', async ({ page }) => {
  await site.signIn(page, [])
  for (const width of [1440, 390]) {
    await page.setViewportSize({ width, height: 900 })
    await open(page, site.paths[0] ?? '')
    await settled(page)
    const strip = await page.locator('.editor__notices').evaluate((element) => element.getBoundingClientRect().height)
    expect(strip, String(width)).toBe(0)
  }
})

test('puts a failed delivery on the second row of a phone head, and keeps no empty row there for the change badge', async ({
  page,
}) => {
  await site.signIn(page, [])
  await page.route(/\/publish-status\//, async (route) => {
    const entries: unknown = await (await route.fetch()).json()
    await route.fulfill({
      json: Array.isArray(entries)
        ? entries.map((entry: object) => ({ ...entry, state: 'live', stale: true, staleFailed: true }))
        : [],
    })
  })
  await page.setViewportSize({ width: 390, height: 844 })
  await open(page, site.paths[2] ?? '')
  const failed = page.locator('.record-actions .editor-status-live')
  await expect(failed).toHaveText('Neu-Rendern fehlgeschlagen')
  await settled(page)
  const lead = await page.locator('.record-actions .editor-status-lead').boundingBox()
  const lamp = await failed.boundingBox()
  expect((lamp?.y ?? 0) - ((lead?.y ?? 0) + (lead?.height ?? 0)), 'no empty row above the failure').toBeLessThan(
    lamp?.height ?? 0,
  )
  await expect(page.locator('.record-actions .editor-status-copy')).toBeHidden()
})
