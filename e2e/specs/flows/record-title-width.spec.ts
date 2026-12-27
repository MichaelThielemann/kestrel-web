import { idOf } from '../../support/api.ts'
import { ADMIN_STATE } from '../../support/env.ts'
import { expect, test } from '../../support/fixtures.ts'

test.use({ storageState: ADMIN_STATE })

const MEDIUM = 'Ein Seitentitel mittlerer Länge für die Kopfzeile'
const LONG =
  'Ein sehr, sehr langer Titel einer Seite, der in keine Kopfzeile passt und deshalb gekürzt werden muss, sonst bricht das Layout um '.repeat(
    2,
  )

async function openWithTitle(
  page: import('@playwright/test').Page,
  adminApi: import('../../support/api.ts').Api,
  title: string,
  slug: string,
) {
  const id = idOf(await adminApi.call('POST', '/pages', { locale: 'de', slug, title, status: 'draft' }))
  await page.goto(`/admin/pages/${id}?locale=de`)
  const heading = page.locator('.record-title__heading')
  await expect(heading).toHaveText(title)
  await expect(page.locator('.editor-status')).toBeVisible()
  return { id, heading }
}

const widths = (heading: import('@playwright/test').Locator) =>
  heading.evaluate((el) => ({ client: el.clientWidth, scroll: el.scrollWidth }))

test('the record title shows in full when it fits and takes the free width of the header when it does not', async ({
  page,
  adminApi,
}) => {
  await page.setViewportSize({ width: 1920, height: 1000 })
  const medium = await openWithTitle(page, adminApi, MEDIUM, 'titel-mittel')
  try {
    const fits = await widths(medium.heading)
    expect(fits.scroll).toBeLessThanOrEqual(fits.client)
  } finally {
    await adminApi.raw('DELETE', `/pages/${medium.id}`)
  }
  await page.setViewportSize({ width: 1440, height: 900 })
  const long = await openWithTitle(page, adminApi, LONG, 'titel-lang')
  try {
    const cut = await widths(long.heading)
    expect(cut.client).toBeGreaterThanOrEqual(90)
    expect(cut.scroll).toBeGreaterThan(cut.client)
    const title = await long.heading.boundingBox()
    const first = await page.locator('.record-actions .editor-status-pill').boundingBox()
    expect(title!.x + title!.width).toBeLessThanOrEqual(first!.x)
    expect(first!.x - (title!.x + title!.width)).toBeLessThan(48)
  } finally {
    await adminApi.raw('DELETE', `/pages/${long.id}`)
  }
})

test('at 1000 px a long title keeps at least twelve characters and the actions wrap below it before it shrinks further', async ({
  page,
  adminApi,
}) => {
  await page.setViewportSize({ width: 1000, height: 900 })
  const long = await openWithTitle(page, adminApi, LONG, 'titel-lang-1000')
  try {
    const cut = await widths(long.heading)
    expect(cut.client).toBeGreaterThanOrEqual(90)
    const save = await page.locator('.record-actions button[type=submit]').boundingBox()
    expect(save!.x + save!.width).toBeLessThanOrEqual(1000)
  } finally {
    await adminApi.raw('DELETE', `/pages/${long.id}`)
  }
})

test('a long title outside the editor is not capped', async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 })
  const name = '@kestrel/module-with-an-extraordinarily-long-package-name-for-the-title'
  await page.goto(`/admin/insights/modules/${encodeURIComponent(name)}`)
  const heading = page.locator('.record-title__heading')
  await expect(heading).toHaveText(name)
  await expect(page.locator('.record-title--fit')).toHaveCount(0)
  const outside = await widths(heading)
  expect(outside.client).toBeGreaterThan(90)
  expect(outside.scroll).toBeLessThanOrEqual(outside.client)
})

test('the language of a borrowed title sits right after the title', async ({ page, adminApi }) => {
  await page.setViewportSize({ width: 1440, height: 900 })
  const id = idOf(
    await adminApi.call('POST', '/pages', { locale: 'de', slug: 'ueber-uns-note', title: 'Über uns', status: 'draft' }),
  )
  try {
    await page.goto(`/admin/pages/${id}?locale=en`)
    const badge = page.locator('.record-title .title-locale')
    await expect(badge).toHaveText('DE')
    const heading = await page.locator('.record-title__heading').boundingBox()
    const badgeBox = await badge.boundingBox()
    expect(badgeBox!.x).toBeGreaterThanOrEqual(heading!.x + heading!.width)
    expect(badgeBox!.x - (heading!.x + heading!.width)).toBeLessThan(24)
  } finally {
    await adminApi.raw('DELETE', `/pages/${id}`)
  }
})

test('on a wide screen a long title keeps the status and the actions in its row', async ({ page, adminApi }) => {
  const long = await openWithTitle(page, adminApi, LONG, 'titel-lang-breit')
  try {
    for (const width of [1600, 1679, 1680, 1720]) {
      await page.setViewportSize({ width, height: 900 })
      await expect(page.locator('.editor-status').first()).toBeVisible()
      const title = await long.heading.boundingBox()
      const save = await page.locator('.record-actions button[type=submit]').boundingBox()
      expect(Math.abs(title!.y + title!.height / 2 - (save!.y + save!.height / 2)), `at ${width} px`).toBeLessThan(8)
    }
  } finally {
    await adminApi.raw('DELETE', `/pages/${long.id}`)
  }
})

test('the language of a borrowed title leaves the header as high as without it', async ({ page, adminApi }) => {
  const id = idOf(
    await adminApi.call('POST', '/pages', {
      locale: 'de',
      slug: 'kopfhoehe-note',
      title: 'Über uns und unsere Arbeit',
      status: 'draft',
    }),
  )
  try {
    for (const width of [1440, 1100, 390]) {
      await page.setViewportSize({ width, height: 900 })
      await page.goto(`/admin/pages/${id}?locale=de`)
      const head = page.locator('.admin-bar__head')
      await expect(head.locator('.record-title__heading')).toBeVisible()
      const plain = (await head.boundingBox())?.height
      await page.goto(`/admin/pages/${id}?locale=en`)
      await expect(page.locator('.record-title .title-locale')).toHaveText('DE')
      expect((await head.boundingBox())?.height, `at ${String(width)} px`).toBe(plain)
    }
  } finally {
    await adminApi.raw('DELETE', `/pages/${id}`)
  }
})
