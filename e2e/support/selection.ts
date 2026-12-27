import type { Page } from '@playwright/test'
import { idOf, isRecord, type Api } from './api.ts'
import { expect } from './fixtures.ts'
import { purgeTrashed } from './trash.ts'

export const BAR = '.ui-bulkbar'
export const LIST = { url: '/admin/blog?locale=de', rows: '.list-table tbody tr' }
export const TRASH = { url: '/admin/pages?trash=1&locale=de', rows: '.collection-trash-table tbody tr' }

export async function patchSchema(page: Page, change: (collection: Record<string, unknown>) => void): Promise<void> {
  await page.route('**/api/admin/schema', async (route) => {
    const response = await route.fetch()
    const schema: unknown = await response.json()
    if (isRecord(schema) && Array.isArray(schema.collections))
      for (const entry of schema.collections) if (isRecord(entry)) change(entry)
    await route.fulfill({ response, json: schema })
  })
}

export const reviewSteps = (collection: Record<string, unknown>) => {
  if (collection.name !== 'blog') return
  collection.transitions = [
    ['submit', 'review'],
    ['approve', 'published'],
    ['reject', 'draft'],
    ['unpublish', 'draft'],
  ].map(([name, to]) => ({
    name,
    from: ['draft'],
    to,
    comment: 'none',
    run: { method: 'POST', path: `/admin/blog/:id/transitions/${name}` },
  }))
}

let batch = 0

/** Three blog posts and three trashed pages around `run`. */
export async function withRows(api: Api, run: () => Promise<void>): Promise<void> {
  batch += 1
  const slug = `${Date.now().toString(36)}-${batch}`
  const posts: string[] = []
  const pages: string[] = []
  try {
    for (const n of [1, 2, 3]) {
      posts.push(
        idOf(
          await api.call('POST', '/blog', {
            locale: 'de',
            slug: `leiste-${slug}-${n}`,
            title: `Leiste ${n}`,
            status: 'draft',
            body: [],
          }),
        ),
      )
      const id = idOf(
        await api.call('POST', '/pages', {
          locale: 'de',
          slug: `leiste-weg-${slug}-${n}`,
          title: `Weg ${slug}-${n}`,
          status: 'draft',
          body: [],
        }),
      )
      pages.push(id)
      await api.call('DELETE', `/pages/${id}`)
    }
    await run()
  } finally {
    for (const id of posts) await api.raw('DELETE', `/blog/${id}`)
    await purgeTrashed(api, pages)
  }
}

export async function tick(page: Page, view: { url: string; rows: string }, width = 1440): Promise<void> {
  await page.setViewportSize({ width, height: 800 })
  await page.goto(view.url)
  await page.locator(view.rows).first().getByRole('checkbox').check()
  await expect(page.locator(BAR)).toBeVisible()
}

export async function resize(page: Page, width: number): Promise<void> {
  await page.setViewportSize({ width, height: 800 })
  await page.evaluate(() => new Promise((done) => requestAnimationFrame(() => requestAnimationFrame(done))))
}
