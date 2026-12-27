import type { Page } from '@playwright/test'
import { SAVE_BUTTON } from '../../support/editor.ts'
import { ADMIN_STATE } from '../../support/env.ts'
import { expect, test } from '../../support/fixtures.ts'

test.use({ storageState: ADMIN_STATE })

const TABLIST = 'System-Bereiche'

async function visibleTabLefts(page: Page): Promise<Record<string, number>> {
  const lefts: Record<string, number> = {}
  for (const tab of await page.getByRole('tablist', { name: TABLIST }).getByRole('tab').all()) {
    const box = await tab.boundingBox()
    if (box !== null) lefts[(await tab.textContent()) ?? ''] = Math.round(box.x)
  }
  return lefts
}

async function open(page: Page, width: number, tab: string): Promise<void> {
  await page.setViewportSize({ width, height: 900 })
  await page.goto(`/admin/system?tab=${tab}`)
  await expect(
    page
      .getByRole('tab', { selected: true })
      .or(page.getByRole('button', { name: /^Weitere Bereiche/ }).and(page.locator('[data-current]'))),
  ).toBeVisible()
}

for (const width of [1440, 1280, 1100]) {
  test(`the System bar is one 44 px row and puts every tab in the same place whichever tab is open at ${width} px`, async ({
    page,
  }) => {
    await open(page, width, 'settings')
    const bar = page.locator('header.admin-bar')
    expect((await bar.boundingBox())?.height).toBe(44)
    const onSettings = await visibleTabLefts(page)
    expect(Object.keys(onSettings).length).toBeGreaterThan(width === 1100 ? 0 : 1)

    await open(page, width, 'users')
    expect((await bar.boundingBox())?.height).toBe(44)
    const onUsers = await visibleTabLefts(page)
    for (const [name, left] of Object.entries(onSettings)) {
      if (name in onUsers) expect(onUsers[name], name).toBe(left)
    }
    expect(Object.keys(onUsers).join()).toBe(Object.keys(onSettings).join())

    await open(page, width, 'images')
    expect((await bar.boundingBox())?.height).toBe(44)
    expect(Object.keys(await visibleTabLefts(page)).join()).toBe(Object.keys(onSettings).join())
  })
}

test('tabs that do not fit move into their own menu, whose entry shows the open tab', async ({ page }) => {
  await open(page, 1100, 'settings')
  const more = page.getByRole('button', { name: 'Weitere Bereiche', exact: true })
  await expect(more).toBeVisible()
  await expect(page.getByRole('tab', { name: 'Bilder', exact: true })).toHaveCount(0)

  await more.click()
  await page.getByRole('menuitemradio', { name: 'Bilder' }).click()
  await expect(page).toHaveURL(/tab=images/)
  const current = page.getByRole('button', { name: 'Weitere Bereiche: Bilder', exact: true })
  await expect(current).toBeVisible()
  await expect(current.locator('.ui-tabs__more-label')).toHaveText('Bilder')
  await expect(page.getByRole('tabpanel')).toBeVisible()

  await page.getByRole('button', { name: 'Weitere Bereiche: Bilder', exact: true }).click()
  await expect(page.getByRole('menuitemradio', { name: 'Bilder' })).toBeChecked()
})

test('the open tab has its line over its text and 10 px at both sides, in the row and in the menu entry', async ({
  page,
}) => {
  await open(page, 1440, 'users')
  const tab = await page.getByRole('tab', { selected: true }).evaluate((element) => {
    const text = document.createRange()
    text.selectNodeContents(element)
    const box = element.getBoundingClientRect()
    return {
      before: Math.round(text.getBoundingClientRect().left - box.left),
      after: Math.round(box.right - text.getBoundingClientRect().right),
    }
  })
  expect(tab).toEqual({ before: 10, after: 10 })

  await open(page, 1100, 'images')
  await expect(page.locator('[data-current] .ui-tabs__more-name')).toBeVisible()
  const entry = await page.locator('.ui-tabs__more-name').evaluate((element) => {
    const line = getComputedStyle(element, '::after')
    return { before: -Number.parseFloat(line.left), after: -Number.parseFloat(line.right) }
  })
  expect(entry).toEqual({ before: 10, after: 10 })
})

test('a tab row that stays in the row keeps its keyboard: arrows move, Tab reaches the menu entry', async ({
  page,
}) => {
  await open(page, 1280, 'settings')
  const tabs = page.getByRole('tablist', { name: TABLIST })
  await tabs.getByRole('tab', { selected: true }).focus()
  await page.keyboard.press('ArrowRight')
  await expect(tabs.getByRole('tab', { selected: true })).not.toHaveText('Einstellungen')
  await page.keyboard.press('Tab')
  await expect(page.getByRole('button', { name: /^Weitere Bereiche/ })).toBeFocused()
})

const STATUS = 'Statusdetails'

test('at 1800 px the bar holds undo, redo, the status and Speichern, with no menu', async ({ page }) => {
  await open(page, 1800, 'settings')
  const bar = page.locator('header.admin-bar')
  await expect(bar.getByRole('button', { name: 'Rückgängig' })).toBeVisible()
  await expect(bar.getByRole('button', { name: 'Wiederholen' })).toBeVisible()
  await expect(bar.getByRole('button', { name: STATUS, exact: true })).toBeVisible()
  await expect(bar.locator(SAVE_BUTTON)).toBeVisible()
  await expect(bar.getByRole('button', { name: 'Mehr Aktionen' })).toHaveCount(0)
  await expect(bar.getByRole('button', { name: 'Weitere Bereiche', exact: true })).toHaveCount(0)
})

for (const width of [1440, 1100]) {
  test(`at ${width} px undo and redo wait in the More menu while the status and Speichern stay in view`, async ({
    page,
  }) => {
    await open(page, width, 'settings')
    const bar = page.locator('header.admin-bar')
    await expect(bar.getByRole('button', { name: STATUS, exact: true })).toBeVisible()
    await expect(bar.locator(SAVE_BUTTON)).toBeVisible()
    await expect(bar.getByRole('button', { name: 'Rückgängig' })).toHaveCount(0)
    await expect(bar.getByRole('button', { name: 'Wiederholen' })).toHaveCount(0)
    await expect(bar.getByRole('button', { name: 'Weitere Bereiche', exact: true })).toHaveCount(width === 1100 ? 1 : 0)

    const more = bar.getByRole('button', { name: 'Mehr Aktionen' })
    await expect(more).toBeDisabled()
    await page.getByRole('textbox', { name: 'Website-Beschreibung', exact: true }).fill('Beschreibung für das Menü')
    await expect(more).toBeEnabled()
    await more.click()
    await expect(page.getByRole('menuitem')).toHaveText(['Rückgängig', 'Wiederholen'])
    await expect(page.getByRole('menuitem', { name: 'Rückgängig' })).toBeEnabled()
    await expect(page.getByRole('menuitem', { name: 'Wiederholen' })).toBeDisabled()
  })
}

test('the save button in the bar saves, and it and undo in the More menu follow the edit', async ({ page }) => {
  await open(page, 1440, 'settings')
  const bar = page.locator('header.admin-bar')
  const save = bar.locator(SAVE_BUTTON)
  await expect(save).toHaveText('Gespeichert')
  await expect(save).toBeDisabled()
  const description = page.getByRole('textbox', { name: 'Website-Beschreibung', exact: true })
  await description.fill('Beschreibung aus der Leiste')
  await expect(save).toHaveText('Speichern')
  await expect(save).toBeEnabled()
  await bar.getByRole('button', { name: 'Mehr Aktionen' }).click()
  await expect(page.getByRole('menuitem', { name: 'Rückgängig' })).toBeEnabled()
  await page.keyboard.press('Escape')

  await save.click()
  await expect(save).toHaveText('Gespeichert')
  await expect(save).toBeDisabled()
  await expect(save).toBeFocused()
  await description.fill('')
  await save.click()
  await expect(save).toHaveText('Gespeichert')
  await expect(description).toHaveValue('')
})

for (const width of [1800, 1440, 1100, 760]) {
  test(`Benutzer anlegen stays in the bar at ${width} px, without a More menu`, async ({ page }) => {
    await open(page, width, 'users')
    const bar = page.locator('header.admin-bar')
    await expect(bar.getByRole('button', { name: 'Benutzer anlegen' })).toBeVisible()
    await expect(bar.getByRole('button', { name: 'Mehr Aktionen' })).toHaveCount(0)
    await bar.getByRole('button', { name: 'Benutzer anlegen' }).click()
    await expect(page.getByRole('dialog', { name: 'Benutzer anlegen' })).toBeVisible()
  })
}

test('the menu button keeps its whole name while a tab of the row is marked', async ({ page }) => {
  await page.route(
    (url) => url.pathname.includes('publish-status/pages'),
    async (route) => {
      const response = await route.fetch()
      const body: unknown = await response.json()
      await route.fulfill({
        response,
        json: {
          ...(typeof body === 'object' ? body : {}),
          stale: 4,
          failed: 2,
          failures: { total: 2, retrying: 0, withoutType: 0 },
        },
      })
    },
  )
  await open(page, 1600, 'delivery')
  await expect(page.locator('.ui-tabs__mark').first()).toBeVisible()
  const label = page.locator('.ui-tabs__more-label')
  for (let width = 1600; width >= 1100; width -= 12) {
    await page.setViewportSize({ width, height: 900 })
    await page.evaluate(() => new Promise((done) => requestAnimationFrame(() => requestAnimationFrame(done))))
    if (!(await label.isVisible())) continue
    await expect.poll(() => label.evaluate((el) => el.scrollWidth - el.clientWidth), { message: `${width}` }).toBe(0)
  }
})
