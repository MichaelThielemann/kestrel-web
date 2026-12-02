import { mountSuspended, registerEndpoint } from '@nuxt/test-utils/runtime'
import { afterEach, describe, expect, it } from 'vitest'
import type { AdminSchema } from '#kestrel-admin/types/api'
import { useSchema } from '../composables/useSchema'
import ReferrerList from './ReferrerList.vue'

const collection = (name: string, mode: 'multi' | 'single'): AdminSchema['collections'][number] => ({
  name,
  mode,
  translatable: false,
  routed: false,
  published: false,
  hasSlug: false,
  seo: false,
  status: false,
  layoutField: false,
  blocks: { enabled: false },
  editor: 'fields',
  nav: true,
  placement: mode === 'single' ? 'system' : 'rail',
  fields: {},
  capabilities: {},
})

const schema: AdminSchema = {
  locales: { all: ['en'], primary: 'en', prefixPrimary: false },
  collections: [collection('news', 'multi'), collection('settings', 'single')],
  features: [],
  capabilities: {},
}

describe('ReferrerList', () => {
  afterEach(() => useSchema().clear())

  it('links a source to its document, a singleton to its editor and an unknown type to the default path', async () => {
    registerEndpoint('/api/admin/schema', { method: 'GET', handler: () => schema })
    await useSchema().load()

    const wrapper = await mountSuspended(ReferrerList, {
      props: {
        refs: [
          { type: 'news', field: 'body', id: 'n1' },
          { type: 'settings', field: 'home', id: 'singleton' },
          { type: 'legacy', field: 'body', id: 'x1' },
        ],
      },
    })
    const hrefs = wrapper.findAll('a').map((a) => a.attributes('href')).sort()

    expect(hrefs).toEqual(['/admin/legacy/x1', '/admin/news/n1', '/admin/settings'])
    wrapper.unmount()
  })
})
