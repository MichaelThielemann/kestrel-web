import { mountSuspended } from '@nuxt/test-utils/runtime'
import { expect, it, onTestFinished, vi } from 'vitest'
import { boundaryCast } from '#kestrel/cast'
import { en } from '#kestrel-admin/i18n/en'
import type { AdminSchema } from '#kestrel-admin/types/api'
import type { RemovalRow } from '../utils/media-removal-view'
import MediaRemovalList from './MediaRemovalList.vue'

vi.mock('#kestrel-admin/composables/useAdminApi', () => ({
  useAdminApi:
    () =>
    ({ path }: { path: string }) =>
      Promise.resolve({ id: path.split('/').pop(), title: `Page ${path.split('/').pop() ?? ''}` }),
}))

it('shows three pages that use a file and opens the rest as links', async () => {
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
  const refs = ['p1', 'p2', 'p3', 'p4', 'p5'].map((id) => ({ type: 'pages', id, fields: ['hero'] }))
  const rows: RemovalRow[] = [{ id: 'f1', name: 'a.jpg', entry: null, folder: false, tone: 'default', refs }]
  const wrapper = await mountSuspended(MediaRemovalList, { props: { rows }, attachTo: document.body })
  onTestFinished(() => wrapper.unmount())
  const links = () => wrapper.findAll('a').map((link) => link.attributes('href'))
  const all = refs.map(({ id }) => `/admin/pages/${id}`)
  await vi.waitFor(() => expect(links()).toEqual(all.slice(0, 3)))

  const more = wrapper.get<HTMLDetailsElement>('details')
  expect(more.get('summary').text()).toBe(en['refs.referencedByMore'].replace('{n}', '2'))
  more.element.open = true
  await vi.waitFor(() => expect(links()).toEqual(all))
})
