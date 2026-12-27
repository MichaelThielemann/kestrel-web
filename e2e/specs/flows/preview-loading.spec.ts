import type { Page } from '@playwright/test'
import { idOf } from '../../support/api.ts'
import { ADMIN_STATE } from '../../support/env.ts'
import { expect, test } from '../../support/fixtures.ts'
import { readProbes } from '../../support/pixels.ts'

test.use({ storageState: ADMIN_STATE, colorScheme: 'dark' })

const BODY = [{ id: 'text', type: 'prose', props: { body: '<p>Ein Absatz</p>' } }]

async function slowPreview(page: Page, milliseconds: number): Promise<void> {
  await page.route('**/_preview/**', async (route) => {
    await new Promise((resolve) => setTimeout(resolve, milliseconds))
    await route.continue()
  })
}

async function brightest(page: Page): Promise<number> {
  const png = await page.locator('.block-preview__stage').screenshot()
  return Math.max(...(await readProbes(page, { png })).map((rgb) => Math.min(...rgb)))
}

test('paints no white frame while the preview page loads, and keeps the old one over a reload', async ({
  page,
  adminApi,
}) => {
  const id = idOf(
    await adminApi.call('POST', '/pages', {
      locale: 'de',
      slug: 'vorschauladen',
      title: 'Vorschauladen',
      status: 'draft',
      body: BODY,
    }),
  )
  try {
    await slowPreview(page, 2500)
    await page.goto(`/admin/pages/${id}?locale=de`)
    const viewport = page.locator('.block-preview__viewport')
    const frames = page.locator('.block-preview iframe')
    await expect(frames).toHaveCount(1)
    expect(await brightest(page)).toBeLessThan(80)
    await expect(viewport).toHaveAttribute('aria-busy', 'true')
    await expect(frames).toBeHidden()
    expect(await viewport.evaluate((element) => getComputedStyle(element).transitionDuration)).toBe('0s')
    await expect(frames).toBeVisible()
    await expect(viewport).toHaveAttribute('aria-busy', 'false')
    await expect(page.frameLocator('.block-preview iframe').getByText('Ein Absatz')).toBeVisible()

    await page.locator('.block-preview-bar').getByRole('button', { name: 'Vorschau neu laden' }).click()
    await expect(frames).toHaveCount(2)
    await expect(viewport).toHaveAttribute('aria-busy', 'true')
    await expect(frames.first()).toBeVisible()
    await expect(frames.last()).toBeHidden()
    await expect(page.frameLocator('.block-preview iframe >> nth=0').getByText('Ein Absatz')).toBeVisible()
    await expect(frames).toHaveCount(1)
    await expect(frames).toBeVisible()
    await expect(page.frameLocator('.block-preview iframe').getByText('Ein Absatz')).toBeVisible()
  } finally {
    await adminApi.raw('DELETE', `/pages/${id}`)
  }
})

test('shows a preview page that never reports ready, a failed one included', async ({ page, adminApi }) => {
  const id = idOf(
    await adminApi.call('POST', '/pages', {
      locale: 'de',
      slug: 'vorschaustumm',
      title: 'Vorschaustumm',
      status: 'draft',
      body: BODY,
    }),
  )
  try {
    await page.route('**/_preview/**', (route) =>
      route.fulfill({ status: 500, contentType: 'text/html', body: '<!doctype html><p>Fehlerseite</p>' }),
    )
    await page.goto(`/admin/pages/${id}?locale=de`)
    await expect(page.locator('.block-preview iframe')).toBeVisible()
    await expect(page.frameLocator('.block-preview iframe').getByText('Fehlerseite')).toBeVisible()
    await expect(page.locator('.block-preview__viewport')).toHaveAttribute('aria-busy', 'false')
  } finally {
    await adminApi.raw('DELETE', `/pages/${id}`)
  }
})
