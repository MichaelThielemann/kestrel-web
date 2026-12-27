import { mountSuspended } from '@nuxt/test-utils/runtime'
import type { VueWrapper } from '@vue/test-utils'
import { beforeEach, describe, expect, it, onTestFinished, vi } from 'vitest'
import { boundaryCast } from '#kestrel/cast'
import { en } from '#kestrel-admin/i18n/en'
import type { AdminSchema, ReferenceTo } from '#kestrel-admin/types/api'
import type { ResultRow } from '../utils/bulk-result'
import BulkResult from './BulkResult.vue'

const { api } = vi.hoisted(() => ({ api: vi.fn<(route: { path: string }) => Promise<unknown>>() }))
vi.mock('#kestrel-admin/composables/useAdminApi', () => ({ useAdminApi: () => api }))

const uses = (n: number, of = 'p'): ReferenceTo[] =>
  Array.from({ length: n }, (_, i) => ({ type: 'pages', id: `${of}${i + 1}`, fields: ['body'] }))
const refused = (id: string, over: Partial<ResultRow>): ResultRow => ({
  id,
  name: `Entry ${id}`,
  reason: { message: 'Other entries refer to it.', fix: 'Remove the links first.' },
  triable: false,
  ...over,
})
const idOf = (path: string) => path.split('/').pop() ?? ''

beforeEach(() => {
  const collections = [
    {
      name: 'pages',
      mode: 'multi',
      fields: { title: { type: 'text' } },
      capabilities: { readAny: { method: 'GET', path: '/admin/pages/:id' } },
    },
  ]
  useState('kestrel-schema').value = {
    schema: boundaryCast<AdminSchema>(
      { locales: { all: ['en'], primary: 'en', prefixPrimary: false }, collections, features: [], capabilities: {} },
      'json',
    ),
    error: null,
    generation: 0,
  }
  api.mockReset()
  api.mockImplementation(({ path }) => Promise.resolve({ id: idOf(path), title: `Page ${idOf(path)}` }))
})

async function show(rows: ResultRow[]): Promise<VueWrapper> {
  const wrapper = await mountSuspended(BulkResult, { props: { rows }, attachTo: document.body })
  onTestFinished(() => wrapper.unmount())
  return wrapper
}

describe('the entries a result names as what is in the way', () => {
  it.each([
    ['an entry', () => refused('a', { refs: uses(5) })],
    [
      'a part of an entry',
      () => refused('a', { parts: [{ id: 'de', reason: { message: 'The German version stayed.' }, refs: uses(5) }] }),
    ],
  ])('shows three of %s and opens the rest as links', async (_of, row) => {
    const wrapper = await show([row()])
    const links = () => wrapper.findAll('a').map((link) => link.attributes('href'))
    const all = uses(5).map(({ id }) => `/admin/pages/${id}`)
    await vi.waitFor(() => expect(links()).toEqual(all.slice(0, 3)))

    const more = wrapper.get<HTMLDetailsElement>('details')
    expect(more.get('summary').text()).toBe(en['refs.referencedByMore'].replace('{n}', '2'))
    more.element.open = true
    await vi.waitFor(() => expect(links()).toEqual(all))
  })

  it('reads the names six at a time over all entries', async () => {
    let running = 0
    let most = 0
    api.mockImplementation(async ({ path }) => {
      running += 1
      most = Math.max(most, running)
      await new Promise((resolve) => setTimeout(resolve, 5))
      running -= 1
      return { id: idOf(path), title: `Page ${idOf(path)}` }
    })
    const wrapper = await show(['a', 'b', 'c', 'd'].map((id) => refused(id, { refs: uses(3, id) })))

    await vi.waitFor(() =>
      expect(
        wrapper.findAll('.ui-reference-list__label').filter((label) => label.text().includes('Page ')).length,
      ).toBe(12),
    )
    expect(most).toBe(6)
  })
})
