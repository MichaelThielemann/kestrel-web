import type { Page } from '@playwright/test'
import { idOf } from '../../support/api.ts'
import { ADMIN_STATE } from '../../support/env.ts'
import { expect, test } from '../../support/fixtures.ts'

test.use({ storageState: ADMIN_STATE })

const SIZES = [
  [1440, 900],
  [1439, 899],
  [1281, 801],
  [391, 843],
  [1801, 899],
] as const

const place = (page: Page): Promise<{ whole: boolean; centred: boolean }> =>
  page.getByRole('dialog').evaluate((dialog) => {
    const box = dialog.getBoundingClientRect()
    return {
      whole: Number.isInteger(box.left) && Number.isInteger(box.top),
      centred: Math.abs(box.left - (document.documentElement.clientWidth - box.width) / 2) <= 1,
    }
  })

const grow = (page: Page): Promise<void> =>
  page.getByRole('dialog').evaluate((dialog) => {
    const filler = document.createElement('div')
    filler.style.height = '33.5px'
    filler.style.flex = 'none'
    dialog.querySelector('.ui-dialog__body')?.append(filler)
  })

test('places every dialog on whole pixels, at even and odd window sizes and while it grows', async ({
  page,
  adminApi,
}) => {
  test.slow()
  page.setDefaultTimeout(8_000)
  const id = idOf(
    await adminApi.call('POST', '/pages', { locale: 'de', slug: 'ganze-pixel', title: 'Ganze Pixel', status: 'draft' }),
  )
  const action = async (button: string, item: RegExp): Promise<void> => {
    const direct = page.getByRole('button', { name: button, exact: true }).first()
    const more = page.getByRole('button', { name: 'Mehr Aktionen' }).first()
    await expect(direct.or(more).first()).toBeVisible()
    if (await direct.isVisible()) return direct.click()
    await more.click()
    await page.getByRole('menuitem', { name: item }).click()
  }
  const dialogs: Record<string, () => Promise<void>> = {
    search: async () => {
      await page.keyboard.press('Control+k')
    },
    blocks: async () => {
      await page.getByRole('button', { name: 'Block hinzufügen', exact: true }).first().click()
    },
    remove: () => action('Löschen', /Löschen/),
    history: () => action('Versionen', /Versionen/),
  }
  try {
    const found: Record<string, unknown> = {}
    const expected: Record<string, unknown> = {}
    for (const [name, open] of Object.entries(dialogs)) {
      for (const [width, height] of SIZES) {
        await page.setViewportSize({ width, height })
        await page.goto(`/admin/pages/${id}?locale=de`)
        await expect(page.locator('.record-title__heading')).toBeVisible()
        await open()
        await expect(page.getByRole('dialog')).toBeVisible()
        const key = `${name} ${width}x${height}`
        const before = await place(page)
        await grow(page)
        found[key] = [before, await place(page)]
        expected[key] = [
          { whole: true, centred: true },
          { whole: true, centred: true },
        ]
      }
    }
    expect(found).toEqual(expected)
  } finally {
    await adminApi.raw('DELETE', `/pages/${id}`)
  }
})
