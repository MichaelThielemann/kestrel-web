import type { Locator, Page } from '@playwright/test'
import { idOf } from '../../support/api.ts'
import { ADMIN_STATE } from '../../support/env.ts'
import { expect, test } from '../../support/fixtures.ts'

test.use({ storageState: ADMIN_STATE })

const still = (page: Page) => page.addStyleTag({ content: '*, *::before, *::after { transition: none !important }' })

const token = (button: Locator, name: string) =>
  button.evaluate((element, property) => {
    const probe = document.createElement('span')
    probe.style.background = `var(${property})`
    element.parentElement?.append(probe)
    const colour = getComputedStyle(probe).backgroundColor
    probe.remove()
    return colour
  }, name)

const fill = (button: Locator) => button.evaluate((element) => getComputedStyle(element).backgroundColor)

const standsOut = (button: Locator) =>
  button.evaluate((element) => {
    const clear = 'rgba(0, 0, 0, 0)'
    let behind = element.parentElement
    while (behind && getComputedStyle(behind).backgroundColor === clear) behind = behind.parentElement
    const own = getComputedStyle(element).backgroundColor
    return own !== clear && behind !== null && own !== getComputedStyle(behind).backgroundColor
  })

async function hovered(page: Page, button: Locator): Promise<void> {
  await expect(button).toBeVisible()
  await still(page)
  await button.hover()
  expect(await standsOut(button)).toBe(true)
}

for (const scheme of ['light', 'dark'] as const) {
  test(`the icon button under the pointer stands out from its hovered row (${scheme})`, async ({ page, adminApi }) => {
    await page.emulateMedia({ colorScheme: scheme })
    const id = idOf(
      await adminApi.call('POST', '/pages', {
        locale: 'de',
        slug: `zeile-${scheme}`,
        title: `Zeile ${scheme}`,
        status: 'draft',
        body: [{ id: 'p1', type: 'prose', props: { body: '<p>Ein Absatz.</p>' } }],
      }),
    )
    try {
      await page.goto('/admin/system?tab=users')
      await hovered(page, page.getByRole('button', { name: 'Aktionen für editor' }))

      await page.goto('/admin/pages?locale=de')
      await page
        .getByRole('button', { name: 'Liste' })
        .or(page.getByRole('radio', { name: 'Liste' }))
        .first()
        .click()
      const edit = page.locator('tbody .ui-table__actions .ui-button--ghost').first()
      await hovered(page, edit)
      await page.locator('tbody tr').first().getByRole('checkbox').click()
      await hovered(page, edit)
      expect(await fill(edit)).toBe(await token(edit, '--k-accent-tint-active'))

      await page.goto(`/admin/pages/${id}?locale=de`)
      const row = page.locator('.block-tree__row:has(.block-tree__row-more)').first()
      const more = row.locator('.block-tree__row-more button')
      await row.hover()
      await hovered(page, more)
      await more.click()
      await expect(page.getByRole('menu')).toBeVisible()
      expect(await standsOut(more)).toBe(true)
      await page.keyboard.press('Escape')

      await page.locator('.block-tree').getByText('Fließtext', { exact: true }).first().click()
      await row.hover()
      await hovered(page, more)
      expect(await fill(more)).toBe(await token(more, '--k-accent-tint-active'))
    } finally {
      await adminApi.call('DELETE', `/pages/${id}`)
    }
  })
}

test('shows no row menu at rest, an open container included', async ({ page, adminApi }) => {
  const id = idOf(
    await adminApi.call('POST', '/pages', {
      locale: 'de',
      slug: 'zeile-ruhe',
      title: 'Zeile Ruhe',
      status: 'draft',
      body: [
        {
          id: 'c1',
          type: 'columns',
          props: {},
          slots: { left: [{ id: 'p3', type: 'prose', props: { body: '<p>Links.</p>' } }], right: [] },
        },
      ],
    }),
  )
  try {
    await page.goto(`/admin/pages/${id}?locale=de`)
    await expect(page.locator('.block-tree__toggle').first()).toHaveAttribute('aria-expanded', 'true')
    await page.mouse.move(1200, 700)
    const menus = page.locator('.block-tree__row-more')
    await expect(menus).toHaveCount(2)
    for (const menu of await menus.all()) await expect(menu).toHaveCSS('opacity', '0')
  } finally {
    await adminApi.call('DELETE', `/pages/${id}`)
  }
})
