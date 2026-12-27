import { ADMIN_STATE, VISUAL_IMAGE } from '../../support/env.ts'
import { expect, test } from '../../support/fixtures.ts'

const SETUPS = [
  { name: 'desktop-light', width: 1440, height: 900, scheme: 'light' as const },
  { name: 'desktop-dark', width: 1440, height: 900, scheme: 'dark' as const },
  { name: 'phone-light', width: 390, height: 844, scheme: 'light' as const },
  { name: 'phone-dark', width: 390, height: 844, scheme: 'dark' as const },
]

test.skip(
  process.env.KESTREL_E2E_VISUAL !== '1',
  `screenshots are compared only inside ${VISUAL_IMAGE}; run pnpm test:e2e:visual`,
)

for (const setup of SETUPS) {
  test.describe(`moving several files, ${setup.name}`, () => {
    test.use({
      storageState: ADMIN_STATE,
      colorScheme: setup.scheme,
      viewport: { width: setup.width, height: setup.height },
    })

    test('names the file that failed over the library without the one that moved', async ({ page, seed, adminApi }) => {
      let patches = 0
      await page.route(/\/api\/media\/[0-9a-f-]+$/, (route) => {
        if (route.request().method() !== 'PATCH') return route.fallback()
        patches += 1
        return patches === 1
          ? route.fallback()
          : route.fulfill({
              status: 409,
              json: {
                error: 'file name taken',
                code: 'CONFLICT',
                retryable: false,
                step: 'media.move',
                details: { reason: 'name-taken' },
              },
            })
      })
      try {
        await page.goto('/admin/media')
        await page.getByRole('checkbox', { name: 'Frei-eins.png auswählen' }).check()
        await page.getByRole('checkbox', { name: 'Frei-zwei.png auswählen' }).check()
        await page.locator(`[data-test="file-${seed.fileFree}"]`).dragTo(page.locator('[data-test="folder-Entwuerfe"]'))
        const result = page.getByRole('dialog', { name: /^Dateien nach „Entwuerfe“ verschieben/ })
        await expect(result.getByRole('link', { name: 'Frei-eins.png' })).toBeVisible()
        await expect(page.locator(`[data-test="file-${seed.fileFreeToo}"]`)).toHaveCount(0)
        await expect(page.locator(`[data-test="file-${seed.fileFree}"]`)).toHaveCount(1)
        await expect(page).toHaveScreenshot(`library-${setup.name}.png`, {
          mask: [page.locator('.media-detail__facts')],
        })
      } finally {
        for (const id of [seed.fileFree, seed.fileFreeToo]) await adminApi.call('PATCH', `/media/${id}`, { folder: '' })
      }
    })
  })
}
