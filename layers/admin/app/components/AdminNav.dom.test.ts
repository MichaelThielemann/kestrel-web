import { computed } from 'vue'
import { mockNuxtImport, mountSuspended } from '@nuxt/test-utils/runtime'
import { describe, expect, it } from 'vitest'
import type { AdminSchema } from '#kestrel-admin/types/api'
import AdminNav from './AdminNav.vue'

const events: AdminSchema['collections'][number] = {
  name: 'events',
  mode: 'multi',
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
  placement: 'rail',
  label: { singular: 'Termin', plural: 'Termine und Veranstaltungen' },
  fields: {},
  fieldLayout: [],
  capabilities: { listAll: { method: 'GET', path: '/events' } },
}

mockNuxtImport('useSchema', () => () => ({
  schema: computed<AdminSchema>(() => ({ locales: { all: ['en'], primary: 'en', prefixPrimary: false }, collections: [events], features: [], capabilities: {} })),
  error: computed(() => null),
  forbidden: computed(() => false),
  load: () => Promise.resolve('ok' as const),
  clear: () => {},
}))

describe('AdminNav', () => {
  it('carries the full collection name as a tooltip, expanded or collapsed', async () => {
    const wrapper = await mountSuspended(AdminNav)
    const link = wrapper.get('.admin-nav__link')
    expect(link.attributes('title')).toBe('Termine und Veranstaltungen')
    expect(link.text()).toBe('Termine und Veranstaltungen')
  })
})
