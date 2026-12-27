import type { Locator, Page, Route } from '@playwright/test'
import { idOf } from '../../support/api.ts'
import { ADMIN_STATE } from '../../support/env.ts'
import { expect, test } from '../../support/fixtures.ts'
import { gradientPng } from '../../support/png.ts'
import { purgeTrashed } from '../../support/trash.ts'

test.use({ storageState: ADMIN_STATE })

const refuse = (route: Route) =>
  route.fulfill({
    status: 400,
    json: { error: 'media/default: the picture store refuses this file', code: 'VALIDATION', retryable: false },
  })

const centre = (locator: Locator) =>
  locator.evaluate((element) => {
    const box = element.getBoundingClientRect()
    return box.top + box.height / 2
  })

const lineCentre = (locator: Locator) =>
  locator.evaluate((element) => {
    const text = [...element.childNodes].find(
      (node) => node.nodeType === Node.TEXT_NODE && node.textContent!.trim() !== '',
    )!
    const range = element.ownerDocument.createRange()
    range.selectNodeContents(text)
    const box = range.getClientRects()[0]!
    return box.top + box.height / 2
  })

test('the error id and a short server message share the centre line of their copy buttons', async ({
  page,
  adminApi,
}) => {
  const stamp = Date.now()
  const id = idOf(
    await adminApi.call('POST', '/pages', {
      locale: 'de',
      slug: `aligned-${stamp}`,
      title: 'Ausgerichtet',
      status: 'draft',
      body: [],
    }),
  )
  await adminApi.raw('DELETE', `/pages/${id}`)
  await page.route(
    (url) => url.pathname.endsWith('/restore'),
    (route) => refuse(route),
  )
  await page.goto('/admin/pages?locale=de&trash=1')
  await page.getByRole('checkbox', { name: 'Ausgerichtet auswählen' }).first().check()
  await page.getByRole('button', { name: 'Wiederherstellen', exact: true }).click()
  const dialog = page.getByRole('dialog', { name: 'Es wurde nichts wiederhergestellt' })

  const title = dialog.locator('.ui-progress-row__title')
  expect(
    await title.evaluate(
      (element) =>
        element.getBoundingClientRect().top - element.closest('.ui-progress-row__body')!.getBoundingClientRect().top,
    ),
  ).toBeLessThanOrEqual(1)

  const part = dialog.locator('.ui-message-lines__part--id')
  expect(Math.abs((await lineCentre(part)) - (await centre(part.getByRole('button'))))).toBeLessThanOrEqual(0.5)

  const summary = dialog.locator('.server-message summary')
  const [above, below] = [(await summary.boundingBox())!, (await part.getByRole('button').boundingBox())!]
  expect(below.y - (above.y + above.height)).toBeGreaterThanOrEqual(0)

  await dialog.getByText('Meldung des Servers').click()
  const box = dialog.locator('.ui-copy-box')
  await expect(box).toBeVisible()
  expect(
    Math.abs((await lineCentre(box.locator('.ui-copy-box__text'))) - (await centre(box.getByRole('button')))),
  ).toBeLessThanOrEqual(0.5)
  await purgeTrashed(adminApi, [id])
})

async function refusedUpload(page: Page): Promise<Locator> {
  await page.route(
    (url) => url.pathname === '/api/media',
    (route) => (route.request().method() === 'POST' ? refuse(route) : route.fallback()),
  )
  await page.goto('/admin/media')
  const chooser = page.waitForEvent('filechooser')
  await page.getByRole('button', { name: 'Hochladen' }).click()
  await (
    await chooser
  ).setFiles({
    name: 'aligned.png',
    mimeType: 'image/png',
    buffer: gradientPng(300, 200, [200, 60, 60], [60, 60, 200]),
  })
  await page.getByRole('dialog', { name: 'Dateien hochladen' }).getByRole('button', { name: '1 hochladen' }).click()
  const row = page.locator('.media-upload-row', { hasText: 'Ursache unbekannt' })
  await expect(row).toBeVisible()
  return row
}

test('picture, state and buttons of a row stay at the line of its name when the message below it grows', async ({
  page,
}) => {
  const row = await refusedUpload(page)

  const title = await centre(row.locator('.ui-progress-row__title'))
  for (const part of ['.ui-progress-row__leading', '.ui-progress-row__status', '.ui-progress-row__actions button']) {
    expect(Math.abs((await centre(row.locator(part).first())) - title), part).toBeLessThanOrEqual(1)
  }
})

for (const width of [1440, 390]) {
  test(`the state of a row stands at its name, above a message as wide as the row (${width}px)`, async ({ page }) => {
    await page.setViewportSize({ width, height: 900 })
    const row = await refusedUpload(page)

    const edges = (selector: string) =>
      row
        .locator(selector)
        .first()
        .evaluate((element) => {
          const { top, right, bottom } = element.getBoundingClientRect()
          return { top, right, bottom }
        })
    const body = await edges('.ui-progress-row__body')
    const status = await edges('.ui-progress-row__status')
    const message = await edges('.ui-progress-row__message')
    expect(status.bottom).toBeLessThanOrEqual(message.top + 0.5)
    expect(Math.abs(message.right - body.right)).toBeLessThanOrEqual(1)
  })
}

test('the notices above a list of rows keep their distance to the line below them', async ({ page }) => {
  await page.goto('/admin/system?tab=redirects')
  await expect(page.locator('.editor__notices')).toHaveCSS('padding-bottom', '8px')
})
