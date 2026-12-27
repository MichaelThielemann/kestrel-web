import type { Page, Route } from '@playwright/test'
import { isRecord } from '../../support/api.ts'
import { ADMIN_STATE } from '../../support/env.ts'
import { expect, test } from '../../support/fixtures.ts'
import { BAR, LIST, patchSchema, resize, reviewSteps, TRASH, tick, withRows } from '../../support/selection.ts'

test.use({ storageState: ADMIN_STATE })

const MORE = 'Mehr Aktionen'
const WALK = Array.from({ length: 281 }, (_, index) => 1440 - index * 4)

const purgeOnly = (collection: Record<string, unknown>) => {
  if (collection.name === 'pages' && isRecord(collection.capabilities)) delete collection.capabilities.restoreFromTrash
}

function geometry(page: Page): Promise<string[]> {
  return page.locator(BAR).evaluate((bar) => {
    const box = bar.getBoundingClientRect()
    const style = getComputedStyle(bar)
    const edge = (side: 'Left' | 'Right' | 'Top' | 'Bottom') =>
      Number.parseFloat(style[`padding${side}`]) + Number.parseFloat(style[`border${side}Width`])
    const inside = {
      left: box.left + edge('Left'),
      right: box.right - edge('Right'),
      top: box.top + edge('Top'),
      bottom: box.bottom - edge('Bottom'),
    }
    const parts = Array.from(bar.querySelectorAll<HTMLElement>('.ui-bulkbar__count, button'), (node) => ({
      name: node.getAttribute('aria-label') ?? node.textContent?.trim() ?? '',
      rect: node.getBoundingClientRect(),
    })).filter((part) => part.rect.width > 0)
    const found: string[] = []
    for (const [index, { name, rect }] of parts.entries()) {
      if (
        rect.left < inside.left - 0.5 ||
        rect.right > inside.right + 0.5 ||
        rect.top < inside.top - 0.5 ||
        rect.bottom > inside.bottom + 0.5
      )
        found.push(`${name} lies on the padding`)
      for (const other of parts.slice(index + 1)) {
        if (
          Math.min(rect.right, other.rect.right) - Math.max(rect.left, other.rect.left) > 0.5 &&
          Math.min(rect.bottom, other.rect.bottom) - Math.max(rect.top, other.rect.top) > 0.5
        )
          found.push(`${name} overlaps ${other.name}`)
      }
    }
    const lines: number[] = []
    for (const { rect } of parts) {
      const middle = rect.top + rect.height / 2
      if (!lines.some((line) => Math.abs(line - middle) < 8)) lines.push(middle)
    }
    if (lines.length > 2) found.push(`${lines.length} lines`)
    return found
  })
}

test('no control of the selection bar lies on another or on the padding at any width', async ({ page, adminApi }) => {
  test.setTimeout(240_000)
  await withRows(adminApi, async () => {
    for (const [name, view, change] of [
      ['five actions', LIST, reviewSteps],
      ['trash', TRASH, undefined],
      ['one action', TRASH, purgeOnly],
    ] as const) {
      await page.unrouteAll({ behavior: 'wait' })
      if (change) await patchSchema(page, change)
      await tick(page, view)
      if (name === 'one action') await expect(page.locator(`${BAR} button:visible`)).toHaveCount(2)
      const found: string[] = []
      for (const width of WALK.filter((value) => value >= 320)) {
        await resize(page, width)
        found.push(...(await geometry(page)).map((what) => `${width}: ${what}`))
      }
      expect.soft(found.slice(0, 12), name).toEqual([])
    }
  })
})

test('with reduced motion the narrow bar settles on a form that holds its content', async ({ page, adminApi }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' })
  await withRows(adminApi, async () => {
    await tick(page, TRASH, 400)
    const found: string[] = []
    for (const width of WALK.filter((value) => value >= 320 && value <= 400)) {
      await resize(page, width)
      found.push(...(await geometry(page)).map((what) => `${width}: ${what}`))
    }
    expect(found).toEqual([])
  })
})

test('focus stays on an action or on the menu button while the bar folds and unfolds', async ({ page, adminApi }) => {
  await withRows(adminApi, async () => {
    await patchSchema(page, reviewSteps)
    await tick(page, LIST)
    const bar = page.locator(BAR)
    await bar.getByRole('button', { name: 'Zurückweisen' }).focus()
    await resize(page, 420)
    await expect(bar.getByRole('button', { name: MORE })).toBeFocused()
    await resize(page, 1440)
    await expect(bar.getByRole('button', { name: 'Freigeben' })).toBeFocused()
    await bar.getByRole('button', { name: 'Zur Prüfung einreichen' }).focus()
    await resize(page, 420)
    await expect(bar.getByRole('button', { name: 'Zur Prüfung einreichen' })).toBeFocused()
  })
})

test('an open menu closes when the bar changes its form and leaves no box behind', async ({ page, adminApi }) => {
  await withRows(adminApi, async () => {
    await patchSchema(page, reviewSteps)
    await tick(page, LIST, 420)
    const more = page.locator(BAR).getByRole('button', { name: MORE })
    await more.focus()
    await page.keyboard.press('Enter')
    await expect(page.getByRole('menu')).toBeVisible()
    await resize(page, 1440)
    await expect(page.locator('.ui-menu')).toHaveCount(0)
    await expect(page.locator(BAR).getByRole('button', { name: 'Freigeben' })).toBeFocused()
    await resize(page, 700)
    await page.locator(BAR).getByRole('button', { name: MORE }).focus()
    await page.keyboard.press('Enter')
    await expect(page.getByRole('menu')).toBeVisible()
    await resize(page, 420)
    await expect(page.locator('.ui-menu')).toHaveCount(0)
    await expect(page.locator(BAR).getByRole('button', { name: MORE })).toBeFocused()
  })
})

function cut(page: Page): Promise<string[]> {
  return page
    .locator(`${BAR} .ui-button__label`)
    .evaluateAll((labels) =>
      labels
        .filter((label) => label.getBoundingClientRect().width > 0 && label.scrollWidth > label.clientWidth)
        .map((label) => label.textContent?.trim() ?? ''),
    )
}

test('the trash at 320 shows whole labels, the destructive action in the menu', async ({ page, adminApi }) => {
  await withRows(adminApi, async () => {
    await tick(page, TRASH, 320)
    expect(await cut(page)).toEqual([])
    const bar = page.locator(BAR)
    await expect(bar.getByRole('button', { name: 'Wiederherstellen' })).toBeVisible()
    await expect(bar.getByRole('button', { name: 'Endgültig löschen' })).toBeHidden()
    await bar.getByRole('button', { name: MORE }).click()
    await page.getByRole('menuitem', { name: 'Endgültig löschen' }).click()
    await expect(page.getByRole('dialog')).toBeVisible()
  })
})

const LONG = 'Zur fachlichen und rechtlichen Prüfung einreichen'

const longStep = (collection: Record<string, unknown>) => {
  reviewSteps(collection)
  if (collection.name === 'blog') collection.workflowLabels = { transitions: { submit: { de: LONG } } }
}

test('a cut label is shown in a tooltip on focus, and the first button keeps a few letters', async ({
  page,
  adminApi,
}) => {
  await withRows(adminApi, async () => {
    await patchSchema(page, longStep)
    await tick(page, LIST, 320)
    const first = page.locator(`${BAR} .ui-bulkbar__first`)
    expect(await cut(page)).toEqual([LONG])
    expect((await first.boundingBox())?.width ?? 0).toBeGreaterThanOrEqual(64)
    expect(await geometry(page)).toEqual([])
    await page.locator(`${BAR} .ui-bulkbar__clear`).focus()
    await page.keyboard.press('Shift+Tab')
    await page.keyboard.press('Shift+Tab')
    await expect(first).toBeFocused()
    await expect(page.getByRole('tooltip')).toContainText(LONG)
  })
})

test.describe('on a touch screen', () => {
  test.use({ hasTouch: true })

  for (const [name, view, change] of [
    ['first', LIST, longStep],
    ['destructive', TRASH, purgeOnly],
  ] as const) {
    test(`a tap on the cut ${name} label that opens a dialog leaves no tooltip over it`, async ({ page, adminApi }) => {
      await withRows(adminApi, async () => {
        await patchSchema(page, change)
        await tick(page, view, 330)
        await page.locator(view.rows).nth(1).getByRole('checkbox').check()
        const button = page.locator(`${BAR} .ui-bulkbar__first`)
        if (name === 'destructive')
          await button.locator('.ui-button__label').evaluate((node) => {
            node.textContent = 'Endgültig und unwiderruflich löschen'
          })
        await resize(page, 320)
        const label = await button.locator('.ui-button__label').textContent()
        expect(await cut(page)).toContain(label?.trim())
        await button.tap()
        await expect(page.getByRole('dialog')).toBeVisible()
        await page.evaluate(() => new Promise((done) => setTimeout(done, 500)))
        await expect(page.getByRole('tooltip')).toHaveCount(0)
      })
    })
  }
})

test('the bar keeps its spacing at every width', async ({ page, adminApi }) => {
  const spacing = () =>
    page.locator(BAR).evaluate((bar) => {
      const buttons = Array.from(bar.querySelectorAll<HTMLElement>('.ui-bulkbar__actions button')).filter(
        (button) => button.getClientRects().length > 0 && !button.classList.contains('ui-bulkbar__more'),
      )
      const { paddingLeft, paddingTop, marginLeft } = getComputedStyle(bar)
      return {
        paddingLeft,
        paddingTop,
        marginLeft,
        gap: getComputedStyle(bar.querySelector('.ui-bulkbar__actions') ?? bar).columnGap,
        button: [...new Set(buttons.map((button) => getComputedStyle(button).paddingLeft))],
      }
    })
  await withRows(adminApi, async () => {
    for (const view of [LIST, TRASH]) {
      await tick(page, view)
      const wide = await spacing()
      for (const width of [1100, 390, 320]) {
        await resize(page, width)
        await expect.poll(spacing, { message: `${view.url} at ${width}` }).toEqual(wide)
        expect(await cut(page), `${view.url} at ${width}`).toEqual([])
        expect(await geometry(page), `${view.url} at ${width}`).toEqual([])
      }
    }
  })
})

test('a running action leaves the width of the bar and its labels alone', async ({ page, adminApi }) => {
  await withRows(adminApi, async () => {
    const held: Route[] = []
    await page.route(
      (url) => url.pathname.endsWith('/restore'),
      (route) => {
        held.push(route)
      },
    )
    for (const width of [1440, 390, 320]) {
      await tick(page, TRASH, width)
      const bar = page.locator(BAR)
      const shape = async () => ({
        bar: Math.round((await bar.boundingBox())?.width ?? 0),
        buttons: await bar
          .locator('button:visible')
          .evaluateAll((buttons) => buttons.map((button) => Math.round(button.getBoundingClientRect().width))),
        cut: await cut(page),
      })
      const before = await shape()
      await bar.getByRole('button', { name: 'Wiederherstellen' }).click()
      await expect(bar.locator('.ui-button__spinner')).toBeVisible()
      expect(await shape(), `at ${width}`).toEqual(before)
      await expect(bar.getByRole('button', { name: 'Wiederherstellen' })).toBeVisible()
      await expect.poll(() => held.length, { message: `the restore is held at ${width}` }).toBeGreaterThan(0)
      await held.shift()?.abort()
    }
  })
})
