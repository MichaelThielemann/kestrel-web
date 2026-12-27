import { ADMIN_STATE } from '../../support/env.ts'
import { expect, test } from '../../support/fixtures.ts'

test.use({ storageState: ADMIN_STATE })

test('the resized rail leaves a narrow window two thirds, steps on a click and keeps the search key at its edge', async ({
  page,
  context,
  baseURL,
}) => {
  await context.addCookies([{ name: 'kestrel-rail-width', value: '320', url: baseURL ?? '' }])
  await page.setViewportSize({ width: 1440, height: 800 })
  await page.goto('/admin/pages')
  const rail = page.locator('.admin__rail')
  const handle = page.getByRole('separator', { name: 'Breite der Navigation ändern' })
  const width = async (): Promise<number> => Math.round((await rail.boundingBox())?.width ?? 0)
  await expect.poll(width).toBe(320)

  const gap = await rail.evaluate(
    (aside) =>
      aside.getBoundingClientRect().right -
      (aside.querySelector('.admin-search-trigger__keys > *')?.getBoundingClientRect().right ?? 0),
  )
  expect(gap).toBeLessThanOrEqual(18)

  await page.setViewportSize({ width: 700, height: 800 })
  await expect.poll(width).toBe(233)
  expect((await context.cookies()).find((cookie) => cookie.name === 'kestrel-rail-width')?.value).toBe('320')
  await page.setViewportSize({ width: 1440, height: 800 })
  await expect.poll(width).toBe(320)

  await handle.click()
  await expect.poll(width).toBe(176)
  await handle.hover()
  await expect(page.getByRole('tooltip')).toContainText('Klick für die nächste')
  await handle.click()
  await expect.poll(width).toBe(208)
})
