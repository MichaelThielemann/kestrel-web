import type { Page } from '@playwright/test'
import { idOf } from '../../support/api.ts'
import { ADMIN_STATE } from '../../support/env.ts'
import { expect, test } from '../../support/fixtures.ts'

test.use({ storageState: ADMIN_STATE })

const LONG = 'Projektdokumentation und Baustellentagebuch für den dritten Bauabschnitt einschließlich aller Nachträge'
const WORD = 'Grundstücksverkehrsgenehmigungszuständigkeitsübertragungsverordnungsentwurfsfassung'

interface Geometry {
  height: number
  above: number
  below: number
  rows: number
  tall: number
  chevronOff: number
  covered: number
  wrappedNarrow: number
}

const measure = (page: Page): Promise<Geometry> =>
  page
    .locator('.ui-combobox__anchor[data-multiple]')
    .first()
    .evaluate((anchor) => {
      const frame = anchor.getBoundingClientRect()
      const chips = Array.from(anchor.querySelectorAll('.ui-combobox__chip'), (chip) => chip.getBoundingClientRect())
      const chevron = anchor.querySelector('.ui-combobox__chevron')!.getBoundingClientRect()
      const first = chips[0]
      const last = chips[chips.length - 1]
      const room = chevron.left - frame.left
      return {
        height: frame.height,
        above: first === undefined ? 0 : first.top - frame.top,
        below: last === undefined ? 0 : frame.bottom - last.bottom,
        rows: new Set(chips.map((box) => box.top)).size,
        tall: chips.filter((box) => box.height > 24).length,
        chevronOff:
          last === undefined
            ? 0
            : Math.abs((chevron.top + chevron.bottom) / 2 - Math.max(last.top + 12, last.bottom - 12)),
        covered: chips.filter((box) => box.right > chevron.left).length,
        wrappedNarrow: chips.filter((box) => box.height > 24 && box.width < room - 24).length,
      }
    })

test('the entries of a multi select lie in rows of their own, with the chevron beside the last one', async ({
  page,
  adminApi,
}) => {
  test.setTimeout(240_000)
  const made: string[] = []
  const add = async (slug: string, title: string, status: string, body: unknown[] = []): Promise<string> => {
    const id = idOf(await adminApi.call('POST', '/pages', { locale: 'de', slug, title, status, body }))
    made.push(id)
    return id
  }
  const stamp = String(Date.now())
  const draft = await add(`entry-a-${stamp}`, 'Über das Haus', 'draft')
  const live = await add(`entry-b-${stamp}`, 'Aktuelles', 'published')
  const more = [
    await add(`entry-c-${stamp}`, 'Team', 'draft'),
    await add(`entry-d-${stamp}`, 'Projekte', 'published'),
    await add(`entry-e-${stamp}`, 'Kontakt', 'draft'),
  ]
  const long = await add(`entry-f-${stamp}`, LONG, 'draft')
  const word = await add(`entry-g-${stamp}`, WORD, 'published')
  const cases = [
    { name: 'one with status', ids: [draft] },
    { name: 'one without status', ids: [live] },
    { name: 'two', ids: [draft, live] },
    { name: 'five', ids: [draft, live, ...more] },
    { name: 'long', ids: [long] },
    { name: 'one word', ids: [word] },
    { name: 'long then short', ids: [long, live] },
    { name: 'short then long', ids: [live, long] },
    { name: 'empty', ids: [] },
  ]
  for (const [index, entry] of cases.entries()) {
    const editor = await add(`entry-on-${String(index)}-${stamp}`, `Auswahl ${String(index)}`, 'draft', [
      { id: 'f1', type: 'fields', props: { pages: entry.ids } },
    ])
    for (const width of [1440, 390]) {
      const at = `${entry.name} at ${String(width)}`
      await page.setViewportSize({ width, height: 900 })
      await page.goto(`/admin/pages/${editor}?locale=de`)
      if (width === 390) await page.getByRole('button', { name: 'Struktur', exact: true }).click()
      await page.locator('.block-tree__node-label').filter({ hasText: 'Alle Feldarten' }).click()
      const anchor = page.locator('.ui-combobox__anchor[data-multiple]').first()
      await expect(anchor.locator('.ui-combobox__chip'), at).toHaveCount(entry.ids.length)
      await anchor.scrollIntoViewIfNeeded()
      const closed = await measure(page)
      if (entry.ids.includes(word))
        await expect(anchor.locator('.ui-combobox__chip > span').first(), at).toHaveCSS('hyphens', 'auto')
      expect.soft(closed.wrappedNarrow, at).toBe(0)
      expect.soft(closed.covered, at).toBe(0)
      expect.soft(Math.abs(closed.above - closed.below), at).toBeLessThanOrEqual(0.5)
      expect.soft(closed.chevronOff, at).toBeLessThanOrEqual(1.5)
      if (entry.ids.length === 0 || (entry.ids.length === 1 && !entry.ids.includes(long) && !entry.ids.includes(word)))
        expect.soft(closed.height, at).toBe(30)

      const size = (await anchor.boundingBox())!
      await page.mouse.click(size.x + size.width - 4, size.y + size.height / 2)
      await expect(page.getByRole('listbox'), `${at}, right edge`).toBeVisible()
      await page.keyboard.press('Escape')
      await expect(page.getByRole('listbox'), at).toHaveCount(0)
      const free = await anchor.evaluate((element) => {
        const chips = element.querySelectorAll('.ui-combobox__chip')
        const last = chips[chips.length - 1]?.getBoundingClientRect()
        const chevron = element.querySelector('.ui-combobox__chevron')!.getBoundingClientRect()
        return {
          x: chevron.left - 2,
          y: (chevron.top + chevron.bottom) / 2,
          taken: last !== undefined && last.right > chevron.left - 3,
        }
      })
      expect(free.taken, at).toBe(false)
      await page.mouse.click(free.x, free.y)
      await expect(page.getByRole('listbox'), at).toBeVisible()
      const open = await measure(page)
      expect.soft(open.height, `${at}, open`).toBe(size.height)
      await page.keyboard.press('Escape')
      await expect(page.getByRole('listbox'), at).toHaveCount(0)

      if (entry.ids.length === 0) continue
      const moves = anchor.locator(".ui-combobox__chip-move:not([aria-disabled='true'])")
      if ((await moves.count()) > 0) await moves.first().focus()
      else await anchor.locator('.ui-combobox__chip').first().hover()
      await page.waitForTimeout(400)
      const moving = await measure(page)
      expect.soft(moving.covered, `${at}, moving`).toBe(0)
      expect.soft(Math.abs(moving.above - moving.below), `${at}, moving`).toBeLessThanOrEqual(0.5)
      expect.soft(moving.chevronOff, `${at}, moving`).toBeLessThanOrEqual(1.5)

      await anchor.evaluate((element) => {
        element.querySelectorAll('button').forEach((button) => button.setAttribute('disabled', ''))
      })
      const locked = await anchor
        .locator('.ui-combobox__chevron')
        .evaluate((chevron) => getComputedStyle(chevron).color)
      await expect(anchor.locator('.ui-combobox__chip > span').first(), `${at}, disabled`).toHaveCSS('color', locked)
      const disabled = await measure(page)
      expect.soft(disabled.covered, `${at}, disabled`).toBe(0)
      expect.soft(Math.abs(disabled.above - disabled.below), `${at}, disabled`).toBeLessThanOrEqual(0.5)
      expect.soft(disabled.chevronOff, `${at}, disabled`).toBeLessThanOrEqual(1.5)
    }
  }
  for (const id of made.reverse()) await adminApi.call('DELETE', `/pages/${id}`)
})

test('at 800 px the standing head of a block stays above its entries and its alias help', async ({
  page,
  adminApi,
}) => {
  const long = idOf(
    await adminApi.call('POST', '/pages', {
      locale: 'de',
      slug: 'entry-head-long',
      title: LONG,
      status: 'draft',
      body: [],
    }),
  )
  const editor = idOf(
    await adminApi.call('POST', '/pages', {
      locale: 'de',
      slug: 'entry-head',
      title: 'Kopf',
      status: 'draft',
      body: [{ id: 'f1', type: 'fields', props: { pages: [long] } }],
    }),
  )
  try {
    await page.setViewportSize({ width: 800, height: 600 })
    await page.goto(`/admin/pages/${editor}?locale=de`)
    await page.locator('.block-tree__node-label').filter({ hasText: 'Alle Feldarten' }).click()
    const remove = page.locator('.ui-combobox__chip-remove').first()
    const size = (await remove.boundingBox())!
    expect({ width: size.width, height: size.height }).toEqual({ width: 24, height: 24 })
    for (const selector of ['.ui-combobox__chip-remove', '.block-alias-row__help button']) {
      const headWins = await page
        .locator(selector)
        .first()
        .evaluate((element) => {
          const head = document.querySelector('.block-fields__top')!
          let scroller = element.parentElement
          while (
            scroller &&
            !(scroller.scrollHeight > scroller.clientHeight && /auto|scroll/.test(getComputedStyle(scroller).overflowY))
          )
            scroller = scroller.parentElement
          const target = scroller ?? document.scrollingElement!
          element.scrollIntoView({ block: 'center' })
          const middle = () => head.getBoundingClientRect().top + head.getBoundingClientRect().height / 2
          const box = element.getBoundingClientRect()
          target.scrollTop += box.top + box.height / 2 - middle()
          const after = element.getBoundingClientRect()
          if (Math.abs(after.top + after.height / 2 - middle()) > 2)
            return `not scrolled under the head (${String(after.top)})`
          return document.elementFromPoint(after.left + after.width / 2, middle())?.closest('.block-fields__top') ===
            head
            ? 'head'
            : 'entry'
        })
      expect(headWins, selector).toBe('head')
    }
  } finally {
    for (const id of [editor, long]) await adminApi.raw('DELETE', `/pages/${id}`)
  }
})
