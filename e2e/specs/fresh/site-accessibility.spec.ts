import { violations } from '../../support/axe.ts'
import { expect, test } from '../../support/fixtures.ts'

const PAGES = [
  { path: '/', locale: 'de', current: 'Start' },
  { path: '/ueber-uns', locale: 'de', current: 'Über uns' },
  { path: '/en/about', locale: 'en', current: 'About us' },
]

for (const colorScheme of ['light', 'dark'] as const) {
  test.describe(`the public site in the ${colorScheme} scheme`, () => {
    test.use({ colorScheme })

    for (const { path, locale, current } of PAGES) {
      test(`${path} has no WCAG 2.2 AA violation and keeps its landmarks, language and current navigation item`, async ({
        page,
      }) => {
        await page.goto(path)
        await expect(page.locator('main#site-main')).toHaveCount(1)
        await expect(page.locator('html')).toHaveAttribute('lang', locale)
        await expect(page.getByRole('navigation').first().locator("a[aria-current='page']")).toHaveText(current)
        expect(await violations(page)).toEqual([])
      })

      test(`${path} starts its tab order with the skip link to the main landmark, which has no WCAG 2.2 AA violation while focused`, async ({
        page,
      }) => {
        await page.goto(path)
        await page.keyboard.press('Tab')
        const skip = page.locator('a.site__skip')
        await expect(skip).toBeFocused()
        await expect(skip).toHaveAttribute('href', '#site-main')
        expect(await violations(page)).toEqual([])
      })
    }

    test('a missing page has no WCAG 2.2 AA violation, a language and one main landmark', async ({ page }) => {
      const response = await page.goto('/fehlt')
      expect(response?.status()).toBe(404)
      await expect(page.locator('main#site-main')).toHaveCount(1)
      await expect(page.locator('html')).toHaveAttribute('lang', 'de')
      expect(await violations(page)).toEqual([])
    })
  })
}
