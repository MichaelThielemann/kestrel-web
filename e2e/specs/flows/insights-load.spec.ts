import type { Page } from '@playwright/test'
import { isRecord } from '../../support/api.ts'
import { ADMIN_STATE } from '../../support/env.ts'
import { expect, test } from '../../support/fixtures.ts'
import { quiet } from '../../support/quiet.ts'
import { loadAnswer, statsAnswer, type LoadState } from '../../support/server-load.ts'

test.use({ storageState: ADMIN_STATE })

const LOAD = '**/api/admin/insights/load'
const STATS = '**/api/admin/insights/stats'
const PIPELINES = [
  { name: 'updatePage', steps: ['authn.requireUser', 'content.update:pages'] },
  { name: 'listPages', steps: ['content.list:pages'] },
  { name: 'publishPage', steps: ['delivery.publish:pages'] },
]

async function open(page: Page, state: LoadState, width = 1440, pipelines = PIPELINES): Promise<void> {
  const now = Date.now()
  await page.route(LOAD, (route) => route.fulfill({ json: loadAnswer(state, now) }))
  await page.route(STATS, (route) => route.fulfill({ json: statsAnswer(state, now, pipelines) }))
  await page.setViewportSize({ width, height: 900 })
  await page.goto('/admin/insights?tab=live')
  await expect(page.getByRole('heading', { name: 'Serverlast' })).toBeVisible()
}

test('the live tab reads the load of this server', async ({ page }) => {
  const answered = page.waitForResponse((response) => response.url().endsWith('/api/admin/insights/load'))
  await page.goto('/admin/insights?tab=live')
  const answer = await answered
  expect(answer.status()).toBe(200)
  const body: unknown = await answer.json()
  expect(Object.keys(isRecord(body) ? body : {}).sort()).toEqual([
    'groupShareOver50',
    'limitBytes',
    'peakRssBytes',
    'recent',
    'sinceStart',
    'waits',
  ])
  await expect(page.getByRole('heading', { name: 'Serverlast' })).toBeVisible()
})

test('a calm server is said to be calm, with its curves in one image each and the same values as a table', async ({
  page,
}) => {
  await open(page, 'normal')
  await expect(page.locator('.insights-live > .ui-alert--success')).toHaveText(
    'Kein Messwert liegt über seinem Warnwert.',
  )
  await expect(page.getByRole('img', { name: /^Speicher: / })).toHaveAccessibleName(
    /zuletzt \d+ MB, Höchstwert \d+ MB, Warnwert 435 MB, Speichergrenze 512 MB$/,
  )

  await page.locator('.ui-btngroup__item', { hasText: 'Tabelle' }).click()
  const rows = page.locator('.insights-load-table tbody tr')
  await expect(rows).toHaveCount(60)
  await expect(page.locator('.insights-load-table thead th')).toHaveCount(9)
})

test('a gap stays a gap in the curves and in the table', async ({ page }) => {
  await open(page, 'gap')
  await expect(page.locator('.ui-trend').first().locator('.ui-trend__gap')).toHaveCount(2)
  await expect(page.getByText(/^Keine Messung \(zusammen 12 Min\.\)/)).toBeVisible()
  await page.locator('.ui-btngroup__item', { hasText: 'Tabelle' }).click()
  await expect(page.getByRole('cell', { name: /^Keine Messung für / })).toHaveCount(2)
})

test('high load is reported above the figures, the memory first and with what to do', async ({ page }) => {
  await open(page, 'high')
  const notice = page.locator('.insights-live > .ui-alert--warning')
  await expect(notice).toContainText(
    '4 Messwerte lagen in den letzten 60 Minuten über ihrem Warnwert, außerdem ist etwas fehlgeschlagen',
  )
  await expect(notice.locator('li').first()).toContainText('Der Speicher ist fast voll')
  await expect(notice.locator('li').first()).toContainText('Lösung: Speichergrenze des Servers erhöhen')
  const [above, below] = await Promise.all([
    notice.boundingBox(),
    page.getByRole('heading', { name: 'Serverlast' }).boundingBox(),
  ])
  expect(above?.y ?? Number.NaN).toBeLessThan(below?.y ?? Number.NaN)
})

test('an abort is reported above the figures for an hour, then only at the figure and in the table', async ({
  page,
}) => {
  await open(page, 'aborted')
  const notice = page.locator('.insights-live > .ui-alert--warning')
  await expect(notice.locator('.ui-alert__title')).toHaveText('In den letzten 60 Minuten ist etwas fehlgeschlagen')
  await expect(notice.locator('li')).toHaveCount(2)
  await expect(notice).toContainText(
    /kamen 3 atomare Gruppen nicht an die Reihe oder liefen in die Zeitgrenze, zuletzt um \d\d:\d\d\./,
  )

  await page.unrouteAll()
  await open(page, 'abortedEarlier')
  await expect(page.locator('.insights-live > .ui-alert--success')).toBeVisible()
  await expect(notice).toHaveCount(0)
  await expect(page.locator('.ui-stat', { hasText: 'Max. Wartezeit' })).toContainText('7 abgebrochen seit Start')
  await expect(
    page
      .locator('.ui-panel', { has: page.getByRole('heading', { name: 'Atomare Gruppen' }) })
      .locator('.ui-badge', { hasText: /^3$/ }),
  ).toHaveCount(1)
})

for (const width of [1440, 390]) {
  test(`a finding names the entry it is about and leads to its row at ${width} px`, async ({ page }) => {
    await open(page, 'high', width)
    await quiet(page)
    const link = page
      .locator('.insights-live > .ui-alert--warning li', { hasText: 'Der Server ist ausgelastet' })
      .getByRole('link')
    const name = await link.innerText()
    await link.focus()
    await page.keyboard.press('Enter')
    const row = page.locator('.ui-table__row--marked')
    await expect(row).toHaveCount(1)
    await expect(row).toBeFocused()
    await expect(row).toBeInViewport({ ratio: 1 })
    await expect(row.locator('.insights-name').first()).toHaveText(name)
    const marks = await row.evaluate((el) =>
      [el, el.querySelector('td')].map((node) => node !== null && getComputedStyle(node).backgroundImage !== 'none'),
    )
    expect(marks).toEqual(width === 390 ? [true, false] : [false, true])
    await expect(page).toHaveURL(/tab=live$/)
    await page.keyboard.press('Tab')
    const back = row.getByRole('link', { name: 'Zurück zum Hinweis' })
    await expect(back).toBeFocused()
    expect((await back.boundingBox())?.height).toBeGreaterThanOrEqual(24)
    await page.keyboard.press('Enter')
    await expect(link).toBeFocused()
    await expect(link).toBeInViewport({ ratio: 1 })
    await expect(row).toHaveCount(0)
  })
}

test('the table of the load scrolls by keyboard', async ({ page }) => {
  await open(page, 'normal')
  await page.locator('.ui-btngroup__item', { hasText: 'Tabelle' }).click()
  const region = page.getByRole('region', { name: 'Serverlast, Tabelle' })
  await expect(region).toHaveCount(1)
  for (let i = 0; i < 12 && !(await region.evaluate((el) => el === document.activeElement)); i += 1)
    await page.keyboard.press('Tab')
  await expect(region).toBeFocused()
  expect(
    await region
      .locator('thead th')
      .first()
      .evaluate((th) => getComputedStyle(th).boxShadow),
  ).toContain('inset')
  await page.keyboard.press('PageDown')
  await expect.poll(() => region.evaluate((el) => el.scrollTop)).toBeGreaterThan(0)
})

test('a card of the load keeps its values in one column and is not cut off at 390 px', async ({ page }) => {
  await open(page, 'normal', 390)
  await quiet(page)
  await page.locator('.ui-btngroup__item', { hasText: 'Tabelle' }).click()
  const table = page.locator('.insights-load-table')
  const starts = await table
    .locator('tbody tr')
    .first()
    .locator('td')
    .evaluateAll((cells) =>
      cells.map((cell) => {
        const range = document.createRange()
        range.selectNodeContents(cell)
        return Math.round(range.getBoundingClientRect().left)
      }),
    )
  expect(new Set(starts).size).toBe(1)
  expect(
    await table.locator('.ui-table-scroll__region').evaluate((region) => region.scrollHeight - region.clientHeight),
  ).toBeLessThanOrEqual(1)
})

test('every section of the live tab has a head of the same height', async ({ page }) => {
  await open(page, 'normal')
  await quiet(page)
  const heights = await page
    .locator('.insights-live .ui-panel__head')
    .evaluateAll((heads) => heads.map((head) => head.getBoundingClientRect().height))
  expect(heights.length).toBeGreaterThan(4)
  expect(new Set(heights).size).toBe(1)
})

test('a marked figure ends where the other figures of its column end', async ({ page }) => {
  await open(page, 'high')
  const column = page
    .locator('.ui-panel', { has: page.getByRole('heading', { name: 'Atomare Gruppen' }) })
    .locator('tbody tr td:nth-child(9)')
  const badge = column.locator('.ui-badge').first()
  await badge.scrollIntoViewIfNeeded()
  const [cell, mark, inset] = await Promise.all([
    column.first().boundingBox(),
    badge.boundingBox(),
    column.first().evaluate((td) => Number.parseFloat(getComputedStyle(td).paddingRight)),
  ])
  expect((mark?.x ?? 0) + (mark?.width ?? 0)).toBeCloseTo((cell?.x ?? 0) + (cell?.width ?? 0) - inset, 0)
})

test('the names of the atomic groups take two lines at most at 1100 px, and no heading is cut off', async ({
  page,
}) => {
  const names = [
    'createPage',
    'updateTeam',
    'publishBlog',
    'restorePageTranslationFromTrash',
    'restoreTeamTranslationFromTrash',
    'restoreDepartmentsFromTrash',
    'rebuildReferences',
  ]
  await open(
    page,
    'high',
    1100,
    names.map((name) => ({ name, steps: ['content.update:pages'] })),
  )
  await quiet(page)
  const table = page
    .locator('.ui-panel', { has: page.getByRole('heading', { name: 'Atomare Gruppen' }) })
    .locator('table')
  const lines = await table.locator('tbody .insights-name').evaluateAll((all) =>
    all.map((name) => {
      const text = document.createRange()
      text.selectNodeContents(name)
      return new Set(Array.from(text.getClientRects(), (rect) => Math.round(rect.top))).size
    }),
  )
  expect(lines).toHaveLength(names.length)
  expect(Math.max(...lines)).toBeLessThanOrEqual(2)
  expect(
    await table
      .locator('thead th')
      .evaluateAll((heads) => heads.filter((head) => head.scrollWidth > head.clientWidth).length),
  ).toBe(0)
})

test('pointing at one curve names the value of that minute in all of them', async ({ page }) => {
  await open(page, 'normal')
  await quiet(page)
  const plots = page.locator('.ui-trend__plot')
  await plots.nth(1).scrollIntoViewIfNeeded()
  await plots.nth(1).hover()
  await expect(page.locator('.ui-trend__cursor')).toHaveCount(4)
  await expect(page.locator('.insights-load-curves__readout').first()).toHaveText(/^\d\d:\d\d · \d+ MB$/)
})

test('an answer the server cannot give is said above the figures, and the rest stays', async ({ page }) => {
  await page.route(LOAD, (route) =>
    route.fulfill({
      status: 500,
      json: {
        error: 'insightsLoad/insights.readLoad: unexpected TypeError',
        code: 'INTERNAL',
        retryable: false,
        runId: '7f3c2a10-5b1e-4f7e-9d15-0c6f1a2b3c4d',
        step: 'insights.readLoad',
      },
    }),
  )
  await page.goto('/admin/insights?tab=live')
  await expect(page.locator('.insights-live > .ui-alert--error')).toContainText(
    'Die Serverlast konnte nicht geladen werden.',
  )
  await expect(page.getByRole('heading', { name: 'Serverlast' })).toHaveCount(0)
  await expect(page.locator('.insights-live .ui-stat')).toHaveCount(7)
})

for (const width of [1440, 1100, 390]) {
  test(`the choices of the load stand in one line and nothing is wider than the page at ${width} px`, async ({
    page,
  }) => {
    await open(page, 'high', width)
    await quiet(page)
    const groups = page.locator('.ui-panel__aside .ui-btngroup')
    await expect(groups).toHaveCount(2)
    const [range, view] = await Promise.all([groups.nth(0).boundingBox(), groups.nth(1).boundingBox()])
    expect(range?.y).toBe(view?.y)
    expect(range?.height).toBe(view?.height)
    expect(
      await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth),
    ).toBeLessThanOrEqual(0)
    expect(
      await page.locator('.insights-live').evaluate((tab) => tab.scrollWidth - tab.clientWidth),
    ).toBeLessThanOrEqual(0)
  })
}
