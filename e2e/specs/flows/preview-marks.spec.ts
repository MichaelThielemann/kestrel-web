import type { FrameLocator, Page } from '@playwright/test'
import { idOf } from '../../support/api.ts'
import { violations } from '../../support/axe.ts'
import { ADMIN_STATE } from '../../support/env.ts'
import { expect, test } from '../../support/fixtures.ts'
import { readProbes } from '../../support/pixels.ts'

test.use({ storageState: ADMIN_STATE })

const BODY = [
  { id: 'top', type: 'prose', props: { body: '<p>Kurzer erster Absatz</p>' } },
  { id: 'hero', type: 'hero', props: { heading: 'Willkommen' }, slots: { default: [] } },
  {
    id: 'cols',
    type: 'columns',
    props: {},
    slots: { left: [{ id: 'low', type: 'prose', props: { body: '<p>Linke Spalte</p>' } }], right: [] },
  },
  { id: 'off', type: 'prose', props: { body: '<p>Ausgeblendeter Absatz</p>' }, hidden: true },
  { id: 'after', type: 'prose', props: { body: '<p>Danach</p>' } },
]

async function openPreview(page: Page, id: string): Promise<FrameLocator> {
  await page.goto(`/admin/pages/${id}?locale=de`)
  const frame = page.frameLocator('.block-preview iframe')
  await expect(frame.getByText('Danach')).toBeVisible()
  return frame
}

const marker = (frame: FrameLocator, text: string) => frame.locator('.block-marker', { hasText: text }).last()

async function select(page: Page, id: string): Promise<void> {
  await page.locator(`[data-block-id='${id}'] > .block-tree__row .block-tree__node-label`).click()
}

function placement(frame: FrameLocator) {
  return frame.locator('.block-marker__name').evaluate((tab) => {
    const block = tab.parentElement?.getBoundingClientRect()
    const box = tab.getBoundingClientRect()
    if (!block) return 'no block'
    if (Math.abs(box.top - block.top) < 1) return 'inside'
    if (Math.abs(box.bottom - block.top) < 1) return 'above'
    if (Math.abs(box.top - block.bottom) < 1) return 'below'
    return `${box.top - block.top}`
  })
}

test('puts the name tab inside a tall block, on top of a low one and below a low one at the top of the page', async ({
  page,
  adminApi,
}) => {
  const id = idOf(
    await adminApi.call('POST', '/pages', {
      locale: 'de',
      slug: 'namensschild',
      title: 'Namensschild',
      status: 'draft',
      body: BODY,
    }),
  )
  try {
    const frame = await openPreview(page, id)
    await select(page, 'hero')
    await expect.poll(() => placement(frame)).toBe('inside')
    await select(page, 'low')
    await expect.poll(() => placement(frame)).toBe('above')
    await select(page, 'top')
    await expect.poll(() => placement(frame)).toBe('above')
    await marker(frame, 'Kurzer erster Absatz').evaluate((block) => {
      const root = block.ownerDocument.body
      const shift = block.getBoundingClientRect().top + (block.ownerDocument.defaultView?.scrollY ?? 0)
      root.style.marginTop = `${Number.parseFloat(getComputedStyle(root).marginTop) - shift}px`
    })
    await expect.poll(() => placement(frame)).toBe('below')
  } finally {
    await adminApi.raw('DELETE', `/pages/${id}`)
  }
})

for (const scheme of ['light', 'dark'] as const) {
  test(`has no WCAG 2.2 AA violation with text and a hidden block in the preview, ${scheme}`, async ({
    page,
    adminApi,
  }) => {
    const id = idOf(
      await adminApi.call('POST', '/pages', {
        locale: 'de',
        slug: `pruefung-${scheme}`,
        title: 'Prüfung',
        status: 'draft',
        body: BODY,
      }),
    )
    try {
      await page.emulateMedia({ colorScheme: scheme })
      const frame = await openPreview(page, id)
      expect(await violations(page)).toEqual([])
      await select(page, 'off')
      await expect(frame.locator('.block-marker__name')).toBeVisible()
      expect(await violations(page)).toEqual([])
    } finally {
      await adminApi.raw('DELETE', `/pages/${id}`)
    }
  })
}

test('moves nothing when a hidden block is selected', async ({ page, adminApi }) => {
  const id = idOf(
    await adminApi.call('POST', '/pages', {
      locale: 'de',
      slug: 'ausgeblendet',
      title: 'Ausgeblendet',
      status: 'draft',
      body: BODY,
    }),
  )
  try {
    const frame = await openPreview(page, id)
    const next = marker(frame, 'Danach')
    const before = await next.boundingBox()
    await select(page, 'off')
    await expect(frame.locator('.block-marker__name')).toBeVisible()
    await expect.poll(() => next.boundingBox().then((box) => box?.y)).toBe(before?.y)
    await expect
      .poll(async () => {
        const tab = await frame.locator('.block-marker__name').boundingBox()
        const note = await frame.locator('.block-marker__hidden-chip').boundingBox()
        return !!tab && !!note && note.x >= tab.x + tab.width
      })
      .toBe(true)
  } finally {
    await adminApi.raw('DELETE', `/pages/${id}`)
  }
})

const luminance = ([r, g, b]: readonly number[]): number => {
  const [lr = 0, lg = 0, lb = 0] = [r, g, b].map((channel) => {
    const value = (channel ?? 0) / 255
    return value <= 0.04045 ? value / 12.92 : ((value + 0.055) / 1.055) ** 2.4
  })
  return 0.2126 * lr + 0.7152 * lg + 0.0722 * lb
}

test.describe('on a sharp screen', () => {
  test.use({ deviceScaleFactor: 2 })

  for (const scheme of ['light', 'dark'] as const) {
    test(`outlines a hovered block with at least 3:1 on a ${scheme} page`, async ({ page, adminApi }) => {
      const id = idOf(
        await adminApi.call('POST', '/pages', {
          locale: 'de',
          slug: `umriss-${scheme}`,
          title: 'Umriss',
          status: 'draft',
          body: BODY,
        }),
      )
      try {
        await page.emulateMedia({ colorScheme: scheme })
        const frame = await openPreview(page, id)
        const block = marker(frame, 'Danach')
        await block.hover()
        const box = await block.boundingBox()
        if (!box) throw new Error('no block')
        const png = await page.screenshot({ clip: { x: box.x + 8, y: Math.floor(box.y) - 2, width: 1, height: 10 } })
        const column = await readProbes(
          page,
          { png },
          Array.from({ length: 20 }, (_, row) => ({ x: 0.5, y: (row + 0.5) / 20 })),
        )
        const ground = luminance(column[19] ?? [0, 0, 0])
        const best = Math.max(
          ...column.map(
            (pixel) => (Math.max(luminance(pixel), ground) + 0.05) / (Math.min(luminance(pixel), ground) + 0.05),
          ),
        )
        expect(best).toBeGreaterThanOrEqual(3)
      } finally {
        await adminApi.raw('DELETE', `/pages/${id}`)
      }
    })
  }
})
