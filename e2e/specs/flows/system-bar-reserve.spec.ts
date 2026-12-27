import type { Page, Route } from '@playwright/test'
import { ADMIN_STATE } from '../../support/env.ts'
import { expect, test } from '../../support/fixtures.ts'
import { quiet } from '../../support/quiet.ts'

test.use({ storageState: ADMIN_STATE })

const WIDTHS = [1100, 1280, 1440, 1680, 1800, 1920]
const SETTINGS = /\/api\/settings(\?.*)?$/
const COLLEAGUES = ['Alexandra Beispiel', 'Maximilian Muster']

interface Variant {
  name: string
  locale: string
  sections?: boolean
  presence?: boolean
  saveLabel?: string
}

const VARIANTS: Variant[] = [
  { name: 'German', locale: 'de-DE' },
  { name: 'English', locale: 'en-US' },
  { name: 'French', locale: 'fr-FR' },
  { name: 'German with every section', locale: 'de-DE', sections: true },
  { name: 'English with every section', locale: 'en-US', sections: true },
  { name: 'French with every section', locale: 'fr-FR', sections: true },
  { name: 'German without presence', locale: 'de-DE', presence: false },
  { name: 'German with a long save label', locale: 'de-DE', sections: true, saveLabel: 'Änderungen speichern' },
]

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null
}

async function reshapeSchema(route: Route, variant: Variant): Promise<void> {
  const response = await route.fetch()
  const schema: unknown = await response.json()
  if (isRecord(schema) && isRecord(schema.capabilities) && Array.isArray(schema.collections)) {
    if (variant.sections === true) {
      schema.capabilities.startTransferExport ??= { method: 'POST', path: '/admin/transfer/exports' }
      schema.capabilities.listMigrations ??= { method: 'GET', path: '/admin/migrations' }
    }
    if (variant.presence === false) {
      for (const collection of schema.collections)
        if (isRecord(collection) && isRecord(collection.capabilities)) delete collection.capabilities.presence
    }
  }
  await route.fulfill({ response, json: schema })
}

async function relabelSave(route: Route, label: string): Promise<void> {
  const response = await route.fetch()
  const body = (await response.text()).replace(
    /(["'`]common\.save["'`]:)(["'`])(?:Speichern|Save)\2/g,
    (_, key: string) => `${key}${JSON.stringify(label)}`,
  )
  await route.fulfill({ response, body })
}

async function prepare(page: Page, variant: Variant): Promise<void> {
  await page.route('**/api/admin/schema*', (route) => reshapeSchema(route, variant))
  await page.route('**/api/settings/presence*', (route) => route.fulfill({ json: { present: COLLEAGUES } }))
  const label = variant.saveLabel
  if (label !== undefined) await page.route('**/_nuxt/*.js', (route) => relabelSave(route, label))
}

async function checkedRow(page: Page, state: string): Promise<string[]> {
  await page.evaluate(() => new Promise((done) => requestAnimationFrame(() => requestAnimationFrame(done))))
  const found = await page
    .locator('header.admin-bar')
    .first()
    .evaluate((bar) => {
      const box = (element: Element) => element.getBoundingClientRect()
      const tabs = Array.from(bar.querySelectorAll<HTMLElement>('[role=tab]:not([data-overflow])'))
      const menu = bar.querySelector<HTMLElement>('.ui-tabs__more:not([data-idle])')
      const end = Math.max(...[...tabs, ...(menu ? [menu] : [])].map((element) => box(element).right))
      const actions = Array.from(
        bar.querySelectorAll(
          '.admin-bar__actions:not([data-collapsed]) .admin-bar__secondary, .admin-bar__more, .admin-bar__primary > *, .admin-bar__tools',
        ),
      ).filter((element) => box(element).width > 0)
      const labels = Array.from(bar.querySelectorAll<HTMLElement>('.ui-tabs__label'))
      if (menu) labels.push(...menu.querySelectorAll<HTMLElement>('.ui-tabs__more-label'))
      const status = bar.querySelector<HTMLElement>('.admin-bar__primary .editor-status')
      const copy = bar.querySelector<HTMLElement>('.admin-bar__reserve .editor-status')
      return {
        unreserved: status && copy ? status.offsetWidth - copy.offsetWidth : 0,
        shown: tabs.map((tab) => tab.textContent?.trim() ?? ''),
        gap: Math.min(...actions.map((element) => box(element).left)) - end,
        cut: labels
          .filter((label) => label.scrollWidth > label.clientWidth && getComputedStyle(label).overflow === 'hidden')
          .map((label) => label.textContent ?? ''),
      }
    })
  expect(found.gap, `${state}: room between the sections and the first action`).toBeGreaterThanOrEqual(0)
  expect(found.cut, `${state}: labels cut off`).toEqual([])
  expect(found.unreserved, `${state}: width of the save status beyond what is reserved`).toBeLessThanOrEqual(0)
  return found.shown
}

for (const variant of VARIANTS) {
  test.describe(variant.name, () => {
    test.use({ locale: variant.locale })

    test('keeps the same sections in the row, clear of the actions, in every state and section at every width', async ({
      page,
    }) => {
      test.setTimeout(180_000)
      await prepare(page, variant)
      const primary = page.locator('header.admin-bar .admin-bar__primary')
      const save = primary.locator('button[type=submit]')
      const status = primary.locator('.editor-status')
      const field = page.getByRole('tabpanel').getByRole('textbox').nth(2)
      for (const width of WIDTHS) {
        await page.setViewportSize({ width, height: 900 })
        await page.goto('/admin/system?tab=settings')
        await expect(save).toBeVisible()
        await expect(field).toBeVisible()
        if (variant.presence !== false) await expect(page.locator('.presence-notice .ui-alert')).toBeVisible()
        if (variant.saveLabel !== undefined)
          await expect(save.locator(`[data-word="${variant.saveLabel}"]`)).toHaveCount(1)
        const before = await checkedRow(page, `${width} saved`)
        expect(before.length, `${width}`).toBeGreaterThan(width === 1100 ? 0 : 1)
        const same = async (state: string) =>
          expect(await checkedRow(page, `${width} ${state}`), `${width} ${state}`).toEqual(before)

        await field.fill(`${variant.name} ${width} ${Date.now()}`)
        await expect(status).toHaveAttribute('data-state', 'unsaved')
        await same('unsaved')

        let release = (): void => {}
        const held = new Promise<void>((resolve) => {
          release = resolve
        })
        await page.route(SETTINGS, async (route) => {
          if (route.request().method() === 'PUT') await held
          await route.continue()
        })
        await save.click()
        await expect(status).toHaveAttribute('data-state', 'saving')
        await same('saving')
        release()
        await expect(status).toHaveAttribute('data-state', 'rest')
        await same('just saved')
        await page.unroute(SETTINGS)

        const gone = async (route: Route) => {
          if (route.request().method() === 'PUT')
            await route.fulfill({
              status: 409,
              json: { error: 'stale', code: 'CONFLICT', details: { reason: 'stale' } },
            })
          else await route.fulfill({ status: 404, json: { error: 'gone', code: 'NOT_FOUND' } })
        }
        await field.fill(`gone ${width} ${Date.now()}`)
        await page.route(SETTINGS, gone)
        const stored = await save.textContent()
        await save.click()
        await expect(save).not.toHaveText(stored ?? '')
        await same('record gone')
        await page.unroute(SETTINGS, gone)

        for (const section of ['users', 'references']) {
          await page.goto(`/admin/system?tab=${section}`)
          await expect(page.getByRole('tabpanel')).toBeVisible()
          await same(section)
        }
      }

      await page.goto('/admin/system?tab=settings')
      await field.fill('')
      await save.click()
      await expect(status).toHaveAttribute('data-state', 'rest')
    })

    test('shows its sections once, without moving any between first paint and the loaded page', async ({ page }) => {
      await prepare(page, variant)
      await page.addInitScript(() => {
        const seen = new Set<string>()
        Object.assign(window, { seenRows: seen })
        const sample = () => {
          const shown = Array.from(
            document.querySelectorAll('header.admin-bar [role=tab]:not([data-overflow])'),
            (tab) => tab.textContent?.trim() ?? '',
          )
          if (shown.length > 0 && document.fonts.status === 'loaded') seen.add(shown.join('|'))
          requestAnimationFrame(() => setTimeout(sample))
        }
        requestAnimationFrame(() => setTimeout(sample))
      })
      for (const width of [1280, 1800]) {
        await page.setViewportSize({ width, height: 900 })
        for (const section of ['settings', 'users']) {
          await page.goto(`/admin/system?tab=${section}`)
          await quiet(page)
          await expect
            .poll(
              () =>
                page.evaluate(() => {
                  const seen: unknown = Reflect.get(window, 'seenRows')
                  return seen instanceof Set ? seen.size : 0
                }),
              { message: `${width} ${section}: the sampler has taken a sample` },
            )
            .toBeGreaterThan(0)
          await page.evaluate(
            () =>
              new Promise<void>((resolve) => {
                requestAnimationFrame(() => setTimeout(() => requestAnimationFrame(() => setTimeout(resolve))))
              }),
          )
          const rows = await page.evaluate(() => {
            const seen: unknown = Reflect.get(window, 'seenRows')
            return seen instanceof Set ? Array.from(seen, String) : []
          })
          expect(rows, `${width} ${section}`).toHaveLength(1)
        }
      }
    })
  })
}

async function openSection(page: Page, id: string): Promise<void> {
  const tab = page.locator(`header.admin-bar [role=tab][data-tab="${id}"]`)
  if ((await tab.getAttribute('data-overflow')) === null) await tab.click()
  else {
    const name = (await tab.textContent())?.trim() ?? ''
    await page.locator('header.admin-bar .ui-tabs__more').click()
    await page.getByRole('menuitemradio', { name, exact: true }).click()
  }
  await expect(tab).toHaveAttribute('aria-selected', 'true')
}

const EVERY_SECTION: { variant: Variant; widths: number[] }[] = [
  { variant: { name: 'German', locale: 'de-DE' }, widths: [1346, 1454, 1517] },
  {
    variant: { name: 'German with every section', locale: 'de-DE', sections: true },
    widths: [1492, 1600, 1663, 1754, 1817, 1916],
  },
]

for (const { variant, widths } of EVERY_SECTION) {
  test.describe(`${variant.name}, every section`, () => {
    test.use({ locale: variant.locale })

    for (const width of widths) {
      test(`keeps the same sections in the row at ${width} px whichever section is open, by address and by click`, async ({
        page,
      }) => {
        test.setTimeout(120_000)
        await prepare(page, variant)
        await page.setViewportSize({ width, height: 900 })
        await page.goto('/admin/system?tab=settings')
        await expect(page.locator('.presence-notice .ui-alert')).toBeVisible()
        await page.evaluate(() => document.fonts.ready)
        const before = await checkedRow(page, `${width} settings`)
        const ids = await page
          .locator('header.admin-bar [role=tab]')
          .evaluateAll((tabs) => tabs.map((tab) => tab.getAttribute('data-tab') ?? ''))
        for (const id of ids) {
          await page.goto(`/admin/system?tab=${id}`)
          await expect(page.locator(`header.admin-bar [role=tab][data-tab="${id}"]`)).toHaveAttribute(
            'aria-selected',
            'true',
          )
          await page.evaluate(() => document.fonts.ready)
          await expect
            .poll(() => checkedRow(page, `${width} ${id} by address`), `${width} ${id} by address`)
            .toEqual(before)
        }
        for (const id of ids) {
          await openSection(page, id)
          await expect
            .poll(() => checkedRow(page, `${width} ${id} by click`), `${width} ${id} by click`)
            .toEqual(before)
        }
      })
    }
  })
}

async function menuRoom(
  page: Page,
): Promise<{ overlap: number; gap: number; cut: number; menu: number | null; height: number }> {
  await page.evaluate(() => new Promise((done) => requestAnimationFrame(() => requestAnimationFrame(done))))
  return page
    .locator('header.admin-bar')
    .first()
    .evaluate((bar) => {
      const boxes = (selector: string) =>
        Array.from(bar.querySelectorAll(selector), (element) => element.getBoundingClientRect()).filter(
          (box) => box.width > 1,
        )
      const menu = bar.querySelector<HTMLElement>('.ui-tabs__more:not([data-idle])')
      const label = menu?.querySelector<HTMLElement>('.ui-tabs__more-label')
      const sections = [...boxes('[role=tab]:not([data-overflow])'), ...(menu ? [menu.getBoundingClientRect()] : [])]
      const others = boxes(
        '.admin-bar__title, .admin-bar__actions:not([data-collapsed]) .admin-bar__secondary, .admin-bar__more, .admin-bar__primary > * > *, .admin-bar__tools',
      )
      let overlap = 0
      let gap = Number.MAX_SAFE_INTEGER
      for (const section of sections) {
        for (const other of others) {
          if (other.bottom <= section.top || other.top >= section.bottom) continue
          overlap = Math.max(
            overlap,
            Math.floor(Math.min(section.right, other.right) - Math.max(section.left, other.left)),
          )
          if (other.left >= section.right) gap = Math.min(gap, Math.floor(other.left - section.right))
        }
      }
      return {
        overlap,
        gap,
        cut: label ? label.scrollWidth - label.clientWidth : 0,
        menu: menu ? menu.getBoundingClientRect().width : null,
        height: bar.getBoundingClientRect().height,
      }
    })
}

const NARROW: Variant[] = [
  { name: 'German', locale: 'de-DE' },
  { name: 'English', locale: 'en-US' },
  { name: 'German with a long save label', locale: 'de-DE', saveLabel: 'Änderungen speichern' },
]

for (const variant of NARROW) {
  test.describe(`${variant.name}, narrow`, () => {
    test.use({ locale: variant.locale })

    test('never puts the section menu under an action and cuts its name only when there is no room', async ({
      page,
    }) => {
      test.setTimeout(120_000)
      await prepare(page, variant)
      for (const width of [641, 700, 768, 860, 900]) {
        await page.setViewportSize({ width, height: 900 })
        for (const section of ['settings', 'images', 'users']) {
          await page.goto(`/admin/system?tab=${section}`)
          await quiet(page)
          await page.evaluate(() => document.fonts.ready)
          await expect.poll(async () => (await menuRoom(page)).overlap, `${width} ${section}: overlap`).toBe(0)
          const room = await menuRoom(page)
          if (room.menu !== null) expect(room.menu, `${width} ${section}: width of the menu`).toBeGreaterThanOrEqual(36)
          if (width >= 900) expect(room.height, `${width} ${section}: one row`).toBeLessThanOrEqual(45)
          if (room.cut > 0) expect(room.gap, `${width} ${section}: name cut by ${room.cut} px`).toBeLessThanOrEqual(8)
        }
      }
    })
  })
}

async function stackedAt(page: Page, width: number): Promise<boolean> {
  await page.setViewportSize({ width, height: 900 })
  await page.evaluate(
    () => new Promise((done) => requestAnimationFrame(() => requestAnimationFrame(() => requestAnimationFrame(done)))),
  )
  return (await page.locator('header.admin-bar[data-stacked]').count()) === 1
}

async function load(page: Page, width: number, section = 'settings'): Promise<void> {
  await page.setViewportSize({ width, height: 900 })
  await page.goto(`/admin/system?tab=${section}`)
  await expect(page.locator(`header.admin-bar [role=tab][data-tab="${section}"]`)).toHaveAttribute(
    'aria-selected',
    'true',
  )
  await quiet(page)
  await page.evaluate(() => document.fonts.ready)
}

async function expectOneRow(page: Page, width: number, state: string): Promise<void> {
  await page.setViewportSize({ width, height: 900 })
  await expect(page.locator('header.admin-bar[data-stacked]'), state).toHaveCount(0)
  await expect
    .poll(async () => (await page.locator('header.admin-bar').first().boundingBox())?.height, state)
    .toBeLessThanOrEqual(45)
}

const SWITCHING: Variant[] = [
  { name: 'German', locale: 'de-DE' },
  { name: 'English', locale: 'en-US' },
  { name: 'German without presence', locale: 'de-DE', presence: false },
  { name: 'German with a long save label', locale: 'de-DE', saveLabel: 'Änderungen speichern' },
]

for (const variant of SWITCHING) {
  test.describe(`${variant.name}, rows`, () => {
    test.use({ locale: variant.locale })

    test('returns to one row when the window widens again, also after another section', async ({ page }) => {
      await prepare(page, variant)
      for (const first of [1440, 650]) {
        await load(page, first)
        await expect.poll(() => stackedAt(page, 650)).toBe(true)
        await expectOneRow(page, 1440, `loaded at ${first}, narrowed and widened`)
        await expect.poll(() => stackedAt(page, 650)).toBe(true)
        await openSection(page, 'images')
        await openSection(page, 'users')
        await expectOneRow(page, 1440, `loaded at ${first}, section changed while narrow`)
      }
    })

    test('takes rows at the same width on a fresh load as when narrowing, without flipping there', async ({ page }) => {
      test.setTimeout(120_000)
      await prepare(page, variant)
      await load(page, 900)
      let narrowest = 900
      while (narrowest > 642 && !(await stackedAt(page, narrowest - 1))) narrowest -= 1
      expect(narrowest, 'a width that takes rows').toBeGreaterThan(642)
      for (const width of [narrowest - 1, narrowest]) {
        const rows = width < narrowest
        const seen: boolean[] = []
        for (let frame = 0; frame < 10; frame += 1) seen.push(await stackedAt(page, width))
        expect(seen, `steady at ${width}`).toEqual(seen.map(() => rows))
      }
      expect(await stackedAt(page, narrowest - 1)).toBe(true)
      expect(await stackedAt(page, narrowest), 'widening back').toBe(false)
      for (const width of [narrowest, narrowest - 1]) {
        await load(page, width)
        await expect
          .poll(() => stackedAt(page, width), `fresh load at ${width}, narrowing switches below ${narrowest}`)
          .toBe(width < narrowest)
      }
    })
  })
}
