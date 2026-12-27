import type { Page } from '@playwright/test'
import { idOf, type Api } from '../../support/api.ts'
import { ADMIN_STATE } from '../../support/env.ts'
import { expect, test } from '../../support/fixtures.ts'
import { gradientPng } from '../../support/png.ts'
import { BAR, LIST, TRASH, tick, withRows } from '../../support/selection.ts'
import { purgeTrashed } from '../../support/trash.ts'

test.use({ storageState: ADMIN_STATE })

const MEDIA_TRASH = { url: '/admin/media?trash=1', rows: '.media-trash-table tbody tr' }

async function withTrashedFiles(api: Api, run: () => Promise<void>): Promise<void> {
  const ids: string[] = []
  try {
    for (const n of [1, 2])
      ids.push(
        idOf(
          await api.upload(
            `weg-${Date.now().toString(36)}-${n}.png`,
            gradientPng(80, 60, [40, 100, 60], [200, 220, 90]),
          ),
        ),
      )
    await api.call('POST', '/media/trash', { ids })
    await run()
  } finally {
    await api.raw('POST', '/media/trash/purge', { ids })
  }
}

for (const [name, view, confirm] of [
  ['list', LIST, 'Löschen'],
  ['trash', TRASH, 'Endgültig löschen'],
] as const) {
  test(`after clearing and after deleting, the ${name} puts focus on a row`, async ({ page, adminApi }) => {
    await withRows(adminApi, async () => {
      await page.setViewportSize({ width: 1440, height: 800 })
      await page.goto(view.url)
      const boxes = page.locator(view.rows).getByRole('checkbox')
      await boxes.nth(1).check()
      await boxes.nth(0).check()
      await page.locator(`${BAR} .ui-bulkbar__clear`).click()
      await expect(page.locator(BAR)).toBeHidden()
      await expect(boxes.nth(0)).toBeFocused()

      await boxes.nth(0).check()
      await boxes.nth(1).check()
      await page.keyboard.press('Tab')
      const [gone, after] = [
        await boxes.nth(1).getAttribute('aria-label'),
        await boxes.nth(2).getAttribute('aria-label'),
      ]
      await page.locator(BAR).getByRole('button', { name: confirm }).click()
      await page
        .getByRole('dialog')
        .getByRole('button', { name: /löschen( \(2\))?$/i })
        .click()
      await expect(page.getByRole('checkbox', { name: gone ?? '', exact: true })).toHaveCount(0)
      await expect(page.getByRole('checkbox', { name: after ?? '', exact: true })).toBeFocused()
    })
  })
}

for (const width of [1440, 390]) {
  test(`after deleting a row of the page tree at ${width}, focus goes to the next row`, async ({ page, adminApi }) => {
    const slug = `baum-${Date.now().toString(36)}-${width}`
    const made: string[] = []
    try {
      for (const n of [1, 2, 3])
        made.push(
          idOf(
            await adminApi.call('POST', '/pages', {
              locale: 'de',
              slug: `${slug}-${n}`,
              title: `Baum ${slug}-${n}`,
              status: 'draft',
              body: [],
            }),
          ),
        )
      await page.setViewportSize({ width, height: 800 })
      await page.goto('/admin/pages?locale=de')
      const rows = page.locator('.collection-tree__grid tbody tr')
      const row = rows.filter({ hasText: `Baum ${slug}-2` })
      await expect(row).toBeVisible()
      const titles = (await rows.locator('.collection-tree__label').allTextContents()).map((title) => title.trim())
      const next = titles[titles.indexOf(`Baum ${slug}-2`) + 1]
      if (width === 390) {
        await row.locator('.collection-tree__actions button').last().click()
        await page.getByRole('menuitem', { name: 'Löschen' }).click()
      } else await row.getByRole('button', { name: /löschen$/i }).click()
      await page.getByRole('dialog').getByRole('button', { name: 'Löschen', exact: true }).click()
      await expect(row).toHaveCount(0)
      await expect(
        next === undefined ? page.locator('.admin-bar__title') : rows.filter({ hasText: next }),
      ).toBeFocused()
    } finally {
      for (const id of made) await adminApi.raw('DELETE', `/pages/${id}`)
      await purgeTrashed(adminApi, made)
    }
  })
}

for (const [name, view] of [
  ['list', LIST],
  ['trash', TRASH],
] as const) {
  test(`clearing a select-all of the ${name} puts focus on its box without scrolling`, async ({ page, adminApi }) => {
    await withRows(adminApi, async () => {
      await page.setViewportSize({ width: 1440, height: 420 })
      await page.goto(view.url)
      const all = page.locator('thead').getByRole('checkbox')
      await all.check()
      const scrolled = () =>
        page.evaluate(() =>
          Array.from(document.querySelectorAll('main, main *'), (node) => node.scrollTop).reduce(
            (sum, top) => sum + top,
            0,
          ),
        )
      const before = await scrolled()
      await page.locator(`${BAR} .ui-bulkbar__clear`).click()
      await expect(all).toBeFocused()
      expect(await scrolled()).toBe(before)
    })
  })
}

async function holdEnterUntilAsked(page: Page, destructive: string): Promise<void> {
  const frames = () =>
    page.evaluate(() => new Promise((done) => requestAnimationFrame(() => requestAnimationFrame(done))))
  await page.locator(BAR).getByRole('button', { name: destructive }).focus()
  await page.keyboard.down('Enter')
  await expect(page.getByRole('dialog').locator(':focus')).toHaveCount(1)
  for (let n = 0; n < 4; n += 1) {
    await page.keyboard.down('Enter')
    await frames()
  }
  await page.keyboard.up('Enter')
}

for (const [name, view, destructive] of [
  ['list', LIST, 'Löschen'],
  ['trash', TRASH, 'Endgültig löschen'],
] as const) {
  test(`a held Enter on the destructive action of the ${name} leaves no dialog open and removes nothing`, async ({
    page,
    adminApi,
  }) => {
    await withRows(adminApi, async () => {
      await tick(page, view)
      const rows = await page.locator(view.rows).count()
      await holdEnterUntilAsked(page, destructive)
      await expect(page.getByRole('dialog')).toBeHidden()
      await expect(page.locator(view.rows)).toHaveCount(rows)
    })
  })
}

test('a held Enter on the destructive action of the media trash leaves no dialog open and removes nothing', async ({
  page,
  adminApi,
}) => {
  await withTrashedFiles(adminApi, async () => {
    await tick(page, MEDIA_TRASH)
    const rows = await page.locator(MEDIA_TRASH.rows).count()
    await holdEnterUntilAsked(page, 'Endgültig löschen')
    await expect(page.getByRole('dialog')).toBeHidden()
    await expect(page.locator(MEDIA_TRASH.rows)).toHaveCount(rows)
  })
})

test('Escape clears the selection of the list, but not from the search field or an open menu', async ({
  page,
  adminApi,
}) => {
  await withRows(adminApi, async () => {
    await tick(page, LIST)
    const clear = page.locator(`${BAR} .ui-bulkbar__clear`)
    await expect(clear).toHaveAccessibleName('Auswahl aufheben')
    await expect(clear).toHaveAttribute('aria-keyshortcuts', 'Escape')
    await page.locator('.list-bar__search input').focus()
    await page.keyboard.press('Escape')
    await expect(page.locator(BAR)).toBeVisible()
    await page.locator(BAR).getByRole('button', { name: 'Löschen' }).click()
    await expect(page.getByRole('dialog')).toBeVisible()
    await page.keyboard.press('Escape')
    await expect(page.getByRole('dialog')).toHaveCount(0)
    await expect(page.locator(BAR)).toBeVisible()
    const box = page.locator(LIST.rows).first().getByRole('checkbox')
    await box.focus()
    await page.keyboard.press('Escape')
    await expect(page.locator(BAR)).toBeHidden()
    await expect(box).toBeFocused()
  })
})

test('after a failed delete, focus is back on the button that was pressed', async ({ page, adminApi }) => {
  await withRows(adminApi, async () => {
    await tick(page, LIST)
    await page.route(
      (url) => /\/api\/blog\/[^/]+$/.test(url.pathname),
      (route) =>
        route.request().method() === 'DELETE'
          ? route.fulfill({ status: 500, json: { error: 'failed', code: 'INTERNAL' } })
          : route.continue(),
    )
    await page.locator(BAR).getByRole('button', { name: 'Löschen' }).click()
    const confirm = page.getByRole('dialog').getByRole('button', { name: 'Löschen', exact: true })
    await confirm.click()
    await expect(page.getByRole('dialog').getByRole('alert')).toBeVisible()
    await expect(confirm).toBeFocused()
  })
})

for (const [name, view, seed] of [
  ['list', LIST, withRows],
  ['trash', TRASH, withRows],
  ['media trash', MEDIA_TRASH, withTrashedFiles],
] as const) {
  test(`in the ${name}, Escape clears after a click on an empty area, but not from the title bar`, async ({
    page,
    adminApi,
  }) => {
    await seed(adminApi, async () => {
      await tick(page, view)
      const bell = page.locator('[data-test="inbox-bell"]')
      await bell.click()
      await expect(page.locator('.ui-popover')).toBeVisible()
      await page.keyboard.press('Escape')
      await expect(page.locator('.ui-popover')).toHaveCount(0)
      await expect(page.locator(BAR)).toBeVisible()
      await page.locator(view.rows).first().getByRole('checkbox').focus()
      await page.mouse.click(700, 600)
      await page.keyboard.press('Escape')
      await expect(page.locator(BAR)).toBeHidden()
    })
  })
}

test('while a dialog is busy, Tab stays in it, and a failure puts focus back on the pressed button', async ({
  page,
  adminApi,
}) => {
  await withRows(adminApi, async () => {
    await tick(page, LIST)
    let release = () => {}
    const held = new Promise<void>((done) => {
      release = done
    })
    await page.route(
      (url) => /\/api\/blog\/[^/]+$/.test(url.pathname),
      async (route) => {
        if (route.request().method() !== 'DELETE') return route.continue()
        await held
        await route.fulfill({ status: 500, json: { error: 'failed', code: 'INTERNAL' } })
      },
    )
    await page.locator(BAR).getByRole('button', { name: 'Löschen' }).click()
    const dialog = page.getByRole('dialog')
    const confirm = dialog.getByRole('button', { name: /^(Löschen|Löscht …)$/ })
    await confirm.focus()
    await page.keyboard.press('Enter')
    await expect(confirm).toBeDisabled()
    const inside = () => page.evaluate(() => document.activeElement?.closest('[role="dialog"]') !== null)
    for (const key of ['Tab', 'Tab', 'Tab', 'Shift+Tab', 'Shift+Tab', 'Shift+Tab']) {
      await page.keyboard.press(key)
      expect(await inside(), key).toBe(true)
    }
    release()
    await expect(dialog.getByRole('alert')).toBeVisible()
    await expect(confirm).toBeFocused()
  })
})
