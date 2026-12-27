import type { Locator, Page } from '@playwright/test'
import { isRecord } from '../../support/api.ts'
import { ADMIN_STATE } from '../../support/env.ts'
import { expect, test } from '../../support/fixtures.ts'
import { quiet } from '../../support/quiet.ts'

test.use({ storageState: ADMIN_STATE })

async function withoutCapabilities(page: Page, names: (name: string) => boolean): Promise<void> {
  await page.route('**/api/admin/schema', async (route) => {
    const response = await route.fetch()
    const body: unknown = await response.json()
    const schema = isRecord(body) ? body : {}
    const capabilities = isRecord(schema.capabilities) ? schema.capabilities : {}
    await route.fulfill({
      response,
      json: {
        ...schema,
        capabilities: Object.fromEntries(Object.entries(capabilities).filter(([name]) => !names(name))),
      },
    })
  })
}

async function room(box: Locator): Promise<{ start: number; end: number; top: number; ground: string }> {
  return box.evaluate((element) => {
    const main = element.closest('main')?.getBoundingClientRect()
    const bar = element.closest('main')?.querySelector('.admin-bar')?.getBoundingClientRect()
    const own = element.getBoundingClientRect()
    let under = element.parentElement
    while (under && getComputedStyle(under).backgroundColor === 'rgba(0, 0, 0, 0)') under = under.parentElement
    return {
      start: Math.round(own.left - (main?.left ?? 0)),
      end: Math.round((main?.right ?? 0) - own.right),
      top: Math.round(own.top - (bar?.bottom ?? 0)),
      ground: under ? getComputedStyle(under).backgroundColor : '',
    }
  })
}

const boxes: { name: string; url: string; box: string; prepare?: (page: Page) => Promise<void> }[] = [
  {
    name: 'Insights without the capability',
    url: '/admin/insights',
    box: 'main .ui-empty',
    prepare: (page) => withoutCapabilities(page, (name) => name === 'insightsManifest'),
  },
  {
    name: 'a module without the capability',
    url: '/admin/insights/modules/authn/multi',
    box: 'main .ui-empty',
    prepare: (page) => withoutCapabilities(page, (name) => name === 'insightsManifest'),
  },
  {
    name: 'the media library without the capability',
    url: '/admin/media',
    box: 'main .ui-empty',
    prepare: (page) => withoutCapabilities(page, (name) => name === 'listMedia'),
  },
  { name: 'an unknown collection', url: '/admin/nothing-here', box: 'main .ui-empty' },
  { name: 'an unknown record', url: '/admin/pages/nothing-here', box: 'main .ui-empty' },
  { name: 'the boot warning', url: '/admin/insights?tab=config', box: 'main .insights-warnings' },
]

for (const width of [1440, 390]) {
  test(`a framed box on a page stands 8 from the sides and the head, on the same ground, at ${width} px`, async ({
    page,
  }) => {
    await page.setViewportSize({ width, height: 900 })
    const grounds = new Set<string>()
    for (const { name, url, box, prepare } of boxes) {
      await prepare?.(page)
      await page.goto(url)
      const found = page.locator(box).first()
      await expect(found).toBeVisible()
      await quiet(page)
      const { ground, ...edges } = await room(found)
      expect.soft(edges, name).toEqual({ start: 8, end: 8, top: 8 })
      if (box === 'main .ui-empty') grounds.add(ground)
      await page.unrouteAll({ behavior: 'wait' })
    }
    expect([...grounds]).toHaveLength(1)
  })
}

test('the last row of a table in a panel is as high as the others', async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 })
  await page.goto('/admin/insights?tab=triggers')
  const tables = page.locator('.ui-panel__body table')
  await expect(tables.first().locator('tbody tr').nth(1)).toBeVisible()
  await quiet(page)
  const pitches = await tables.evaluateAll((all) =>
    all.map((table) => {
      const rows = Array.from(table.querySelectorAll('tbody tr'), (row) => row.getBoundingClientRect())
      const below = table.closest('.ui-panel')?.getBoundingClientRect().bottom ?? 0
      const last = rows.at(-1)
      return [...rows.slice(0, -1).map((row) => Math.round(row.height)), Math.round(below - (last?.top ?? 0))]
    }),
  )
  expect(pitches.length).toBeGreaterThan(0)
  for (const rows of pitches)
    expect(new Set(rows), `line to line: ${rows.slice(-3).join()}`).toEqual(new Set([rows[0]]))
})

test('the heads of the Live tables keep the failures in one word beside a long pipeline name', async ({ page }) => {
  const pipeline = 'restoreDepartmentsTranslationFromTrashAndRebuildReferences'
  const duration = { p50: 1, p95: 1, max: 1 }
  await page.route('**/admin/insights/stats', async (route) => {
    const response = await route.fetch()
    const stats: unknown = await response.json()
    await route.fulfill({
      response,
      json: Object.assign({}, stats, {
        pipelines: [{ name: pipeline, count: 1, failed: 0, errors: 0, durationMs: duration }],
        steps: [
          {
            pipeline,
            step: 'content.restoreTranslationFromTrash:departments',
            count: 1,
            failed: 0,
            errors: 0,
            durationMs: duration,
          },
        ],
      }),
    })
  })
  for (const width of [1440, 1100]) {
    await page.setViewportSize({ width, height: 900 })
    await page.goto('/admin/insights?tab=live')
    const heads = page.locator('main thead th', { hasText: /Fehl.?geschlagen/ })
    await expect(heads.first()).toBeVisible()
    await quiet(page)
    const lines = await heads.evaluateAll((all) =>
      all.map((head) => {
        const text = document.createRange()
        text.selectNodeContents(head)
        return new Set(Array.from(text.getClientRects(), (rect) => Math.round(rect.top))).size
      }),
    )
    expect(lines, `${width}`).toEqual(lines.map(() => 1))
  }
})

async function looseDots(container: Locator): Promise<string[]> {
  return container.evaluateAll((all) =>
    all.flatMap((element) => {
      const glyphs: { char: string; x: number; y: number }[] = []
      const walker = document.createTreeWalker(element, NodeFilter.SHOW_TEXT)
      const range = document.createRange()
      for (let node = walker.nextNode(); node; node = walker.nextNode()) {
        if ((node.parentElement?.getBoundingClientRect().width ?? 0) <= 1) continue
        const text = node.textContent ?? ''
        for (let i = 0; i < text.length; i += 1) {
          if (!text[i]?.trim()) continue
          range.setStart(node, i)
          range.setEnd(node, i + 1)
          const rect = range.getBoundingClientRect()
          if (rect.width > 0) glyphs.push({ char: text[i] ?? '', x: rect.left, y: rect.top + rect.height / 2 })
        }
      }
      return glyphs
        .filter((dot) => dot.char === '·')
        .filter((dot) => {
          const line = glyphs.filter((other) => other !== dot && Math.abs(other.y - dot.y) < 6)
          return !line.some((other) => other.x < dot.x) || !line.some((other) => other.x > dot.x)
        })
        .map(() => element.textContent?.trim().replace(/\s+/g, ' ') ?? '')
    }),
  )
}

for (const width of [1440, 1100, 390]) {
  test(`no line starts or ends with a loose separator at ${width} px`, async ({ page, adminApi }) => {
    await page.setViewportSize({ width, height: 900 })
    await adminApi.call('POST', '/admin/replication/snapshot', {})
    const views = [
      { url: '/admin/system?tab=replication', part: '.replication__points tbody td:first-child' },
      { url: '/admin/insights?tab=config', part: '.admin-bar__context' },
      { url: '/admin/insights/modules/delivery/static', part: '.admin-bar__context' },
      { url: '/admin/insights?tab=graph', part: '.insights-graph-panel__counts, .insights-graph-panel__meta' },
    ]
    for (const { url, part } of views) {
      if (width < 700 && url.endsWith('graph')) continue
      await page.goto(url)
      await quiet(page)
      if (url.endsWith('graph'))
        await page.locator('.insights-graph-node', { hasText: 'blobstore/filesystem' }).first().click()
      await expect(page.locator(part).first()).toBeVisible()
      expect.soft(await looseDots(page.locator(part)), url).toEqual([])
    }
  })
}

test('the error id of a message starts no line with its separator at 390 px', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 })
  const error = { code: 'INTERNAL', message: 'x', errorId: 'f507634f9855' }
  await page.route('**/api/admin/insights/manifest', (route) => route.fulfill({ status: 500, json: { error } }))
  await page.goto('/admin/insights')
  const technical = page.locator('.ui-message-lines__technical')
  await expect(technical.first()).toBeVisible()
  await quiet(page)
  expect(await looseDots(technical)).toEqual([])
})
