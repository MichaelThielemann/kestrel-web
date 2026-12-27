import { idOf } from '../../support/api.ts'
import { ADMIN_STATE } from '../../support/env.ts'
import { expect, test } from '../../support/fixtures.ts'
import { headerAction } from '../../support/header.ts'

test.use({ storageState: ADMIN_STATE })

const LABEL = 'replicaCheckpointRetentionSecondsBeforeCompaction'
const VALUE = '600'

test('boot warnings keep the value readable next to a label without a break at 320 px and space the warnings evenly', async ({
  page,
}) => {
  await page.route('**/admin/insights/manifest', async (route) => {
    const response = await route.fetch()
    const manifest: unknown = await response.json()
    const warnings = [
      { code: 'first', message: 'Erste Warnung.', [LABEL]: VALUE },
      { code: 'second', message: 'Zweite Warnung.' },
    ]
    await route.fulfill({ response, json: Object.assign({}, manifest, { warnings }) })
  })
  await page.setViewportSize({ width: 320, height: 800 })
  await page.goto('/admin/insights?tab=contracts')
  const warnings = page.locator('.insights-warnings')
  await warnings.locator('summary').click()
  await expect(warnings.getByText('Zweite Warnung.')).toBeVisible()

  const facts = await warnings.locator('.ui-fact-list').evaluate((list) => {
    const value = list.querySelector('dd')!.getBoundingClientRect()
    const outer = list.getBoundingClientRect()
    return { value: value.width, over: value.right - outer.right, scroll: list.scrollWidth - list.clientWidth }
  })
  expect(facts.value).toBeGreaterThan(60)
  expect(facts.over).toBeLessThanOrEqual(0.5)
  expect(facts.scroll).toBeLessThanOrEqual(0)

  const gaps = await warnings.evaluate((root) => {
    const hint = root.querySelector('.insights-warnings__hint')!.getBoundingClientRect()
    const [first, second] = Array.from(root.querySelectorAll('.insights-warnings__item'), (item) =>
      item.getBoundingClientRect(),
    )
    const badge = root.querySelector('.insights-warnings__item .insights-badge')!.getBoundingClientRect()
    return { lead: Math.round(badge.top - hint.bottom), between: Math.round(second!.top - first!.bottom) }
  })
  expect(gaps.lead).toBe(gaps.between)
})

test('the history preview shows its loading text above the frame until the page in it has loaded', async ({
  page,
  adminApi,
}) => {
  const id = idOf(
    await adminApi.call('POST', '/pages', {
      locale: 'de',
      slug: 'vorschau-laden',
      title: 'Erste Fassung',
      status: 'published',
      body: [],
    }),
  )
  try {
    await adminApi.write('PATCH', `/pages/${id}`, { locale: 'de', title: 'Zweite Fassung' })
    let release = (): void => {}
    const held = new Promise<void>((resolve) => {
      release = resolve
    })
    await page.route(
      (url) => url.searchParams.get('embed') === '1',
      async (route) => {
        await held
        await route.continue()
      },
    )
    await page.goto(`/admin/pages/${id}?locale=de`)
    await headerAction(page, 'Versionen')
    const history = page.getByRole('dialog', { name: 'Versionen' })
    await history.getByRole('listbox', { name: 'Versionen, neueste zuerst' }).getByRole('option').last().click()
    await history.getByRole('button', { name: 'Vorschau', exact: true }).click()

    const loading = page.locator('.history-preview__loading')
    await expect(page.locator('.history-preview__frame')).toBeAttached()
    const onTop = (): Promise<boolean> =>
      loading.evaluate((element) => {
        const box = element.querySelector('span:last-child')!.getBoundingClientRect()
        return element.contains(document.elementFromPoint(box.x + box.width / 2, box.y + box.height / 2))
      })
    await expect.poll(onTop).toBe(true)
    release()
    await expect(loading).toHaveCount(0)
  } finally {
    await adminApi.raw('DELETE', `/pages/${id}`)
  }
})

test('a long value of a replication note stands below its label on a phone', async ({ page }) => {
  await page.route('**/admin/replication/status', async (route) => {
    const response = await route.fetch()
    const status: unknown = await response.json()
    const notes = [
      {
        code: 'restore-applied',
        text: 'a restore was applied; the database that was there is kept as /srv/data/kestrel.db.before-restore-20261223. This note goes away with the next restart',
      },
    ]
    await route.fulfill({ response, json: Object.assign({}, status, { notes }) })
  })
  await page.setViewportSize({ width: 390, height: 844 })
  await page.goto('/admin/system?tab=replication')
  const facts = page.locator('.replication-body__facts')
  await expect(facts.locator('dd')).toBeVisible()

  const layout = await facts.evaluate((list) => {
    const label = list.querySelector('dt')!.getBoundingClientRect()
    const value = list.querySelector('dd')!.getBoundingClientRect()
    return { below: value.top >= label.bottom - 0.5, share: value.width / list.getBoundingClientRect().width }
  })
  expect(layout.below).toBe(true)
  expect(layout.share).toBeGreaterThan(0.95)
})

for (const [width, height] of [
  [1440, 900],
  [390, 844],
] as const) {
  test(`many boot warnings stay folded, and opened they leave the tab in view at ${width} px`, async ({ page }) => {
    await page.route('**/admin/insights/manifest', async (route) => {
      const response = await route.fetch()
      const manifest: unknown = await response.json()
      const warnings = Array.from({ length: 12 }, (_, n) => ({
        code: `warning-${n}`,
        message: `Warnung ${n}.`,
        pipeline: 'restorePageTranslationFromTrash',
        step: 'workflow.guard:pages',
      }))
      await route.fulfill({ response, json: Object.assign({}, manifest, { warnings }) })
    })
    await page.setViewportSize({ width, height })
    await page.goto('/admin/insights?tab=modules')
    const box = page.locator('.insights-warnings')
    await expect(box.locator('summary')).toContainText('12')
    await expect(box.getByText('Warnung 0.')).toBeHidden()

    await box.locator('summary').click()
    await expect(box.getByText('Warnung 0.')).toBeVisible()
    const room = await page.locator('.insights__body').evaluate((body) => ({
      list: body.querySelector('[role=region]')!.clientHeight / body.clientHeight,
      tabs: body.querySelector('.insights__tabs')!.getBoundingClientRect().height / body.clientHeight,
    }))
    expect(room.list).toBeLessThan(0.4)
    expect(room.tabs).toBeGreaterThan(0.4)

    const region = box.getByRole('region')
    await box.locator('summary').focus()
    await page.keyboard.press('Tab')
    await expect(region).toBeFocused()
    await page.keyboard.press('End')
    await expect(box.getByText('Warnung 11.')).toBeInViewport()
  })
}

test('the labels of a boot warning stay whole on a wide screen', async ({ page }) => {
  await page.route('**/admin/insights/manifest', async (route) => {
    const response = await route.fetch()
    const manifest: unknown = await response.json()
    const warnings = [{ code: 'first', message: 'Erste Warnung.', pipeline: 'page.save', [LABEL]: VALUE }]
    await route.fulfill({ response, json: Object.assign({}, manifest, { warnings }) })
  })
  await page.goto('/admin/insights?tab=modules')
  await page.locator('.insights-warnings summary').click()
  const labels = page.locator('.insights-warnings dt')
  await expect(labels.first()).toBeVisible()
  expect(
    await labels.evaluateAll((terms) => terms.map((term) => Math.round(term.getBoundingClientRect().height))),
  ).toEqual([20, 20])
})

for (const width of [1440, 390]) {
  test(`a step name in the failures breaks only between its words at ${width} px`, async ({ page }) => {
    await page.route('**/admin/insights/stats', async (route) => {
      const response = await route.fetch()
      const stats: unknown = await response.json()
      const recentFailures = [
        {
          at: 0,
          pipeline: 'updatePages',
          trigger: { kind: 'http', name: 'PATCH /pages/:id' },
          status: 500,
          code: 'persistence/write-failed',
          step: 'persistence.updateDocument',
          message: 'The document could not be written because the disk that holds the database has no space left.',
          runId: '3f6a0c1e-9b7d-4a52-8c31-5d2e7f1a9b04',
        },
      ]
      await route.fulfill({ response, json: Object.assign({}, stats, { recentFailures }) })
    })
    await page.setViewportSize({ width, height: 900 })
    await page.goto('/admin/insights?tab=live')
    const name = page
      .locator('.insights-failures__message')
      .locator('xpath=preceding-sibling::td[1]')
      .locator('.insights-name')
    await expect(name).toBeAttached()
    const lines = await name.evaluate((code) => {
      const walker = document.createTreeWalker(code, NodeFilter.SHOW_TEXT)
      const broken: string[] = []
      for (let node = walker.nextNode(); node; node = walker.nextNode()) {
        const word = node.textContent?.trim()
        if (!word) continue
        const range = document.createRange()
        range.selectNodeContents(node)
        if (new Set(Array.from(range.getClientRects(), (rect) => Math.round(rect.top))).size > 1) broken.push(word)
      }
      return broken
    })
    expect(lines).toEqual([])
  })
}

for (const width of [320, 390, 700]) {
  test(`search, bell and account stay on the title line under a title with a second line at ${width} px`, async ({
    page,
  }) => {
    await page.setViewportSize({ width, height: 844 })
    const top = async (path: string) => {
      await page.goto(path)
      await expect(page.locator('.admin-bar h1')).toBeVisible()
      await page.waitForLoadState('networkidle')
      return (await page.locator('.admin-account__trigger:visible').boundingBox())?.y
    }
    const plain = await top('/admin')
    expect(await top('/admin/insights/modules/delivery/static')).toBe(plain)
  })
}

test('the title of a module page keeps the line of its back link, with its subtitle on one baseline', async ({
  page,
}) => {
  let release = (): void => {}
  const held = new Promise<void>((resolve) => {
    release = resolve
  })
  await page.route(/\/api\/.*insights/, async (route) => {
    await held
    await route.continue()
  })
  const middle = (selector: string) =>
    page.locator(selector).evaluate((element) => {
      const box = element.getBoundingClientRect()
      return (box.top + box.bottom) / 2
    })
  const oneLine = async (): Promise<number> => {
    const title = await middle('.record-title__heading')
    expect(Math.abs((await middle('.record-title__back svg')) - title)).toBeLessThanOrEqual(0.5)
    return title
  }
  await page.setViewportSize({ width: 1440, height: 900 })
  await page.goto('/admin/insights/modules/delivery/static')
  await expect(page.locator('.record-title__heading')).toBeVisible()
  await expect(page.locator('.admin-bar__context')).toBeHidden()
  const loading = await oneLine()
  release()
  await expect(page.locator('.admin-bar__context')).toBeVisible()
  expect(Math.abs((await oneLine()) - loading)).toBeLessThanOrEqual(0.5)
  const baseline = (selector: string) =>
    page.locator(selector).evaluate((element) => {
      const mark = document.createElement('span')
      mark.style.cssText = 'display:inline-block;width:0;height:0'
      element.append(mark)
      const top = mark.getBoundingClientRect().top
      mark.remove()
      return Math.round(top)
    })
  expect(await baseline('.admin-bar__context')).toBe(await baseline('.record-title__heading'))
  await page.setViewportSize({ width: 390, height: 844 })
  await oneLine()
})
