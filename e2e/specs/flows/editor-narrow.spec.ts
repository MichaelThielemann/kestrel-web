import { idOf } from '../../support/api.ts'
import { ADMIN_STATE } from '../../support/env.ts'
import { expect, test } from '../../support/fixtures.ts'

test.use({ storageState: ADMIN_STATE })

test('keeps the device buttons of the preview bar in one row, with their icons where there is room', async ({
  page,
  adminApi,
}) => {
  const id = idOf(
    await adminApi.call('POST', '/pages', {
      locale: 'de',
      slug: 'vorschauleiste',
      title: 'Vorschauleiste',
      status: 'draft',
    }),
  )
  try {
    await page.setViewportSize({ width: 1440, height: 900 })
    await page.goto(`/admin/pages/${id}?locale=de`)
    const buttons = page.locator('.block-preview-bar .ui-btngroup__item')
    await expect(buttons).toHaveCount(4)
    const found: Record<number, { rows: number; icons: boolean }> = {}
    for (const width of [1440, 1280, 1100, 1000, 390, 320]) {
      await page.setViewportSize({ width, height: 900 })
      const show = page.getByRole('button', { name: 'Vorschau anzeigen' })
      if (await show.isVisible()) await show.click()
      await expect(buttons.first()).toBeVisible()
      found[width] = await buttons.evaluateAll((items) => ({
        rows: new Set(items.map((item) => Math.round(item.getBoundingClientRect().top))).size,
        icons: items.every((item) => (item.querySelector('svg')?.getBoundingClientRect().width ?? 0) > 0),
      }))
    }
    expect(found).toEqual({
      1440: { rows: 1, icons: true },
      1280: { rows: 1, icons: true },
      1100: { rows: 1, icons: true },
      1000: { rows: 1, icons: true },
      390: { rows: 1, icons: true },
      320: { rows: 1, icons: false },
    })
  } finally {
    await adminApi.raw('DELETE', `/pages/${id}`)
  }
})

test('keeps the view switch of a phone uncovered while the structure scrolls under it', async ({ page, adminApi }) => {
  const body = Array.from({ length: 20 }, (_, index) => ({
    id: `p${index}`,
    type: 'prose',
    props: { body: '<p>Absatz</p>' },
  }))
  const id = idOf(
    await adminApi.call('POST', '/pages', {
      locale: 'de',
      slug: 'umschalter',
      title: 'Umschalter',
      status: 'draft',
      body,
    }),
  )
  try {
    await page.setViewportSize({ width: 390, height: 600 })
    await page.goto(`/admin/pages/${id}?locale=de`)
    const views = page.locator('.editor3__switch button')
    await expect(views).toHaveCount(2)
    await page
      .locator("[data-block-id='p6'] > .block-tree__row")
      .evaluate((row) => row.scrollIntoView({ block: 'start' }))
    expect(
      await views.evaluateAll((buttons) =>
        buttons.map((button) => {
          const box = button.getBoundingClientRect()
          return document.elementFromPoint(box.x + box.width / 2, box.y + box.height / 2)?.closest('button') === button
        }),
      ),
    ).toEqual([true, true])
  } finally {
    await adminApi.raw('DELETE', `/pages/${id}`)
  }
})

test('keeps the focused row of the structure clear of its sticky head', async ({ page, adminApi }) => {
  const body = Array.from({ length: 60 }, (_, index) => ({
    id: `p${index}`,
    type: 'prose',
    props: { body: `<p>Absatz ${index}</p>` },
  }))
  const id = idOf(
    await adminApi.call('POST', '/pages', {
      locale: 'de',
      slug: 'lange-struktur',
      title: 'Lange Struktur',
      status: 'draft',
      body,
    }),
  )
  try {
    for (const width of [1440, 900, 390]) {
      await page.setViewportSize({ width, height: 700 })
      await page.goto(`/admin/pages/${id}?locale=de`)
      await page.locator("[data-block-id='p59'] .block-tree__node-label").focus()
      const covered: string[] = []
      for (let step = 0; step < 45; step += 1) {
        await page.keyboard.press('ArrowUp')
        const hidden = await page.evaluate(() => {
          const row = document.activeElement?.closest('.block-tree__row')
          if (!row) return 'no row'
          const box = row.getBoundingClientRect()
          const free = [box.top + 1, box.bottom - 1].every(
            (y) => document.elementFromPoint(box.x + box.width / 2, y)?.closest('.block-tree__row') === row,
          )
          return free ? '' : (row.textContent ?? '').trim()
        })
        if (hidden) covered.push(hidden)
      }
      expect(covered, `rows under the head at ${width}`).toEqual([])
    }
  } finally {
    await adminApi.raw('DELETE', `/pages/${id}`)
  }
})

test('starts the wrapped action row at the left edge of the title', async ({ page, adminApi }) => {
  const long = 'Ganzheitliche Energieversorgungskonzepte für Bestandsgebäude'
  const draft = idOf(
    await adminApi.call('POST', '/pages', { locale: 'de', slug: 'zeile-entwurf', title: long, status: 'draft' }),
  )
  const live = idOf(
    await adminApi.call('POST', '/pages', { locale: 'de', slug: 'zeile-live', title: 'Kurz', status: 'published' }),
  )
  try {
    await page.setViewportSize({ width: 900, height: 700 })
    const offsets: Record<string, number> = {}
    for (const path of [
      `/admin/pages/${draft}?locale=de`,
      `/admin/pages/${live}?locale=de`,
      '/admin/pages/new?locale=de',
    ]) {
      await page.goto(path)
      await expect(page.locator('.record-actions button').first()).toBeVisible()
      await expect(page.locator('.record-title__heading')).toBeVisible()
      offsets[path.replace(/\?.*/, '').replace(/\d+/, '')] = await page.evaluate(() => {
        const title = document.querySelector('.record-title')?.getBoundingClientRect().left ?? 0
        const parts = [...document.querySelectorAll('.record-actions button, .record-actions .editor-status-group > *')]
          .map((part) => part.getBoundingClientRect())
          .filter((box) => box.width > 1)
        const tools = document.querySelector('.record__bar .admin-bar__tools')?.getBoundingClientRect()
        const row = document.querySelector('.record-title')?.getBoundingClientRect()
        return (
          Math.round(Math.min(...parts.map((box) => box.left)) - title) +
          (tools && row && tools.top < row.bottom ? 0 : 1000)
        )
      })
    }
    expect(Object.values(offsets), JSON.stringify(offsets)).toEqual(Object.values(offsets).map(() => 0))
  } finally {
    await adminApi.raw('DELETE', `/pages/${draft}`)
    await adminApi.raw('DELETE', `/pages/${live}`)
  }
})

test("draws the icons of the head's icon buttons at 18 px", async ({ page, adminApi }) => {
  const id = idOf(
    await adminApi.call('POST', '/pages', { locale: 'de', slug: 'kopfsymbole', title: 'Kopfsymbole', status: 'draft' }),
  )
  try {
    await page.goto(`/admin/pages/${id}?locale=de`)
    await expect(page.getByRole('button', { name: 'Rückgängig' })).toBeVisible()
    const sizes = await page
      .locator('.record__bar .record-actions button.ui-button--icon .ui-button__icon')
      .evaluateAll((icons) => icons.map((icon) => icon.getBoundingClientRect().width).filter((width) => width > 0))
    expect(sizes.length).toBeGreaterThanOrEqual(3)
    expect(sizes).toEqual(sizes.map(() => 18))
  } finally {
    await adminApi.raw('DELETE', `/pages/${id}`)
  }
})

test('keeps the actions of the record head in one row on every phone width', async ({ page, adminApi }) => {
  const id = idOf(
    await adminApi.call('POST', '/pages', { locale: 'de', slug: 'kopfbreiten', title: 'Kopfbreiten', status: 'draft' }),
  )
  try {
    await page.setViewportSize({ width: 390, height: 844 })
    await page.goto(`/admin/pages/${id}?locale=de`)
    const buttons = page.locator(
      '.record-actions__main button, .record-actions__more-phone, .record-actions__menu-phone > button',
    )
    await expect(buttons.first()).toBeVisible()
    for (const width of [320, 343, 346, 359, 360, 390]) {
      await page.setViewportSize({ width, height: 844 })
      await expect(async () => {
        const rows = await buttons.evaluateAll(
          (items) =>
            new Set(
              items
                .map((item) => item.getBoundingClientRect())
                .filter((box) => box.width > 1)
                .map((box) => Math.round((box.top + box.bottom) / 2)),
            ).size,
        )
        expect(rows, `rows of actions at ${width} px`).toBe(1)
      }).toPass({ timeout: 5_000 })
    }
  } finally {
    await adminApi.raw('DELETE', `/pages/${id}`)
  }
})

test('lets a refusal scroll away and keeps the field it leads to clear of the sticky head, on small and low screens', async ({
  page,
  adminApi,
}) => {
  const id = idOf(
    await adminApi.call('POST', '/pages', { locale: 'de', slug: 'abgelehnt', title: 'Abgelehnt', status: 'published' }),
  )
  try {
    for (const viewport of [
      { width: 390, height: 480 },
      { width: 320, height: 256 },
      { width: 1100, height: 400 },
    ]) {
      const at = `${viewport.width}x${viewport.height}`
      await page.setViewportSize(viewport)
      await page.goto(`/admin/pages/${id}?locale=de`)
      await expect(page.locator('.record-actions button[type=submit]').first()).toBeAttached()
      const fields = page.getByRole('button', { name: 'Bearbeiten', exact: true })
      if (await fields.isVisible()) await fields.click()
      const title = page.getByRole('textbox', { name: 'Titel', exact: true })
      await title.fill('')
      await page.locator('.record-actions button[type=submit]').locator('visible=true').click()
      const refusal = page.locator('.editor__error')
      await expect(refusal).toBeVisible()
      await page
        .locator('.editor3__fields :is(input, textarea, select, button):visible')
        .last()
        .evaluate((control) => control.scrollIntoView({ block: 'start' }))
      await expect(refusal, `notice at ${at}`).not.toBeInViewport({ ratio: 1 })
      await refusal.getByRole('link', { name: 'Titel' }).evaluate((link: HTMLElement) => link.click())
      await expect(title).toBeFocused()
      await expect
        .poll(
          () =>
            title.evaluate((field) => {
              const box = field.getBoundingClientRect()
              return (
                document.elementFromPoint(box.x + box.width / 2, box.y + box.height / 2) === field &&
                box.bottom <= innerHeight
              )
            }),
          `field at ${at}`,
        )
        .toBe(true)
    }
  } finally {
    await adminApi.raw('DELETE', `/pages/${id}`)
  }
})
