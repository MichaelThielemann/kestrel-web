import type { Page } from '@playwright/test'
import { idOf } from '../../support/api.ts'
import { ADMIN_STATE, BASE_URL } from '../../support/env.ts'
import { expect, test } from '../../support/fixtures.ts'

test.use({ storageState: ADMIN_STATE })

const innerWidth = (page: Page): Promise<number> =>
  page
    .frameLocator('.block-preview iframe')
    .locator('html')
    .evaluate(() => window.innerWidth)

test('sets the width of the preview by hand, keeps it over a reload and returns to the fit', async ({
  page,
  adminApi,
}) => {
  const id = idOf(
    await adminApi.call('POST', '/pages', {
      locale: 'de',
      slug: 'vorschaubreite',
      title: 'Vorschaubreite',
      status: 'draft',
    }),
  )
  try {
    await page.goto(`/admin/pages/${id}?locale=de`)
    const bar = page.locator('.block-preview-bar')
    const byWidth = bar.getByRole('button', { name: /^Breite einstellen, \d+ px$/ })
    const field = bar.getByRole('spinbutton', { name: 'Breite' })
    const sizes = bar.getByRole('group', { name: 'Vorschau-Größe' })
    await expect(byWidth).toBeVisible()
    const shown = Number((await byWidth.innerText()).replace(' px', ''))

    await byWidth.click()
    await expect(field).toBeFocused()
    await expect(field).toHaveValue(String(shown))
    await page.keyboard.type('900')
    await page.keyboard.press('Tab')
    await expect.poll(() => innerWidth(page)).toBe(900)
    await page.reload()
    await expect(field).toHaveValue('900')
    await expect.poll(() => innerWidth(page)).toBe(900)

    await sizes.getByRole('button', { name: 'Desktop' }).click()
    await expect(field).toHaveCount(0)
    await expect.poll(() => innerWidth(page)).toBe(1280)
    await sizes.getByRole('button', { name: 'Frei' }).click()
    await expect(sizes.getByRole('button', { name: 'Frei' })).toBeFocused()
    await expect(field).toHaveValue('1280')
    await field.fill('700')
    await field.press('Enter')
    await expect.poll(() => innerWidth(page)).toBe(700)
    await page.reload()
    await expect(field).toHaveValue('700')
    await expect.poll(() => innerWidth(page)).toBe(700)

    await sizes.getByRole('button', { name: 'Desktop' }).click()
    await bar.getByRole('button', { name: 'An Breite anpassen' }).click()
    await expect(field).toHaveCount(0)
    await expect(byWidth).toHaveText(`${shown} px`)
    await expect.poll(() => innerWidth(page)).toBe(shown)
  } finally {
    await adminApi.raw('DELETE', `/pages/${id}`)
  }
})

test('keeps the parts of the preview bar apart and inside the window', async ({ page, adminApi, context }) => {
  const id = idOf(
    await adminApi.call('POST', '/pages', {
      locale: 'de',
      slug: 'leistenabstand',
      title: 'Leistenabstand',
      status: 'draft',
    }),
  )
  try {
    const found: Record<string, { overflow: number; apart: boolean }> = {}
    const expected: typeof found = {}
    for (const lang of ['de', 'en', 'fr']) {
      await context.addCookies([{ name: 'kestrel-admin-lang', value: lang, url: BASE_URL }])
      for (const mode of ['fit', 'free']) {
        await page.setViewportSize({ width: 1440, height: 900 })
        await page.goto(`/admin/pages/${id}?locale=de`)
        const items = page.locator('.block-preview-bar .ui-btngroup__item')
        await expect(items).toHaveCount(4)
        if (mode === 'free') await items.nth(3).click()
        else await page.locator('.block-preview-bar__tools button').first().click()
        for (const width of [1440, 1280, 1100, 390, 320]) {
          await page.setViewportSize({ width, height: 900 })
          const show = page.locator('.editor3__preview-toggle')
          if ((await show.isVisible()) && (await show.getAttribute('aria-expanded')) === 'false') await show.click()
          await expect(items.first()).toBeVisible()
          found[`${lang} ${mode} ${width}`] = await page.locator('.block-preview-bar').evaluate((bar) => {
            const boxes = [
              ...bar.querySelectorAll(
                '.ui-btngroup, .block-preview-bar__size, .block-preview-bar__dims > *, .block-preview-bar__tools',
              ),
            ].map((part) => part.getBoundingClientRect())
            const apart = boxes.every((a, i) =>
              boxes.every(
                (b, j) =>
                  i >= j ||
                  a.bottom <= b.top ||
                  b.bottom <= a.top ||
                  Math.max(a.left, b.left) - Math.min(a.right, b.right) >= 7.5,
              ),
            )
            const right = Math.max(...boxes.map((box) => box.right)) - bar.getBoundingClientRect().right
            return {
              overflow: Math.max(0, Math.ceil(right), document.documentElement.scrollWidth - window.innerWidth),
              apart,
            }
          })
          expected[`${lang} ${mode} ${width}`] = { overflow: 0, apart: true }
        }
      }
    }
    expect(found).toEqual(expected)
  } finally {
    await adminApi.raw('DELETE', `/pages/${id}`)
  }
})

test('lays out the preview bar at every width without overlapping, cutting or wrapping a group', async ({
  page,
  adminApi,
  context,
}) => {
  test.slow()
  const id = idOf(
    await adminApi.call('POST', '/pages', {
      locale: 'de',
      slug: 'leistenbreiten',
      title: 'Leistenbreiten',
      status: 'draft',
    }),
  )
  try {
    const found: Record<string, string> = {}
    const expected: typeof found = {}
    for (const lang of ['de', 'en']) {
      await context.addCookies([{ name: 'kestrel-admin-lang', value: lang, url: BASE_URL }])
      await page.goto(`/admin/pages/${id}?locale=de`)
      const items = page.locator('.block-preview-bar .ui-btngroup__item')
      await expect(items).toHaveCount(4)
      for (const mode of [0, 1, 2, 3]) {
        await items.nth(mode).click()
        await expect(items.nth(mode)).toHaveAttribute('aria-pressed', 'true')
        found[`${lang} ${mode}`] = await page.locator('.block-preview-bar').evaluate((bar) => {
          const scale = bar.querySelector('.block-preview-bar__scale')?.lastChild
          if (scale) scale.textContent = '100 %'
          const bad: string[] = []
          bar.style.alignSelf = 'flex-start'
          for (let width = 280; width <= 760; width += 1) {
            bar.style.width = `${width}px`
            const outer = bar.getBoundingClientRect()
            const parts = [
              ...bar.querySelectorAll(
                '.ui-btngroup__item, .block-preview-bar__size > *, .block-preview-bar__dims > *, .block-preview-bar__tools > *',
              ),
            ]
            const boxes = parts.map((part) => part.getBoundingClientRect()).filter((box) => box.width > 0)
            const overlaps = boxes.some((a, i) =>
              boxes.some(
                (b, j) =>
                  i < j &&
                  Math.min(a.bottom, b.bottom) - Math.max(a.top, b.top) > 0.5 &&
                  Math.min(a.right, b.right) - Math.max(a.left, b.left) > 0.5,
              ),
            )
            const cut =
              boxes.some((box) => box.left < outer.left - 0.5 || box.right > outer.right + 0.5) ||
              parts.some((part) => part instanceof HTMLButtonElement && part.scrollWidth > part.clientWidth + 1)
            const wrapped = [
              '.ui-btngroup__item',
              '.block-preview-bar__size > *',
              '.block-preview-bar__dims > *',
              '.block-preview-bar__tools > *',
            ].some((group) => {
              const middles = [...bar.querySelectorAll(group)]
                .map((part) => part.getBoundingClientRect())
                .map((box) => (box.top + box.bottom) / 2)
              return middles.length > 0 && Math.max(...middles) - Math.min(...middles) > 2
            })
            if (overlaps || cut || wrapped)
              bad.push(`${width}${overlaps ? ' overlaps' : ''}${cut ? ' cut' : ''}${wrapped ? ' wrapped' : ''}`)
          }
          bar.style.width = ''
          bar.style.alignSelf = ''
          return bad.slice(0, 8).join(', ')
        })
        expected[`${lang} ${mode}`] = ''
      }
    }
    expect(found).toEqual(expected)
  } finally {
    await adminApi.raw('DELETE', `/pages/${id}`)
  }
})

test('shows the width as far from the size buttons as their focus ring needs, and leaves no empty row', async ({
  page,
  adminApi,
}) => {
  const id = idOf(
    await adminApi.call('POST', '/pages', { locale: 'de', slug: 'leistenluft', title: 'Leistenluft', status: 'draft' }),
  )
  try {
    const found: Record<number, { beside: number; before: number; above: number; below: number }> = {}
    for (const width of [1440, 390]) {
      await page.setViewportSize({ width, height: 900 })
      await page.goto(`/admin/pages/${id}?locale=de`)
      const show = page.locator('.editor3__preview-toggle')
      await expect(page.locator('.editor3__preview')).toBeVisible()
      if (width === 390) await show.click()
      await expect(page.locator('.block-preview-bar__size button')).toBeVisible()
      found[width] = await page.locator('.block-preview-bar').evaluate((bar) => {
        const box = (selector: string) => bar.querySelector(selector)!.getBoundingClientRect()
        const outer = bar.getBoundingClientRect()
        const button = box('.block-preview-bar__size button')
        const group = box('.ui-btngroup')
        const oneRow = button.top < group.bottom
        return {
          beside: Math.round(button.left - (oneRow ? group.right : group.left)),
          before: Math.round(box('.block-preview-bar__dot').left - button.right),
          above: Math.round(group.top - outer.top),
          below: Math.round(outer.bottom - Math.max(button.bottom, box('.block-preview-bar__tools').bottom)),
        }
      })
    }
    expect(found[1440]).toMatchObject({ beside: 8, before: 8 })
    expect(found[390]).toMatchObject({ beside: 0, before: 8 })
    expect(found[390]!.below).toBe(found[390]!.above)
  } finally {
    await adminApi.raw('DELETE', `/pages/${id}`)
  }
})
