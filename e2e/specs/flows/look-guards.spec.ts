import type { Page } from '@playwright/test'
import { idOf } from '../../support/api.ts'
import { ADMIN_STATE } from '../../support/env.ts'
import { expect, test } from '../../support/fixtures.ts'
import { quiet } from '../../support/quiet.ts'
import { push } from '../../support/router.ts'

test.use({ storageState: ADMIN_STATE })

const phone = { width: 390, height: 844 }
const AUTO_REDIRECTS = [
  {
    from: '/alter/pfad/der/sehr/langen/veranstaltungsreihe/sommerprogramm-zweitausendvierundzwanzig',
    to: '/neuer/pfad/der/veranstaltungsreihe/sommerprogramm',
  },
  { from: '/ueber-uns/team', to: 'https://beispiel.example/unternehmen/team' },
]
const REFUSED = ['name-taken', 'stale', 'type-mismatch', 'replace-in-progress', 'metadata-unreadable', 'not-trashed']

async function open(page: Page, url: string): Promise<void> {
  await page.goto(url)
  await expect(page.locator('main h1').first()).toBeAttached()
  await quiet(page)
}

test('stacked address cards on a phone never hyphenate an address and do not scroll inside themselves', async ({
  page,
}) => {
  await page.setViewportSize(phone)
  await page.route('**/api/admin/redirects/auto', (route) => route.fulfill({ json: AUTO_REDIRECTS }))
  await open(page, '/admin/system?tab=redirects')
  const region = page.locator('.redirects-auto__scroll .ui-table-scroll__region')
  await expect(region.locator('.path-text')).toHaveCount(4)
  const measured = await region.evaluate((element) => ({
    hidden: element.scrollHeight - element.clientHeight,
    hyphens: Array.from(element.querySelectorAll('td, th, .path-text__part'), (cell) => getComputedStyle(cell).hyphens),
  }))
  expect(measured.hidden).toBeLessThanOrEqual(1)
  expect(measured.hyphens).not.toContain('auto')
})

test('a placeholder is painted in the colour its field gives it, also when the field is off', async ({ page }) => {
  await page.route(/\/api\/(admin\/)?media(\?|$)/, (route) =>
    route.fulfill({ status: 500, json: { error: 'x', code: 'INTERNAL' } }),
  )
  await open(page, '/admin/media')
  const search = page.locator('input[placeholder]:disabled').first()
  await expect(search).toBeVisible()
  const paint = await search.evaluate((input) => {
    const style = getComputedStyle(input, '::placeholder')
    return { colour: style.color, fill: style.getPropertyValue('-webkit-text-fill-color') }
  })
  expect(paint.fill).toBe(paint.colour)
})

test('the toast reserve on a phone takes the colour of the surface', async ({ page }) => {
  await page.setViewportSize(phone)
  await open(page, '/admin/pages?locale=de')
  await page.evaluate(() => document.documentElement.style.setProperty('--ui-toasts-reserve', '150px'))
  const band = await page.locator('.admin__main').evaluate((main) => {
    const probe = document.createElement('div')
    probe.style.color = 'var(--k-bg-surface)'
    main.append(probe)
    const surface = getComputedStyle(probe).color
    probe.remove()
    const style = getComputedStyle(main)
    return { surface, image: style.backgroundImage, size: style.backgroundSize, position: style.backgroundPosition }
  })
  expect(band.image).toContain(band.surface)
  expect(band.size).toBe('100% 150px')
  expect(band.position).toBe('50% 100%')
})

test('a stack of messages higher than the screen ends at its top, shows the newest whole and brings each into view by keyboard', async ({
  page,
}) => {
  await page.setViewportSize({ width: 390, height: 500 })
  await page.route(/\/api\/media\?.*ids=refused-/, (route) => {
    const reason = REFUSED[Number(/refused-(\d)/.exec(route.request().url())?.[1])]
    return route.fulfill({
      status: 409,
      json: { error: 'x', code: 'CONFLICT', step: 'media.query', details: { reason } },
    })
  })
  await open(page, '/admin/media')
  const toasts = page.locator('.ui-toast')
  for (const at of REFUSED.keys()) {
    await push(page, `/admin/media?file=refused-${at}`)
    await expect(toasts).toHaveCount(at + 1)
  }
  await expect(page.locator('.ui-toasts--scrolls')).toBeVisible()
  const shown = (at: number) =>
    toasts.nth(at).evaluate((toast) => {
      const region = toast.closest('.ui-toasts')?.getBoundingClientRect()
      const box = toast.getBoundingClientRect()
      return {
        top: region?.top,
        whole:
          region !== undefined &&
          box.top >= region.top &&
          box.bottom <= region.bottom &&
          box.right <= window.innerWidth,
      }
    })
  await expect.poll(() => shown(REFUSED.length - 1)).toEqual({ top: 0, whole: true })
  expect(await shown(0)).toEqual({ top: 0, whole: false })

  await toasts.last().getByRole('button', { name: 'Schließen' }).focus()
  for (const at of [...REFUSED.keys()].reverse().slice(1)) {
    await page.keyboard.press('Shift+Tab')
    await expect(toasts.nth(at).getByRole('button', { name: 'Schließen' })).toBeFocused()
    await expect.poll(() => shown(at)).toEqual({ top: 0, whole: true })
  }
})

test('the configuration cards of a phone show each key whole and line up with the search field', async ({ page }) => {
  await page.setViewportSize(phone)
  await open(page, '/admin/insights?tab=config')
  await expect(page.locator('.insights-config-table tbody tr').first()).toBeVisible()
  const measured = await page.evaluate(() => ({
    clipped: Array.from(document.querySelectorAll('.insights-config-table__path .ui-clipped'))
      .filter((key) => key.scrollWidth > key.clientWidth)
      .map((key) => key.textContent),
    field: document.querySelector('.insights-bar__search')?.getBoundingClientRect().left,
    card: document.querySelector('.insights-config-table tbody tr')?.getBoundingClientRect().left,
  }))
  expect(measured.clipped).toEqual([])
  expect(measured.card).toBe(measured.field)
})

test('every configuration value that can be expanded can also be copied', async ({ page }) => {
  await page.setViewportSize({ width: 1100, height: 900 })
  await open(page, '/admin/insights?tab=config')
  await page.locator('.insights-bar__search input').fill('pipelines')
  await expect(page.locator('.insights-value [aria-expanded]').first()).toBeVisible()
  const bare = await page
    .locator('.insights-value')
    .evaluateAll((values) =>
      values
        .filter(
          (value) => value.querySelector('[aria-expanded]') !== null && value.querySelectorAll('button').length < 2,
        )
        .map((value) => value.textContent),
    )
  expect(bare).toEqual([])
})

test('the values of the replication figures start on one line', async ({ page, adminApi }) => {
  await adminApi.raw('POST', '/admin/replication/snapshot', {})
  await open(page, '/admin/system?tab=replication')
  await expect(page.locator('.ui-stat__value--mono')).toBeVisible()
  const tops = await page.locator('.ui-stat__value--plain').evaluateAll((values) =>
    values.map((value) => {
      const range = document.createRange()
      range.selectNodeContents(value)
      return Math.round(range.getClientRects()[0]?.top ?? 0)
    }),
  )
  expect(Math.max(...tops) - Math.min(...tops)).toBeLessThanOrEqual(1)
})

test('the link options are as wide as the field they belong to', async ({ page, adminApi, seed }) => {
  const body = [
    {
      id: 'hero',
      type: 'hero',
      props: { heading: 'Titel', cta: { type: 'internal', collection: 'pages', id: seed.about, label: 'Kontakt' } },
    },
  ]
  const id = idOf(
    await adminApi.call('POST', '/pages', {
      locale: 'de',
      slug: `link-options-${Date.now()}`,
      title: 'Verweis',
      status: 'draft',
      body,
    }),
  )
  try {
    await open(page, `/admin/pages/${id}?locale=de`)
    await page.locator('.block-tree__node-label').filter({ hasText: 'Hero' }).first().click()
    const field = page.locator('.ui-link-internal .ui-combobox__anchor')
    await field.locator('.ui-link-settings__trigger').click()
    const options = page.locator('.ui-popover')
    await expect(options).toBeVisible()
    await expect
      .poll(async () => Math.round((await options.boundingBox())?.width ?? 0))
      .toBe(Math.round((await field.boundingBox())?.width ?? -1))
  } finally {
    await adminApi.raw('DELETE', `/pages/${id}`)
  }
})

test('the fitted preview reaches the right edge of its stage', async ({ page, seed }) => {
  await open(page, `/admin/pages/${seed.about}?locale=de`)
  await page.locator('.block-preview__viewport[aria-busy=false]').waitFor()
  await expect
    .poll(() =>
      page.evaluate(() => {
        const edge = (selector: string) => document.querySelector(selector)?.getBoundingClientRect().right ?? 0
        return Math.round(edge('.block-preview__stage') - edge('.block-preview__viewport'))
      }),
    )
    .toBe(0)
})

test('the status pill of a selected row has an edge against the row', async ({ page }) => {
  await open(page, '/admin/blog?locale=de')
  const row = page.locator('.list-table tbody tr').first()
  await row.getByRole('checkbox').check()
  const pill = row.locator('.ui-badge:visible').first()
  await expect(pill).toBeVisible()
  expect(await pill.evaluate((badge) => getComputedStyle(badge).borderTopColor)).not.toBe('rgba(0, 0, 0, 0)')
})

test('the bar of the current rail entry is straight and four pixels wide', async ({ page }) => {
  await open(page, '/admin/pages?locale=de')
  const bar = await page.locator('.admin__rail .rail__item[aria-current=page]').evaluate((link) => {
    const style = getComputedStyle(link, '::before')
    return [style.width, style.borderTopRightRadius, style.borderBottomRightRadius]
  })
  expect(bar).toEqual(['4px', '0px', '0px'])
})

test('a head without tabs ends on the line of the rail', async ({ page }) => {
  await page.setViewportSize(phone)
  await page.route('**/api/admin/insights/manifest', (route) =>
    route.fulfill({ status: 500, json: { error: 'x', code: 'INTERNAL' } }),
  )
  await open(page, '/admin/insights?tab=config')
  const bottom = (selector: string) =>
    page
      .locator(selector)
      .first()
      .evaluate((element) => element.getBoundingClientRect().bottom)
  await expect(page.locator('.admin-bar__tabs')).toHaveCount(0)
  expect(await bottom('.admin-bar')).toBe(await bottom('.rail__brand'))
})

test('a preview that takes long says that it is loading, one that is there does not', async ({ page, seed }) => {
  let release = () => {}
  const held = new Promise<void>((resolve) => {
    release = resolve
  })
  await page.route(/\/_preview\//, async (route) => {
    await held
    await route.fallback()
  })
  await page.goto(`/admin/pages/${seed.about}?locale=de`)
  await expect(page.getByText('Die Vorschau wird geladen …')).toBeVisible()
  await expect(page.locator('.block-preview__loading')).toHaveCSS('opacity', '1')
  release()
  await page.locator('.block-preview__viewport[aria-busy=false]').waitFor()
  await expect(page.getByText('Die Vorschau wird geladen …')).toHaveCount(0)
})

test.describe('signed out', () => {
  test.use({ storageState: { cookies: [], origins: [] } })

  test('the sign-in page on a phone keeps one background behind a message, and its button scrolls clear of it', async ({
    page,
  }) => {
    await page.setViewportSize(phone)
    await page.goto('/admin/login')
    const button = page.getByRole('button', { name: 'Anmelden' })
    await expect(button).toBeVisible()
    await page.evaluate(() => document.documentElement.style.setProperty('--ui-toasts-reserve', '400px'))
    const main = page.locator('.admin__main')
    expect(await main.evaluate((element) => getComputedStyle(element).backgroundImage)).toBe('none')
    await main.evaluate((element) => element.scrollTo(0, element.scrollHeight))
    const box = await button.boundingBox()
    expect((box?.y ?? phone.height) + (box?.height ?? 0)).toBeLessThanOrEqual(phone.height - 400)
  })
})
