import type { Locator, Page } from '@playwright/test'
import { ADMIN_STATE } from '../../support/env.ts'
import { expect, test } from '../../support/fixtures.ts'

test.use({ storageState: ADMIN_STATE })

test.beforeEach(async ({ adminApi }) => {
  await adminApi.write('PUT', '/redirects', { rules: [] })
})

async function threeRules(page: Page) {
  await page.goto('/admin/system?tab=redirects')
  const add = page.locator('.ui-repeater__add')
  await expect(add).toBeVisible()
  while ((await page.locator('.ui-repeater__row').count()) < 3) await add.click()
  for (const row of await page.locator('.ui-repeater__row').all()) await expect(row).toBeInViewport()
  await expect(page.locator('.ui-repeater__row').last().locator('.redirect-note')).toBeVisible()
  await page.locator('.ui-repeater__add').blur()
  await page.mouse.move(0, 0)
}

async function geometry(page: Page, gap: number) {
  return page
    .locator('.ui-repeater__row-wrap')
    .nth(gap)
    .evaluate((wrap, previousExists) => {
      const box = (el: Element) => el.getBoundingClientRect()
      const button = box(wrap.querySelector('.ui-insert-divider__button')!)
      const line = box(wrap.querySelector('.ui-insert-divider__line')!)
      const below = box(wrap.querySelector('.ui-repeater__row')!)
      const above = previousExists ? box(wrap.previousElementSibling!.querySelector('.ui-repeater__row')!).bottom : null
      return {
        above: above === null ? null : button.top - above,
        below: below.top - button.bottom,
        width: button.width,
        height: button.height,
        line: line.top - button.top,
        thickness: line.height,
      }
    }, gap > 0)
}

const EXPECTED = { below: 8, width: 24, height: 24, line: 12, thickness: 1 }

for (const deviceScaleFactor of [1, 2]) {
  for (const touch of [false, true]) {
    test(`an open insert divider has one geometry, ${touch ? 'touch' : 'mouse'} at ${deviceScaleFactor}x`, async ({
      browser,
    }) => {
      const context = await browser.newContext({
        storageState: ADMIN_STATE,
        deviceScaleFactor,
        locale: 'de-DE',
        viewport: touch ? { width: 390, height: 844 } : { width: 1440, height: 900 },
        hasTouch: touch,
        isMobile: touch,
      })
      const page = await context.newPage()
      await threeRules(page)
      for (const gap of [0, 1, 2]) {
        const zone = page.locator('.ui-repeater__row-wrap').nth(gap).locator('.ui-insert-divider')
        if (!touch) {
          await expect(zone).toHaveCSS('height', '4px')
          const above = page.locator('.ui-repeater__row').nth(Math.max(0, gap - 1))
          const before = await above.boundingBox()
          await zone.hover({ force: true })
          await expect(zone).toHaveCSS('height', '40px')
          if (gap > 0) expect((await above.boundingBox())!.y).toBe(before!.y)
        }
        expect(await geometry(page, gap)).toEqual({ ...EXPECTED, above: gap > 0 ? 8 : null })
        if (!touch) {
          await page.mouse.move(0, 0)
          await expect(zone).toHaveCSS('height', '4px')
        }
      }
      const last = (await page.locator('.ui-repeater__row').last().boundingBox())!
      const add = (await page.locator('.ui-repeater__add').boundingBox())!
      expect(add.y - (last.y + last.height)).toBe(4)
      await expect(page.locator('.ui-insert-divider')).toHaveCount(3)
      await context.close()
    })
  }
}

const wraps = (page: Page) => page.locator('.ui-repeater__row-wrap')
const zoneAt = (page: Page, gap: number) => wraps(page).nth(gap).locator('.ui-insert-divider')
const rowAt = (page: Page, row: number) => wraps(page).nth(row).locator('.ui-repeater__row')
const names = (page: Page) => page.locator('.ui-repeater__title').allTextContents()

async function fourRules(page: Page) {
  await page.goto('/admin/system?tab=redirects')
  const add = page.locator('.ui-repeater__add')
  await expect(add).toBeVisible()
  for (let n = 1; n <= 4; n++) {
    await add.click()
    const body = page.locator('.ui-repeater__body').nth(n - 1)
    await body.getByRole('textbox', { name: 'Von' }).fill(`/regel-${n}`)
    await body.getByRole('textbox', { name: 'Nach' }).fill(`/ziel-${n}`)
  }
  await page.getByRole('button', { name: 'Alle zuklappen' }).click()
  await expect(page.locator('.redirect-note')).toHaveCount(0)
  await page.mouse.move(0, 0)
}

async function centre(target: Locator) {
  const box = (await target.boundingBox())!
  return { x: box.x + box.width / 2, y: box.y + box.height / 2, box }
}

async function openGap(page: Page, gap: number) {
  const { x, y } = await centre(zoneAt(page, gap))
  await page.mouse.move(x - 200, y, { steps: 4 })
  await expect(zoneAt(page, gap)).toHaveCSS('height', '40px')
}

for (const motion of ['no-preference', 'reduce'] as const) {
  test(`an open gap keeps every row in its place under the pointer (motion: ${motion})`, async ({ page }) => {
    await page.emulateMedia({ reducedMotion: motion })
    await fourRules(page)

    await openGap(page, 1)
    const below = await centre(rowAt(page, 1).locator('.ui-repeater__remove'))
    await page.mouse.move(below.x, below.y, { steps: 8 })
    await page.waitForTimeout(400)
    await expect(zoneAt(page, 1)).toHaveCSS('height', '40px')
    expect((await centre(rowAt(page, 1).locator('.ui-repeater__remove'))).y).toBe(below.y)
    await page.mouse.click(below.x, below.y)
    await expect.poll(() => names(page)).toEqual(['/regel-1', '/regel-3', '/regel-4'])

    await page.mouse.move(0, 0)
    await openGap(page, 1)
    const above = await centre(rowAt(page, 0).locator('.ui-repeater__remove'))
    await page.mouse.move(above.x, above.y, { steps: 8 })
    await page.waitForTimeout(400)
    expect((await centre(rowAt(page, 0).locator('.ui-repeater__remove'))).y).toBe(above.y)
    await page.mouse.click(above.x, above.y)
    await expect.poll(() => names(page)).toEqual(['/regel-3', '/regel-4'])
  })

  test(`one gap is open at a time and the next one takes over without moving what lies beyond (motion: ${motion})`, async ({
    page,
  }) => {
    await page.emulateMedia({ reducedMotion: motion })
    await fourRules(page)
    await openGap(page, 1)
    const beyond = (await rowAt(page, 3).boundingBox())!.y
    await openGap(page, 2)
    await expect(zoneAt(page, 1)).toHaveCSS('height', '4px')
    expect((await rowAt(page, 3).boundingBox())!.y).toBe(beyond)

    const add = await centre(page.locator('.ui-repeater__add'))
    await page.mouse.move(add.x, add.y, { steps: 8 })
    await page.waitForTimeout(400)
    await expect(zoneAt(page, 2)).toHaveCSS('height', '40px')
    await page.mouse.move(add.x, 20, { steps: 4 })
    await expect(zoneAt(page, 2)).toHaveCSS('height', '4px')
  })
}

test('a closed gap inserts nothing, and the edge of a row belongs to the row', async ({ page }) => {
  await fourRules(page)
  const gap = await centre(zoneAt(page, 1))
  await page.mouse.click(gap.x, gap.y)
  await expect(wraps(page)).toHaveCount(4)
  await page.mouse.move(0, 0)
  await expect(zoneAt(page, 1)).toHaveCSS('height', '4px')
  for (const row of [0, 1]) {
    const box = (await rowAt(page, row).boundingBox())!
    for (const y of [box.y + 1.5, box.y + box.height - 1.5]) {
      expect(
        await page.evaluate(
          ([x, at]) => document.elementFromPoint(x!, at!)?.closest('.ui-repeater__row') !== null,
          [box.x + box.width / 2, y],
        ),
      ).toBe(true)
    }
  }
})

test('a pointer resting at the edge of a row opens the gap beside it without moving that row', async ({ page }) => {
  await fourRules(page)
  const box = (await rowAt(page, 0).boundingBox())!
  await page.mouse.move(box.x + 40, box.y + box.height - 2, { steps: 4 })
  await expect(zoneAt(page, 1)).toHaveCSS('height', '40px')
  expect((await rowAt(page, 0).boundingBox())!.y).toBe(box.y)
})

test('an open gap stays below a bar of the page that stays in place while the list scrolls', async ({ page }) => {
  await fourRules(page)
  await openGap(page, 1)
  const button = await centre(zoneAt(page, 1).locator('.ui-insert-divider__button'))
  await page.evaluate((top) => {
    const bar = document.createElement('div')
    bar.id = 'sticky-bar'
    bar.style.cssText = `position:fixed;z-index:1;left:0;right:0;top:${top}px;height:20px;pointer-events:auto`
    document.body.prepend(bar)
  }, button.y - 10)
  expect(await page.evaluate(([x, y]) => document.elementFromPoint(x!, y!)?.id, [button.x, button.y])).toBe(
    'sticky-bar',
  )
})

test('the gap opens for a resting pointer and for the keyboard, not for a pointer passing by', async ({ page }) => {
  await threeRules(page)
  const zone = page.locator('.ui-repeater__row-wrap').nth(1).locator('.ui-insert-divider')
  const button = zone.locator('.ui-insert-divider__button')
  const gap = (await zone.boundingBox())!

  await page.mouse.move(gap.x + gap.width / 2, gap.y + 2)
  await page.mouse.move(0, 0)
  await page.waitForTimeout(400)
  await expect(zone).toHaveCSS('height', '4px')

  await page.mouse.move(gap.x + 40, gap.y + 2)
  await expect(zone).toHaveCSS('height', '40px')
  await page.mouse.click(gap.x + 40, gap.y + 2)
  await expect(page.locator('.ui-repeater__row')).toHaveCount(4)

  await page.mouse.move(0, 0)
  await button.focus()
  await page.keyboard.press('Shift+Tab')
  await page.keyboard.press('Tab')
  await expect(button).toBeFocused()
  await expect(zone).toHaveCSS('height', '40px')
})

test('no gap opens while a row is dragged, and the drop target shows a line', async ({ page }) => {
  await threeRules(page)
  const grip = page.locator('.ui-repeater__row').first().locator('[data-sort="grip"]')
  const from = (await grip.boundingBox())!
  const last = (await page.locator('.ui-repeater__row').last().boundingBox())!
  await page.mouse.move(from.x + from.width / 2, from.y + from.height / 2)
  await page.mouse.down()
  await page.mouse.move(from.x + from.width / 2, last.y + last.height - 2, { steps: 12 })
  await expect(page.locator('.ui-sort-row__drop')).toHaveCount(1)
  for (const zone of await page.locator('.ui-insert-divider').all()) await expect(zone).toHaveCSS('height', '4px')
  await page.mouse.up()
  await expect(page.locator('.ui-sort-row__drop')).toHaveCount(0)
})

test('with reduced motion the gap opens without a transition', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' })
  await threeRules(page)
  const zone = page.locator('.ui-repeater__row-wrap').nth(1).locator('.ui-insert-divider')
  expect(Number.parseFloat(await zone.evaluate((el) => getComputedStyle(el).transitionDuration))).toBeLessThan(0.001)
})
