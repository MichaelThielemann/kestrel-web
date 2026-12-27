import { idOf } from '../../support/api.ts'
import { ADMIN_STATE } from '../../support/env.ts'
import { expect, test } from '../../support/fixtures.ts'
import { seenOutOfOrder } from '../../support/head-order.ts'

test.use({ storageState: ADMIN_STATE })

const HEADS = ['/admin/pages', '/admin/system?tab=users', '/admin/system', '/admin/media', '/admin/insights?tab=config']

test('the controls of every page head come in the document in the order they are shown', async ({
  page,
  seed,
  adminApi,
}) => {
  test.setTimeout(240_000)
  const published = idOf(
    await adminApi.call('POST', '/pages', {
      locale: 'de',
      slug: `kopfzeile-${Date.now()}`,
      title: 'Eine veröffentlichte Seite mit einem sehr langen Titel in der Kopfzeile',
      status: 'published',
      body: [],
    }),
  )
  for (const path of [
    ...HEADS,
    `/admin/pages/${seed.home}?locale=de`,
    `/admin/blog/${seed.post}?locale=de`,
    `/admin/pages/${published}?locale=de`,
  ]) {
    await page.setViewportSize({ width: 1440, height: 800 })
    await page.goto(path)
    await expect(page.locator('main header.admin-bar .admin-account__trigger').first()).toBeVisible()
    for (const width of [1440, 1099, 1024, 1000, 900, 700, 390, 320]) {
      await page.setViewportSize({ width, height: 800 })
      await expect(async () => {
        const found = await seenOutOfOrder(page)
        expect(found.document, `${path} at ${width} px`).toEqual(found.shown)
      }).toPass({ timeout: 5_000 })
    }
  }
})

test('the line before the header tools stands 8 px after the last button, in the editor as on a list', async ({
  page,
  seed,
}) => {
  for (const path of ['/admin/pages', `/admin/pages/${seed.home}?locale=de`]) {
    for (const width of [1440, 1100]) {
      await page.setViewportSize({ width, height: 800 })
      await page.goto(path)
      await expect(async () => {
        const gap = await page
          .locator('main header.admin-bar')
          .first()
          .evaluate((bar) => {
            const line = bar.querySelector('.admin-bar__divider')?.getBoundingClientRect()
            const before = Array.from(
              bar.querySelectorAll('.admin-bar__actions a, .admin-bar__actions button'),
              (element) => element.getBoundingClientRect(),
            ).filter((box) => box.width > 1)
            return line && line.width > 0 ? Math.round(line.left - Math.max(...before.map((box) => box.right))) : null
          })
        expect(gap, `${path} at ${width} px`).toBe(8)
      }).toPass({ timeout: 5_000 })
    }
  }
})

test('the line before the header tools stands 8 px before the bell in every page head, with and without actions before it', async ({
  page,
  seed,
}) => {
  for (const path of [
    '/admin',
    '/admin/pages',
    '/admin/insights?tab=config',
    '/admin/system?tab=users',
    `/admin/pages/${seed.home}?locale=de`,
  ]) {
    for (const width of [1440, 1100, 1050]) {
      await page.setViewportSize({ width, height: 800 })
      await page.goto(path)
      await expect(async () => {
        const gap = await page
          .locator('main header.admin-bar')
          .first()
          .evaluate((bar) => {
            const tools = bar.querySelector<HTMLElement>('.admin-bar__tools')
            const bell = bar.querySelector('.admin-bell')?.getBoundingClientRect()
            const divider = bar.querySelector('.admin-bar__divider')?.getBoundingClientRect()
            const drawn =
              tools && getComputedStyle(tools, '::before').borderInlineStartWidth === '1px'
                ? tools.getBoundingClientRect()
                : undefined
            const line = divider && divider.height > 0 ? divider : drawn
            return line && bell ? Math.round(bell.left - line.left) : null
          })
        expect(gap, `${path} at ${width} px`).toBe(9)
      }).toPass({ timeout: 5_000 })
    }
  }
})

test('the line before the bell is 20 px high and the bell stands at one height at every width of one row', async ({
  page,
  seed,
}) => {
  for (const path of ['/admin/pages/new?locale=de', `/admin/pages/${seed.home}?locale=de`]) {
    const tops = new Map<number, number>()
    for (const width of [1440, 1100, 1099, 1000]) {
      await page.setViewportSize({ width, height: 800 })
      await page.goto(path)
      await expect(page.locator('main header.admin-bar .record-actions')).toBeVisible()
      const found = await page
        .locator('main header.admin-bar')
        .first()
        .evaluate((bar) => {
          const tools = bar.querySelector<HTMLElement>('.admin-bar__tools')
          const drawn = tools ? getComputedStyle(tools, '::before') : undefined
          const divider = bar.querySelector('.admin-bar__divider')?.getBoundingClientRect().height ?? 0
          return {
            bell: bar.querySelector('.admin-bell')?.getBoundingClientRect().top ?? 0,
            line:
              divider > 0 ? divider : drawn?.borderInlineStartWidth === '1px' ? Number.parseFloat(drawn.height) : null,
          }
        })
      tops.set(width, found.bell)
      if (found.line !== null) expect(found.line, `${path} at ${width} px`).toBe(20)
    }
    expect(new Set(tops.values()).size, `${path}: ${JSON.stringify([...tops])}`).toBe(1)
  }
})

test('a focused control of a page head keeps the focus while the head changes its order', async ({ page, seed }) => {
  const editor = `/admin/pages/${seed.home}?locale=de`
  const held = [
    { path: editor, control: '.admin-bar .admin-bell', widths: [900, 320, 1440] },
    { path: '/admin/pages', control: '.admin-bar .admin-account__trigger', widths: [900, 320, 1440] },
  ]
  for (const { path, control, widths } of held) {
    await page.setViewportSize({ width: 1440, height: 800 })
    await page.goto(path)
    await page.locator(control).focus()
    for (const width of widths) {
      await page.setViewportSize({ width, height: 800 })
      await expect(page.locator(control), `${control} on ${path} at ${width} px`).toBeFocused()
    }
  }
})

test('a record head gives up the text of the way back before an action, and keeps a named arrow of at least 24 px', async ({
  page,
  seed,
}) => {
  await page.setViewportSize({ width: 1720, height: 800 })
  await page.goto(`/admin/pages/${seed.home}?locale=de`)
  await expect(page.locator('.record-actions').getByRole('button', { name: 'Abbrechen' })).toBeVisible()
  const back = page.locator('.record-title__back')
  const text = back.locator('.record-title__back-text')
  await expect.poll(async () => (await text.boundingBox())?.width).toBeGreaterThan(20)
  await page.setViewportSize({ width: 1100, height: 800 })
  await expect.poll(async () => (await text.boundingBox())?.width).toBeLessThanOrEqual(1)
  await expect(back).toHaveAccessibleName('Seiten')
  expect((await back.boundingBox())?.width).toBeGreaterThanOrEqual(24)
})

test('a second person on a record is told below the header, which keeps its tools clear on a narrow phone', async ({
  page,
  adminApi,
}) => {
  const id = idOf(
    await adminApi.call('POST', '/pages', {
      locale: 'de',
      slug: `zu-zweit-${Date.now()}`,
      title: 'Ein sehr langer Seitentitel, der am Telefon gekürzt werden muss',
      status: 'draft',
      body: [],
    }),
  )
  await page.route(/\/presence(\?.*)?$/, (route) => route.fulfill({ json: { present: ['Alexandra Beispiel'] } }))
  await page.setViewportSize({ width: 320, height: 844 })
  await page.goto(`/admin/pages/${id}?locale=de`)
  const notice = page.locator('.presence-notice .ui-alert')
  await expect(notice).toBeVisible()
  for (const width of [320, 330, 360, 390]) {
    await page.setViewportSize({ width, height: 844 })
    await expect(async () => {
      const found = await page
        .locator('main header.admin-bar')
        .first()
        .evaluate((bar) => {
          const boxes = (selector: string) =>
            Array.from(bar.querySelectorAll(selector), (element) => element.getBoundingClientRect()).filter(
              (box) => box.width > 1,
            )
          const tools = boxes('.admin-bar__tools button, .admin-bar__tools a')
          const covered = boxes('.record-title__back, .record-title__heading').filter((box) =>
            tools.some(
              (tool) =>
                Math.min(box.right, tool.right) - Math.max(box.left, tool.left) > 0.5 &&
                Math.min(box.bottom, tool.bottom) - Math.max(box.top, tool.top) > 0.5,
            ),
          ).length
          return { covered, bottom: bar.getBoundingClientRect().bottom }
        })
      expect(found.covered, `covered by the tools at ${width} px`).toBe(0)
      expect((await notice.boundingBox())?.y, `the notice below the header at ${width} px`).toBeGreaterThanOrEqual(
        found.bottom - 0.5,
      )
      const close = await notice.getByRole('button').boundingBox()
      expect(
        Math.min(close?.width ?? 0, close?.height ?? 0),
        `target that closes the notice at ${width} px`,
      ).toBeGreaterThanOrEqual(24)
    }).toPass({ timeout: 5_000 })
  }
})

test('the record head settles at every width for a person who asked for less motion', async ({ page, adminApi }) => {
  test.setTimeout(120_000)
  const id = idOf(
    await adminApi.call('POST', '/pages', {
      locale: 'de',
      slug: `ruhig-${Date.now()}`,
      title:
        'Ein sehr langer Seitentitel, der in der Kopfzeile des Editors keinen Platz mehr hat und gekürzt werden muss',
      status: 'published',
      body: [],
    }),
  )
  await page.route(/\/publish-status\//, async (route) => {
    const entries: unknown = await (await route.fetch()).json()
    await route.fulfill({
      json: Array.isArray(entries)
        ? entries.map((entry: object) => ({ ...entry, state: 'live', stale: true, staleFailed: true }))
        : [],
    })
  })
  await page.route(/\/presence(\?.*)?$/, (route) => route.fulfill({ json: { present: ['Alexandra Beispiel'] } }))
  await page.emulateMedia({ reducedMotion: 'reduce' })
  await page.setViewportSize({ width: 1380, height: 800 })
  await page.goto(`/admin/pages/${id}?locale=de`)
  await expect(page.locator('.editor-status-live')).toHaveText('Neu-Rendern fehlgeschlagen', { timeout: 20_000 })
  const unsettled: number[] = []
  for (let width = 1380; width <= 1520; width += 4) {
    await page.setViewportSize({ width, height: 800 })
    const shapes = await page
      .locator('main header.admin-bar')
      .first()
      .evaluate(async (bar) => {
        await new Promise((done) => setTimeout(done, 150))
        const seen = new Set<string>()
        for (let frame = 0; frame < 8; frame++) {
          await new Promise((done) => requestAnimationFrame(done))
          seen.add(
            `${bar.getBoundingClientRect().height} ${bar.querySelector('.record-actions')?.getBoundingClientRect().width ?? 0}`,
          )
        }
        return seen.size
      })
    if (shapes > 1) unsettled.push(width)
  }
  expect(unsettled, 'widths at which the head keeps changing').toEqual([])
})
