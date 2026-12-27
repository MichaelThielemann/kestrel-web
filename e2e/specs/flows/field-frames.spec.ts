import type { Page } from '@playwright/test'
import { INPUT_FIELDS, keysOf } from '../../inputs/kinds.ts'
import { chooseBlock, createBlocks, inputField, openBlock } from '../../inputs/site.ts'
import { storedValues } from '../../inputs/stored.ts'
import { saveButton } from '../../support/editor.ts'
import { ADMIN_STATE } from '../../support/env.ts'
import { expect, test } from '../../support/fixtures.ts'

test.use({ storageState: ADMIN_STATE })

const names = keysOf(INPUT_FIELDS)

const shownBorders = (page: Page, block: string, name: string): Promise<string[]> =>
  inputField(page, 'block', name, block).evaluate((cell) => [
    ...new Set(
      [...cell.querySelectorAll('*')]
        .filter((element) => element.checkVisibility() && !element.closest('[role="alert"], .ui-repeater__body'))
        .map((element) => getComputedStyle(element))
        .filter(({ borderTopStyle, borderTopWidth }) => borderTopStyle !== 'none' && parseFloat(borderTopWidth) > 0)
        .map(({ borderTopColor }) => borderTopColor),
    ),
  ])

test('every kind of field wears the same frame when it is refused, empty or not', async ({ page, seed, adminApi }) => {
  const stored = storedValues(seed)
  const held = Object.fromEntries(names.map((name) => [name, Object.values(stored[name])[0]]))
  const id = await createBlocks(adminApi, `field-frames-${Date.now()}`, [held, {}])
  await page.route(new RegExp(`/api/pages/${id}\\b`), (route) => {
    if (route.request().method() === 'GET') return route.fallback()
    const problems = names.map((name) => ({ message: 'must NOT be valid', name }))
    return route.fulfill({
      status: 400,
      json: {
        error: 'refused',
        code: 'VALIDATION',
        retryable: false,
        step: 'validate.check:pages.body',
        details: {
          problems: [0, 1].flatMap((block) =>
            problems.map(({ name, message }) => ({ path: `/${block}/props/${name}`, message })),
          ),
        },
      },
    })
  })
  const bordersIn = async (block: string) => {
    await chooseBlock(page, block)
    return Object.fromEntries(
      await Promise.all(names.map(async (name) => [name, await shownBorders(page, block, name)] as const)),
    )
  }
  await openBlock(page, id)
  const before = { b0: await bordersIn('b0'), b1: await bordersIn('b1') }
  const text = inputField(page, 'block', 'text', 'b1').getByRole('textbox')
  await text.fill('Am Kai')
  await saveButton(page).click()
  await expect(page.locator('.editor__error')).toBeVisible()
  const after = { b0: await bordersIn('b0'), b1: await bordersIn('b1') }

  const danger = await text.evaluate((element) => getComputedStyle(element).borderTopColor)
  for (const block of ['b0', 'b1'] as const)
    for (const name of names) {
      expect(before[block][name], `${name} in ${block} before the save`).not.toContain(danger)
      expect(after[block][name], `${name} in ${block}`).toContain(danger)
    }
  await adminApi.raw('DELETE', `/pages/${id}`)
})
