import type { Page } from '@playwright/test'
import { idOf } from '../../support/api.ts'
import { ADMIN_STATE } from '../../support/env.ts'
import { expect, test } from '../../support/fixtures.ts'
import { gradientPng } from '../../support/png.ts'
import { quiet } from '../../support/quiet.ts'
import { purgeTrashed } from '../../support/trash.ts'

test.use({ storageState: ADMIN_STATE })

const views = [
  { name: 'list', url: '/admin/blog?locale=de', table: '.list-table' },
  { name: 'trash', url: '/admin/pages?trash=1&locale=de', table: '.collection-trash-table' },
  { name: 'tree', url: '/admin/pages?locale=de', table: '.collection-tree' },
  { name: 'media', url: '/admin/media', table: '.media-table' },
  { name: 'media trash', url: '/admin/media?trash=1', table: '.media-trash-table' },
  { name: 'users', url: '/admin/system?tab=users', table: '.users__table' },
]

async function offCentre(page: Page, table: string): Promise<string[]> {
  return page.evaluate((selector) => {
    const WIDGET = 'input, button, a.ui-button, svg, img, .ui-badge'
    const shown = (rect: DOMRect) => rect.width > 2 && rect.height > 2
    function parts(node: Node, rects: DOMRect[]): DOMRect[] {
      if (node.nodeType === Node.TEXT_NODE) {
        if ((node.textContent ?? '').trim() === '') return rects
        const range = document.createRange()
        range.selectNodeContents(node)
        rects.push(...Array.from(range.getClientRects()).filter(shown))
        return rects
      }
      if (
        !(node instanceof Element) ||
        !node.checkVisibility({ visibilityProperty: true, opacityProperty: true }) ||
        !shown(node.getBoundingClientRect())
      )
        return rects
      if (node.matches(WIDGET)) rects.push(node.getBoundingClientRect())
      else node.childNodes.forEach((child) => parts(child, rects))
      return rects
    }

    const rows = Array.from(
      document.querySelectorAll<HTMLTableRowElement>(`${selector} tr, ${selector} table tr`),
    ).slice(0, 4)
    if (rows.length < 2) return [`no rows in ${selector}`]
    return rows.flatMap((row, index) => {
      if (getComputedStyle(row).display !== 'table-row') return []
      const box = row.getBoundingClientRect()
      const first = row.cells[0]
      const border = first ? Number.parseFloat(getComputedStyle(first).borderBottomWidth) : 0
      const cells = Array.from(row.cells).flatMap((cell, column) => {
        if (!cell.checkVisibility()) return []
        const rects = Array.from(cell.childNodes).reduce<DOMRect[]>((all, child) => parts(child, all), [])
        const first = rects[0]
        if (!first) return []
        const top = getComputedStyle(cell).verticalAlign === 'top'
        const centre = top
          ? first.top + first.height / 2
          : (Math.min(...rects.map((r) => r.top)) + Math.max(...rects.map((r) => r.bottom))) / 2
        return [{ column, top, centre, text: cell.textContent?.trim().slice(0, 20) ?? '' }]
      })
      const firstLine = cells.find((cell) => cell.top && cell.text !== '')?.centre
      return cells.flatMap((cell) => {
        const off =
          Math.round(
            (cell.centre - (cell.top ? (firstLine ?? cell.centre) : box.top + (box.height - border) / 2)) * 100,
          ) / 100
        return Math.abs(off) > 0.75 ? [`row ${index} cell ${cell.column} "${cell.text}" ${off}`] : []
      })
    })
  }, table)
}

test('the cells of a table row share one middle line, and folded rows keep their controls on the first line', async ({
  page,
  adminApi,
}) => {
  test.setTimeout(120_000)
  await page.addInitScript(() => localStorage.setItem('kestrel-media-view', 'table'))
  const posts: string[] = []
  const trashed: string[] = []
  const media: string[] = []
  try {
    for (let n = 1; n <= 3; n++) {
      posts.push(
        idOf(
          await adminApi.call('POST', '/blog', {
            locale: 'de',
            slug: `mitte-${n}`,
            title: `Mitte ${n}`,
            status: 'draft',
            body: [],
          }),
        ),
      )
      const id = idOf(
        await adminApi.call('POST', '/pages', {
          locale: 'de',
          slug: `mitte-weg-${n}`,
          title: `Weg ${n}`,
          status: 'draft',
          body: [],
        }),
      )
      await adminApi.call('DELETE', `/pages/${id}`)
      trashed.push(id)
    }
    for (const name of ['mitte.png', 'mitte-weg.png'])
      media.push(idOf(await adminApi.upload(name, gradientPng(60, 40, [10, 120, 200], [200, 10, 90]))))
    await adminApi.call('POST', '/media/trash', { ids: media.slice(1) })

    const found: string[] = []
    for (const width of [1440, 390]) {
      await page.setViewportSize({ width, height: 900 })
      for (const view of views) {
        await page.goto(view.url)
        await expect(page.locator(`${view.table} tbody tr`).first(), `${view.name} at ${width}`).toBeVisible()
        await quiet(page)
        found.push(...(await offCentre(page, view.table)).map((line) => `${view.name} ${width}: ${line}`))
      }
      if (width < 1440) {
        await page.goto(views[0]?.url ?? '')
        await expect(page.locator('.list-table__status--card').first()).toBeVisible()
        const off = await page
          .locator('.list-table__sub')
          .first()
          .evaluate((sub) => {
            const middle = (rect: DOMRect | undefined) => (rect ? rect.top + rect.height / 2 : Number.NaN)
            const range = document.createRange()
            range.selectNodeContents(sub.firstElementChild ?? sub)
            return (
              middle(sub.querySelector('.list-table__status--card .ui-badge')?.getBoundingClientRect()) -
              middle(range.getClientRects()[0])
            )
          })
        if (Math.abs(off) > 0.75)
          found.push(`list ${width}: the state chip sits ${Math.round(off * 100) / 100} off the line of the path`)
      }
    }
    expect(found).toEqual([])
  } finally {
    for (const id of posts) await adminApi.raw('DELETE', `/blog/${id}`)
    await purgeTrashed(adminApi, trashed)
    await adminApi.raw('POST', '/media/trash', { ids: media })
    await adminApi.raw('POST', '/media/trash/purge', { ids: media })
  }
})

type RowBuild = { head: number; edge: number; gaps: number[]; meta: string[]; name: string; sub: string }

function rowBuild(page: Page): Promise<RowBuild> {
  return page
    .locator('main .ui-table')
    .first()
    .evaluate((table) => {
      const box = (element: Element) => element.getBoundingClientRect()
      const shown = (element: Element) => element.checkVisibility({ opacityProperty: true }) && box(element).width > 1
      const style = (element: Element | undefined | null) => (element ? getComputedStyle(element) : undefined)
      const row =
        Array.from(table.querySelectorAll('tbody tr')).find(
          (candidate) =>
            Array.from(candidate.querySelectorAll('.ui-table__actions :is(a, button)')).filter(shown).length > 1,
        ) ?? table
      const buttons = Array.from(row.querySelectorAll('.ui-table__actions :is(a, button)')).filter(shown).map(box)
      const sub = style(Array.from(row.querySelectorAll('.list-table__sub, .collection-tree__sub')).find(shown))
      return {
        head: box(table.querySelector('thead tr') ?? table).height,
        edge: Math.round(box(table).right - (buttons.at(-1)?.right ?? 0)),
        gaps: buttons.slice(1).map((button, n) => Math.round((button.left - (buttons[n]?.right ?? 0)) * 10) / 10),
        meta: [
          ...new Set(
            Array.from(row.querySelectorAll('td.ui-table__cell--meta'))
              .filter(shown)
              .map((cell) => style(cell)?.color ?? ''),
          ),
        ],
        name: [style(row.querySelector('.record-name'))]
          .map((name) => `${name?.fontWeight} ${name?.fontSize}`)
          .join(''),
        sub: sub === undefined ? '' : `${sub.fontSize} ${sub.lineHeight} ${sub.color} ${sub.columnGap}`,
      }
    })
}

test('the pages as a tree and as a list have rows and heads of the same build', async ({ page }) => {
  for (const width of [1440, 390]) {
    await page.setViewportSize({ width, height: 900 })
    await page.goto('/admin/pages?locale=de')
    await expect(page.locator('.collection-tree tbody tr').first()).toBeVisible()
    await quiet(page)
    const tree = await rowBuild(page)
    await page.getByRole('button', { name: 'Liste', exact: true }).click()
    await expect(page.locator('.list-table tbody tr').first()).toBeVisible()
    await quiet(page)
    expect(tree, `at ${width}`).toEqual(await rowBuild(page))
    expect(tree, `at ${width}`).toMatchObject({ head: 33, edge: 10, name: '500 14px' })
    expect(new Set(tree.gaps), `at ${width}`).toEqual(new Set([2]))
    expect(tree.sub === '', `at ${width}`).toBe(width > 768)
  }
})

const FILE = 'Luftbild_Gelaende_Sued_2024-02-11_nicht_mehr_verwenden_alte_Fassung_mit_Beschriftung.png'
const WORD = 'Donaudampfschifffahrtsgesellschaftskapitänswitwenversicherungsangestelltenverband'

interface Fit {
  outside: string[]
  split: string[]
  torn: string[]
  apart: string[]
  name: number
}

const TABLES_THAT_FOLD = '.list-table, .collection-trash-table, .media-table, .media-trash-table'
const FOLD_WIDTH = 768

function fit(page: Page, table: string): Promise<Fit> {
  return page.evaluate(
    ([selector, TABLES_THAT_FOLD, FOLD_WIDTH]) => {
      const grid = document.querySelector(selector)
      const frame = grid?.parentElement?.getBoundingClientRect()
      if (!grid || !frame) throw new Error(`no ${selector}`)
      const lines = (element: Element) => {
        const found: { top: number; text: string }[] = []
        const walk = document.createTreeWalker(element, NodeFilter.SHOW_TEXT)
        for (let node = walk.nextNode(); node; node = walk.nextNode()) {
          for (const [index, letter] of [...(node.textContent ?? '')].entries()) {
            const range = document.createRange()
            range.setStart(node, index)
            range.setEnd(node, index + 1)
            const rect = range.getBoundingClientRect()
            if (rect.width === 0) continue
            const last = found.at(-1)
            if (last && Math.abs(last.top - rect.top) < 6) last.text += letter
            else found.push({ top: rect.top, text: letter })
          }
        }
        return found.map((line) => line.text.trim()).filter(Boolean)
      }
      const shown = Array.from(grid.querySelectorAll('tbody *')).filter(
        (element) => element.checkVisibility() && element.getBoundingClientRect().width > 1,
      )
      const middle = (rect: DOMRect | undefined) => (rect ? rect.top + rect.height / 2 : Number.NaN)
      const firstLine = (name: Element | null | undefined) => {
        const range = document.createRange()
        if (name) range.selectNodeContents(name)
        return middle(range.getClientRects()[0])
      }
      return {
        outside: shown
          .filter(
            (element) =>
              element.matches('a, button, .ui-badge') && element.getBoundingClientRect().right > frame.right + 0.5,
          )
          .map((element) => element.getAttribute('aria-label') ?? element.textContent?.trim() ?? ''),
        split: shown
          .filter(
            (element) =>
              element.matches(
                'time, .collection-trash-table__date, .media-trash-table__col-date, .trash-expiry--date, .media-table__col-dimensions',
              ) && lines(element).length > 1,
          )
          .map((element) => element.textContent?.trim() ?? ''),
        torn: shown
          .filter((element) => element.matches('.record-name') && /\.png$/.test(element.textContent?.trim() ?? ''))
          .flatMap((element) => lines(element).slice(0, -1))
          .filter((line) => /[-_][^-_]*[^-_.]$/.test(line)),
        apart:
          grid.matches(TABLES_THAT_FOLD) && frame.width <= FOLD_WIDTH
            ? shown
                .filter((element) =>
                  element.matches('.ui-checkbox, .ui-table__actions, td > .ui-badge, td > .list-table__status'),
                )
                .flatMap((control) => {
                  const off =
                    Math.round(
                      (middle(control.getBoundingClientRect()) -
                        firstLine(control.closest('tr')?.querySelector('.record-name'))) *
                        100,
                    ) / 100
                  return Math.abs(off) <= 0.75 ? [] : [`${control.classList.item(0) ?? ''} ${off}`]
                })
            : [],
        name: Math.min(
          ...Array.from(
            grid.querySelectorAll('tbody tr'),
            (row) => row.querySelector('.record-name')?.closest('td')?.getBoundingClientRect().width ?? Infinity,
          ),
        ),
      }
    },
    [table, TABLES_THAT_FOLD, FOLD_WIDTH] as const,
  )
}

test('a long word, path or file name leaves the actions in view, short values whole and the controls on the first line', async ({
  page,
  adminApi,
}) => {
  test.setTimeout(120_000)
  await page.addInitScript(() => localStorage.setItem('kestrel-media-view', 'table'))
  const made: string[] = []
  const title =
    'Projektdokumentation und Baustellentagebuch für den dritten Bauabschnitt einschließlich aller Nachträge'
  try {
    made.push(
      `/team/${idOf(await adminApi.call('POST', '/team', { locale: 'de', name: WORD, role: 'Technik', bio: '<p>x</p>', status: 'draft' }))}`,
    )
    const slug = 'projektdokumentation-und-baustellentagebuch-dritter-bauabschnitt-einschliesslich-nachtraege'
    made.push(
      `/pages/${idOf(await adminApi.call('POST', '/pages', { locale: 'de', slug, title, status: 'draft', body: [] }))}`,
    )
    const gone = idOf(
      await adminApi.call('POST', '/pages', { locale: 'de', slug: `${slug}-alt`, title, status: 'draft', body: [] }),
    )
    await adminApi.call('DELETE', `/pages/${gone}`)
    const image = () => gradientPng(480, 320, [10, 120, 200], [200, 10, 90])
    await adminApi.upload(FILE, image())
    await adminApi.call('POST', '/media/trash', {
      ids: [idOf(await adminApi.upload(FILE.replace('Sued', 'Nord'), image()))],
    })

    const found: string[] = []
    for (const width of [1440, 1100, 940, 800, 390, 320]) {
      await page.setViewportSize({ width, height: 900 })
      for (const [name, url, table, term] of [
        ['team', '/admin/team?locale=de', '.list-table', ''],
        ['tree', '/admin/pages?locale=de', '.collection-tree__grid', ''],
        ['list', '/admin/pages?locale=de', '.list-table', ''],
        ['trash', '/admin/pages?trash=1&locale=de', '.collection-trash-table', ''],
        ['media', '/admin/media', '.media-table', ''],
        ['media search', '/admin/media', '.media-table', 'Luftbild'],
        ['media trash', '/admin/media?trash=1', '.media-trash-table', ''],
      ] as const) {
        await page.goto(url)
        if (name === 'list') await page.getByRole('button', { name: 'Liste', exact: true }).click()
        if (term) await page.getByRole('searchbox').first().fill(term)
        await expect(page.locator(`${table} tbody tr`).first(), `${name} at ${width}`).toBeVisible()
        await quiet(page)
        if (width === 800) {
          const row = page.locator(`${table} tbody tr`).first()
          if (name === 'list') {
            await expect(row.locator('.list-table__sub-path')).toBeVisible()
            await expect(row.locator('.list-table__sub-status')).toBeHidden()
          }
          if (name === 'trash') await expect(row.getByText('Gelöscht am:')).toBeVisible()
          if (name === 'media trash') await expect(row.getByText('Ordner:')).toBeVisible()
        }
        const { outside, split, torn, apart, name: room } = await fit(page, table)
        found.push(
          ...outside.map((what) => `${name} ${width}: "${what}" lies out of view`),
          ...split.map((what) => `${name} ${width}: "${what}" is on two lines`),
          ...torn.map((what) => `${name} ${width}: "${what}" ends inside a word`),
          ...apart.map((what) => `${name} ${width}: ${what} off the first line of the name`),
        )
        if (width > 768 && room < 128) found.push(`${name} ${width}: the name has ${Math.round(room)} px`)
        if (name.startsWith('media'))
          found.push(...(await offCentre(page, table)).map((line) => `${name} ${width}: ${line}`))
        if (name === 'list') await page.getByRole('button', { name: 'Baum', exact: true }).click()
      }
    }
    expect(found).toEqual([])
  } finally {
    for (const path of made) await adminApi.raw('DELETE', path)
  }
})
