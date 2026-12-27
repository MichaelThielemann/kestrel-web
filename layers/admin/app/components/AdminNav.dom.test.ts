import { computed, ref } from 'vue'
import { mockNuxtImport, mountSuspended } from '@nuxt/test-utils/runtime'
import { describe, expect, it, vi } from 'vitest'
import type { AdminSchema } from '#kestrel-admin/types/api'
import { RAIL_COLLAPSED } from '#kestrel-admin/utils/rail'
import AdminNav from './AdminNav.vue'
import { keyboardFocus } from '../utils/__fixtures__/keyboard-focus'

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
  schema: computed<AdminSchema>(() => ({
    locales: { all: ['en'], primary: 'en', prefixPrimary: false },
    collections: [events],
    features: [],
    capabilities: {},
  })),
  error: computed(() => null),
  forbidden: computed(() => false),
  load: () => Promise.resolve('ok' as const),
  clear: () => {},
}))

describe('AdminNav', () => {
  it('shows the full collection name as the label, without a native title', async () => {
    const wrapper = await mountSuspended(AdminNav)
    const link = wrapper.get('.admin-nav__link')
    expect(link.attributes('title')).toBeUndefined()
    expect(link.text()).toBe('Termine und Veranstaltungen')
    wrapper.unmount()
  })

  it('names the collection in a tooltip on focus while the rail is collapsed', async () => {
    const wrapper = await mountSuspended(AdminNav, {
      attachTo: document.body,
      global: { provide: { [RAIL_COLLAPSED]: ref(true) } },
    })
    await keyboardFocus(wrapper.get('.admin-nav__link'))
    await vi.waitFor(() =>
      expect(document.body.querySelector('.ui-tooltip')?.textContent).toContain('Termine und Veranstaltungen'),
    )
    wrapper.unmount()
    document.body.innerHTML = ''
  })

  it('groups the collection links under their own name', async () => {
    const wrapper = await mountSuspended(AdminNav)
    const group = wrapper.get('.admin-nav')
    expect(group.attributes('role')).toBe('group')
    expect(group.attributes('aria-label')).toBeTruthy()
    wrapper.unmount()
  })
})
