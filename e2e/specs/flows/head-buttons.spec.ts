import { idOf } from '../../support/api.ts'
import { ADMIN_STATE } from '../../support/env.ts'
import { expect, test } from '../../support/fixtures.ts'

test.use({ storageState: ADMIN_STATE })

test('the buttons with a label in the head of a list and of System are 30 px tall', async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 800 })
  for (const path of ['/admin/pages', '/admin/blog', '/admin/system?tab=users', '/admin/system']) {
    await page.goto(path)
    const buttons = page.locator('main header.admin-bar').first().locator('.admin-bar__actions .ui-button--primary')
    await expect(buttons.first(), path).toBeVisible()
    await expect
      .poll(
        async () =>
          buttons.evaluateAll((all) =>
            all.map((button) => button.getBoundingClientRect().height).filter((height) => height > 1),
          ),
        { message: path },
      )
      .toEqual([30])
  }
})

test('the page tree keeps every row action inside the table between a phone and a tablet', async ({
  page,
  adminApi,
}) => {
  const title = 'Barrierefreiheitserklärung der Wohnungsbaugenossenschaft'
  const id = idOf(
    await adminApi.call('POST', '/pages', {
      locale: 'de',
      slug: `barrierefreiheitserklaerung-${Date.now()}`,
      title,
      status: 'draft',
      body: [],
    }),
  )
  await page.setViewportSize({ width: 641, height: 800 })
  await page.goto('/admin/pages')
  await expect(page.locator('.collection-tree').getByRole('link', { name: title }).first(), id).toBeVisible()
  for (const width of [641, 670, 700, 768]) {
    await page.setViewportSize({ width, height: 800 })
    await expect(async () => {
      const beyond = await page.locator('.collection-tree').evaluate((tree) => {
        const edge = tree.getBoundingClientRect().left + tree.clientWidth
        return Array.from(tree.querySelectorAll('.collection-tree__actions :is(a, button)'), (control) =>
          control.getBoundingClientRect(),
        ).filter((box) => box.width > 1 && box.right > edge + 0.5).length
      })
      expect(beyond, `row actions beyond the table at ${width} px`).toBe(0)
    }).toPass({ timeout: 5_000 })
  }
})
