import type { Page } from '@playwright/test'
import { idOf } from '../../support/api.ts'
import { ADMIN_STATE } from '../../support/env.ts'
import { expect, test } from '../../support/fixtures.ts'
import { headerAction } from '../../support/header.ts'

test.use({ storageState: ADMIN_STATE })

interface Measure {
  place: string
  distance: number
  target: number
}

async function measure(page: Page): Promise<Measure[]> {
  return page.evaluate(() => {
    const found: { place: string; distance: number; target: number }[] = []
    for (const button of document.querySelectorAll<HTMLElement>(
      '.ui-field-help, .editor-status, .ui-info-toggle__button',
    )) {
      const circle = button.querySelector('svg circle')?.getBoundingClientRect()
      const box = button.getBoundingClientRect()
      if (
        !circle ||
        box.width === 0 ||
        getComputedStyle(button).visibility === 'hidden' ||
        button.closest("[inert], [aria-hidden='true'], .block-fields-toolbar")
      )
        continue
      let scope: Element | null = button.parentElement
      let right: number | null = null
      let text = ''
      for (let depth = 0; depth < 3 && scope && right === null; depth++, scope = scope.parentElement) {
        const walker = document.createTreeWalker(scope, NodeFilter.SHOW_TEXT)
        for (let node = walker.nextNode(); node; node = walker.nextNode()) {
          const holder = node.parentElement
          if (!holder || button.contains(node) || !(node.textContent ?? '').trim()) continue
          const style = getComputedStyle(holder)
          if (
            style.visibility === 'hidden' ||
            style.color === 'rgba(0, 0, 0, 0)' ||
            holder.getBoundingClientRect().width <= 1 ||
            holder.closest(
              ".editor-status-sr, [class*='sr-only'], .ui-field__hint--described, .ui-fieldset__hint--described",
            )
          )
            continue
          const range = document.createRange()
          range.selectNodeContents(node)
          const badge = holder.closest('.ui-badge, .ui-btngroup, .ui-button')
          const rects = badge ? [badge.getBoundingClientRect()] : [...range.getClientRects()]
          const near = rects.filter(
            (rect) => rect.width > 1 && rect.bottom > circle.top && rect.top < circle.bottom && rect.left < circle.left,
          )
          if (near.length === 0) continue
          const edge = Math.max(...near.map((rect) => rect.right))
          if (right === null || edge > right) {
            right = edge
            text = (node.textContent ?? '').trim().slice(0, 30)
          }
        }
      }
      const orphan = right === null && button.classList.contains('editor-status')
      if (orphan) right = circle.left - 999
      if (right === null) continue
      found.push({
        place: `${button.className.split(' ').find((name) => /^(ui-field-help|editor-status|ui-info-toggle__button)$/.test(name)) ?? ''} after "${text}"`,
        distance: Math.round((circle.left - right) * 10) / 10,
        target: Math.round(Math.min(box.width, box.height)),
      })
    }
    return found
  })
}

test('every info button stands at the text or badge it explains, with a target of its own', async ({
  page,
  adminApi,
}) => {
  const id = idOf(
    await adminApi.call('POST', '/pages', {
      locale: 'de',
      slug: 'abstand',
      title: 'Abstand',
      status: 'draft',
      body: [{ id: 'a1', type: 'prose', props: { body: '<p>Text.</p>' } }],
    }),
  )
  const all: Measure[] = []
  const collect = async (label: string): Promise<void> => {
    await page.waitForLoadState('networkidle')
    all.push(...(await measure(page)).map((entry) => ({ ...entry, place: `${label}: ${entry.place}` })))
  }
  try {
    await page.goto(`/admin/pages/${id}?locale=de`)
    await expect(page.locator('.editor-status')).toBeVisible()
    await collect('page')
    await page.locator('.block-tree__node-label').first().click()
    await collect('block')
    await headerAction(page, 'Versionen')
    await expect(page.getByRole('dialog', { name: 'Versionen' })).toBeVisible()
    await collect('versions')
  } finally {
    await adminApi.raw('DELETE', `/pages/${id}`)
  }
  for (const path of [
    '/admin/system?tab=settings',
    '/admin/pages?trash=1',
    '/admin/system',
    '/admin/insights',
    '/admin/media',
  ]) {
    await page.goto(path)
    await page.waitForLoadState('networkidle')
    await collect(path)
  }
  console.log(
    all.map((entry) => `${String(entry.distance).padStart(6)} ${String(entry.target)} ${entry.place}`).join('\n'),
  )
  expect(all.length).toBeGreaterThan(8)
  expect(all.some((entry) => entry.place.startsWith('/admin/system?tab=settings'))).toBe(true)
  expect(all.filter((entry) => entry.distance > 6 || entry.distance < 0 || entry.target < 24)).toEqual([])
})
