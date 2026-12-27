import type { Locator, Page } from '@playwright/test'
import { idOf } from '../../support/api.ts'
import { ADMIN_STATE } from '../../support/env.ts'
import { expect, test } from '../../support/fixtures.ts'
import { headerAction } from '../../support/header.ts'
import { quiet } from '../../support/quiet.ts'
import { purgeTrashed } from '../../support/trash.ts'

test.use({ storageState: ADMIN_STATE })

const SIZES = [
  [1440, 900],
  [700, 900],
  [390, 844],
  [320, 640],
] as const
const COUNT = 30

const views = [
  { name: 'list', url: '/admin/blog?locale=de', rows: '.list-table tbody tr' },
  { name: 'trash', url: '/admin/pages?trash=1&locale=de', rows: '.collection-trash-table tbody tr' },
]

async function places(page: Page, rows: string): Promise<number[]> {
  return page.evaluate(
    (selector) =>
      [`${selector}:nth-child(1)`, `${selector}:nth-child(2)`, 'main thead', '.list__pager', '.admin-bar'].map(
        (part) => {
          const box = document.querySelector(part)?.getBoundingClientRect()
          return box === undefined ? -1 : Math.round(box.top)
        },
      ),
    rows,
  )
}

async function coveredBy(row: Locator, bar: Locator): Promise<number> {
  const [rowBox, barBox] = [await row.boundingBox(), await bar.boundingBox()]
  return Math.round((rowBox?.y ?? 0) + (rowBox?.height ?? 0) - (barBox?.y ?? 0))
}

test('ticking a row moves nothing, and the last row stays reachable and uncovered above the bar', async ({
  page,
  adminApi,
}) => {
  test.setTimeout(180_000)
  const posts: string[] = []
  const trashed: string[] = []
  try {
    for (let n = 1; n <= COUNT; n++) {
      posts.push(
        idOf(
          await adminApi.call('POST', '/blog', {
            locale: 'de',
            slug: `auswahl-${n}`,
            title: `Auswahl ${n}`,
            status: 'draft',
            body: [],
          }),
        ),
      )
      const id = idOf(
        await adminApi.call('POST', '/pages', {
          locale: 'de',
          slug: `auswahl-weg-${n}`,
          title: `Weg ${n}`,
          status: 'draft',
          body: [],
        }),
      )
      await adminApi.call('DELETE', `/pages/${id}`)
      trashed.push(id)
    }

    for (const [width, height] of SIZES) {
      await page.setViewportSize({ width, height })
      for (const view of views) {
        const where = `${view.name} at ${width}`
        await page.goto(view.url)
        const rows = page.locator(view.rows)
        await expect(rows.nth(1), where).toBeVisible()
        await quiet(page)
        const before = await places(page, view.rows)

        const first = rows.first().getByRole('checkbox')
        await first.check()
        const bar = page.locator('.ui-bulkbar')
        await expect(bar, where).toBeInViewport({ ratio: 1 })
        await expect(first, where).toBeFocused()
        expect(await places(page, view.rows), where).toEqual(before)
        await rows.nth(1).getByRole('checkbox').check()
        expect(await places(page, view.rows), where).toEqual(before)

        const last = rows.last()
        await last.scrollIntoViewIfNeeded()
        await last.evaluate((row) => row.scrollIntoView({ block: 'end' }))
        await expect(last.getByRole('checkbox'), where).toBeInViewport({ ratio: 1 })
        expect(await coveredBy(last, bar), where).toBeLessThanOrEqual(1)

        await page.keyboard.press('Escape')
        await page
          .locator('.ui-bulkbar__clear')
          .click({ timeout: 2000 })
          .catch(() => {})
        await expect(bar, where).toBeHidden()
        await last.getByRole('checkbox').focus()
        await page.keyboard.press('Space')
        await expect(bar, where).toBeVisible()
        await expect.poll(async () => coveredBy(last, bar), { message: where }).toBeLessThanOrEqual(1)
      }
    }

    await page.setViewportSize({ width: 320, height: 568 })
    for (const view of views) {
      const where = `${view.name} at 320x568`
      await page.goto(view.url)
      const rows = page.locator(view.rows)
      await expect(rows.nth(1), where).toBeVisible()
      await quiet(page)
      await rows.first().getByRole('checkbox').check()
      const region = page.locator('main .ui-table-scroll__region')
      expect(await region.evaluate((el) => el.clientHeight), where).toBeGreaterThanOrEqual(90)
      await region.evaluate((el) => {
        for (let node: Element | null = el.parentElement; node && node.tagName !== 'MAIN'; node = node.parentElement)
          node.scrollTop = node.scrollHeight
        el.scrollTop = el.scrollHeight
      })
      await expect(rows.last().getByRole('checkbox'), where).toBeInViewport()
      expect(await coveredBy(rows.last(), page.locator('.ui-bulkbar')), where).toBeLessThanOrEqual(1)
    }
  } finally {
    for (const id of posts) await adminApi.raw('DELETE', `/blog/${id}`)
    await purgeTrashed(adminApi, trashed)
  }
})

async function edgeAtTopMiddleBottom(mark: Locator): Promise<string[]> {
  const page = mark.page()
  await page.mouse.move(0, 0)
  await page.evaluate(() => {
    if (document.activeElement instanceof HTMLElement) document.activeElement.blur()
  })
  await mark.scrollIntoViewIfNeeded()
  const box = await mark.boundingBox()
  if (!box) throw new Error('the marked row is not shown')
  const border = await mark.evaluate((el) => Number.parseFloat(getComputedStyle(el).borderBottomWidth))
  const shot = await page.screenshot({
    animations: 'disabled',
    scale: 'css',
    clip: { x: box.x, y: box.y, width: 8, height: box.height - border },
  })
  return page.evaluate(async (data) => {
    const picture = await createImageBitmap(await (await fetch(`data:image/png;base64,${data}`)).blob())
    const canvas = new OffscreenCanvas(picture.width, picture.height)
    const context = canvas.getContext('2d')
    context?.drawImage(picture, 0, 0)
    return [0, Math.floor(picture.height / 2), picture.height - 1].map((y) =>
      Array.from({ length: 6 }, (_, x) => context?.getImageData(x, y, 1, 1).data.slice(0, 3).join(',')).join(' '),
    )
  }, shot.toString('base64'))
}

async function expectStraight(mark: Locator, where: string): Promise<void> {
  await expect(mark, where).toBeVisible()
  const [top, middle, bottom] = await edgeAtTopMiddleBottom(mark)
  expect(top, `${where}, first pixel row`).toBe(middle)
  expect(bottom, `${where}, last pixel row`).toBe(middle)
}

test('the mark of a selected row is a straight stripe over its full height', async ({ page, adminApi }) => {
  const id = idOf(
    await adminApi.call('POST', '/pages', {
      locale: 'de',
      slug: 'streifen',
      title: 'Erste Fassung',
      status: 'draft',
      body: [],
    }),
  )
  const post = idOf(
    await adminApi.call('POST', '/blog', {
      locale: 'de',
      slug: 'streifen',
      title: 'Streifen',
      status: 'draft',
      body: [],
    }),
  )
  const gone = idOf(
    await adminApi.call('POST', '/pages', {
      locale: 'de',
      slug: 'streifen-weg',
      title: 'Weg',
      status: 'draft',
      body: [],
    }),
  )
  try {
    await adminApi.write('PATCH', `/pages/${id}`, { locale: 'de', title: 'Zweite Fassung' })
    await adminApi.call('DELETE', `/pages/${gone}`)

    for (const view of views) {
      await page.goto(view.url)
      await page.locator(view.rows).first().getByRole('checkbox').check()
      await expectStraight(page.locator(`${view.rows}.is-selected > td:first-child`), view.name)
    }

    await page.goto(`/admin/pages/${id}?locale=de`)
    await expect(page.getByRole('textbox', { name: 'Titel', exact: true })).toHaveValue('Zweite Fassung')
    await headerAction(page, 'Versionen')
    const history = page.getByRole('dialog', { name: 'Versionen' })
    await history.getByRole('option').last().click()
    await expectStraight(history.locator('.history-tree__row--selected'), 'history')
  } finally {
    await adminApi.raw('DELETE', `/pages/${id}`)
    await adminApi.raw('DELETE', `/blog/${post}`)
    await purgeTrashed(adminApi, [gone])
  }
})

test('a selected version shows its pills on one line, the current one with an edge, and one bar on a phone as on a wide screen', async ({
  page,
  adminApi,
}) => {
  const id = idOf(
    await adminApi.call('POST', '/pages', {
      locale: 'de',
      slug: 'pillen',
      title: 'Pillen',
      status: 'published',
      body: [],
    }),
  )
  try {
    await page.goto(`/admin/pages/${id}?locale=de`)
    await headerAction(page, 'Versionen')
    const version = page.getByRole('dialog', { name: 'Versionen' }).getByRole('option').first()
    for (const [width, height] of [
      [1440, 900],
      [390, 844],
    ] as const) {
      const where = `at ${String(width)}`
      await page.setViewportSize({ width, height })
      await version.click()
      await expect(version, where).toHaveClass(/history-tree__row--selected/)
      const pills = version.locator('.ui-badge')
      await expect(pills, where).toHaveText(['Aktuell', 'Veröffentlicht'])
      const boxes = await pills.evaluateAll((all) =>
        all.map((pill) => pill.getBoundingClientRect()).map(({ top, height: size }) => ({ top, size })),
      )
      expect(boxes[1], where).toEqual(boxes[0])
      expect(boxes[0]?.size, where).toBe(22)
      await expect(pills.first(), where).not.toHaveCSS('border-top-color', 'rgba(0, 0, 0, 0)')
      const pixels = (await edgeAtTopMiddleBottom(version))[1]?.split(' ') ?? []
      expect(
        pixels.filter((colour) => colour === pixels[0]),
        where,
      ).toHaveLength(4)
    }
  } finally {
    await adminApi.raw('DELETE', `/pages/${id}`)
  }
})

async function actionNames(page: Page): Promise<{ names: string[]; menu: boolean }> {
  const bar = page.locator('.ui-bulkbar')
  const buttons = bar.locator('button:not(.ui-bulkbar__clear):visible')
  const names: string[] = []
  let menu = false
  for (let index = 0; index < (await buttons.count()); index++) {
    const button = buttons.nth(index)
    const name = await button.evaluate((el) => el.getAttribute('aria-label') ?? el.textContent?.trim() ?? '')
    if (name !== 'Mehr Aktionen') {
      names.push(name)
      continue
    }
    menu = true
    await button.click()
    names.push(...(await page.getByRole('menuitem').allTextContents()).map((text) => text.trim()))
    await page.keyboard.press('Escape')
    await expect(page.getByRole('menu')).toBeHidden()
  }
  return { names, menu }
}

async function barShape(page: Page) {
  return page.locator('.ui-bulkbar').evaluate((bar) => {
    const box = bar.getBoundingClientRect()
    const count = bar.querySelector('.ui-bulkbar__count')?.getBoundingClientRect()
    const clear = bar.querySelector('.ui-bulkbar__clear')?.getBoundingClientRect()
    const buttons = Array.from(bar.querySelectorAll('button'), (button) => button.getBoundingClientRect()).filter(
      (rect) => rect.width > 0,
    )
    const strong = document.createElement('span')
    strong.style.color = 'var(--k-border-strong)'
    bar.append(strong)
    const framed = getComputedStyle(bar).borderTopColor === getComputedStyle(strong).color
    strong.remove()
    return {
      framed,
      twoLinesAtMost: box.height <= 82,
      clearInTheFirstLine: !!count && !!clear && clear.top < count.bottom && count.top < clear.bottom,
      clearAtTheEnd: !!clear && buttons.every((button) => button.right <= clear.right + 0.5),
      nothingCutOff: buttons.every((button) => button.left >= box.left && button.right <= box.right),
    }
  })
}

test('the selection bar takes two lines at most, keeps the way out in the first and every action in reach', async ({
  page,
  adminApi,
}) => {
  const post = idOf(
    await adminApi.call('POST', '/blog', { locale: 'de', slug: 'zeilen', title: 'Zeilen', status: 'draft', body: [] }),
  )
  const gone = idOf(
    await adminApi.call('POST', '/pages', {
      locale: 'de',
      slug: 'zeilen-weg',
      title: 'Weg',
      status: 'draft',
      body: [],
    }),
  )
  try {
    await adminApi.call('DELETE', `/pages/${gone}`)
    for (const view of views) {
      let all: string[] = []
      for (const [width, height] of SIZES) {
        const where = `${view.name} at ${width}`
        await page.setViewportSize({ width, height })
        await page.goto(view.url)
        await page.locator(view.rows).first().getByRole('checkbox').check()
        await expect(page.locator('.ui-bulkbar'), where).toBeVisible()
        expect(await barShape(page), where).toEqual({
          framed: true,
          twoLinesAtMost: true,
          clearInTheFirstLine: true,
          clearAtTheEnd: true,
          nothingCutOff: true,
        })
        const offered = await actionNames(page)
        if (width === SIZES[0][0]) {
          all = offered.names
          expect(offered.menu, where).toBe(false)
          expect(all.length, where).toBeGreaterThan(1)
        }
        expect(offered.names, where).toEqual(all)
      }
    }
  } finally {
    await adminApi.raw('DELETE', `/blog/${post}`)
    await purgeTrashed(adminApi, [gone])
  }
})
