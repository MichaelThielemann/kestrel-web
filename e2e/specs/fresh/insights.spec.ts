import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { ADMIN_STATE, REPO_ROOT } from '../../support/env.ts'
import { expect, test } from '../../support/fixtures.ts'
import { quiet } from '../../support/quiet.ts'

const bootstrapHash =
  /passwordHash:\s*"([^"]+)"/.exec(readFileSync(join(REPO_ROOT, 'playground', 'kestrel.config.ts'), 'utf8'))?.[1] ?? ''
const hashDigest = bootstrapHash.split('$').at(-1) ?? ''

test.use({ storageState: ADMIN_STATE })

test('insights shows no secret in the page or in any answer, marks preset values as preset defaults and builder options as set', async ({
  page,
}) => {
  expect(hashDigest.length).toBeGreaterThan(32)
  const bodies: Promise<string>[] = []
  page.on('response', (response) => {
    if (new URL(response.url()).pathname.startsWith('/api/')) bodies.push(response.text().catch(() => ''))
  })

  await page.goto('/admin/insights?tab=config')
  const row = page.getByRole('row', { name: /^authn\/multi bootstrap\.passwordHash\b/ })
  await expect(row).toBeVisible()
  await expect.soft(row.getByRole('cell', { name: 'geschwärzt' })).toHaveCount(1)
  await expect.soft(row.getByRole('cell', { name: 'nicht gesetzt' })).toBeVisible()
  await expect.soft(row.getByRole('cell', { name: 'Standard aktiv · Preset' })).toBeVisible()
  await expect
    .soft(
      page.getByRole('row', {
        name: /^authn\/multi sessionTtlSeconds integer 86400 nicht gesetzt Standard aktiv · Preset$/,
      }),
    )
    .toBeVisible()
  await expect.soft(page.getByRole('row', { name: /retentionDays integer kein Standard 365 OK$/ })).toBeVisible()

  expect.soft(await page.content()).not.toContain(hashDigest)

  await page.goto('/admin/insights/modules/authn/multi')
  await expect(page.getByRole('row', { name: /^bootstrap\.passwordHash\b/ })).toBeVisible()
  await quiet(page)

  const answers = await Promise.all(bodies)
  expect(answers.length).toBeGreaterThan(0)
  expect(answers.filter((answer) => answer.includes(hashDigest))).toEqual([])
  expect(await page.content()).not.toContain(hashDigest)
})

test('the insights config tab filters its one table by status, with the counts of the segments', async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 })
  await page.goto('/admin/insights?tab=config')
  const rows = page.locator('.insights-config-table tbody tr')
  await expect(rows.first()).toBeVisible()

  const segments = page.getByRole('group', { name: 'Nach Status filtern' }).getByRole('button')
  const counts = await segments.evaluateAll((items) =>
    items.map((item) => Number(item.querySelector('.ui-btngroup__count')?.textContent)),
  )
  expect(await rows.count()).toBe(counts[0])

  await segments.nth(2).click()
  expect(await rows.count()).toBe(counts[2])
  const statuses = await rows.locator('td:last-child').allTextContents()
  expect(statuses.every((text) => text.startsWith('Standard aktiv'))).toBe(true)
  await expect(page.locator('.insights-config-tab .insights-bar__count')).toHaveText(
    new RegExp(`^${counts[2]} von ${counts[0]} Variablen$`),
  )

  await segments.nth(3).click()
  expect(
    (await rows.locator('td:last-child').allTextContents()).every(
      (text) => text.startsWith('OK') || text.startsWith('Nicht gesetzt'),
    ),
  ).toBe(true)
})

test('the insights config tab fits 390 px without sideways scrolling and stacks its rows into labelled cards', async ({
  page,
}) => {
  await page.setViewportSize({ width: 390, height: 844 })
  await page.goto('/admin/insights?tab=config')
  const table = page.locator('.insights-config-table')
  await expect(table).toBeVisible()

  expect(await table.evaluate((element) => getComputedStyle(element).display)).toBe('block')
  const cell = table.locator('tbody td').nth(1)
  expect(await cell.getAttribute('data-label')).toBe('Schlüssel')
  const width = await page.evaluate(() => ({
    scroll: document.documentElement.scrollWidth,
    client: document.documentElement.clientWidth,
  }))
  expect(width.scroll).toBeLessThanOrEqual(width.client)
  const box = await table.boundingBox()
  expect((box?.x ?? 0) + (box?.width ?? 0)).toBeLessThanOrEqual(390)
})
